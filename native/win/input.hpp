// Mouse and keyboard. Every event carries SLIP_MAGIC so the hooks know it is ours.
#pragma once
#include "common.hpp"
#include <map>
#include <set>

inline void sendMouse(DWORD flags, int x, int y, DWORD data = 0) {
  INPUT i{}; i.type = INPUT_MOUSE; i.mi.dwFlags = flags; i.mi.mouseData = data; i.mi.dwExtraInfo = SLIP_MAGIC;
  if (flags & MOUSEEVENTF_ABSOLUTE) { long vx = GetSystemMetrics(SM_XVIRTUALSCREEN), vy = GetSystemMetrics(SM_YVIRTUALSCREEN), vw = GetSystemMetrics(SM_CXVIRTUALSCREEN), vh = GetSystemMetrics(SM_CYVIRTUALSCREEN);
    i.mi.dx = (LONG)(((long long)(x - vx) * 65536 + vw - 1) / vw); i.mi.dy = (LONG)(((long long)(y - vy) * 65536 + vh - 1) / vh); }
  SendInput(1, &i, sizeof i);
}
inline void moveTo(int x, int y) {
  sendMouse(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, x, y);
  POINT p; if (GetCursorPos(&p) && (p.x != x || p.y != y)) SetCursorPos(x, y);
}
inline bool glide(int x, int y, double ms) {
  POINT a; GetCursorPos(&a); if (ms < 8 || (a.x == x && a.y == y)) { moveTo(x, y); return !stopped(); }
  double t0 = nowMs(); while (true) { if (stopped()) return false; double t = std::min(1.0, (nowMs() - t0) / ms), e = 1 - std::pow(1 - t, 3); moveTo((int)std::lround(a.x + (x - a.x) * e), (int)std::lround(a.y + (y - a.y) * e)); if (t >= 1) return true; waitMs(6); }
}
struct Btn { DWORD down, up; };
inline Btn button(const std::string& b) { if (b == "right") return {MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP}; if (b == "middle") return {MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP}; return {MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP}; }

struct Key { WORD vk; bool ext; bool shift = false; };
inline bool keyOf(std::string k, Key& out) {
  std::transform(k.begin(), k.end(), k.begin(), ::tolower);
  static const std::map<std::string, Key> m = {
    {"enter", {VK_RETURN, false}}, {"return", {VK_RETURN, false}}, {"tab", {VK_TAB, false}}, {"esc", {VK_ESCAPE, false}}, {"escape", {VK_ESCAPE, false}}, {"space", {VK_SPACE, false}},
    {"backspace", {VK_BACK, false}}, {"delete", {VK_DELETE, true}}, {"del", {VK_DELETE, true}}, {"insert", {VK_INSERT, true}}, {"home", {VK_HOME, true}}, {"end", {VK_END, true}},
    {"pageup", {VK_PRIOR, true}}, {"page_up", {VK_PRIOR, true}}, {"prior", {VK_PRIOR, true}}, {"pagedown", {VK_NEXT, true}}, {"page_down", {VK_NEXT, true}}, {"next", {VK_NEXT, true}},
    {"left", {VK_LEFT, true}}, {"right", {VK_RIGHT, true}}, {"up", {VK_UP, true}}, {"down", {VK_DOWN, true}},
    {"ctrl", {VK_LCONTROL, false}}, {"control", {VK_LCONTROL, false}}, {"shift", {VK_LSHIFT, false}}, {"alt", {VK_LMENU, false}}, {"option", {VK_LMENU, false}},
    {"win", {VK_LWIN, true}}, {"super", {VK_LWIN, true}}, {"cmd", {VK_LWIN, true}}, {"meta", {VK_LWIN, true}}, {"windows", {VK_LWIN, true}},
    {"capslock", {VK_CAPITAL, false}}, {"caps_lock", {VK_CAPITAL, false}}, {"printscreen", {VK_SNAPSHOT, true}}, {"print", {VK_SNAPSHOT, true}}, {"menu", {VK_APPS, true}}, {"apps", {VK_APPS, true}},
    {"volumeup", {VK_VOLUME_UP, true}}, {"volumedown", {VK_VOLUME_DOWN, true}}, {"volumemute", {VK_VOLUME_MUTE, true}}, {"playpause", {VK_MEDIA_PLAY_PAUSE, true}}, {"nexttrack", {VK_MEDIA_NEXT_TRACK, true}}, {"prevtrack", {VK_MEDIA_PREV_TRACK, true}},
    {"browserback", {VK_BROWSER_BACK, true}}, {"browserforward", {VK_BROWSER_FORWARD, true}},
    {"plus", {VK_OEM_PLUS, false}}, {"minus", {VK_OEM_MINUS, false}}, {"equal", {VK_OEM_PLUS, false}}, {"comma", {VK_OEM_COMMA, false}}, {"period", {VK_OEM_PERIOD, false}}, {"slash", {VK_OEM_2, false}},
    {"kp_enter", {VK_RETURN, true}}, {"kp_add", {VK_ADD, false}}, {"kp_subtract", {VK_SUBTRACT, false}}, {"kp_multiply", {VK_MULTIPLY, false}}, {"kp_divide", {VK_DIVIDE, true}} };
  auto i = m.find(k); if (i != m.end()) { out = i->second; return true; }
  if (k.size() >= 2 && k[0] == 'f') { int n = atoi(k.c_str() + 1); if (n >= 1 && n <= 24) { out = {(WORD)(VK_F1 + n - 1), false}; return true; } }
  std::wstring w = u16(k); if (w.size() == 1) { SHORT s = VkKeyScanW(w[0]); if (s != -1) { out = {(WORD)(s & 0xFF), false, (s & 0x700) == 0x100}; return true; } }
  return false;
}
inline void sendKey(Key k, bool up) { INPUT i{}; i.type = INPUT_KEYBOARD; i.ki.wVk = k.vk; i.ki.wScan = (WORD)MapVirtualKeyW(k.vk, MAPVK_VK_TO_VSC); i.ki.dwFlags = (k.ext ? KEYEVENTF_EXTENDEDKEY : 0) | (up ? KEYEVENTF_KEYUP : 0); i.ki.dwExtraInfo = SLIP_MAGIC; SendInput(1, &i, sizeof i); }

// Keys and letters wait in a queue that belongs to the window they are for. What that window only looks at after the keyboard has gone to another one is lost, or even ends up there: a slow program would lose a part of a text.
// So before the keyboard goes anywhere else, the window gets the time to take what was sent to it. Three signs say that it has:
// - It answers a question (WM_NULL) when it looks for its next message, and takes at most one of those that wait each time. Some programs look several times for each one, so this is only the least that has to be waited for.
// - It is asked to paint one point again. Windows only passes that on when nothing else waits for the program, neither keys nor letters. Programs that paint in their own way (Firefox, apps from the Store) do not keep to that.
// - The end of the text stands in front of the cursor. That is certain, but not every box can be read, and some make something else of a text.
// It is waited for as long as the program is alive. `end`: what was typed last, without keys in between. It is kept for these few seconds only.
struct Due { HWND h = nullptr; int n = 0; double t = 0; std::wstring end; };
inline std::mutex g_dueM; inline Due g_due; inline std::function<bool(int, std::string&)> g_reads;  /* the last letters before the cursor, set by main.cpp */
inline void owes(HWND h, int n, const std::wstring* t = nullptr) {
  if (!h || n <= 0) return; std::lock_guard<std::mutex> l(g_dueM); const double now = nowMs(); if (g_due.h != h || now - g_due.t > 5000) g_due = Due{}; g_due.h = h; g_due.n += n; g_due.t = now; if (!t) { g_due.end.clear(); return; }
  const size_t k = t->find_last_of(L"\n\t"); if (k == std::wstring::npos) g_due.end += *t; else g_due.end = t->substr(k + 1); if (g_due.end.size() > 300) g_due.end.erase(0, g_due.end.size() - 300);
}
struct Point {
  HWND h = nullptr; POINT p{}; HRGN g = nullptr;
  explicit Point(HWND w) { RECT c; if (!w || !IsWindowVisible(w) || !GetClientRect(w, &c) || c.right < 2 || c.bottom < 2) return; p = {c.right - 1, c.bottom - 1}; const RECT r{p.x, p.y, p.x + 1, p.y + 1}; if (RedrawWindow(w, &r, nullptr, RDW_INVALIDATE) && (g = CreateRectRgn(0, 0, 0, 0))) h = w; }
  ~Point() { if (g) DeleteObject(g); } Point(const Point&) = delete; Point& operator=(const Point&) = delete;
  bool waits() const { return h && GetUpdateRgn(h, g, FALSE) > NULLREGION && PtInRegion(g, p.x, p.y); }
};
// Spaces, capitals and curly quotes do not count: programs change these by themselves.
inline std::wstring bare(const std::wstring& s) { std::wstring o; for (wchar_t c : s) { if (c <= 32 || c == 0xA0 || c == 0x200B || c == 0xFEFF || c == 0xFFFC) continue; o += c == 0x2018 || c == 0x2019 ? L'\'' : c == 0x201C || c == 0x201D ? L'"' : c; } if (!o.empty()) CharLowerBuffW(o.data(), (DWORD)o.size()); return o; }
inline std::string g_sign;  /* what ended the last wait for typed letters, for the log */
inline void landed(double most = 20000) {
  Due d; { std::lock_guard<std::mutex> l(g_dueM); d = g_due; g_due = Due{}; } if (!d.h || nowMs() - d.t > 5000) return; const bool was = stopped(); const double t = nowMs(); double alive = t; auto go = [&] { const double n = nowMs(); return n - t < most && n - alive < 3000 && (was || !stopped()); }; auto end = [&](const char* why) { char b[64]; snprintf(b, sizeof b, "%s after %.0f ms", why, nowMs() - t); g_sign = b; };
  double took = 0; auto ask = [&] { DWORD_PTR r; SetLastError(0); const double a = nowMs(); const bool y = SendMessageTimeoutW(d.h, WM_NULL, 0, 0, SMTO_ABORTIFHUNG, 40, &r); took = nowMs() - a; if (y) { alive = nowMs(); return 1; } return GetLastError() == ERROR_TIMEOUT ? 0 : -1; };
  static std::set<std::wstring> never; wchar_t c[96] = L""; GetClassNameW(d.h, c, 96); const HWND r = GetAncestor(d.h, GA_ROOT); const Point box(never.count(c) ? nullptr : d.h), frame(r != d.h && !never.count(std::wstring(c) + L"^") ? r : nullptr);  /* the box may paint itself in the middle of it, the window around it does not */
  for (int i = 0; i < d.n && go();) { const int k = ask(); if (k < 0) return end("gone"); if (k) i++; else waitMs(2); }
  for (double calm = nowMs(); (box.waits() || frame.waits()) && go(); waitMs(0.5)) { const int k = ask(); if (k < 0) return end("gone"); if (!k || took > 1) calm = nowMs(); else if (nowMs() - calm > 600) { if (box.waits()) never.insert(c); if (frame.waits()) never.insert(std::wstring(c) + L"^"); break; } }  /* it has nothing to do and still does not paint: this kind never does */
  const std::wstring all = bare(d.end), last = all.size() > 12 ? all.substr(all.size() - 12) : all, &want = all.find(last) + last.size() == all.size() ? last : all; if (want.empty() || !g_reads) return end(go() ? "painted" : "time was up"); std::string s; std::wstring old; double still = nowMs(), slow = 0; int deaf = 0;
  while (go()) {
    const double a = nowMs(); const bool y = g_reads((int)want.size() * 2 + 24, s); const double b = nowMs() - a; if (y) { deaf = 0; const std::wstring n = bare(u16(s)); if (n.find(want) != std::wstring::npos) return end("read back"); if (n != old) { old = n; still = alive = nowMs(); slow = 0; } } else if (b < 400 && ++deaf > 2) return end("cannot be read,");  /* after a longer time it only had no time to answer */
    const int k = ask(); if (k < 0) return end("gone"); slow = std::max(slow, std::max(b, took)); if (!k) still = nowMs(); if (nowMs() - still > 300 + 12 * slow) return end("stands still");  /* the text stays as it is: the program has made something else of it. The slower it answers, the longer that has to last */ waitMs(y ? 3 : 20);
  }
  end(go() ? "painted" : "time was up");
}
// The same before the mouse is pressed on a window that has a queue of its own. In the same one everything stays in order.
inline void landedBefore(POINT p) { HWND h; { std::lock_guard<std::mutex> l(g_dueM); h = g_due.h; } if (!h) return; HWND at = WindowFromPoint(p); if (!at || GetWindowThreadProcessId(at, nullptr) != GetWindowThreadProcessId(h, nullptr)) landed(); }
inline std::vector<std::string> splitKeys(const std::string& s) { std::vector<std::string> v; std::string c; for (size_t i = 0; i < s.size(); i++) { if (s[i] == '+' && !c.empty()) { v.push_back(c); c.clear(); } else if (s[i] != ' ') c += s[i]; } if (!c.empty()) v.push_back(c); return v; }
struct Held {  // presses keys now and always lets go of them, even when cancelled
  std::vector<Key> k; bool ok = true; std::string bad;
  explicit Held(const std::string& combo) { for (auto& n : splitKeys(combo)) { Key x; if (!keyOf(n, x)) { ok = false; bad = n; return; } k.push_back(x); } if (k.size() == 1 && k[0].shift) k.insert(k.begin(), Key{VK_LSHIFT, false}); for (auto& x : k) sendKey(x, false); }
  ~Held() { if (ok) for (size_t i = k.size(); i--;) sendKey(k[i], true); }
};
// Alt that is pressed and let go with nothing in between opens the menu of the program in front, and the letters that come next pick something in there instead of being written. A key in between that belongs to nobody prevents that.
inline void nobodysKey() { INPUT i[2]{}; for (int k = 0; k < 2; k++) { i[k].type = INPUT_KEYBOARD; i[k].ki.wVk = 0xE8; i[k].ki.dwFlags = k ? KEYEVENTF_KEYUP : 0; i[k].ki.dwExtraInfo = SLIP_MAGIC; } SendInput(2, i, sizeof(INPUT)); }
// The person may still be holding down the keys of our own shortcut: letters typed into that would turn into commands. A key that seems to be stuck is waited for only once.
inline void letGo() {
  static bool stuck = false; auto held = [] { for (int k : {VK_CONTROL, VK_SHIFT, VK_MENU, VK_LWIN, VK_RWIN}) if (GetAsyncKeyState(k) & 0x8000) return true; return false; };
  if (!held()) { stuck = false; return; } if (stuck) return; double t = nowMs(); while (held() && !stopped()) { if (nowMs() - t > 600) { stuck = true; return; } waitMs(4); }
}
// The box the letters go to: the window that has the keyboard, what kind it is, and the keyboard layout that is on there.
struct Box { HWND h = nullptr; std::wstring kind, top; HKL keys = nullptr; };
inline Box boxNow() {
  Box b; HWND f = GetForegroundWindow(); DWORD th = GetWindowThreadProcessId(f, nullptr); GUITHREADINFO g{}; g.cbSize = sizeof g; b.h = f; if (GetGUIThreadInfo(th, &g) && g.hwndFocus) b.h = g.hwndFocus;
  wchar_t c[96] = L""; GetClassNameW(b.h, c, 96); b.kind = c; c[0] = 0; GetClassNameW(f, c, 96); b.top = c; b.keys = GetKeyboardLayout(th); return b;
}
// Waits until a window has dealt with what was sent to it: it answers the first of these when it looks for its next message, and the second when it is done with that one.
inline void rounds(HWND h, int n) { for (int i = 0; i < n; i++) { DWORD_PTR r; if (!SendMessageTimeoutW(h, WM_NULL, 0, 0, SMTO_ABORTIFHUNG, 300, &r)) return; } }
struct How { std::string way; double gap = 0; int rounds = 2; };
// Letters are for the window that was in front when the typing began. If another program comes to the front in the middle of it, the rest must not go there.
struct Stay {
  HWND f = GetForegroundWindow(); DWORD pid = 0; Stay() { GetWindowThreadProcessId(f, &pid); }
  bool gone() { HWND n = GetForegroundWindow(); if (n == f) return false; for (int k = 0; !n && k < 20; k++) { waitMs(3); n = GetForegroundWindow(); } if (!n || n == f) return false; DWORD p = 0; GetWindowThreadProcessId(n, &p); if (p == pid || (isStart(pid) && isStart(p))) { f = n; pid = p; return false; } return true; }
  // The Start menu hands over to the search of Windows as soon as something is typed: another program, but the same place.
  static bool isStart(DWORD pid) { std::string e = exeOf(pid); for (auto* s : {"StartMenuExperienceHost.exe", "SearchHost.exe", "SearchApp.exe", "SearchUI.exe", "ShellExperienceHost.exe"}) if (!_stricmp(e.c_str(), s)) return true; return false; }
};
#define ELSEWHERE "another window came to the front in the middle of typing"
inline std::string typeAs(const std::string& t, const How& how, const Box& b) {
  std::wstring w; for (wchar_t c : u16(t)) if (c != L'\r') w += c;
  if (how.way == "replace") {  // hands the text to the box itself, at the cursor. Undo takes it away again like anything else.
    for (size_t i = 0; i < w.size();) { if (stopped()) return "cancelled"; size_t n = how.gap > 0 ? (w[i] >= 0xD800 && w[i] < 0xDC00 ? 2 : 1) : w.size(); std::wstring s; for (wchar_t c : w.substr(i, n)) { if (c == L'\n') s += L'\r'; s += c; } DWORD_PTR r; if (!SendMessageTimeoutW(b.h, EM_REPLACESEL, TRUE, (LPARAM)s.c_str(), SMTO_ABORTIFHUNG, 4000, &r)) return "the window did not answer"; i += n; if (how.gap > 0) waitMs(how.gap); }
    return "";
  }
  auto send = [&](INPUT* i, int n) { for (int k = 0; k < n; k++) i[k].ki.dwExtraInfo = SLIP_MAGIC; SendInput(n, i, sizeof(INPUT)); };
  auto packet = [&](const wchar_t* c, int n) { INPUT i[4]{}; for (int k = 0; k < n; k++) for (int u = 0; u < 2; u++) { INPUT& x = i[k * 2 + u]; x.type = INPUT_KEYBOARD; x.ki.wScan = c[k]; x.ki.dwFlags = KEYEVENTF_UNICODE | (u ? KEYEVENTF_KEYUP : 0); } send(i, n * 2); };
  auto real = [&](wchar_t c) { SHORT s = VkKeyScanExW(c, b.keys); if (s == -1 || (s & 0x600) || (MapVirtualKeyExW(s & 0xFF, MAPVK_VK_TO_CHAR, b.keys) & 0x80000000)) return false; INPUT i[4]{}; int n = 0; auto add = [&](WORD vk, bool up) { INPUT& x = i[n++]; x.type = INPUT_KEYBOARD; x.ki.wVk = vk; x.ki.wScan = (WORD)MapVirtualKeyExW(vk, MAPVK_VK_TO_VSC, b.keys); x.ki.dwFlags = up ? KEYEVENTF_KEYUP : 0; }; if (s & 0x100) add(VK_LSHIFT, false); add(s & 0xFF, false); add(s & 0xFF, true); if (s & 0x100) add(VK_LSHIFT, true); send(i, n); return true; };
  struct Owes { HWND h; const std::wstring& w; int n = 0; size_t to = 0; ~Owes() { const std::wstring t = w.substr(0, to); owes(h, n, &t); } } o{b.h, w}; Stay stay; for (size_t i = 0; i < w.size(); i++) {
    o.n += 3; if (stopped()) return "cancelled"; if (stay.gone()) return ELSEWHERE; wchar_t c = w[i]; int n = c >= 0xD800 && c < 0xDC00 && i + 1 < w.size() ? 2 : 1;
    if (c == L'\n' || c == L'\t') { Key k; keyOf(c == L'\n' ? "enter" : "tab", k); sendKey(k, false); sendKey(k, true); } else if (how.way == "char") for (int k = 0; k < n; k++) PostMessageW(b.h, WM_CHAR, w[i + k], 1); else if (how.way != "keys" || !real(c)) packet(&w[i], n);
    if (n == 2) i++; o.to = i + 1; if (how.gap > 0) waitMs(how.gap); if (how.rounds > 0) rounds(b.h, how.rounds);
  }
  return "";
}
// Most boxes take letters as fast as they can be sent. The one in the Notepad of Windows 11 only looks up which letter was meant when it gets to it, and by then it is the last one that was sent:
// "hello from the bar" becomes "hello rrrrrrrrrrrr", unless there are 20 ms between them. It gets the text in one piece instead. All of this was measured, see test/win/typing.js.
// Letters go out in bursts only to the kinds of boxes on this list. Everywhere else they are sent one at a time, and the app reads back what has arrived.
inline bool isNewNotepad(const Box& b) { return !_wcsnicmp(b.kind.c_str(), L"RichEditD2D", 11); }
inline bool takesBursts(const Box& b) {
  if (isNewNotepad(b)) return true; auto is = [](const std::wstring& s, const wchar_t* p) { return !_wcsnicmp(s.c_str(), p, wcslen(p)); }; for (auto* p : {L"Windows.UI.Core.CoreWindow", L"Windows.UI.Input.InputSite", L"Edit", L"RichEdit", L"WindowsForms10.EDIT", L"WindowsForms10.RichEdit", L"Chrome_", L"Mozilla", L"HwndWrapper["}) if (is(b.kind, p)) return true; return false;
}
inline std::string typeText(const std::string& t, double cps, const Box& b) {
  if (isNewNotepad(b)) return typeAs(t, How{"replace", cps > 0 ? 1000.0 / cps : 0, 0}, b);
  const bool fast = takesBursts(b); if (!fast || cps > 0) return typeAs(t, How{"packet", cps > 0 ? 1000.0 / cps : 0, fast ? 0 : 3}, b);
  std::wstring w; for (wchar_t c : u16(t)) if (c != L'\r') w += c; std::vector<INPUT> in; size_t at = 0; struct Owes { HWND h; const std::wstring& w; int n = 0; size_t to = 0; ~Owes() { const std::wstring t = w.substr(0, to); owes(h, n, &t); } } o{b.h, w}; auto flush = [&] { if (!in.empty()) SendInput((UINT)in.size(), in.data(), sizeof(INPUT)); in.clear(); o.to = at; }; int n = 0; Stay stay;
  for (wchar_t c : w) {
    at++; o.n += 3; if (stopped()) return "cancelled"; if (!n && stay.gone()) return ELSEWHERE; if (c == L'\n' || c == L'\t') { flush(); Key k; keyOf(c == L'\n' ? "enter" : "tab", k); sendKey(k, false); sendKey(k, true); waitMs(2); continue; }
    for (int up = 0; up < 2; up++) { INPUT i{}; i.type = INPUT_KEYBOARD; i.ki.wScan = c; i.ki.dwFlags = KEYEVENTF_UNICODE | (up ? KEYEVENTF_KEYUP : 0); i.ki.dwExtraInfo = SLIP_MAGIC; in.push_back(i); }
    if (++n >= 12 && !(c >= 0xD800 && c < 0xDC00)) { flush(); n = 0; waitMs(1.5); }
  }
  flush(); return "";
}
// The new Notepad gets to a key late, sometimes long after it was pressed. Let go of Ctrl before that, and Ctrl+A only writes an "a"; hand over text before that, and the key acts on the new text.
// So the key stays down until something has come of it: the cursor has moved, something else is selected, or the text is longer or shorter. Some keys change none of this (Ctrl+S), so it does not wait for ever.
struct Mark { DWORD_PTR sel = 0, len = 0; explicit Mark(HWND h) { SendMessageTimeoutW(h, EM_GETSEL, 0, 0, SMTO_ABORTIFHUNG, 300, &sel); SendMessageTimeoutW(h, WM_GETTEXTLENGTH, 0, 0, SMTO_ABORTIFHUNG, 300, &len); } bool operator==(const Mark& o) const { return sel == o.sel && len == o.len; } };
// Will this key change one of these for certain? Then it is waited for, however long a slow PC takes. For the others a short wait has to do.
inline bool mustShow(const std::string& combo, const Mark& m) {
  const DWORD a = LOWORD((DWORD)m.sel), b = HIWORD((DWORD)m.sel); const bool some = a != b; if (combo == "ctrl+a") return m.len > 0 && !(a == 0 && b > 0); if (combo == "backspace") return some || a > 0; if (combo == "delete" || combo == "left" || combo == "right") return some;
  return combo == "enter" || combo == "shift+enter" || combo == "space" || combo == "tab" || (combo.size() == 1 && isalnum((unsigned char)combo[0]));
}
// While somebody dictates, a word can turn out to be another one a moment later: then it is taken back, with all that came after it. At 8 ms for each letter that would be half a second for a few words.
// So letters go away like they came: in bursts from the boxes that take those, and in the new Notepad by marking them and putting nothing in their place. "keys": one press after the other has to do it.
inline std::string takeBack(int n, const Box& b) {
  if (isNewNotepad(b)) {
    DWORD_PTR sel = 0, r = 0; if (!SendMessageTimeoutW(b.h, EM_GETSEL, 0, 0, SMTO_ABORTIFHUNG, 1000, &sel)) return "keys"; const DWORD at = LOWORD((DWORD)sel); if ((DWORD)sel == 0xFFFFFFFF || at != HIWORD((DWORD)sel) || at < (DWORD)n) return "keys";
    if (!SendMessageTimeoutW(b.h, EM_SETSEL, at - n, at, SMTO_ABORTIFHUNG, 2000, &r) || !SendMessageTimeoutW(b.h, EM_REPLACESEL, TRUE, (LPARAM)L"", SMTO_ABORTIFHUNG, 4000, &r)) return "the window did not answer"; return "";
  }
  if (!takesBursts(b)) return "keys"; Key k; keyOf("backspace", k); Stay stay; std::vector<INPUT> in; for (int i = 0; i < n; i++) {
    if (in.empty()) { if (stopped()) return "cancelled"; if (stay.gone()) return ELSEWHERE; } for (int up = 0; up < 2; up++) { INPUT x{}; x.type = INPUT_KEYBOARD; x.ki.wVk = k.vk; x.ki.wScan = (WORD)MapVirtualKeyW(k.vk, MAPVK_VK_TO_VSC); x.ki.dwFlags = (k.ext ? KEYEVENTF_EXTENDEDKEY : 0) | (up ? KEYEVENTF_KEYUP : 0); x.ki.dwExtraInfo = SLIP_MAGIC; in.push_back(x); }
    if (in.size() >= 24 || i + 1 == n) { SendInput((UINT)in.size(), in.data(), sizeof(INPUT)); in.clear(); waitMs(1.5); }
  }
  return "";
}
inline std::string pressKeys(const std::string& combo, int repeat) {
  for (auto& n : splitKeys(combo)) { Key x; if (!keyOf(n, x)) return "unknown key: " + n; } const Box b = boxNow(); const bool late = isNewNotepad(b); const double hold = takesBursts(b) ? 8 : 26; double most = 120; bool deaf = false; { const auto k = splitKeys(combo); auto has = [&](const char* x) { for (auto& s : k) if (!_stricmp(s.c_str(), x)) return true; return false; }; if (has("win") || has("super") || has("cmd") || has("meta") || has("windows") || (k.size() > 1 && (has("tab") || has("esc") || has("escape")))) landed();  /* Windows itself acts on these at once, before the window has read what came first */ owes(b.h, std::max(1, std::min(100, repeat)) * (2 * (int)k.size() + 1)); }
  if (combo == "backspace" && repeat > 3) { const std::string e = takeBack(std::min(100, repeat), b); if (e != "keys") return e; }
  for (int r = 0; r < std::max(1, std::min(100, repeat)); r++) {
    if (stopped()) return "cancelled"; if (late) { const Mark was(b.h); const bool sure = !deaf && mustShow(combo, was); Held h(combo); double t = nowMs(); bool seen = false; while (!stopped() && nowMs() - t < (sure ? 1500 : most) && !(seen = !(Mark(b.h) == was))) waitMs(2); if (!seen) { most = 30; deaf = true; } continue; }
    { Held h(combo); if (h.k.size() > 1) waitMs(hold); } if (r + 1 < repeat) waitMs(8);
  }
  return "";
}
// The Notepad of Windows 11 opens with whatever was in it the last time. Something new belongs on a page of its own, not in the middle of an old note.
inline void newPage() {
  Box b = boxNow(); if (!isNewNotepad(b)) return; auto full = [](HWND h) { DWORD_PTR n = 0; SendMessageTimeoutW(h, WM_GETTEXTLENGTH, 0, 0, SMTO_ABORTIFHUNG, 500, &n); return n > 0; };
  if (!full(b.h)) return; pressKeys("ctrl+n", 1); double t = nowMs(); while (!stopped() && nowMs() - t < 2500) { waitMs(20); Box n = boxNow(); if (isNewNotepad(n) && !full(n.h)) return; }
}
