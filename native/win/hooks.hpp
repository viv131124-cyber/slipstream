// Watches for the person's own mouse and keyboard so they always win over the agent.
// Nothing typed is recorded or reported: only "the person did something", Esc, and Tab while a question is open.
#pragma once
#include "common.hpp"

// Our layer on the screen never gets a click itself. A press on something of ours is taken out of the stream right here, and the app is told: this way the layer can never keep a click from the windows behind it, and never takes the keyboard.
inline std::mutex g_boxM; inline std::vector<RECT> g_boxes;  // the parts of our own drawing that can be pressed
inline bool overUs(POINT p) { std::lock_guard<std::mutex> l(g_boxM); for (auto& b : g_boxes) if (PtInRect(&b, p)) return true; return false; }

inline void noteFront(HWND h); inline int keepOnTop();

struct Hooks {
  std::thread th; DWORD tid = 0; HHOOK m = nullptr, k = nullptr; static inline POINT last{-1, -1}; static inline double moved = 0, movedT = 0, lastEsc = 0, lastEscAt = 0; static inline bool tabDown = false, escDown = false;
  static inline int held = 0, count = 0; static inline double downT = -1e9, dragT = 0; static inline POINT downP{-1, -1};  /* the buttons that went down on something of ours, and how often in a row */
  static int button(WPARAM w) { return w == WM_LBUTTONDOWN || w == WM_LBUTTONUP ? 1 : w == WM_RBUTTONDOWN || w == WM_RBUTTONUP ? 2 : w == WM_MBUTTONDOWN || w == WM_MBUTTONUP ? 4 : 0; }
  static void press(const char* what, POINT p) { g_out.json(W().k("ev").v("press").k("what").v(what).k("x").v((int)p.x).k("y").v((int)p.y).k("n").v(std::max(1, count)).done()); }

  static bool aside(DWORD k) { return (k >= VK_VOLUME_MUTE && k <= VK_MEDIA_PLAY_PAUSE) || k == VK_SNAPSHOT || k == 0xFF || k == VK_CAPITAL || k == VK_NUMLOCK; }  // volume, media, screenshots, brightness: nobody wants to stop the work with those
  static void user(const char* kind) {
    double t = nowMs(); g_lastUser = t; if (*kind == 'k' || *kind == 'c') g_lastHit = t; if (!g_agentBusy) return; stopAll(); g_agentBusy = false;  // stop at once, here, without waiting for the app
    g_out.json(W().k("ev").v("user").k("kind").v(kind).done());
  }
  static LRESULT CALLBACK mouse(int c, WPARAM w, LPARAM l) {
    seenT = GetTickCount(); if (c == HC_ACTION) {
      auto* e = (MSLLHOOKSTRUCT*)l; const int b = button(w); const bool down = w == WM_LBUTTONDOWN || w == WM_RBUTTONDOWN || w == WM_MBUTTONDOWN; if (e->dwExtraInfo == SLIP_MAGIC) { last = e->pt; moved = 0; }
      else if (held && w == WM_MOUSEMOVE) { const double t = nowMs(); if ((held & 1) && t - dragT >= 8) { dragT = t; press("drag", e->pt); } last = e->pt; }  // for everybody else the mouse only moves
      else if (b && !down && (held & b)) { held &= ~b; if (b == 1) press("up", e->pt); return 1; }
      else if (down && overUs(e->pt)) { if (b == 1) { if (held & 1) press("up", e->pt);  /* its release was missed */ const double t = nowMs(); count = t - downT <= GetDoubleClickTime() && std::abs(e->pt.x - downP.x) <= GetSystemMetrics(SM_CXDOUBLECLK) && std::abs(e->pt.y - downP.y) <= GetSystemMetrics(SM_CYDOUBLECLK) ? count + 1 : 1; downT = t; downP = e->pt; press("down", e->pt); } held |= b; return 1; }
      else if (w == WM_MOUSEMOVE) { double t = nowMs(); if (t - movedT > 250) moved = 0; movedT = t; if (last.x >= 0) moved += std::abs(e->pt.x - last.x) + std::abs(e->pt.y - last.y); last = e->pt; if (moved > 24) { moved = 0; user("move"); } }  // a nudge of the desk is not a takeover
      else if (down) { if (!isOwn(WindowFromPoint(e->pt))) user("click"); } else if (w == WM_MOUSEWHEEL) user("wheel");
    }
    return CallNextHookEx(nullptr, c, w, l);
  }
  static LRESULT CALLBACK key(int c, WPARAM w, LPARAM l) {
    seenT = GetTickCount(); if (c == HC_ACTION) {
      auto* e = (KBDLLHOOKSTRUCT*)l;
      if (e->dwExtraInfo != SLIP_MAGIC) {
        bool down = w == WM_KEYDOWN || w == WM_SYSKEYDOWN;
        if (e->vkCode == VK_TAB && g_confirmArmed && !(GetAsyncKeyState(VK_MENU) & 0x8000)) { if (down && !tabDown) { tabDown = true; g_out.json(W().k("ev").v("tab").done()); } if (!down) tabDown = false; return 1; }  // this Tab answers us, not the app
        if (e->vkCode == VK_TAB && tabDown && !down) { tabDown = false; return 1; }
        if (e->vkCode == VK_ESCAPE && !down && escDown) { escDown = false; return 1; } if (e->vkCode == VK_ESCAPE && down && escDown) return 1;  // the rest of an Esc that answered us
        if (down && e->vkCode == VK_ESCAPE) { const bool ours = g_confirmArmed; const DWORD ago = GetTickCount() - e->time; const double t = nowMs(), late = ago < 5000 ? ago : 0, at = t - late; /* on a busy computer the news of a key comes late, and two presses would seem to lie further apart than they do: Windows notes when it was pressed */ const bool twice = t - lastEsc < 1000 || at - lastEscAt < 1000; lastEsc = twice ? 0 : t; lastEscAt = twice ? 0 : at; if (twice) { stopAll(); g_agentBusy = false; } g_out.json(W().k("ev").v("esc").k("twice").v(twice).k("late").v((int)late).done()); if (ours) { escDown = true; return 1; } }  // "Esc to skip" must not also close the draft behind it
        else if (down && e->vkCode != VK_LCONTROL && e->vkCode != VK_RCONTROL && e->vkCode != VK_LSHIFT && e->vkCode != VK_RSHIFT && e->vkCode != VK_LMENU && e->vkCode != VK_RMENU && e->vkCode != VK_LWIN && e->vkCode != VK_RWIN && !aside(e->vkCode) && !isOwn(GetForegroundWindow())) user("key");
      }
    }
    return CallNextHookEx(nullptr, c, w, l);
  }
  static void CALLBACK front(HWINEVENTHOOK, DWORD, HWND h, LONG, LONG, DWORD, DWORD) { noteFront(h); keepOnTop(); }
  // Windows takes a watcher away without a word when it was too slow a few times: on a computer that was stuck for some seconds, or that has slept. Esc would never arrive again. So once a second its last sign of life is compared with what Windows itself knows about the last input.
  // Input for a program with administrator rights never arrives here, and that is no reason to begin anew every second: each time in a row it waits longer.
  static inline Hooks* self = nullptr; static inline DWORD seenT = 0, setT = 0, waitT = 1000;
  bool set() { if (m) UnhookWindowsHookEx(m); if (k) UnhookWindowsHookEx(k); m = SetWindowsHookExW(WH_MOUSE_LL, mouse, GetModuleHandleW(nullptr), 0); k = SetWindowsHookExW(WH_KEYBOARD_LL, key, GetModuleHandleW(nullptr), 0); setT = GetTickCount(); return m && k; }
  static void CALLBACK check(HWND, UINT, UINT_PTR, DWORD) {
    LASTINPUTINFO i{}; i.cbSize = sizeof i; if (!self || !GetLastInputInfo(&i)) return; const DWORD from = (LONG)(seenT - setT) > 0 ? seenT : setT; if ((LONG)(seenT - setT) > 0) waitT = 1000; if ((LONG)(i.dwTime - from) < 700 || GetTickCount() - setT < waitT) return;
    const bool again = (LONG)(seenT - setT) <= 0; waitT = again ? std::min<DWORD>(60000, waitT * 2) : 1000; self->set(); if (!again) g_out.json(W().k("ev").v("warn").k("what").v("Windows had switched off the watching of the keys: on again").done());
  }
  // The person's shortcut. Windows reports it again and again while the keys are held, unless the one who asks for it says otherwise (MOD_NOREPEAT): so it is asked for here. It also arrives in front of a program with administrator rights, where the watcher above hears nothing.
  // The new one is tried first: when another program has it, the one before stays ours.
  enum : UINT { HOT = WM_APP + 7 }; static inline int hotId = 0; static inline WPARAM hotWhat = 0; static inline std::atomic<DWORD> app{0};
  static void hot(WPARAM what, int id) { bool ok = hotId && what == hotWhat; if (!ok) { const int next = hotId == 1 ? 2 : 1; ok = RegisterHotKey(nullptr, next, HIWORD(what) | MOD_NOREPEAT, LOWORD(what)) != 0; if (ok) { if (hotId) UnregisterHotKey(nullptr, hotId); hotId = next; hotWhat = what; } } W w; w.k("ok").v(ok); if (!ok) w.k("err").v("another program has it"); g_out.json(w.k("id").v(id).done()); }
  bool askHot(UINT mods, UINT key, int id) { for (int n = 0; n < 200; n++) { if (tid && PostThreadMessageW(tid, HOT, MAKEWPARAM(key, mods), id)) return true; Sleep(5); } return false; }  // right after the start there is nobody yet who takes it
  void start() {
    th = std::thread([this] { SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL); tid = GetCurrentThreadId(); self = this; set(); SetTimer(nullptr, 0, 1000, check); HWINEVENTHOOK fh = SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, nullptr, front, 0, 0, WINEVENT_OUTOFCONTEXT);
      if (!m || !k) g_out.json(W().k("ev").v("warn").k("what").v("input watching is not available").done()); MSG x; while (GetMessageW(&x, nullptr, 0, 0) > 0) { if (!x.hwnd && x.message == HOT) hot(x.wParam, (int)x.lParam); else if (!x.hwnd && x.message == WM_HOTKEY) { if (HIWORD(hotWhat) & MOD_ALT) nobodysKey(); if (app) AllowSetForegroundWindow(app);  /* Windows lets only the one come to the front that the person has just called, and that is this helper now */ g_out.json(W().k("ev").v("hotkey").done()); } else { TranslateMessage(&x); DispatchMessageW(&x); } } if (hotId) UnregisterHotKey(nullptr, hotId); if (fh) UnhookWinEvent(fh); if (m) UnhookWindowsHookEx(m); if (k) UnhookWindowsHookEx(k); });
  }
  void stop() { if (tid) PostThreadMessageW(tid, WM_QUIT, 0, 0); if (th.joinable()) th.join(); }
};
