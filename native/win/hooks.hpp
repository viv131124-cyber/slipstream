// Watches for the person's own mouse and keyboard so they always win over the agent.
// Nothing typed is recorded or reported: only "the person did something", Esc, and Tab while a question is open.
#pragma once
#include "common.hpp"

inline std::atomic<double> g_lastUser{0};
inline void noteFront(HWND h);

struct Hooks {
  std::thread th; DWORD tid = 0; HHOOK m = nullptr, k = nullptr; static inline POINT last{-1, -1}; static inline double moved = 0, movedT = 0, lastTold = 0, lastEsc = 0; static inline bool tabDown = false, escDown = false;

  static bool aside(DWORD k) { return (k >= VK_VOLUME_MUTE && k <= VK_MEDIA_PLAY_PAUSE) || k == VK_SNAPSHOT || k == 0xFF || k == VK_CAPITAL || k == VK_NUMLOCK; }  // volume, media, screenshots, brightness: nobody wants to stop the work with those
  static void user(const char* kind) {
    double t = nowMs(); g_lastUser = t; if (!g_agentBusy) return; stopAll(); g_agentBusy = false;  // stop at once, here, without waiting for the app
    if (t - lastTold > 150) { lastTold = t; g_out.json(W().k("ev").v("user").k("kind").v(kind).done()); }
  }
  static LRESULT CALLBACK mouse(int c, WPARAM w, LPARAM l) {
    if (c == HC_ACTION) {
      auto* e = (MSLLHOOKSTRUCT*)l; if (e->dwExtraInfo == SLIP_MAGIC) { last = e->pt; moved = 0; }
      else if (w == WM_MOUSEMOVE) { double t = nowMs(); if (t - movedT > 250) moved = 0; movedT = t; if (last.x >= 0) moved += std::abs(e->pt.x - last.x) + std::abs(e->pt.y - last.y); last = e->pt; if (moved > 24) { moved = 0; user("move"); } }  // a nudge of the desk is not a takeover
      else if (w == WM_LBUTTONDOWN || w == WM_RBUTTONDOWN || w == WM_MBUTTONDOWN) { if (!isOwn(WindowFromPoint(e->pt))) user("click"); } else if (w == WM_MOUSEWHEEL) user("wheel");
    }
    return CallNextHookEx(nullptr, c, w, l);
  }
  static LRESULT CALLBACK key(int c, WPARAM w, LPARAM l) {
    if (c == HC_ACTION) {
      auto* e = (KBDLLHOOKSTRUCT*)l;
      if (e->dwExtraInfo != SLIP_MAGIC) {
        bool down = w == WM_KEYDOWN || w == WM_SYSKEYDOWN;
        if (e->vkCode == VK_TAB && g_confirmArmed && !(GetAsyncKeyState(VK_MENU) & 0x8000)) { if (down && !tabDown) { tabDown = true; g_out.json(W().k("ev").v("tab").done()); } if (!down) tabDown = false; return 1; }  // this Tab answers us, not the app
        if (e->vkCode == VK_TAB && tabDown && !down) { tabDown = false; return 1; }
        if (e->vkCode == VK_ESCAPE && !down && escDown) { escDown = false; return 1; } if (e->vkCode == VK_ESCAPE && down && escDown) return 1;  // the rest of an Esc that answered us
        if (down && e->vkCode == VK_ESCAPE) { const bool ours = g_confirmArmed; double t = nowMs(); bool twice = t - lastEsc < 1000; lastEsc = twice ? 0 : t; if (twice) { stopAll(); g_agentBusy = false; } g_out.json(W().k("ev").v("esc").k("twice").v(twice).done()); if (ours) { escDown = true; return 1; } }  // "Esc to skip" must not also close the draft behind it
        else if (down && e->vkCode != VK_LCONTROL && e->vkCode != VK_RCONTROL && e->vkCode != VK_LSHIFT && e->vkCode != VK_RSHIFT && e->vkCode != VK_LMENU && e->vkCode != VK_RMENU && e->vkCode != VK_LWIN && e->vkCode != VK_RWIN && !aside(e->vkCode) && !isOwn(GetForegroundWindow())) user("key");
      }
    }
    return CallNextHookEx(nullptr, c, w, l);
  }
  static void CALLBACK front(HWINEVENTHOOK, DWORD, HWND h, LONG, LONG, DWORD, DWORD) { noteFront(h); }
  void start() {
    th = std::thread([this] { SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL); tid = GetCurrentThreadId(); m = SetWindowsHookExW(WH_MOUSE_LL, mouse, GetModuleHandleW(nullptr), 0); k = SetWindowsHookExW(WH_KEYBOARD_LL, key, GetModuleHandleW(nullptr), 0); HWINEVENTHOOK fh = SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, nullptr, front, 0, 0, WINEVENT_OUTOFCONTEXT);
      if (!m || !k) g_out.json(W().k("ev").v("warn").k("what").v("input watching is not available").done()); MSG x; while (GetMessageW(&x, nullptr, 0, 0) > 0) { TranslateMessage(&x); DispatchMessageW(&x); } if (fh) UnhookWinEvent(fh); if (m) UnhookWindowsHookEx(m); if (k) UnhookWindowsHookEx(k); });
  }
  void stop() { if (tid) PostThreadMessageW(tid, WM_QUIT, 0, 0); if (th.joinable()) th.join(); }
};
