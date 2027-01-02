// Watches for the person's own mouse and keyboard, so that they always win over the agent.
// Nothing typed is recorded or reported: only "the person did something", Esc, and Tab while a question is open.
#pragma once
#include <mach/mach_time.h>
#include "common.hpp"
#include "apps.hpp"

// Our layer on the screen never gets a click itself: macOS gives the keyboard to whatever is clicked and would not take it back from us, so what they type next would reach nobody. So a press on something of ours is taken out of the stream right here, and the app is told.
inline std::mutex g_boxM; inline std::vector<RECT> g_boxes;  // the parts of our own drawing that can be pressed
inline bool overUs(POINT p) { std::lock_guard<std::mutex> l(g_boxM); for (auto& b : g_boxes) if (inside(b, p)) return true; return false; }
// The same for a window of ours that is no drawing.
inline bool isOurs(POINT p) { if (overUs(p)) return true; const uint32_t id = hitAt(p); return id && pidOfWindow(id) == g_us; }

// How long ago was it pressed? On a busy computer the news of a key comes late, and two presses of Esc would seem to lie further apart than they do. macOS notes the moment in the event: in nanoseconds or in ticks of its clock, depending on who made the event.
inline double lateBy(CGEventRef e) { const uint64_t s = CGEventGetTimestamp(e); if (!s) return 0; static const mach_timebase_info_data_t b = [] { mach_timebase_info_data_t x{}; mach_timebase_info(&x); return x; }(); const double n = nowMs(); for (const double t : {(double)s / 1e6, (double)s * b.numer / b.denom / 1e6}) if (n - t > -50 && n - t < 5000) return std::max(0.0, n - t); return 0; }

struct Watch {
  std::thread th; CFRunLoopRef loop = nullptr; CFMachPortRef tap = nullptr, out = nullptr; std::atomic<bool> up{false}, over{false}; POINT last{-1, -1}; bool had = false; double moved = 0, movedT = 0, lastEsc = 0, lastEscAt = 0; bool tabDown = false, escDown = false; int held = 0; double dragT = 0;  /* the buttons that went down on something of ours */

  void user(const char* kind) {
    const double t = nowMs(); g_lastUser = t; if (*kind == 'k' || *kind == 'c') g_lastHit = t; if (!g_agentBusy) return; stopAll(); g_agentBusy = false;  // stop at once, here, without waiting for the app
    g_out.json(W().k("ev").v("user").k("kind").v(kind).done());
  }
  void press(const char* what, POINT p, CGEventRef e) { g_out.json(W().k("ev").v("press").k("what").v(what).k("x").v((int)p.x).k("y").v((int)p.y).k("n").v(std::max(1, (int)CGEventGetIntegerValueField(e, kCGMouseEventClickState))).done()); }
  CGEventRef on(CGEventType t, CGEventRef e) {
    if (t == kCGEventTapDisabledByTimeout || t == kCGEventTapDisabledByUserInput) { if (tap) CGEventTapEnable(tap, true); return e; } const bool ours = ourMark(CGEventGetIntegerValueField(e, kCGEventSourceUserData)); const CGPoint c = CGEventGetLocation(e); const POINT p{(LONG)std::lround(c.x), (LONG)std::lround(c.y)};
    if (!ours && held) switch (t) {  // the rest of a press that began on something of ours
      case kCGEventLeftMouseDragged: if ((held & 1) && nowMs() - dragT >= 8) { dragT = nowMs(); press("drag", p, e); } [[fallthrough]]; case kCGEventRightMouseDragged: case kCGEventOtherMouseDragged: CGEventSetType(e, kCGEventMouseMoved); return e;  // for everybody else the mouse only moves
      case kCGEventMouseMoved: if (held & 1) press("up", p, e); held = 0; break;  // no button is down any more: its release was missed
      case kCGEventLeftMouseUp: if (held & 1) { held &= ~1; press("up", p, e); return nullptr; } break; case kCGEventRightMouseUp: if (held & 2) { held &= ~2; return nullptr; } break; case kCGEventOtherMouseUp: if (held & 4) { held &= ~4; return nullptr; } break; default: break;
    }
    switch (t) {
      case kCGEventMouseMoved: case kCGEventLeftMouseDragged: case kCGEventRightMouseDragged: case kCGEventOtherMouseDragged:
        if (ours) { last = p; had = true; moved = 0; return e; } { const double n = nowMs(); if (n - movedT > 250) moved = 0; movedT = n; if (had) moved += std::abs(p.x - last.x) + std::abs(p.y - last.y); last = p; had = true; if (moved > 24) { moved = 0; user("move"); } } return e;  // a nudge of the desk is not a takeover
      case kCGEventLeftMouseDown: case kCGEventRightMouseDown: case kCGEventOtherMouseDown: if (ours) return e; if (overUs(p)) { held |= t == kCGEventLeftMouseDown ? 1 : t == kCGEventRightMouseDown ? 2 : 4; if (t == kCGEventLeftMouseDown) press("down", p, e); return nullptr; } if (!(g_agentBusy && isOurs(p))) user("click"); return e;
      case kCGEventScrollWheel: if (!ours) user("wheel"); return e;
      case kCGEventKeyDown: case kCGEventKeyUp: {
        if (ours) return e; const bool down = t == kCGEventKeyDown; const int64_t k = CGEventGetIntegerValueField(e, kCGKeyboardEventKeycode); const CGEventFlags f = CGEventGetFlags(e); const bool mods = f & (kCGEventFlagMaskCommand | kCGEventFlagMaskControl | kCGEventFlagMaskAlternate);
        if (k == 48 && g_confirmArmed && !mods) { if (down && !tabDown) { tabDown = true; g_out.json(W().k("ev").v("tab").done()); } if (!down) tabDown = false; return nullptr; }  // this Tab answers us, not the app
        if (k == 48 && tabDown && !down) { tabDown = false; return nullptr; } if (k == 53 && !down && escDown) { escDown = false; return nullptr; } if (k == 53 && down && escDown) return nullptr;  // the rest of an Esc that answered us
        if (down && k == 53) { if (CGEventGetIntegerValueField(e, kCGKeyboardEventAutorepeat)) return e; const bool answer = g_confirmArmed; const double n = nowMs(), late = lateBy(e), at = n - late; const bool twice = n - lastEsc < 1000 || at - lastEscAt < 1000; lastEsc = twice ? 0 : n; lastEscAt = twice ? 0 : at; if (twice) { stopAll(); g_agentBusy = false; } g_out.json(W().k("ev").v("esc").k("twice").v(twice).k("late").v((int)late).done()); if (answer) { escDown = true; return nullptr; } }  // "Esc to skip" must not also close the draft behind it
        else if (down && !g_barKeys) user("key"); return e;
      }
      default: return e;
    }
  }
  // Our own keys on their way out of the system, right before the program gets them.
  static CGEventRef leaving(CGEventTapProxy, CGEventType t, CGEventRef e, void* w) { if (t == kCGEventTapDisabledByTimeout || t == kCGEventTapDisabledByUserInput) { auto o = (Watch*)w; if (o->out) CGEventTapEnable(o->out, true); return e; } const int64_t u = CGEventGetIntegerValueField(e, kCGEventSourceUserData); if (ourMark(u) && (u >> 32) > g_passed) g_passed = u >> 32; return e; }
  static CGEventRef cb(CGEventTapProxy, CGEventType t, CGEventRef e, void* w) { return ((Watch*)w)->on(t, e); }
  void start() {
    th = std::thread([this] { quick(); loop = CFRunLoopGetCurrent(); const CGEventMask m = CGEventMaskBit(kCGEventMouseMoved) | CGEventMaskBit(kCGEventLeftMouseDragged) | CGEventMaskBit(kCGEventRightMouseDragged) | CGEventMaskBit(kCGEventOtherMouseDragged) | CGEventMaskBit(kCGEventLeftMouseDown) | CGEventMaskBit(kCGEventRightMouseDown) | CGEventMaskBit(kCGEventOtherMouseDown) | CGEventMaskBit(kCGEventLeftMouseUp) | CGEventMaskBit(kCGEventRightMouseUp) | CGEventMaskBit(kCGEventOtherMouseUp) | CGEventMaskBit(kCGEventScrollWheel) | CGEventMaskBit(kCGEventKeyDown) | CGEventMaskBit(kCGEventKeyUp);
      while (!over) { tap = CGEventTapCreate(kCGHIDEventTap, kCGHeadInsertEventTap, kCGEventTapOptionDefault, m, cb, this); if (tap) break; if (!over) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 1.0, false), waitMs(over ? 0 : 400); }  // not allowed yet: they may be in the settings right now
      if (!tap) return; CFRunLoopSourceRef s = CFMachPortCreateRunLoopSource(nullptr, tap, 0); CFRunLoopAddSource(loop, s, kCFRunLoopCommonModes); CGEventTapEnable(tap, true); up = true; out = CGEventTapCreate(kCGAnnotatedSessionEventTap, kCGTailAppendEventTap, kCGEventTapOptionListenOnly, CGEventMaskBit(kCGEventKeyDown) | CGEventMaskBit(kCGEventKeyUp), leaving, this); if (out) { CFRunLoopSourceRef o = CFMachPortCreateRunLoopSource(nullptr, out, 0); CFRunLoopAddSource(loop, o, kCFRunLoopCommonModes); CFRelease(o); CGEventTapEnable(out, true); g_counted = true; } while (!over) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 1.0, false); CGEventTapEnable(tap, false); CFRelease(s); CFMachPortInvalidate(tap); CFRelease(tap); });
  }
  void stop() { over = true; if (loop) CFRunLoopStop(loop); if (th.joinable()) th.detach(); }
};
