// Watches for the person's own mouse and keyboard, so that they always win over the agent.
// Nothing typed is recorded or reported: only "the person did something", Esc, and Tab while a question is open.
#pragma once
#include "common.hpp"
#include "apps.hpp"

inline std::atomic<double> g_lastUser{0};
inline std::mutex g_boxM; inline std::vector<RECT> g_boxes;  // the parts of our own drawing that can be pressed
inline bool overUs(POINT p) { std::lock_guard<std::mutex> l(g_boxM); for (auto& b : g_boxes) if (inside(b, p)) return true; return false; }
// The same for a window of ours that is no drawing.
inline bool isOurs(POINT p) { if (overUs(p)) return true; const uint32_t id = hitAt(p); return id && pidOfWindow(id) == g_us; }

struct Watch {
  std::thread th; CFRunLoopRef loop = nullptr; CFMachPortRef tap = nullptr, out = nullptr; std::atomic<bool> up{false}, over{false}; POINT last{-1, -1}; bool had = false; double moved = 0, movedT = 0, lastEsc = 0; bool tabDown = false, escDown = false;

  void user(const char* kind) {
    const double t = nowMs(); g_lastUser = t; if (!g_agentBusy) return; stopAll(); g_agentBusy = false;  // stop at once, here, without waiting for the app
    g_out.json(W().k("ev").v("user").k("kind").v(kind).done());
  }
  CGEventRef on(CGEventType t, CGEventRef e) {
    if (t == kCGEventTapDisabledByTimeout || t == kCGEventTapDisabledByUserInput) { if (tap) CGEventTapEnable(tap, true); return e; } const bool ours = ourMark(CGEventGetIntegerValueField(e, kCGEventSourceUserData)); const CGPoint c = CGEventGetLocation(e); const POINT p{(LONG)std::lround(c.x), (LONG)std::lround(c.y)};
    switch (t) {
      case kCGEventMouseMoved: case kCGEventLeftMouseDragged: case kCGEventRightMouseDragged: case kCGEventOtherMouseDragged:
        if (ours) { last = p; had = true; moved = 0; return e; } { const double n = nowMs(); if (n - movedT > 250) moved = 0; movedT = n; if (had) moved += std::abs(p.x - last.x) + std::abs(p.y - last.y); last = p; had = true; if (moved > 24) { moved = 0; user("move"); } } return e;  // a nudge of the desk is not a takeover
      case kCGEventLeftMouseDown: case kCGEventRightMouseDown: case kCGEventOtherMouseDown: if (!ours && !(g_agentBusy ? isOurs(p) : overUs(p))) user("click"); return e;
      case kCGEventScrollWheel: if (!ours) user("wheel"); return e;
      case kCGEventKeyDown: case kCGEventKeyUp: {
        if (ours) return e; const bool down = t == kCGEventKeyDown; const int64_t k = CGEventGetIntegerValueField(e, kCGKeyboardEventKeycode); const CGEventFlags f = CGEventGetFlags(e); const bool mods = f & (kCGEventFlagMaskCommand | kCGEventFlagMaskControl | kCGEventFlagMaskAlternate);
        if (k == 48 && g_confirmArmed && !mods) { if (down && !tabDown) { tabDown = true; g_out.json(W().k("ev").v("tab").done()); } if (!down) tabDown = false; return nullptr; }  // this Tab answers us, not the app
        if (k == 48 && tabDown && !down) { tabDown = false; return nullptr; } if (k == 53 && !down && escDown) { escDown = false; return nullptr; } if (k == 53 && down && escDown) return nullptr;  // the rest of an Esc that answered us
        if (down && k == 53) { if (CGEventGetIntegerValueField(e, kCGKeyboardEventAutorepeat)) return e; const bool answer = g_confirmArmed; const double n = nowMs(); const bool twice = n - lastEsc < 1000; lastEsc = twice ? 0 : n; if (twice) { stopAll(); g_agentBusy = false; } g_out.json(W().k("ev").v("esc").k("twice").v(twice).done()); if (answer) { escDown = true; return nullptr; } }  // "Esc to skip" must not also close the draft behind it
        else if (down && !g_barKeys) user("key"); return e;
      }
      default: return e;
    }
  }
  // Our own keys on their way out of the system, right before the program gets them.
  static CGEventRef leaving(CGEventTapProxy, CGEventType t, CGEventRef e, void* w) { if (t == kCGEventTapDisabledByTimeout || t == kCGEventTapDisabledByUserInput) { auto o = (Watch*)w; if (o->out) CGEventTapEnable(o->out, true); return e; } const int64_t u = CGEventGetIntegerValueField(e, kCGEventSourceUserData); if (ourMark(u) && (u >> 32) > g_passed) g_passed = u >> 32; return e; }
  static CGEventRef cb(CGEventTapProxy, CGEventType t, CGEventRef e, void* w) { return ((Watch*)w)->on(t, e); }
  void start() {
    th = std::thread([this] { quick(); loop = CFRunLoopGetCurrent(); const CGEventMask m = CGEventMaskBit(kCGEventMouseMoved) | CGEventMaskBit(kCGEventLeftMouseDragged) | CGEventMaskBit(kCGEventRightMouseDragged) | CGEventMaskBit(kCGEventOtherMouseDragged) | CGEventMaskBit(kCGEventLeftMouseDown) | CGEventMaskBit(kCGEventRightMouseDown) | CGEventMaskBit(kCGEventOtherMouseDown) | CGEventMaskBit(kCGEventScrollWheel) | CGEventMaskBit(kCGEventKeyDown) | CGEventMaskBit(kCGEventKeyUp);
      while (!over) { tap = CGEventTapCreate(kCGHIDEventTap, kCGHeadInsertEventTap, kCGEventTapOptionDefault, m, cb, this); if (tap) break; if (!over) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 1.0, false), waitMs(over ? 0 : 400); }  // not allowed yet: they may be in the settings right now
      if (!tap) return; CFRunLoopSourceRef s = CFMachPortCreateRunLoopSource(nullptr, tap, 0); CFRunLoopAddSource(loop, s, kCFRunLoopCommonModes); CGEventTapEnable(tap, true); up = true; out = CGEventTapCreate(kCGAnnotatedSessionEventTap, kCGTailAppendEventTap, kCGEventTapOptionListenOnly, CGEventMaskBit(kCGEventKeyDown) | CGEventMaskBit(kCGEventKeyUp), leaving, this); if (out) { CFRunLoopSourceRef o = CFMachPortCreateRunLoopSource(nullptr, out, 0); CFRunLoopAddSource(loop, o, kCFRunLoopCommonModes); CFRelease(o); CGEventTapEnable(out, true); g_counted = true; } while (!over) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 1.0, false); CGEventTapEnable(tap, false); CFRelease(s); CFMachPortInvalidate(tap); CFRelease(tap); });
  }
  void stop() { over = true; if (loop) CFRunLoopStop(loop); if (th.joinable()) th.detach(); }
};
