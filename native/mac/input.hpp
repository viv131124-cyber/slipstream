// The hands: mouse and keyboard. Every event carries SLIP_MAGIC, so that watching the person's input knows that it is ours.
#pragma once
#include "common.hpp"
#import <Carbon/Carbon.h>
#import <IOKit/hidsystem/ev_keymap.h>

// A source of its own: keys that the person happens to hold down are not mixed into what we send, and their input is not held back meanwhile.
inline CGEventSourceRef src() { static CGEventSourceRef s = [] { CGEventSourceRef x = CGEventSourceCreate(kCGEventSourceStatePrivate); if (x) { CGEventSourceSetUserData(x, SLIP_MAGIC); CGEventSourceSetLocalEventsSuppressionInterval(x, 0); } return x; }(); return s; }
inline void post(CGEventRef e) { if (!e) return; const CGEventType t = CGEventGetType(e); const int64_t n = t == kCGEventKeyDown || t == kCGEventKeyUp ? ++g_sent : 0; CGEventSetIntegerValueField(e, kCGEventSourceUserData, SLIP_MAGIC | (n << 32)); CGEventPost(kCGHIDEventTap, e); CFRelease(e); }
inline POINT pointer() { CGEventRef e = CGEventCreate(nullptr); CGPoint p = CGEventGetLocation(e); CFRelease(e); return {(LONG)std::lround(p.x), (LONG)std::lround(p.y)}; }

// --- mouse
struct Btn { CGMouseButton b; CGEventType down, up, drag; };
inline Btn button(const std::string& b) { if (b == "right") return {kCGMouseButtonRight, kCGEventRightMouseDown, kCGEventRightMouseUp, kCGEventRightMouseDragged}; if (b == "middle") return {kCGMouseButtonCenter, kCGEventOtherMouseDown, kCGEventOtherMouseUp, kCGEventOtherMouseDragged}; return {kCGMouseButtonLeft, kCGEventLeftMouseDown, kCGEventLeftMouseUp, kCGEventLeftMouseDragged}; }
inline std::atomic<int> g_down{-1};  // the button that is held down right now: moving is dragging then
inline void moveTo(double x, double y) { const int d = g_down; const Btn b = button(d == kCGMouseButtonRight ? "right" : d == kCGMouseButtonCenter ? "middle" : "left"); post(CGEventCreateMouseEvent(src(), d < 0 ? kCGEventMouseMoved : b.drag, CGPointMake(x, y), d < 0 ? kCGMouseButtonLeft : b.b)); }
inline void press(const Btn& b, POINT p, bool down, int count = 1, CGEventFlags f = 0) { CGEventRef e = CGEventCreateMouseEvent(src(), down ? b.down : b.up, CGPointMake(p.x, p.y), b.b); if (!e) return; CGEventSetIntegerValueField(e, kCGMouseEventClickState, count); CGEventSetFlags(e, f); g_down = down ? (int)b.b : -1; post(e); }
inline bool glide(int x, int y, double ms) {
  POINT a = pointer(); if (ms < 8 || (a.x == x && a.y == y)) { moveTo(x, y); return !stopped(); } const double t0 = nowMs();
  for (;;) { if (stopped()) return false; const double t = std::min(1.0, (nowMs() - t0) / ms), e = 1 - std::pow(1 - t, 3); moveTo(a.x + (x - a.x) * e, a.y + (y - a.y) * e); if (t >= 1) return true; waitMs(6); }
}

// --- keys. Where a letter is depends on the keyboard layout, so the layout is asked, and again whenever it is changed.
struct Key { CGKeyCode code = 0; CGEventFlags mod = 0; bool shift = false; int media = -1; const char* dock = nullptr; };
struct Layout { std::map<UniChar, std::pair<CGKeyCode, bool>> at; };
inline std::mutex g_layM; inline Layout g_lay;
inline void readLayout() {  // main thread only
  Layout n; CF<TISInputSourceRef> k(TISCopyCurrentASCIICapableKeyboardLayoutInputSource()); CFDataRef d = k ? (CFDataRef)TISGetInputSourceProperty(k.p, kTISPropertyUnicodeKeyLayoutData) : nullptr; if (!d) return; const UCKeyboardLayout* l = (const UCKeyboardLayout*)CFDataGetBytePtr(d);
  for (int sh = 0; sh < 2; sh++) for (CGKeyCode c = 0; c < 128; c++) { if ((c >= 65 && c <= 92) || c == 95 || c >= 96) continue; /* the number pad and the function keys */ UInt32 dead = 0; UniChar u[4]; UniCharCount m = 0; if (UCKeyTranslate(l, c, kUCKeyActionDown, sh ? 2 : 0, LMGetKbdType(), kUCKeyTranslateNoDeadKeysMask, &dead, 4, &m, u) == noErr && m == 1 && u[0] > 32 && !n.at.count(u[0])) n.at[u[0]] = {c, sh == 1}; }
  std::lock_guard<std::mutex> g(g_layM); g_lay = n;
}
inline bool keyOf(std::string k, Key& out) {
  std::transform(k.begin(), k.end(), k.begin(), ::tolower); const CGEventFlags cmd = kCGEventFlagMaskCommand | 0x8, ctrl = kCGEventFlagMaskControl | 0x1, opt = kCGEventFlagMaskAlternate | 0x20, sh = kCGEventFlagMaskShift | 0x2, fn = kCGEventFlagMaskSecondaryFn;
  static const std::map<std::string, Key> m = {
    {"cmd", {55, cmd}}, {"command", {55, cmd}}, {"win", {55, cmd}}, {"super", {55, cmd}}, {"meta", {55, cmd}}, {"ctrl", {59, ctrl}}, {"control", {59, ctrl}}, {"alt", {58, opt}}, {"option", {58, opt}}, {"shift", {56, sh}}, {"fn", {63, fn}},
    {"enter", {36}}, {"return", {36}}, {"tab", {48}}, {"space", {49}}, {"backspace", {51}}, {"esc", {53}}, {"escape", {53}}, {"delete", {117}}, {"insert", {114}}, {"home", {115}}, {"end", {119}}, {"pageup", {116}}, {"pagedown", {121}}, {"left", {123}}, {"right", {124}}, {"down", {125}}, {"up", {126}}, {"capslock", {57}}, {"kp_enter", {76}}, {"kp_add", {69}}, {"kp_subtract", {78}}, {"kp_multiply", {67}}, {"kp_divide", {75}},
    {"f1", {122}}, {"f2", {120}}, {"f3", {99}}, {"f4", {118}}, {"f5", {96}}, {"f6", {97}}, {"f7", {98}}, {"f8", {100}}, {"f9", {101}}, {"f10", {109}}, {"f11", {103}}, {"f12", {111}}, {"f13", {105}}, {"f14", {107}}, {"f15", {113}}, {"f16", {106}}, {"f17", {64}}, {"f18", {79}}, {"f19", {80}}, {"f20", {90}},
    {"playpause", {0, 0, false, NX_KEYTYPE_PLAY}}, {"nexttrack", {0, 0, false, NX_KEYTYPE_NEXT}}, {"prevtrack", {0, 0, false, NX_KEYTYPE_PREVIOUS}}, {"volumeup", {0, 0, false, NX_KEYTYPE_SOUND_UP}}, {"volumedown", {0, 0, false, NX_KEYTYPE_SOUND_DOWN}}, {"volumemute", {0, 0, false, NX_KEYTYPE_MUTE}}, {"brightnessup", {0, 0, false, NX_KEYTYPE_BRIGHTNESS_UP}}, {"brightnessdown", {0, 0, false, NX_KEYTYPE_BRIGHTNESS_DOWN}}, {"showdesktop", {0, 0, false, -1, "com.apple.showdesktop.awake"}}, {"missioncontrol", {0, 0, false, -1, "com.apple.expose.awake"}} };
  auto i = m.find(k); if (i != m.end()) { out = i->second; return true; } static const std::map<std::string, std::string> named = {{"plus", "+"}, {"minus", "-"}, {"equal", "="}, {"comma", ","}, {"period", "."}, {"slash", "/"}}; auto a = named.find(k); if (a != named.end()) k = a->second;
  NSString* s = ns(k); if (s.length != 1) return false; const UniChar c = [s characterAtIndex:0]; std::lock_guard<std::mutex> g(g_layM); auto w = g_lay.at.find(c); if (w == g_lay.at.end() && c == '+') w = g_lay.at.find('='); if (w == g_lay.at.end()) return false; out = {w->second.first, 0, w->second.second}; return true;
}
inline void mediaKey(int k, bool up) { @autoreleasepool { NSEvent* e = [NSEvent otherEventWithType:NSEventTypeSystemDefined location:NSZeroPoint modifierFlags:(up ? 0xb00 : 0xa00) timestamp:0 windowNumber:0 context:nil subtype:8 data1:((k << 16) | ((up ? 0xb : 0xa) << 8)) data2:-1]; CGEventRef c = e.CGEvent; if (c) post((CGEventRef)CFRetain(c)); } }
// The arrows, Home, F5 and so on carry marks of their own that programs look at, so ours are added to what macOS puts there.
inline void sendKey(const Key& k, bool up, CGEventFlags f) {
  if (k.media >= 0) return mediaKey(k.media, up); if (k.dock) { typedef void (*F)(CFStringRef, int); static F f_ = (F)dlsym(RTLD_DEFAULT, "CoreDockSendNotification"); if (f_ && !up) f_((__bridge CFStringRef)ns(k.dock), 0); return; }  /* these have no key of their own on every keyboard */ CGEventRef e = CGEventCreateKeyboardEvent(src(), k.code, !up); if (!e) return; if (k.mod) CGEventSetType(e, kCGEventFlagsChanged);
  CGEventFlags own = CGEventGetFlags(e) & (kCGEventFlagMaskNumericPad | kCGEventFlagMaskSecondaryFn | kCGEventFlagMaskNonCoalesced); CGEventSetFlags(e, k.mod ? f | kCGEventFlagMaskNonCoalesced : f | own); post(e);
}
inline std::vector<std::string> splitKeys(const std::string& s) { std::vector<std::string> v; std::string c; for (size_t i = 0; i < s.size(); i++) { if (s[i] == '+' && !c.empty()) { v.push_back(c); c.clear(); } else if (s[i] != ' ') c += s[i]; } if (!c.empty()) v.push_back(c); return v; }
inline bool isAll(const std::string& s) { auto k = splitKeys(s); for (auto& x : k) std::transform(x.begin(), x.end(), x.begin(), ::tolower); if (k.size() != 2) return false; if (k[0] == "a") std::swap(k[0], k[1]); return k[1] == "a" && (k[0] == "cmd" || k[0] == "command" || k[0] == "win" || k[0] == "super" || k[0] == "meta"); }
struct Held {  // presses keys now and always lets go of them, even when cancelled
  std::vector<Key> k; bool ok = true; std::string bad; CGEventFlags f = 0;
  explicit Held(const std::string& combo) {
    for (auto& n : splitKeys(combo)) { Key x; if (!keyOf(n, x)) { ok = false; bad = n; return; } k.push_back(x); } bool mods = false; for (auto& x : k) if (x.mod) mods = true; for (size_t i = 0; i < k.size(); i++) if (k[i].shift && !mods) { Key s; keyOf("shift", s); k.insert(k.begin() + (long)i, s); break; }
    std::stable_sort(k.begin(), k.end(), [](const Key& a, const Key& b) { return (a.mod != 0) > (b.mod != 0); }); for (auto& x : k) { f |= x.mod; sendKey(x, false, f); }
  }
  ~Held() { if (ok) for (size_t i = k.size(); i--;) { f &= ~k[i].mod; for (size_t j = 0; j < i; j++) f |= k[j].mod; sendKey(k[i], true, f); } }
};
// The person may still be holding down the keys of our own shortcut: letters typed into that would turn into commands. A key that seems to be stuck is waited for only once.
inline void letGo() {
  static bool stuck = false; auto held = [] { return (CGEventSourceFlagsState(kCGEventSourceStateHIDSystemState) & (kCGEventFlagMaskCommand | kCGEventFlagMaskControl | kCGEventFlagMaskAlternate | kCGEventFlagMaskShift)) != 0; };
  if (!held()) { stuck = false; return; } if (stuck) return; const double t = nowMs(); while (held() && !stopped()) { if (nowMs() - t > 600) { stuck = true; return; } waitMs(4); }
}
inline pid_t activePid();  // apps.hpp
#define ELSEWHERE "another window came to the front in the middle of typing"
// Letters go as text, not as keys, so they are right on every keyboard layout and in every language. One event can carry up to twenty of them.
inline std::string typeIn(const std::string& t, double gap, int most) {
  NSString* s = [[ns(t) stringByReplacingOccurrencesOfString:@"\r\n" withString:@"\n"] stringByReplacingOccurrencesOfString:@"\r" withString:@"\n"]; const NSUInteger n = s.length; const pid_t to = activePid(); Key enter, tab; keyOf("enter", enter); keyOf("tab", tab);
  for (NSUInteger i = 0; i < n;) {
    if (stopped()) return "cancelled"; if (activePid() != to) { waitMs(20); if (activePid() != to) return ELSEWHERE; } const unichar c = [s characterAtIndex:i];
    if (c == '\n' || c == '\t') { const Key& k = c == '\n' ? enter : tab; waitMs(2); sendKey(k, false, 0); sendKey(k, true, 0); i++; waitMs(std::max(gap, 4.0)); continue; }
    NSUInteger e = i; while (e < n && (int)(e - i) < most) { const unichar x = [s characterAtIndex:e]; if (x == '\n' || x == '\t') break; const NSRange r = [s rangeOfComposedCharacterSequenceAtIndex:e]; if (NSMaxRange(r) - i > 20 && e > i) break; e = NSMaxRange(r); if (e - i >= 20) break; }  /* letters that belong together stay together: an emoji can be made of several */
    unichar u[64]; const NSUInteger m = std::min<NSUInteger>(e - i, 64); [s getCharacters:u range:NSMakeRange(i, m)]; for (int up = 0; up < 2; up++) { CGEventRef k = CGEventCreateKeyboardEvent(src(), 0, !up); if (!k) return "macOS would not type"; CGEventSetFlags(k, 0); CGEventKeyboardSetUnicodeString(k, m, u); post(k); } i += m; waitMs(gap > 0 ? gap : 3);
  } return "";
}
inline std::string pressKeys(const std::string& combo, int repeat) {
  for (auto& n : splitKeys(combo)) { Key x; if (!keyOf(n, x)) return "unknown key: " + n; } repeat = std::max(1, std::min(100, repeat));
  /* While somebody dictates, a word can turn out to be another one a moment later: then it is taken back, with all that came after it. One letter at a time that would be half a second for a few words, so eight go at once. */
  if (combo == "backspace" && repeat > 3) { Key k; keyOf("backspace", k); const pid_t to = activePid(); for (int r = 0; r < repeat; r++) { if (r % 8 == 0) { if (stopped()) return "cancelled"; if (activePid() != to) { waitMs(20); if (activePid() != to) return ELSEWHERE; } } sendKey(k, false, 0); sendKey(k, true, 0); if (r % 8 == 7) waitMs(4); } return ""; }
  for (int r = 0; r < repeat; r++) { if (stopped()) return "cancelled"; { Held h(combo); waitMs(h.k.size() > 1 ? 10 : 3); } if (r + 1 < repeat) waitMs(8); } return "";
}
