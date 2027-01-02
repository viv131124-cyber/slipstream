// Slipstream helper: the hands and eyes of the app on the Mac. Talks to the app over stdin/stdout, and exits when the app does. The same questions and answers as native/win/main.cpp.
#include "common.hpp"
#include "capture.hpp"
#include "input.hpp"
#include "apps.hpp"
#include "names.hpp"
#include "watch.hpp"
#include "../share/reflex.hpp"

static Lane g_act, g_eye, g_ui; static Watch g_watch;
static bool mayUse() { return AXIsProcessTrusted(); }
#define NO_HANDS "macOS does not let Slipstream use the mouse and the keyboard yet"

// What the screen looked like just before the last action, so that "did it react?" also counts a reaction that came before anyone asked.
static std::mutex g_sigM; static Sig g_sigNow, g_sigBefore; static double g_beforeT = 0;
// A browser can still say for a tenth of a second after a click that the keyboard is in the box it has just left. So for a moment after a click of ours a "yes" is asked for again, unless the click itself went into a text box for certain.
static double g_pressT = -1e9;
static bool stillInText() { for (;;) { if (!Focus::inText()) return false; const double left = g_pressT + 250 - nowMs(); if (left <= 0 || stopped()) return true; waitMs(std::min(left, 25.0)); } }
// "Select all", "delete": the second key is for everything. On a busy Mac that may not be selected yet, or the spelling checker has put the cursor back where it was. So it is looked at first, and done here when it is not so.
static void allOfIt() { if (!g_all || g_all != g_sent || g_allT <= g_lastHit) return; El f = Focus::now(); if (!f || !Focus::inPages(bundleOf(pidOf(f.p))) || axStr(f.p, kAXRoleAttribute) != "AXTextArea") return; Focus::through(); CFRange a; Focus::everything(f.p, a); }
static void beforeAct() { std::lock_guard<std::mutex> l(g_sigM); g_sigBefore = g_sigNow; g_beforeT = nowMs(); }

// Which window is in front: known at once, long before the list of what is in it.
// While Spotlight is open it has the keyboard, although another program is still the one in front.
static void front(W& w, const Win& d) { const El f = Focus::now(); const bool spot = f && bundleOf(pidOf(f.p)) == "com.apple.Spotlight"; w.k("title").v(spot ? "Spotlight" : d.title).k("exe").v(spot ? "Spotlight" : d.exe).k("cls").v(bundleOf(d.pid)).k("hwnd").v((long long)d.id).k("wx").v(d.r.left).k("wy").v(d.r.top).k("ww").v(d.r.right - d.r.left).k("wh").v(d.r.bottom - d.r.top).k("admin").v(false).k("lazy").v(webInside(d.pid)); }

// --- eyes: capture, "has the screen settled", reflexes
struct Eye {
  Capture cap; std::vector<Monitor> mons; int mon = 0; bool watch = false; Sig sig; double lastChange = 0; int lastCells = 0; double toldT = 0, askedT = -1e9; id busyNow = nil;
  struct Settle { int id; double t0, quiet, max, after; bool seen; int need; Sig base; double acted, last; }; std::vector<Settle> waits; Moving moving; double lastCalm = 0, toldCalm = 0;

  void init() { mons = monitors(); if (!mons.empty()) cap.mon = mons[0]; }
  RECT area() const { return mon < (int)mons.size() ? mons[mon].r : RECT{0, 0, 0, 0}; }

  // One look at the screen. Returns true when something changed.
  bool look(int ms) {
    int r = cap.grab(ms); if (r <= 0) { if (r < 0 && ms > 0) waitMs(std::min(ms, 12)); return false; }
    const double t = cap.cur.t; Sig s = Sig::of(cap.cur); RECT b{Sig::GW, Sig::GH, 0, 0}; std::vector<int> ch; int n = s.each(sig, [&](int i) { ch.push_back(i); moving.hit(i, t); LONG x = i % Sig::GW, y = i / Sig::GW; b.left = std::min(b.left, x); b.top = std::min(b.top, y); b.right = std::max(b.right, x + 1); b.bottom = std::max(b.bottom, y + 1); }); const bool all = n > (int)ch.size(); if (all) b = {0, 0, Sig::GW, Sig::GH}; moving.update(t);
    sig = std::move(s); { std::lock_guard<std::mutex> l(g_sigM); g_sigNow = sig; } if (n <= 1) return false; lastChange = t; lastCells = n;
    auto counts = [&](double acted) { int k = 0; for (int i : ch) if (!moving.at(i, t, acted) && ++k > 1) return true; return all; }; const bool calm = counts(t); if (calm) lastCalm = t; for (auto& w : waits) if (counts(w.acted)) w.last = t;
    if (watch && (calm ? t - toldCalm > 40 : t - toldT > 120)) { toldT = t; if (calm) toldCalm = t; RECT a = area(); int w = a.right - a.left, h = a.bottom - a.top; g_out.json(W().k("ev").v("change").k("calm").v(calm).k("cells").v(n).k("x").v((int)(b.left * w / Sig::GW)).k("y").v((int)(b.top * h / Sig::GH)).k("w").v((int)((b.right - b.left) * w / Sig::GW)).k("h").v((int)((b.bottom - b.top) * h / Sig::GH)).done()); }
    return true;
  }
  void checkWaits() {
    double t = nowMs(); if (!waits.empty()) moving.update(t); for (size_t i = 0; i < waits.size();) { auto& s = waits[i]; if (!s.seen) { int k = 0; const int n = sig.each(s.base, [&](int c) { if (!moving.at(c, t, s.acted)) k++; }); if (n == Sig::GW * Sig::GH || k >= s.need) s.seen = true; } const double last = s.seen ? s.last : std::max(s.last, s.t0), since = t - last; const bool whole = cap.wholeT > last; if (!whole && since > 30 && cap.drawT < last + 30) cap.draw(); /* is nothing missing in the picture? */ bool quiet = since >= s.quiet + (whole || !cap.on ? 0 : 60) && (s.seen || t - s.t0 >= s.after), late = t - s.t0 >= s.max;
      if (quiet || late) { W w; w.k("ok").v(true).k("changed").v(s.seen).k("settled").v(quiet).k("ms").v(t - s.t0); reply(s.id, w); waits.erase(waits.begin() + i); } else i++; }
  }
  // Every new picture while something is being waited for, about 30 a second while a session is on. Otherwise nobody looks at the screen at all: a few seconds after the last question the stream ends.
  void idle() { if (watch || !waits.empty() || nowMs() - askedT < 5000) { if (cap.on || watch || !waits.empty()) look(waits.empty() ? 0 : 8); } else if (cap.on) { cap.close(); cap.cur = Img(); sig = Sig(); } checkWaits(); pace(); }
  void pace() { g_eye.idleMs = !waits.empty() ? 0 : watch ? 30 : cap.on ? 400 : -1; }
  bool see(int ms) {
    askedT = nowMs(); if (!cap.on) cap.start(); look(cap.cur.w ? 0 : ms); for (int k = 0; k < 12 && !cap.cur.w; k++) look(50); if (!cap.cur.w) return false;
    if (cap.on && nowMs() - cap.wholeT > 120) { const double had = cap.wholeT, end = nowMs() + 70; cap.draw(); while (cap.wholeT == had && nowMs() < end) look(8); } return true;  // one in which nothing is missing
  }
  // The colours of small areas, on a grid.
  void peek(Json& j) { int id = j["id"].i(), nx = std::max(1, std::min(64, j["nx"].i(12))), ny = std::max(1, std::min(32, j["ny"].i(4))); auto& a = j["at"]; int x0 = a.at(0).i(), y0 = a.at(1).i(), w = a.at(2).i(), h = a.at(3).i(); if (!see(200) || w < 1 || h < 1) return fail(id, "nothing there"); static const char* H = "0123456789abcdef"; std::string o; o.reserve((size_t)nx * ny * 6);
    for (int gy = 0; gy < ny; gy++) for (int gx = 0; gx < nx; gx++) { int r = 0, g = 0, b = 0, n = 0; for (int k = 0; k < 9; k++) { int x = x0 + (int)((gx + (k % 3 + 0.5) / 3) * w / nx), y = y0 + (int)((gy + (k / 3 + 0.5) / 3) * h / ny); x = std::max(0, std::min(cap.cur.w - 1, x)); y = std::max(0, std::min(cap.cur.h - 1, y)); const uint8_t* p = &cap.cur.px[(size_t)y * cap.cur.stride + x * 4]; b += p[0]; g += p[1]; r += p[2]; n++; } for (int v : {r / n, g / n, b / n}) { o += H[v >> 4]; o += H[v & 15]; } }
    W wr; wr.k("ok").v(true).k("rgb").v(o); reply(id, wr); }

  void shot(Json& j) {
    double t0 = nowMs(); if (!see(200)) return fail(j["id"].i(), "could not read the screen: " + (cap.why.empty() ? "no picture came" : cap.why));
    double t1 = nowMs(); RECT c{0, 0, cap.cur.w, cap.cur.h}; const bool part = j.has("crop"); if (part) { auto& k = j["crop"]; RECT q{k.at(0).i(), k.at(1).i(), k.at(0).i() + k.at(2).i(), k.at(1).i() + k.at(3).i()}, o; if (IntersectRect(&o, &q, &c)) c = o; }
    Img big; const bool sharp = part && cap.mon.px > 1.01 && cap.sharp(c, big); const Img& from = sharp ? big : cap.cur; const RECT f0 = sharp ? RECT{0, 0, big.w, big.h} : c; const int fw = f0.right - f0.left, fh = f0.bottom - f0.top, cw = c.right - c.left, ch = c.bottom - c.top; double k = std::min(1.0, std::min(j["w"].num(1280) / fw, j["h"].num(800) / fh)); int dw = std::max(8, (int)std::lround(fw * k)), dh = std::max(8, (int)std::lround(fh * k));
    std::vector<uint8_t> px, img; int st = 0; shrink(from, f0, dw, dh, px, st); double t2 = nowMs(); if (!jpeg(px, dw, dh, st, j["q"].num(0.72), img)) return fail(j["id"].i(), "could not encode the picture"); double t3 = nowMs();
    const Win f = frontWindow(); W wr; if (f.id) front(wr, f); g_out.image(wr.k("tops").v(noteTops(f)).k("id").v(j["id"].i()).k("ok").v(true).k("w").v(dw).k("h").v(dh).k("sx").v((int)c.left).k("sy").v((int)c.top).k("sw").v(cw).k("sh").v(ch).k("ox").v((int)area().left).k("oy").v((int)area().top).k("grab").v(t1 - t0).k("shrink").v(t2 - t1).k("enc").v(t3 - t2).k("age").v(t3 - cap.cur.t).k("dxgi").v(true).done(), img);
  }
  // Runs a rule by itself until it is done, cancelled, or the person takes over.
  void reflex(Json& j) {
    if (!mayUse()) return fail(j["id"].i(), NO_HANDS); Rule q; auto& c = j["rgb"]; q.r = (uint8_t)c.at(0).i(); q.g = (uint8_t)c.at(1).i(); q.b = (uint8_t)c.at(2).i(); q.tol = std::max(2, std::min(90, j["tol"].i(28))); q.minPx = std::max(4, j["min"].i(40)); q.maxPx = j["maxPx"].i(1 << 30); q.maxHits = j["hits"].i(1 << 30); q.maxMs = std::min(600000.0, j["ms"].num(60000)); q.gapMs = j["gap"].num(0); q.act = j["act"].str().empty() ? "click" : j["act"].str(); q.nearest = j["nearest"].yes();
    if (!see(200)) return fail(j["id"].i(), "could not read the screen: " + cap.why); RECT full{0, 0, cap.cur.w, cap.cur.h}; if (j.has("area")) { auto& a = j["area"]; RECT r{a.at(0).i(), a.at(1).i(), a.at(0).i() + a.at(2).i(), a.at(1).i() + a.at(3).i()}; if (!IntersectRect(&q.area, &r, &full)) q.area = full; } else q.area = full;
    double t0 = nowMs(), end = t0 + q.maxMs, tHit = 0, seenT = 0; int hits = 0; RECT a = area(); std::vector<Blob> bl; POINT prev{-9999, -9999}; double prevT = 0; std::vector<double> react; const char* why = "time"; bool first = true, raised = false; const int tops = j["tops"].i(0);
    while (nowMs() < end) @autoreleasepool {
      if (stopped()) { why = "stopped"; break; } Json q2; while (g_eye.steal([](Json& x) { auto& o = x["op"].str(); return o == "shot" || o == "peek" || o == "color"; }, q2)) run(q2);  // someone wants to see the screen meanwhile
      int r = cap.grab(first ? 0 : 8); if (r < 0) { why = "no picture"; break; } if (r == 0 && !first && nowMs() - tHit < 120) continue; first = false; if (!cap.cur.w) continue; seenT = cap.cur.t;
      if (cap.cur.w != full.right || cap.cur.h != full.bottom) { why = "the screen has another size now"; break; }  // the places that were given do not fit any more
      findBlobs(cap.cur, q, bl); if (bl.empty()) { if (nowMs() - std::max(cap.drawT, cap.wholeT) > 250) cap.draw(); if (r == 0) waitMs(2); continue; } Blob b = bl[0]; if (q.nearest && prev.x > -9999) for (auto& x : bl) { auto d = [&](Blob& z) { double dx = z.cx() - prev.x, dy = z.cy() - prev.y; return dx * dx + dy * dy; }; if (d(x) < d(b)) b = x; }
      int x = b.cx(), y = b.cy(); bool again = std::abs(x - prev.x) < 6 && std::abs(y - prev.y) < 6; if (again && nowMs() - prevT < 180) { if (nowMs() - prevT > 100 && cap.drawT < prevT) cap.draw(); continue; }  // same target: give the app time to react before trying again, and look whether it is really still there
      if (q.gapMs > 0 && nowMs() - tHit < q.gapMs) continue; const POINT at{a.left + x, a.top + y}; if (overUs(at)) { prev = {x, y}; prevT = nowMs(); continue; }  // that would press our own buttons
      Win over; uint32_t meant; pid_t whose; if (inTheWay(tops, at, over, meant, whose)) { if (meant && !raised) { raised = true; if (toFront(meant, whose)) { waitMs(30); continue; } } why = "another window came up in front of it"; break; }
      moveTo(at.x, at.y); if (q.act == "click" || q.act == "right") { const Btn u = button(q.act == "right" ? "right" : "left"); press(u, at, true); waitMs(1); press(u, at, false); }
      double t = nowMs(); react.push_back(t - seenT); tHit = prevT = t; prev = {x, y}; hits++; g_out.json(W().k("ev").v("hit").k("x").v(x).k("y").v(y).k("n").v(hits).done()); if (hits >= q.maxHits) { why = "count"; break; }
    }
    std::sort(react.begin(), react.end()); W w; w.k("ok").v(true).k("hits").v(hits).k("why").v(why).k("ms").v(nowMs() - t0).k("react").v(react.empty() ? 0.0 : react[react.size() / 2]); reply(j["id"].i(), w);
  }
  void run(Json& j) {
    const std::string& op = j["op"].str(); int id = j["id"].i(); askedT = nowMs();
    if (op == "shot") shot(j);
    else if (op == "reflex") reflex(j);
    else if (op == "peek") peek(j);
    else if (op == "watch") { watch = j["on"].yes(); if (watch) { cap.start(); if (!busyNow) busyNow = [NSProcessInfo.processInfo beginActivityWithOptions:NSActivityUserInitiatedAllowingIdleSystemSleep | NSActivityLatencyCritical reason:@"Slipstream is listening"]; } else if (busyNow) { [NSProcessInfo.processInfo endActivity:busyNow]; busyNow = nil; } W w; w.k("ok").v(true).k("on").v(cap.on).k("ms").v(cap.startMs); reply(id, w); }
    else if (op == "settle") { see(100); Sig base = sig; double acted = nowMs(); { std::lock_guard<std::mutex> l(g_sigM); if (g_beforeT && nowMs() - g_beforeT < 12000 && !g_sigBefore.v.empty()) { base = g_sigBefore; acted = g_beforeT; } } waits.push_back({id, nowMs(), j["quiet"].num(90), j["max"].num(3000), j["after"].num(250), false, std::max(1, j["cells"].i(2)), std::move(base), acted, lastCalm}); }
    else if (op == "screen") { mons = monitors(); int m = j["n"].i(0); if (m >= 0 && m < (int)mons.size()) { mon = m; cap.close(); cap.cur = Img(); sig = Sig(); cap.mon = mons[m]; if (watch) cap.start(); W w; w.k("ok").v(true); reply(id, w); } else fail(id, "no such screen"); }
    else if (op == "first") { cap.first(); W w; w.k("ok").v(true); reply(id, w); }
    else if (op == "color") { see(200); int x = j["x"].i(), y = j["y"].i(); if (x < 0 || y < 0 || x >= cap.cur.w || y >= cap.cur.h) return fail(id, "outside the screen"); const uint8_t* p = &cap.cur.px[(size_t)y * cap.cur.stride + x * 4]; W w; w.k("ok").v(true).k("r").v((int)p[2]).k("g").v((int)p[1]).k("b").v((int)p[0]); reply(id, w); }
    checkWaits(); pace();
  }
};
static Eye g_eyes;

// --- names and places of things on screen
static Names g_names; static std::map<pid_t, int> g_empty;  // how often a program made of web pages has shown nothing of its page
static void uiRun(Json& j) {
  const std::string& op = j["op"].str(); int id = j["id"].i();
  if (op == "ui") {
    double t0 = nowMs(); const Win f = frontWindow(); const int tops = noteTops(f); const bool web = webInside(f.pid); if (web && !g_empty.count(f.pid)) { g_empty[f.pid] = 0; wake(f.pid, false); } auto& v = g_names.scan(f, j["texts"].yes(), (size_t)std::max(10, std::min(800, j["max"].i(260)))); if (web) { int& n = g_empty[f.pid]; if (g_names.filled) n = 0; else if (++n == 4 || n % 40 == 0) wake(f.pid, true); }
    std::string a = "["; for (size_t i = 0; i < v.size(); i++) { if (i) a += ','; a += elemJson(v[i]); } a += "]"; W w; w.k("ok").v(true).k("gen").v(g_names.gen).k("tops").v(tops).k("ms").v(nowMs() - t0).k("asked").v(g_names.seenN); if (f.id) front(w, f); w.k("els").raw(a); reply(id, w);
  } else if (op == "where") { RECT r; const double t0 = nowMs(); if (g_names.where(j["gen"].i(0), j["i"].i(), r, j["hold"].i(0))) { W w; w.k("ok").v(true).k("x").v(r.left).k("y").v(r.top).k("w").v(r.right - r.left).k("h").v(r.bottom - r.top); if (j.has("win")) w.k("over").v(overIt((uint32_t)j["win"].num(), POINT{(r.left + r.right) / 2, (r.top + r.bottom) / 2})); w.k("ms").v(nowMs() - t0); reply(id, w); } else fail(id, "it is no longer there"); }
  else if (op == "selection") { W w; w.k("ok").v(true).k("text").v(Focus::selection(j["all"].yes())); reply(id, w); }
}

// Something new belongs on a page of its own, not in the middle of an old note: TextEdit and Notes open with whatever was in them the last time.
static void newPage() {
  auto empty = [] { El f = Focus::now(); if (!Focus::takesText(f.p)) return 0; auto v = axGet(f.p, kAXValueAttribute); return str(v.p).empty() ? 1 : 2; }; double t = nowMs(); int e; while (!(e = empty()) && nowMs() - t < 700 && !stopped()) waitMs(20); if (e == 1) return; pressKeys("cmd+n", 1); t = nowMs(); while (!stopped() && nowMs() - t < 2500) { waitMs(20); if (empty() == 1) return; }
}

// --- hands
static void actRun(Json& j) {
  const std::string& op = j["op"].str(); int id = j["id"].i(); std::string err; double t0 = nowMs(); W w; w.k("ok").v(true); static const std::set<std::string> asking = {"windows", "typed", "own", "pointer", "front", "focus", "boost", "at", "bar"}, hands = {"move", "click", "down", "up", "drag", "scroll", "type", "keys", "hold"};
  const bool asks = asking.count(op); if (!asks && stopped()) return fail(id, "cancelled"); if ((hands.count(op) || op == "win") && !mayUse()) return fail(id, NO_HANDS); if (!asks) beforeAct(); if (op == "type" || op == "keys" || op == "click" || op == "scroll" || op == "drag") letGo(); if (op == "type" || op == "keys" || op == "hold" || op == "focus") keysToFront(); else if (!asks && (hands.count(op) || op == "win" || op == "launch") && op != "move" && op != "scroll") g_all = 0;
  double ms = j["ms"].num(0); int x = j["x"].i(), y = j["y"].i(); const POINT at{x, y}; if ((op == "type" || op == "keys" || op == "hold") && elsewhere((uint32_t)j["win"].num(0))) return fail(id, "another window came to the front before it could be typed");
  if (op == "win" || op == "launch" || op == "files" || op == "open" || (op == "bar" && j["on"].yes())) Focus::landed();
  if (op == "move") { if (!glide(x, y, ms)) err = "cancelled"; }
  else if (op == "click") {
    const bool into = j["into"].yes(); El had = into ? Focus::now() : El();  /* `into`: the click is meant for a text box, so say whether the keyboard has gone there */
    const int tops = j["tops"].i(0); const auto& bx = j["box"]; const bool whole = bx.a.size() == 4; RECT box{}; POINT p{x, y}; std::string over;  /* `box`: all of the thing that is meant */ if (whole) { box = {bx.at(0).i(), bx.at(1).i(), bx.at(0).i() + bx.at(2).i(), bx.at(1).i() + bx.at(3).i()}; if (!openSpot(tops, box, p, over) && (err = clearWay(tops, p, true)).empty() && !openSpot(tops, box, p, over, true)) err = "hidden: " + over; }  /* nothing of it can be seen: the pointer does not even go there, it would only bring up the labels of the Dock */
    const POINT was = pointer(); if (!err.empty()) {} else if (!glide(p.x, p.y, ms)) err = "cancelled"; else err = clearWay(tops, p, whole); if (err.empty() && whole) { const POINT q = p; if (!openSpot(tops, box, p, over, true)) err = "hidden: " + over; else if (p.x != q.x || p.y != q.y) moveTo(p.x, p.y); }
    if (err.empty()) { const POINT at = p; const auto l = rawWindows(); const Win* hit = topNow(l, at); if (hit && hit->layer == 0) w.k("win").v((long long)hit->id); const Btn b = button(j["button"].str()); int n = std::max(1, std::min(3, j["count"].i(1))); { Held h(j["mods"].str()); if (!h.ok) err = "unknown key: " + h.bad; else for (int k = 0; k < n; k++) { if (k) waitMs(24); press(b, at, true, k + 1, h.f); waitMs(j["hold"].num(6)); press(b, at, false, k + 1, h.f); } if (!h.k.empty()) waitMs(12); } g_pressT = nowMs(); if (err.empty() && into) { int in = Focus::entered(had.p, at, 350); if (in >= 0) w.k("in").v(in == 1); if (in == 1) g_pressT = -1e9; } if (err.empty() && j["back"].yes()) { waitMs(16); moveTo(was.x, was.y); } }
  } else if (op == "down" || op == "up") { if (j.has("x") && !glide(x, y, ms)) err = "cancelled"; else press(button(j["button"].str()), j.has("x") ? at : pointer(), op == "down"); }
  else if (op == "drag") {
    auto& p = j["path"].a; if (p.size() < 2) err = "a drag needs at least two points"; else if (!glide(p[0].at(0).i(), p[0].at(1).i(), std::min(ms, 80.0))) err = "cancelled"; else if (err = clearWay(j["tops"].i(0), {p[0].at(0).i(), p[0].at(1).i()}); err.empty()) { const Btn b = button(j["button"].str()); Held h(j["mods"].str()); press(b, {p[0].at(0).i(), p[0].at(1).i()}, true, 1, h.f); waitMs(30); double tot = 0; std::vector<double> d{0}; for (size_t i = 1; i < p.size(); i++) { tot += std::hypot(p[i].at(0).num() - p[i - 1].at(0).num(), p[i].at(1).num() - p[i - 1].at(1).num()); d.push_back(tot); }
      double dur = std::max(40.0, ms), s0 = nowMs(); size_t i = 1; while (true) { if (stopped()) { err = "cancelled"; break; } double t = std::min(1.0, (nowMs() - s0) / dur), go = t * tot; while (i + 1 < p.size() && d[i] < go) i++; double seg = std::max(1e-6, d[i] - d[i - 1]), f = std::max(0.0, std::min(1.0, (go - d[i - 1]) / seg)); moveTo(p[i - 1].at(0).num() + (p[i].at(0).num() - p[i - 1].at(0).num()) * f, p[i - 1].at(1).num() + (p[i].at(1).num() - p[i - 1].at(1).num()) * f); if (t >= 1) break; waitMs(4); } waitMs(30); press(b, pointer(), false, 1, h.f); }
  } else if (op == "scroll") { if (j.has("x")) { moveTo(x, y); waitMs(4); } const double dy = j["dy"].num() * 100, dx = j["dx"].num() * 100; const int n = std::max(1, (int)std::ceil(std::max(std::abs(dy), std::abs(dx)) / 40)); double gy = 0, gx = 0; for (int k = 1; k <= n && !stopped(); k++) { const int sy = (int)std::lround(dy * k / n - gy), sx = (int)std::lround(dx * k / n - gx); gy += sy; gx += sx; post(CGEventCreateScrollWheelEvent(src(), kCGScrollEventUnitPixel, 2, -sy, -sx)); if (k < n) waitMs(j["gap"].num(6) * 0.6); } }
  else if (op == "type") { if (j.has("ready")) { Focus::ready(j["ready"].num(0)); if (elsewhere((uint32_t)j["win"].num(0))) return fail(id, "another window came to the front before it could be typed"); } if (j["fresh"].yes()) newPage(); if (Focus::password()) err = "password"; else { El f = Focus::now(); const std::string r = f ? axStr(f.p, kAXRoleAttribute) : ""; const pid_t to = f ? pidOf(f.p) : activePid(); const std::string who = bundleOf(to); const double cps = j["cps"].num(0), gap = j.has("gap") ? j["gap"].num(0) : cps > 0 ? 1000 / cps : 0; w.k("box").v(r).k("top").v(who).k("fast").v(!r.empty()); const bool whole = gap <= 0 && j["how"].str() != "keys" && Focus::inPages(who) && Focus::insert(f.p, j["text"].str()); w.k("whole").v(whole); if (Focus::inPages(who)) w.k("how").v(Focus::how); if (!whole && Focus::inPages(who) && f && !Focus::takesText(f.p)) err = "the keyboard is not in a text box";  /* a welcome page or a question is in front */ else if (!whole) err = typeIn(j["text"].str(), gap, gap > 0 ? 1 : 20); g_all = 0; const Win n = frontWindow(); if (n.id && n.pid != g_us) w.k("win").v((long long)n.id); } }
  else if (op == "typed") { std::string s; if (Focus::before(std::max(1, std::min(4000, j["n"].i(100))), s)) w.k("text").v(s); else err = "it cannot be read"; }
  else if (op == "keys" && j["inText"].yes() && !stillInText()) err = "the keyboard is not in a text box";
  else if (op == "keys") {
    const std::string c = j["combo"].str(); const int n = j["repeat"].i(1); bool done = false; El f; if (!isAll(c) && Focus::inPages(bundleOf(activePid()))) f = Focus::now(); if (f && axStr(f.p, kAXRoleAttribute) == "AXTextArea") { if (c == "backspace" || c == "delete") done = Focus::takeBack(f.p, c == "delete" ? -n : n); w.k("door").v(done); if (!done) { allOfIt(); if (Focus::changes(c)) Focus::noted(f.p, n > 1); } }
    if (!done) err = pressKeys(c, n); if (err.empty() && isAll(c)) { g_all = (int64_t)g_sent; g_allT = nowMs(); }
  }
  else if (op == "hold") { Held h(j["combo"].str()); if (!h.ok) err = "unknown key: " + h.bad; else if (!waitOrCancel(std::min(30000.0, ms))) err = "cancelled"; }
  else if (op == "launch") err = launchApp(j["app"].str());
  else if (op == "files") err = searchFiles(j["text"].str());
  else if (op == "open") err = openTarget(j["target"].str());
  else if (op == "win") { Win f; uint32_t h = j.has("hwnd") ? (uint32_t)j["hwnd"].num() : 0; if (!h) { f = frontWindow(); h = f.id; } err = h ? windowDo(h, f.pid, j["what"].str()) : "no window is open"; }
  else if (op == "windows") { std::string a = "["; bool f = true; const Win fr = frontWindow(); for (auto& p : listWindows()) { if (!f) a += ','; f = false; const bool top = p.id == fr.id; W q; q.k("hwnd").v((long long)p.id).k("title").v(p.title).k("exe").v(p.exe).k("min").v(!p.on).k("max").v(top && isMax(p)).k("front").v(top).k("x").v(p.r.left).k("y").v(p.r.top).k("w").v(p.r.right - p.r.left).k("h").v(p.r.bottom - p.r.top); a += q.done(); } w.k("wins").raw(a + "]"); }
  else if (op == "volume") { double s = j["to"].num(-1), now = 0; bool m = j["mute"].yes(), mt = false; if (j.has("by")) { volume(nullptr, nullptr, now, mt); s = now + j["by"].num(); } if (!volume(j.has("to") || j.has("by") ? &s : nullptr, j.has("mute") ? &m : nullptr, now, mt)) err = "this sound output has no volume that can be changed"; else w.k("now").v(now).k("muted").v(mt); }
  else if (op == "clip") { NSPasteboard* b = NSPasteboard.generalPasteboard; [b clearContents]; if (![b setString:ns(j["text"].str()) forType:NSPasteboardTypeString]) err = "the clipboard is busy"; }
  else if (op == "front") { const Win f = frontWindow(); if (f.id) front(w, f); else err = "no window is open"; }
  else if (op == "focus") {  // right before something is typed or pressed for the person: what is going to get it?
    const Win d = frontWindow(); if (d.id) front(w, d); const El f = Focus::now(); const pid_t p = pidOf(f.p); Raw q; if (!d.id && !f) err = "no window is open"; if (f && p != d.pid) w.k("kexe").v(appName(p)).k("kcls").v(bundleOf(p));  /* a panel can have the keyboard while another program is still the one in front */
    if (f && q.read(f.p)) { W l; const bool text = Focus::takesText(f.p); l.k("r").v(roleName(q)).k("n").v(clean(nameOf(q), 160)).k("text").v(text); if (text && Focus::inPage(f.p)) l.k("page").v(true); if (Focus::isPassword(f.p)) l.k("e").v("password"); w.k("lit").raw(l.done()); } const std::string m = Focus::mainButton(f.p, d.pid); if (!m.empty()) w.k("main").v(m);
  }
  else if (op == "at") { Elem e; std::string why = "nothing there"; if (Focus::at(at, e, &why)) { w.k("r").v(e.role).k("n").v(e.name).k("x").v(e.r.left).k("y").v(e.r.top).k("w").v(e.r.right - e.r.left).k("h").v(e.r.bottom - e.r.top); if (!e.extra.empty()) w.k("e").v(e.extra); } else err = why; }
  else if (op == "boost") {}
  else if (op == "pointer") { POINT p = pointer(); w.k("x").v(p.x).k("y").v(p.y); }
  else if (op == "bar") { if (j.has("on")) g_barKeys = j["on"].yes(); const pid_t k = keyPid(); auto f = k ? CF<CFTypeRef>() : axGet(Focus::all(), kAXFocusedUIElementAttribute); w.k("front").v(k ? k == g_us : isEl(f.p) && pidOf((AXUIElementRef)f.p) == g_us); }  // the keyboard is in our own typing bar: what they type there does not stop anything
  else if (op == "own") { std::vector<RECT> v; for (auto& b : j["boxes"].a) v.push_back({b.at(0).i(), b.at(1).i(), b.at(0).i() + b.at(2).i(), b.at(1).i() + b.at(3).i()}); std::lock_guard<std::mutex> l(g_boxM); g_boxes = v; }
  else err = "unknown action: " + op;
  if (!err.empty()) return fail(id, err); w.k("ms").v(nowMs() - t0); reply(id, w);
}

static void appsRun(int id) { std::thread([id] { @autoreleasepool { std::string a = "["; bool f = true; for (auto& p : listApps()) { if (!f) a += ','; f = false; a += W().k("n").v(p.name).k("a").v(p.id).done(); } W w; w.k("ok").v(true).k("apps").raw(a + "]"); reply(id, w); } }).detach(); }

// --- what macOS allows. The person gives both in the System Settings; asking shows them the way there.
static void trust(W& w) { w.k("control").v(mayUse()).k("see").v(Capture::allowed()); }
static void ask(const std::string& what) { if (what == "control") onMain(^{ AXIsProcessTrustedWithOptions((__bridge CFDictionaryRef) @{(__bridge NSString*)kAXTrustedCheckOptionPrompt : @YES}); }); else if (what == "see") onMain(^{ CGRequestScreenCaptureAccess(); }); }

static bool readAll(void* p, size_t n) { size_t off = 0; while (off < n) { ssize_t r = read(0, (char*)p + off, n - off); if (r < 0 && errno == EINTR) continue; if (r <= 0) return false; off += (size_t)r; } return true; }
static void readApp() {
  quick(); while (true) @autoreleasepool {
    uint32_t n = 0; if (!readAll(&n, 4) || n == 0 || n > (8u << 20)) break; std::string s(n, 0); if (!readAll(&s[0], n)) break; JsonParser jp(s.data(), s.size()); Json j = jp.value(); if (!jp.ok || j.t != Json::Obj) { g_out.json(W().k("ev").v("warn").k("what").v("bad message").done()); continue; }
    const std::string& op = j["op"].str(); int id = j["id"].i();
    if (op == "cancel") { stopAll(); g_agentBusy = false; g_act.clear(); W w; w.k("ok").v(true); reply(id, w); }                 // handled here so it overtakes everything
    else if (op == "busy") { bool on = j["on"].yes(); if (on) g_cancel = false; g_agentBusy = on; W w; w.k("ok").v(true); reply(id, w); }
    else if (op == "arm") { g_confirmArmed = j["on"].yes(); W w; w.k("ok").v(true); reply(id, w); }
    else if (op == "ping") { W w; w.k("ok").v(true).k("t").v(nowMs()).k("user").v(nowMs() - g_lastUser).k("watching").v((bool)g_watch.up); reply(id, w); }
    else if (op == "trust") { if (j.has("ask")) ask(j["ask"].str()); W w; w.k("ok").v(true); trust(w); reply(id, w); }
    else if (op == "apps") appsRun(id);
    else if (op == "quit") break;
    else if (op == "shot" || op == "reflex" || op == "watch" || op == "settle" || op == "screen" || op == "color" || op == "peek" || op == "first") g_eye.push(std::move(j));
    else if (op == "ui" || op == "where" || op == "selection") g_ui.push(std::move(j));
    else g_act.push(std::move(j));
  }
  stopAll(); g_watch.stop(); dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 300 * NSEC_PER_MSEC), dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{ _exit(0); }); if (g_down >= 0) press(button("left"), pointer(), false); g_out.close(); _exit(0);
}

int main(int argc, char** argv) {
  @autoreleasepool {
    if (argc > 1 && !strcmp(argv[1], "--check")) { W w; trust(w); printf("%s\n", w.done().c_str()); return 0; }  // a new process is told at once what has been allowed meanwhile
    signal(SIGPIPE, SIG_IGN); g_us = getenv("SLIP_US") ? atoi(getenv("SLIP_US")) : getppid(); [NSApplication sharedApplication]; [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited]; g_out.start(); AXUIElementSetMessagingTimeout(Focus::all(), 0.6f); g_noted = NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier; readLayout();
    [NSWorkspace.sharedWorkspace.notificationCenter addObserverForName:NSWorkspaceDidActivateApplicationNotification object:nil queue:nil usingBlock:^(NSNotification* n) { NSRunningApplication* a = n.userInfo[NSWorkspaceApplicationKey]; g_noted = a.processIdentifier; if (a.processIdentifier != g_us) g_lastApp = a.processIdentifier; }];
    [NSDistributedNotificationCenter.defaultCenter addObserverForName:(__bridge NSString*)kTISNotifySelectedKeyboardInputSourceChanged object:nil queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification*) { readLayout(); }];
    g_act.start(actRun); g_eye.idle = [] { g_eyes.idle(); }; g_eye.start([](Json& j) { g_eyes.run(j); }, [] { g_eyes.init(); }); g_ui.start(uiRun); g_watch.start();
    { std::string a = "["; bool f = true; for (auto& m : monitors()) { if (!f) a += ','; f = false; a += W().k("x").v(m.r.left).k("y").v(m.r.top).k("w").v(m.r.right - m.r.left).k("h").v(m.r.bottom - m.r.top).k("scale").v(1).k("px").v(m.px).k("primary").v(m.primary).done(); } W w; w.k("ev").v("hello").k("v").v(1).k("os").v("mac").k("admin").v(false); trust(w); g_out.json(w.k("screens").raw(a + "]").done()); }
    __block bool c0 = mayUse(), s0 = Capture::allowed(); if (!c0 || !s0) [NSTimer scheduledTimerWithTimeInterval:1 repeats:YES block:^(NSTimer* t) { const bool c = mayUse(), s = Capture::allowed(); if (c != c0 || s != s0) { c0 = c; s0 = s; W w; w.k("ev").v("trust"); trust(w); g_out.json(w.done()); } if (c && s) [t invalidate]; }];
    std::thread(readApp).detach(); CFRunLoopRun();
  } return 0;
}
