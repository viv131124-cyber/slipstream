// Mouse and keyboard. Every event carries SLIP_MAGIC so the hooks know it is ours.
#pragma once
#include "common.hpp"
#include <map>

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

inline std::vector<std::string> splitKeys(const std::string& s) { std::vector<std::string> v; std::string c; for (size_t i = 0; i < s.size(); i++) { if (s[i] == '+' && !c.empty()) { v.push_back(c); c.clear(); } else if (s[i] != ' ') c += s[i]; } if (!c.empty()) v.push_back(c); return v; }
struct Held {  // presses keys now and always lets go of them, even when cancelled
  std::vector<Key> k; bool ok = true; std::string bad;
  explicit Held(const std::string& combo) { for (auto& n : splitKeys(combo)) { Key x; if (!keyOf(n, x)) { ok = false; bad = n; return; } k.push_back(x); } if (k.size() == 1 && k[0].shift) k.insert(k.begin(), Key{VK_LSHIFT, false}); for (auto& x : k) sendKey(x, false); }
  ~Held() { if (ok) for (size_t i = k.size(); i--;) sendKey(k[i], true); }
};
// The person may still be holding down the keys of our own shortcut: letters typed into that would turn into commands. A key that seems to be stuck is waited for only once.
inline void letGo() {
  static bool stuck = false; auto held = [] { for (int k : {VK_CONTROL, VK_SHIFT, VK_MENU, VK_LWIN, VK_RWIN}) if (GetAsyncKeyState(k) & 0x8000) return true; return false; };
  if (!held()) { stuck = false; return; } if (stuck) return; double t = nowMs(); while (held() && !stopped()) { if (nowMs() - t > 600) { stuck = true; return; } waitMs(4); }
}
inline std::string pressKeys(const std::string& combo, int repeat) {
  for (auto& n : splitKeys(combo)) { Key x; if (!keyOf(n, x)) return "unknown key: " + n; }
  for (int r = 0; r < std::max(1, std::min(100, repeat)); r++) { if (stopped()) return "cancelled"; { Held h(combo); } if (r + 1 < repeat) waitMs(8); } return "";
}
inline std::string typeText(const std::string& t, double cps) {
  std::wstring w = u16(t); std::vector<INPUT> in; double gap = cps > 0 ? 1000.0 / cps : 0; int inBurst = 0;
  auto uni = [&](wchar_t c, bool up) { INPUT i{}; i.type = INPUT_KEYBOARD; i.ki.wScan = c; i.ki.dwFlags = KEYEVENTF_UNICODE | (up ? KEYEVENTF_KEYUP : 0); i.ki.dwExtraInfo = SLIP_MAGIC; in.push_back(i); };
  auto flush = [&] { if (!in.empty()) SendInput((UINT)in.size(), in.data(), sizeof(INPUT)); in.clear(); };
  for (size_t i = 0; i < w.size(); i++) {
    if (stopped()) { return "cancelled"; } wchar_t c = w[i]; if (c == L'\r') continue;
    if (c == L'\n' || c == L'\t') { flush(); Key k; keyOf(c == L'\n' ? "enter" : "tab", k); sendKey(k, false); sendKey(k, true); waitMs(2); continue; }
    uni(c, false); uni(c, true); bool pair = c >= 0xD800 && c < 0xDC00;
    if (gap > 0 && !pair) { flush(); waitMs(gap); } else if (++inBurst >= 12 && !pair) { flush(); inBurst = 0; waitMs(1.5); }
  }
  flush(); return "";
}
