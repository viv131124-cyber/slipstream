// Slipstream helper: the hands and eyes of the app on Windows. Talks to the app over stdin/stdout, and exits when the app does.
#include "common.hpp"
#include "capture.hpp"
#include "input.hpp"
#include "uia.hpp"
#include "apps.hpp"
#include "hooks.hpp"
#include "older.hpp"
#include "mic.hpp"
#include "../share/reflex.hpp"
#include <timeapi.h>
#include <io.h>
#include <fcntl.h>

static void reply(int id, W& w) { g_out.json(w.k("id").v(id).done()); }
static void fail(int id, const std::string& why) { g_out.json(W().k("ok").v(false).k("err").v(why).k("id").v(id).done()); }

// --- a queue with its own thread
struct Lane {
  std::mutex m; std::condition_variable cv; struct Job { Json j; int epoch; }; std::deque<Job> q; std::thread th; bool stop = false; std::function<void(Json&)> fn; std::function<void()> idle; int idleMs = -1; const char* name = "";
  void start(std::function<void(Json&)> f, std::function<void()> init, std::function<void()> bye) {
    fn = std::move(f); th = std::thread([this, init, bye] { CoInitializeEx(nullptr, COINIT_MULTITHREADED); if (init) init();
      while (true) { Job j; bool got = false; { std::unique_lock<std::mutex> l(m); if (idleMs >= 0) cv.wait_for(l, std::chrono::milliseconds(idleMs), [this] { return stop || !q.empty(); }); else cv.wait(l, [this] { return stop || !q.empty(); }); if (stop) break; if (!q.empty()) { j = std::move(q.front()); q.pop_front(); got = true; } } if (got) { t_epoch = j.epoch; fn(j.j); } else if (idle) idle(); }
      if (bye) bye(); CoUninitialize(); });
  }
  void push(Json j) { { std::lock_guard<std::mutex> l(m); q.push_back({std::move(j), g_epoch}); } cv.notify_one(); }
  // Takes the next waiting request that `want` accepts, for a job that is busy but can answer small questions in between.
  bool steal(std::function<bool(Json&)> want, Json& out) { std::lock_guard<std::mutex> l(m); for (auto i = q.begin(); i != q.end(); ++i) if (want(i->j)) { out = std::move(i->j); q.erase(i); return true; } return false; }
  void clear() { std::deque<Job> old; { std::lock_guard<std::mutex> l(m); old.swap(q); } for (auto& j : old) if (j.j.has("id")) fail(j.j["id"].i(), "cancelled"); }
  void end() { { std::lock_guard<std::mutex> l(m); stop = true; } cv.notify_one(); if (th.joinable()) th.join(); }
};
static Lane g_act, g_eye, g_ui;
static Hooks g_hooks;

// What the screen looked like just before the last action, so that "did it react?" also counts a reaction that came before anyone asked.
static std::mutex g_sigM; static Sig g_sigNow, g_sigBefore; static double g_beforeT = 0;
static void beforeAct() { std::lock_guard<std::mutex> l(g_sigM); g_sigBefore = g_sigNow; g_beforeT = nowMs(); }

// Which window is in front: known at once, long before the list of what is in it.
static void front(W& w, HWND f) { Win d = describe(f); w.k("title").v(d.title).k("exe").v(d.exe).k("cls").v(d.cls).k("hwnd").v((long long)(intptr_t)f).k("wx").v(d.r.left).k("wy").v(d.r.top).k("ww").v(d.r.right - d.r.left).k("wh").v(d.r.bottom - d.r.top).k("admin").v(isElevated(d.pid)).k("lazy").v(webInside(f)); }

// --- eyes: capture, "has the screen settled", reflexes
struct Eye {
  Capture cap; std::vector<Monitor> mons; int mon = 0; Com<IWICImagingFactory> wic; bool watch = false; Sig sig; double lastChange = 0; int lastCells = 0; double toldT = 0; bool pending = false;
  struct Settle { int id; double t0, quiet, max, after; bool seen; int need; Sig base; double acted, last; }; std::vector<Settle> waits; Moving moving; double lastCalm = 0, toldCalm = 0;
  double fps = 0;

  void init() { CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, __uuidof(IWICImagingFactory), (void**)wic.out()); mons = monitors(); if (!mons.empty()) cap.open(mons[0]); }
  RECT area() const { return mon < (int)mons.size() ? mons[mon].r : RECT{0, 0, 0, 0}; }

  // One look at the screen. Returns true when something changed.
  bool look(int ms) {
    int r = cap.grab(ms); if (r <= 0) { if (!cap.dxgi && ms > 0) waitMs(std::min(ms, 12)); return false; }
    const double t = cap.cur.t; Sig s = Sig::of(cap.cur); RECT b{Sig::GW, Sig::GH, 0, 0}; std::vector<int> ch; int n = s.each(sig, [&](int i) { ch.push_back(i); moving.hit(i, t); LONG x = i % Sig::GW, y = i / Sig::GW; b.left = std::min(b.left, x); b.top = std::min(b.top, y); b.right = std::max(b.right, x + 1); b.bottom = std::max(b.bottom, y + 1); }); const bool all = n > (int)ch.size(); if (all) b = {0, 0, Sig::GW, Sig::GH}; moving.update(t);
    sig = std::move(s); { std::lock_guard<std::mutex> l(g_sigM); g_sigNow = sig; } if (n <= 1) return false; lastChange = t; lastCells = n;
    auto counts = [&](double acted) { int k = 0; for (int i : ch) if (!moving.at(i, t, acted) && ++k > 1) return true; return all; }; const bool calm = counts(t); if (calm) lastCalm = t; for (auto& w : waits) if (counts(w.acted)) w.last = t;
    if (watch && (calm ? t - toldCalm > 40 : t - toldT > 120)) { toldT = t; if (calm) toldCalm = t; RECT a = area(); int w = a.right - a.left, h = a.bottom - a.top; g_out.json(W().k("ev").v("change").k("calm").v(calm).k("cells").v(n).k("x").v((int)(b.left * w / Sig::GW)).k("y").v((int)(b.top * h / Sig::GH)).k("w").v((int)((b.right - b.left) * w / Sig::GW)).k("h").v((int)((b.bottom - b.top) * h / Sig::GH)).done()); }
    return true;
  }
  void checkWaits() {
    double t = nowMs(); if (!waits.empty()) moving.update(t); for (size_t i = 0; i < waits.size();) { auto& s = waits[i]; if (!s.seen) { int k = 0; const int n = sig.each(s.base, [&](int c) { if (!moving.at(c, t, s.acted)) k++; }); if (n == Sig::GW * Sig::GH || k >= s.need) s.seen = true; } double since = t - (s.seen ? s.last : std::max(s.last, s.t0)); bool quiet = since >= s.quiet && (s.seen || t - s.t0 >= s.after), late = t - s.t0 >= s.max;
      if (quiet || late) { W w; w.k("ok").v(true).k("changed").v(s.seen).k("settled").v(quiet).k("ms").v(t - s.t0); reply(s.id, w); waits.erase(waits.begin() + i); } else i++; }
  }
  // Every frame while something is being waited for, about 30 a second while a session is on, and next to nothing otherwise.
  void idle() { look(waits.empty() ? 0 : 8); checkWaits(); pace(); }
  void pace() { g_eye.idleMs = !waits.empty() ? 0 : watch ? (cap.dxgi ? 30 : std::max(30, (int)(cap.gdiMs * 3))) : cap.dxgi ? 400 : 2000; }
  // The colours of small areas, on a grid: what our own glass is lying on top of.
  void peek(Json& j) { look(0); int id = j["id"].i(), nx = std::max(1, std::min(64, j["nx"].i(12))), ny = std::max(1, std::min(32, j["ny"].i(4))); auto& a = j["at"]; int x0 = a.at(0).i(), y0 = a.at(1).i(), w = a.at(2).i(), h = a.at(3).i(); if (!cap.cur.w || w < 1 || h < 1) return fail(id, "nothing there"); static const char* H = "0123456789abcdef"; std::string o; o.reserve((size_t)nx * ny * 6);
    for (int gy = 0; gy < ny; gy++) for (int gx = 0; gx < nx; gx++) { int r = 0, g = 0, b = 0, n = 0; for (int k = 0; k < 9; k++) { int x = x0 + (int)((gx + (k % 3 + 0.5) / 3) * w / nx), y = y0 + (int)((gy + (k / 3 + 0.5) / 3) * h / ny); x = std::max(0, std::min(cap.cur.w - 1, x)); y = std::max(0, std::min(cap.cur.h - 1, y)); const uint8_t* p = &cap.cur.px[(size_t)y * cap.cur.stride + x * 4]; b += p[0]; g += p[1]; r += p[2]; n++; } for (int v : {r / n, g / n, b / n}) { o += H[v >> 4]; o += H[v & 15]; } }
    W wr; wr.k("ok").v(true).k("rgb").v(o); reply(id, wr); }

  void shot(Json& j) {
    double t0 = nowMs(); look(cap.cur.w ? 0 : 200); if (!cap.cur.w) for (int k = 0; k < 10 && !cap.cur.w; k++) look(50); if (!cap.cur.w) return fail(j["id"].i(), "could not read the screen: " + cap.why);
    double t1 = nowMs(); RECT c{0, 0, cap.cur.w, cap.cur.h}; if (j.has("crop")) { auto& k = j["crop"]; RECT q{k.at(0).i(), k.at(1).i(), k.at(0).i() + k.at(2).i(), k.at(1).i() + k.at(3).i()}, o; if (IntersectRect(&o, &q, &c)) c = o; }
    int cw = c.right - c.left, ch = c.bottom - c.top; double k = std::min(1.0, std::min(j["w"].num(1280) / cw, j["h"].num(800) / ch)); int dw = std::max(8, (int)std::lround(cw * k)), dh = std::max(8, (int)std::lround(ch * k)); if (j["up"].yes() && k >= 1) { double u = std::min(3.0, std::min(j["w"].num(1280) / cw, j["h"].num(800) / ch)); (void)u; }
    std::vector<uint8_t> px, img; int st = 0; shrink(cap.cur, c, dw, dh, px, st); double t2 = nowMs(); if (!wic || !jpeg(wic.p, px, dw, dh, st, (float)j["q"].num(0.72), img)) return fail(j["id"].i(), "could not encode the picture"); double t3 = nowMs();
    HWND f = frontWindow(); W wr; if (f) front(wr, f); g_out.image(wr.k("tops").v(noteTops(f)).k("id").v(j["id"].i()).k("ok").v(true).k("w").v(dw).k("h").v(dh).k("sx").v((int)c.left).k("sy").v((int)c.top).k("sw").v(cw).k("sh").v(ch).k("ox").v((int)area().left).k("oy").v((int)area().top).k("grab").v(t1 - t0).k("shrink").v(t2 - t1).k("enc").v(t3 - t2).k("age").v(t3 - cap.cur.t).k("dxgi").v(cap.dxgi).done(), img);
  }
  // Runs a rule by itself until it is done, cancelled, or the person takes over.
  void reflex(Json& j) {
    Rule q; auto& c = j["rgb"]; q.r = (uint8_t)c.at(0).i(); q.g = (uint8_t)c.at(1).i(); q.b = (uint8_t)c.at(2).i(); q.tol = std::max(2, std::min(90, j["tol"].i(28))); q.minPx = std::max(4, j["min"].i(40)); q.maxPx = j["maxPx"].i(1 << 30); q.maxHits = j["hits"].i(1 << 30); q.maxMs = std::min(600000.0, j["ms"].num(60000)); q.gapMs = j["gap"].num(0); q.act = j["act"].str().empty() ? "click" : j["act"].str(); q.nearest = j["nearest"].yes();
    RECT full{0, 0, cap.cur.w, cap.cur.h}; if (!cap.cur.w) { look(200); full = {0, 0, cap.cur.w, cap.cur.h}; } if (j.has("area")) { auto& a = j["area"]; RECT r{a.at(0).i(), a.at(1).i(), a.at(0).i() + a.at(2).i(), a.at(1).i() + a.at(3).i()}; if (!IntersectRect(&q.area, &r, &full)) q.area = full; } else q.area = full;
    double t0 = nowMs(), end = t0 + q.maxMs, tHit = 0, seenT = 0; int hits = 0; RECT a = area(); std::vector<Blob> bl; POINT prev{-9999, -9999}; double prevT = 0; std::vector<double> react; const char* why = "time"; bool first = true, raised = false; const int tops = j["tops"].i(0);
    while (nowMs() < end) {
      if (stopped()) { why = "stopped"; break; } Json q2; while (g_eye.steal([](Json& x) { auto& o = x["op"].str(); return o == "shot" || o == "peek" || o == "color"; }, q2)) run(q2);  // someone wants to see the screen meanwhile
      int r = cap.grab(first ? 0 : 8); if (r < 0) { why = "no picture"; break; } if (r == 0 && !first && nowMs() - tHit < 120) { if (!cap.dxgi) waitMs(1); continue; } first = false; if (!cap.cur.w) continue; seenT = cap.cur.t;
      if (cap.cur.w != full.right || cap.cur.h != full.bottom) { why = "the screen has another size now"; break; }  // the places that were given do not fit any more
      findBlobs(cap.cur, q, bl); if (bl.empty()) { if (r == 0) waitMs(2); continue; } Blob b = bl[0]; if (q.nearest && prev.x > -9999) for (auto& x : bl) { auto d = [&](Blob& z) { double dx = z.cx() - prev.x, dy = z.cy() - prev.y; return dx * dx + dy * dy; }; if (d(x) < d(b)) b = x; }
      int x = b.cx(), y = b.cy(); bool again = std::abs(x - prev.x) < 6 && std::abs(y - prev.y) < 6; if (again && nowMs() - prevT < 180) continue;  // same target: give the app time to react before trying again
      if (q.gapMs > 0 && nowMs() - tHit < q.gapMs) continue; int sx = a.left + x, sy = a.top + y; if (isOwn(WindowFromPoint({sx, sy}))) { prev = {x, y}; prevT = nowMs(); continue; }  // that would press our own buttons
      HWND meant; if (inTheWay(tops, {sx, sy}, meant)) { if (meant && !raised) { raised = true; if (toFront(meant)) { waitMs(30); continue; } } why = "another window came up in front of it"; break; }
      moveTo(sx, sy); if (q.act == "click") { sendMouse(MOUSEEVENTF_LEFTDOWN, 0, 0); waitMs(1); sendMouse(MOUSEEVENTF_LEFTUP, 0, 0); } else if (q.act == "right") { sendMouse(MOUSEEVENTF_RIGHTDOWN, 0, 0); sendMouse(MOUSEEVENTF_RIGHTUP, 0, 0); }
      double t = nowMs(); react.push_back(t - seenT); tHit = prevT = t; prev = {x, y}; hits++; g_out.json(W().k("ev").v("hit").k("x").v(x).k("y").v(y).k("n").v(hits).done()); if (hits >= q.maxHits) { why = "count"; break; }
    }
    std::sort(react.begin(), react.end()); W w; w.k("ok").v(true).k("hits").v(hits).k("why").v(why).k("ms").v(nowMs() - t0).k("react").v(react.empty() ? 0.0 : react[react.size() / 2]); reply(j["id"].i(), w);
  }
  void run(Json& j) {
    const std::string& op = j["op"].str(); int id = j["id"].i();
    if (op == "shot") shot(j);
    else if (op == "reflex") reflex(j);
    else if (op == "peek") peek(j);
    else if (op == "watch") { watch = j["on"].yes(); W w; w.k("ok").v(true); reply(id, w); }
    else if (op == "settle") { look(0); Sig base = sig; double acted = nowMs(); { std::lock_guard<std::mutex> l(g_sigM); if (g_beforeT && nowMs() - g_beforeT < 12000 && !g_sigBefore.v.empty()) { base = g_sigBefore; acted = g_beforeT; } } waits.push_back({id, nowMs(), j["quiet"].num(90), j["max"].num(3000), j["after"].num(250), false, std::max(1, j["cells"].i(2)), std::move(base), acted, lastCalm}); }
    else if (op == "screen") { mons = monitors(); int m = j["n"].i(0); if (m >= 0 && m < (int)mons.size()) { mon = m; cap.cur = Img(); cap.open(mons[m]); W w; w.k("ok").v(true); reply(id, w); } else fail(id, "no such screen"); }
    else if (op == "color") { look(0); int x = j["x"].i(), y = j["y"].i(); if (x < 0 || y < 0 || x >= cap.cur.w || y >= cap.cur.h) return fail(id, "outside the screen"); const uint8_t* p = &cap.cur.px[(size_t)y * cap.cur.stride + x * 4]; W w; w.k("ok").v(true).k("r").v((int)p[2]).k("g").v((int)p[1]).k("b").v((int)p[0]); reply(id, w); }
    checkWaits(); pace();
  }
};
static Eye g_eyes;

// --- names and places of things on screen
static Uia g_uia; static std::mutex g_uiaM;
static void uiRun(Json& j) {
  const std::string& op = j["op"].str(); int id = j["id"].i(); std::lock_guard<std::mutex> l(g_uiaM);
  if (op == "ui") {
    double t0 = nowMs(); HWND f = frontWindow(); const int tops = noteTops(f); auto& v = g_uia.scan(f, j["texts"].yes(), (size_t)std::max(10, std::min(800, j["max"].i(260)))); std::string a = "["; for (size_t i = 0; i < v.size(); i++) { if (i) a += ','; a += elemJson(v[i]); } a += "]";
    W w; w.k("ok").v(true).k("gen").v(g_uia.gen).k("tops").v(tops).k("ms").v(nowMs() - t0); if (f) front(w, f); w.k("els").raw(a); reply(id, w);
  } else if (op == "where") { RECT r; const double t0 = nowMs(); if (g_uia.where(j["gen"].i(0), j["i"].i(), r, j["hold"].i(0))) { W w; w.k("ok").v(true).k("x").v(r.left).k("y").v(r.top).k("w").v(r.right - r.left).k("h").v(r.bottom - r.top); if (j.has("win")) w.k("over").v(overIt((HWND)(intptr_t)(long long)j["win"].num(), POINT{(r.left + r.right) / 2, (r.top + r.bottom) / 2})); w.k("ms").v(nowMs() - t0); reply(id, w); } else fail(id, "it is no longer there"); }
  else if (op == "selection") { W w; w.k("ok").v(true).k("text").v(g_uia.selection(j["all"].yes())); reply(id, w); }
}

// Windows 11 slows down programs that have no window in front, on laptops above all. While a session is on, ours are asked to run at full speed.
static void fullSpeed(HANDLE p, bool on) {
  struct S { ULONG version, control, state; } s{1, on ? 5ul : 0ul, 0}; typedef BOOL(WINAPI * F)(HANDLE, int, void*, DWORD); static F f = (F)(void*)GetProcAddress(GetModuleHandleW(L"kernel32.dll"), "SetProcessInformation"); if (f && !f(p, 4, &s, sizeof s) && on) { s.control = 1; f(p, 4, &s, sizeof s); }  // 1: never save power on speed, 4: keep exact timers (Windows 11)
  SetPriorityClass(p, on ? ABOVE_NORMAL_PRIORITY_CLASS : NORMAL_PRIORITY_CLASS);
}
static Focus g_focus;

// --- hands
static void actRun(Json& j) {
  const std::string& op = j["op"].str(); int id = j["id"].i(); std::string err; double t0 = nowMs(); W w; w.k("ok").v(true); g_sign.clear();
  bool asks = op == "windows" || op == "typed" || op == "own" || op == "pointer" || op == "front" || op == "focus" || op == "boost" || op == "at" || op == "bar"; if (!asks && stopped()) return fail(id, "cancelled"); if (!asks) beforeAct(); if (op == "type" || op == "keys" || op == "click" || op == "scroll" || op == "drag") letGo(); if (op == "type" || op == "keys" || op == "hold" || op == "focus") keysToFront();
  double ms = j["ms"].num(0); int x = j["x"].i(), y = j["y"].i(); if ((op == "type" || op == "keys" || op == "hold") && elsewhere((HWND)(intptr_t)(long long)j["win"].num(0))) return fail(id, "another window came to the front before it could be typed");
  if (op == "move") { if (!glide(x, y, ms)) err = "cancelled"; }
  else if (op == "click") {
    const bool into = j["into"].yes(); Com<IUIAutomationElement> had; if (into && g_focus.a) g_focus.a->GetFocusedElement(had.out());  /* `into`: the click is meant for a text box, so say whether the keyboard has gone there */
    const int tops = j["tops"].i(0); const auto& bx = j["box"]; const bool whole = bx.a.size() == 4; RECT box{}; POINT p{x, y}; HWND over = nullptr;  /* `box`: all of the thing that is meant */ if (whole) { box = {bx.at(0).i(), bx.at(1).i(), bx.at(0).i() + bx.at(2).i(), bx.at(1).i() + bx.at(3).i()}; if (!openSpot(tops, box, p, over) && (err = clearWay(tops, p)).empty() && !openSpot(tops, box, p, over, true)) err = hiddenBy(over); }  /* nothing of it can be seen: the pointer does not even go there, it would only bring up the labels of the taskbar */
    POINT was; GetCursorPos(&was); if (!err.empty()) {} else if (!glide(p.x, p.y, ms)) err = "cancelled"; else err = clearWay(tops, p); if (err.empty() && whole) { const POINT q = p; if (!openSpot(tops, box, p, over, true)) err = hiddenBy(over); else if (p.x != q.x || p.y != q.y) moveTo(p.x, p.y); }
    if (err.empty()) { landedBefore(p); HWND hit = WindowFromPoint(p); if (hit) w.k("win").v((long long)(intptr_t)GetAncestor(hit, GA_ROOT)); Btn b = button(j["button"].str()); int n = std::max(1, std::min(3, j["count"].i(1))); { Held h(j["mods"].str()); if (!h.ok) err = "unknown key: " + h.bad; else for (int k = 0; k < n; k++) { if (k) waitMs(24); sendMouse(b.down, 0, 0); waitMs(j["hold"].num(6)); sendMouse(b.up, 0, 0); } if (!h.k.empty()) waitMs(12); } if (err.empty() && into) { int in = g_focus.entered(had.p, p, 350); if (in >= 0) w.k("in").v(in == 1); } if (err.empty() && j["back"].yes()) { waitMs(16); moveTo(was.x, was.y); } }
  } else if (op == "down" || op == "up") { if (j.has("x") && !glide(x, y, ms)) err = "cancelled"; else { POINT p; GetCursorPos(&p); if (op == "down") landedBefore(p); Btn b = button(j["button"].str()); sendMouse(op == "down" ? b.down : b.up, 0, 0); } }
  else if (op == "drag") {
    auto& p = j["path"].a; if (p.size() < 2) err = "a drag needs at least two points"; else if (!glide(p[0].at(0).i(), p[0].at(1).i(), std::min(ms, 80.0))) err = "cancelled"; else if (err = clearWay(j["tops"].i(0), {p[0].at(0).i(), p[0].at(1).i()}); err.empty()) { landedBefore({p[0].at(0).i(), p[0].at(1).i()}); Btn b = button(j["button"].str()); Held h(j["mods"].str()); sendMouse(b.down, 0, 0); waitMs(24); double tot = 0; std::vector<double> d{0}; for (size_t i = 1; i < p.size(); i++) { tot += std::hypot(p[i].at(0).num() - p[i - 1].at(0).num(), p[i].at(1).num() - p[i - 1].at(1).num()); d.push_back(tot); }
      double dur = std::max(40.0, ms), s0 = nowMs(); size_t i = 1; while (true) { if (stopped()) { err = "cancelled"; break; } double t = std::min(1.0, (nowMs() - s0) / dur), at = t * tot; while (i + 1 < p.size() && d[i] < at) i++; double seg = std::max(1e-6, d[i] - d[i - 1]), f = std::max(0.0, std::min(1.0, (at - d[i - 1]) / seg)); moveTo((int)std::lround(p[i - 1].at(0).num() + (p[i].at(0).num() - p[i - 1].at(0).num()) * f), (int)std::lround(p[i - 1].at(1).num() + (p[i].at(1).num() - p[i - 1].at(1).num()) * f)); if (t >= 1) break; waitMs(4); } waitMs(24); sendMouse(b.up, 0, 0); }
  } else if (op == "scroll") { if (j.has("x")) moveTo(x, y); int dy = (int)std::lround(j["dy"].num() * WHEEL_DELTA), dx = (int)std::lround(j["dx"].num() * WHEEL_DELTA); int steps = std::max(1, std::max(abs(dy), abs(dx)) / WHEEL_DELTA); for (int k = 0; k < steps && !stopped(); k++) { if (dy) sendMouse(MOUSEEVENTF_WHEEL, 0, 0, (DWORD)(-dy / steps)); if (dx) sendMouse(MOUSEEVENTF_HWHEEL, 0, 0, (DWORD)(dx / steps)); if (k + 1 < steps) waitMs(j["gap"].num(6)); } }
  else if (op == "type") { if (j.has("ready")) { const auto r = g_focus.ready(j["ready"].num(0)); if (r.ms > 100) w.k("waited").v((int)r.ms); if (r.helped) w.k("helped").v(true); if (r.gone) return fail(id, "another window came up before that program was ready, so nothing was typed"); if (elsewhere((HWND)(intptr_t)(long long)j["win"].num(0))) return fail(id, "another window came to the front before it could be typed"); } if (j["fresh"].yes()) newPage(); if (g_focus.password()) err = "password"; else { Box b = boxNow(); std::string way = j["how"].str(); w.k("box").v(u8(b.kind.c_str(), (int)b.kind.size())).k("top").v(u8(b.top.c_str(), (int)b.top.size())).k("fast").v(takesBursts(b)); err = way.empty() ? typeText(j["text"].str(), j["cps"].num(0), b) : typeAs(j["text"].str(), How{way, j["gap"].num(0), j["rounds"].i(0)}, b); HWND f = GetForegroundWindow(); if (f && !isOwn(f)) w.k("win").v((long long)(intptr_t)GetAncestor(f, GA_ROOT)); } }
  else if (op == "typed") { std::string s; if (g_focus.before(std::max(1, std::min(4000, j["n"].i(100))), s)) w.k("text").v(s); else err = "it cannot be read"; }
  else if (op == "keys" && j["inText"].yes() && !g_focus.inText()) err = "the keyboard is not in a text box";
  else if (op == "keys") err = pressKeys(j["combo"].str(), j["repeat"].i(1));
  else if (op == "hold") { Held h(j["combo"].str()); if (!h.ok) err = "unknown key: " + h.bad; else if (!waitOrCancel(std::min(30000.0, ms))) err = "cancelled"; }
  else if (op == "launch") { Follow f; f.before(); err = launchApp(j["app"].str()); if (err.empty()) f.after(); }
  else if (op == "files") { Follow f; f.before(); err = searchFiles(j["text"].str()); if (err.empty()) f.after(); }
  else if (op == "open") { Follow f; f.before(); err = openTarget(j["target"].str()); if (err.empty()) f.after(); }
  else if (op == "win") { HWND h = j.has("hwnd") ? (HWND)(intptr_t)(long long)j["hwnd"].num() : frontWindow(); RECT wa{}; MONITORINFO mi; mi.cbSize = sizeof mi; if (GetMonitorInfoW(MonitorFromWindow(h, MONITOR_DEFAULTTOPRIMARY), &mi)) wa = mi.rcWork; err = h ? windowDo(h, j["what"].str(), wa) : "no window is open"; }
  else if (op == "windows") { HWND fr = frontWindow(); std::string a = "["; bool f = true; for (auto& p : listWindows()) { if (!f) a += ','; f = false; W q; q.k("hwnd").v((long long)(intptr_t)p.h).k("title").v(p.title).k("exe").v(p.exe).k("min").v(p.min).k("max").v(p.max).k("front").v(p.h == fr).k("x").v(p.r.left).k("y").v(p.r.top).k("w").v(p.r.right - p.r.left).k("h").v(p.r.bottom - p.r.top); a += q.done(); } w.k("wins").raw(a + "]"); }
  else if (op == "volume") { double s = j["to"].num(-1), now = 0; bool m = j["mute"].yes(), mt = false; if (j.has("by")) { volume(nullptr, nullptr, now, mt); s = now + j["by"].num(); } if (!volume(j.has("to") || j.has("by") ? &s : nullptr, j.has("mute") ? &m : nullptr, now, mt)) err = "no sound device"; else w.k("now").v(now).k("muted").v(mt); }
  else if (op == "clip") { if (OpenClipboard(nullptr)) { EmptyClipboard(); std::wstring t = u16(j["text"].str()); HGLOBAL g = GlobalAlloc(GMEM_MOVEABLE, (t.size() + 1) * 2); if (g) { memcpy(GlobalLock(g), t.c_str(), (t.size() + 1) * 2); GlobalUnlock(g); if (!SetClipboardData(CF_UNICODETEXT, g)) GlobalFree(g); } CloseClipboard(); } else err = "the clipboard is busy"; }
  else if (op == "front") { HWND f = frontWindow(); if (f) front(w, f); else err = "no window is open"; }
  else if (op == "focus") { HWND f = frontWindow(); if (!f) err = "no window is open"; else { front(w, f); HWND k = GetForegroundWindow(); Elem e; bool text = false, page = false; if (k && !isOwn(k) && g_focus.lit(e, text, page)) { W l; l.k("r").v(e.role).k("n").v(e.name).k("text").v(text); if (page) l.k("page").v(true); if (!e.extra.empty()) l.k("e").v(e.extra); w.k("lit").raw(l.done()); } const std::string m = k ? Focus::mainButton(GetAncestor(k, GA_ROOT)) : ""; if (!m.empty()) w.k("main").v(m); } }  // right before something is typed or pressed for the person: what is going to get it?
  else if (op == "at") { Elem e; if (g_focus.at({x, y}, e)) { w.k("r").v(e.role).k("n").v(e.name).k("x").v(e.r.left).k("y").v(e.r.top).k("w").v(e.r.right - e.r.left).k("h").v(e.r.bottom - e.r.top); if (!e.extra.empty()) w.k("e").v(e.extra); } else err = "nothing there"; }
  else if (op == "boost") { for (auto& x : j["pids"].a) { HANDLE p = OpenProcess(PROCESS_SET_INFORMATION | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, (DWORD)x.i()); if (p) { fullSpeed(p, j["on"].yes()); CloseHandle(p); } } }
  else if (op == "pointer") { POINT p; GetCursorPos(&p); w.k("x").v(p.x).k("y").v(p.y); }
  else if (op == "bar") { HWND h = (HWND)(intptr_t)(long long)j["hwnd"].num(); if (j["take"].yes() && isOwn(h) && !takeKeyboard(h)) w.k("gone").v(true); if (j["give"].yes()) giveKeyboard(h); w.k("front").v(GetForegroundWindow() == h); }  // does our own typing bar really have the keyboard? Windows does not always hand it over to a program that asks for it
  else if (op == "own") { int i = 0; for (auto& s : g_ownWindows) s = nullptr; for (auto& h : j["hwnds"].a) if (i < 16) g_ownWindows[i++] = (HWND)(intptr_t)(long long)h.num(); i = 0; for (auto& s : g_high) s = nullptr; for (auto& h : j["high"].a) if (i < 4) g_high[i++] = (HWND)(intptr_t)(long long)h.num(); if (i) w.k("lifted").v(keepOnTop()); if (j["layer"].num() > 0) neverNext((HWND)(intptr_t)(long long)j["layer"].num()); std::vector<RECT> v; for (auto& b : j["boxes"].a) v.push_back({b.at(0).i(), b.at(1).i(), b.at(0).i() + b.at(2).i(), b.at(1).i() + b.at(3).i()}); std::lock_guard<std::mutex> l(g_boxM); g_boxes = v; }
  else err = "unknown action: " + op;
  if (!err.empty()) return fail(id, err); if (!g_sign.empty()) w.k("letters").v(g_sign); w.k("ms").v(nowMs() - t0); reply(id, w);
}

// Reading the installed apps takes a while on a slow PC, so it has a thread of its own and nothing waits for it.
static void appsRun(int id) { std::thread([id] { CoInitializeEx(nullptr, COINIT_MULTITHREADED); std::string a = "["; bool f = true; for (auto& p : listApps()) { if (!f) a += ','; f = false; a += W().k("n").v(p.name).k("a").v(p.id).done(); } W w; w.k("ok").v(true).k("apps").raw(a + "]"); reply(id, w); CoUninitialize(); }).detach(); }

static bool readAll(void* p, DWORD n) { HANDLE h = GetStdHandle(STD_INPUT_HANDLE); DWORD off = 0; while (off < n) { DWORD r = 0; if (!ReadFile(h, (char*)p + off, n - off, &r, nullptr) || !r) return false; off += r; } return true; }

int main() {
  if (olderAsked()) return 0; { int code = 0; if (micAsked(code)) ExitProcess(code); }
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2); _setmode(_fileno(stdin), _O_BINARY); _setmode(_fileno(stdout), _O_BINARY); timeBeginPeriod(1); fullSpeed(GetCurrentProcess(), true); CoInitializeEx(nullptr, COINIT_MULTITHREADED); g_out.start();
  g_act.start(actRun, [] { g_focus.init(); g_reads = [](int n, std::string& s) { return g_focus.before(n, s); }; }, [] { g_focus.a.reset(); }); g_eye.idle = [] { g_eyes.idle(); }; g_eye.idleMs = 400; g_eye.start([](Json& j) { g_eyes.run(j); }, [] { g_eyes.init(); }, nullptr); g_ui.start(uiRun, [] { std::lock_guard<std::mutex> l(g_uiaM); if (!g_uia.init()) g_out.json(W().k("ev").v("warn").k("what").v("screen reading by name is not available").done()); }, [] { g_uia.drop(); }); g_hooks.start();
  { std::string a = "["; bool f = true; for (auto& m : monitors()) { UINT dx = 96, dy = 96; typedef HRESULT(WINAPI * GD)(HMONITOR, int, UINT*, UINT*); static GD gd = (GD)(void*)GetProcAddress(LoadLibraryW(L"shcore.dll"), "GetDpiForMonitor"); if (gd) gd(m.h, 0, &dx, &dy); if (!f) a += ','; f = false; a += W().k("x").v(m.r.left).k("y").v(m.r.top).k("w").v(m.r.right - m.r.left).k("h").v(m.r.bottom - m.r.top).k("scale").v(dx / 96.0).k("primary").v(m.primary).done(); } g_out.json(W().k("ev").v("hello").k("v").v(1).k("admin").v(isElevated(GetCurrentProcessId())).k("screens").raw(a + "]").done()); }
  // Is the screen on? While it is off nobody talks to us, and an open microphone would keep the computer from going to sleep. (GUID_SESSION_DISPLAY_STATUS: the screen of the person who is signed in, also when they work on this computer from another one.)
  { typedef ULONG(CALLBACK * CB)(PVOID, ULONG, PVOID); struct Ask { CB f; PVOID c; }; static Ask ask = {[](PVOID, ULONG type, PVOID p) -> ULONG { if (type == PBT_POWERSETTINGCHANGE && p) { auto* s = (POWERBROADCAST_SETTING*)p; if (s->DataLength >= 4) { DWORD on = 1; memcpy(&on, s->Data, 4); g_out.json(W().k("ev").v("display").k("on").v(on != 0).done()); } } return 0; }, nullptr}; static const GUID DISPLAY = {0x2b84c20e, 0xad23, 0x4ddf, {0x93, 0xdb, 0x05, 0xff, 0xbd, 0x7e, 0xfc, 0xa5}};
    typedef DWORD(WINAPI * REG)(const GUID*, DWORD, HANDLE, PVOID*); if (auto reg = (REG)(void*)GetProcAddress(LoadLibraryW(L"powrprof.dll"), "PowerSettingRegisterNotification")) { static PVOID h = nullptr; reg(&DISPLAY, 2 /* DEVICE_NOTIFY_CALLBACK */, &ask, &h); } }
  while (true) {
    uint32_t n = 0; if (!readAll(&n, 4) || n == 0 || n > (8u << 20)) break; std::string s(n, 0); if (!readAll(&s[0], n)) break; JsonParser jp(s.data(), s.size()); Json j = jp.value(); if (!jp.ok || j.t != Json::Obj) { g_out.json(W().k("ev").v("warn").k("what").v("bad message").done()); continue; }
    const std::string& op = j["op"].str(); int id = j["id"].i();
    if (op == "cancel") { stopAll(); g_agentBusy = false; g_act.clear(); W w; w.k("ok").v(true); reply(id, w); }                 // handled here so it overtakes everything
    else if (op == "busy") { bool on = j["on"].yes(); if (on) { g_cancel = false; } g_agentBusy = on; W w; w.k("ok").v(true); reply(id, w); }
    else if (op == "arm") { g_confirmArmed = j["on"].yes(); W w; w.k("ok").v(true); reply(id, w); }
    else if (op == "ping") { W w; w.k("ok").v(true).k("t").v(nowMs()).k("user").v(nowMs() - g_lastUser); reply(id, w); }
    else if (op == "hotkey") { UINT mods = 0; Key x{}; std::string k = j["keys"].str(), m; for (size_t at; (at = k.find('+')) != std::string::npos && at + 1 < k.size(); k.erase(0, at + 1)) { m = k.substr(0, at); std::transform(m.begin(), m.end(), m.begin(), ::tolower); mods |= m == "control" ? MOD_CONTROL : m == "shift" ? MOD_SHIFT : m == "alt" ? MOD_ALT : m == "super" ? MOD_WIN : 0x8000; } if (!mods || (mods & 0x8000) || !keyOf(k, x)) fail(id, "no such shortcut"); else { g_hooks.app = (DWORD)j["app"].i(0); if (!g_hooks.askHot(mods, x.vk, id)) fail(id, "nobody listens"); } }  // the answer comes from there
    else if (op == "apps") appsRun(id);
    else if (op == "quit") break;
    else if (op == "shot" || op == "reflex" || op == "watch" || op == "settle" || op == "screen" || op == "color" || op == "peek") g_eye.push(std::move(j));
    else if (op == "ui" || op == "where" || op == "selection") g_ui.push(std::move(j));
    else g_act.push(std::move(j));
  }
  std::thread([] { Sleep(1500); TerminateProcess(GetCurrentProcess(), 0); }).detach();  // a frozen program must not keep us alive after the app is gone
  stopAll(); g_hooks.stop(); g_act.end(); g_eye.end(); g_ui.end(); timeEndPeriod(1); ExitProcess(0);
}
