// For the tests on a Mac: plays the person at the keyboard and the mouse (their input carries no mark of ours), or, as `person stray [top]`, another program whose window comes up at the wrong moment.
#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#include <dlfcn.h>
#include <iostream>
#include <map>
#include <sstream>
#include <string>
#include <unistd.h>
#include <vector>

@interface Pad : NSView { @public int clicks, slow; NSMutableString* text; } @end
@implementation Pad
- (BOOL)acceptsFirstResponder { return YES; } - (BOOL)acceptsFirstMouse:(NSEvent*)e { return YES; }
- (void)tell { self.window.title = [NSString stringWithFormat:@"stray %d [%@]", clicks, text]; std::cout << self.window.title.UTF8String << std::endl; }
- (void)mouseDown:(NSEvent*)e { clicks++; [self tell]; } - (void)rightMouseDown:(NSEvent*)e { clicks++; [self tell]; }
- (void)keyDown:(NSEvent*)e { if (slow > 0) { usleep(slow * 1000); slow = 0; } [text appendString:e.characters ?: @""]; [self tell]; }
- (void)drawRect:(NSRect)r { [NSColor.systemOrangeColor setFill]; NSRectFill(r); }
@end

static void send(CGEventRef e) { CGEventPost(kCGHIDEventTap, e); CFRelease(e); }
// The questions of macOS: "UserNotificationCenter", "Allow". Without a button: what is written in its windows.
static NSString* text(AXUIElementRef e, CFStringRef k) { CFTypeRef v = nullptr; NSString* s = nil; if (AXUIElementCopyAttributeValue(e, k, &v) == kAXErrorSuccess && v) { if (CFGetTypeID(v) == CFStringGetTypeID()) s = [(__bridge NSString*)v copy]; CFRelease(v); } return s; }
static bool walk(AXUIElementRef e, NSString* want, NSMutableArray* said, int deep) {
  NSString *role = text(e, kAXRoleAttribute), *t = text(e, kAXTitleAttribute), *v = text(e, kAXValueAttribute); if (t.length) [said addObject:t]; if (v.length && ![v isEqual:t]) [said addObject:v]; if (want && [role isEqual:@"AXButton"] && [t isEqual:want]) return AXUIElementPerformAction(e, kAXPressAction) == kAXErrorSuccess;
  CFTypeRef c = nullptr; bool hit = false; if (deep < 12 && AXUIElementCopyAttributeValue(e, kAXChildrenAttribute, &c) == kAXErrorSuccess && c) { for (id x in (__bridge NSArray*)c) if (walk((__bridge AXUIElementRef)x, want, said, deep + 1)) { hit = true; break; } CFRelease(c); } return hit;
}
// Where the box of such a question is ("enter your password"): its middle. The keyboard is put into it as well.
static bool box(AXUIElementRef e, int deep, CGPoint& p) {
  if ([text(e, kAXRoleAttribute) isEqual:@"AXTextField"]) { CFTypeRef a = nullptr, b = nullptr; CGPoint o = CGPointZero; CGSize s = CGSizeZero; if (AXUIElementCopyAttributeValue(e, kAXPositionAttribute, &a) == kAXErrorSuccess && AXUIElementCopyAttributeValue(e, kAXSizeAttribute, &b) == kAXErrorSuccess) { AXValueGetValue((AXValueRef)a, kAXValueTypeCGPoint, &o); AXValueGetValue((AXValueRef)b, kAXValueTypeCGSize, &s); } if (a) CFRelease(a); if (b) CFRelease(b); AXUIElementSetAttributeValue(e, kAXFocusedAttribute, kCFBooleanTrue); p = CGPointMake(o.x + s.width / 2, o.y + s.height / 2); return s.width > 0; }
  CFTypeRef c = nullptr; bool hit = false; if (deep < 12 && AXUIElementCopyAttributeValue(e, kAXChildrenAttribute, &c) == kAXErrorSuccess && c) { for (id x in (__bridge NSArray*)c) if (box((__bridge AXUIElementRef)x, deep + 1, p)) { hit = true; break; } CFRelease(c); } return hit;
}
static std::string field(const std::string& who) {
  CGPoint p = CGPointZero; bool hit = false; for (NSRunningApplication* a in NSWorkspace.sharedWorkspace.runningApplications) if (!hit && [a.executableURL.lastPathComponent isEqual:@(who.c_str())]) { AXUIElementRef e = AXUIElementCreateApplication(a.processIdentifier); CFTypeRef w = nullptr; if (AXUIElementCopyAttributeValue(e, kAXWindowsAttribute, &w) == kAXErrorSuccess && w) { for (id x in (__bridge NSArray*)w) if (!hit) hit = box((__bridge AXUIElementRef)x, 0, p); CFRelease(w); } CFRelease(e); }
  return hit ? std::to_string((int)p.x) + " " + std::to_string((int)p.y) : "no box";
}
// Where a button of such a question is: its middle.
static bool knob(AXUIElementRef e, NSString* want, int deep, CGPoint& p) {
  if ([text(e, kAXRoleAttribute) isEqual:@"AXButton"] && [text(e, kAXTitleAttribute) isEqual:want]) { CFTypeRef a = nullptr, b = nullptr; CGPoint o = CGPointZero; CGSize s = CGSizeZero; if (AXUIElementCopyAttributeValue(e, kAXPositionAttribute, &a) == kAXErrorSuccess && AXUIElementCopyAttributeValue(e, kAXSizeAttribute, &b) == kAXErrorSuccess) { AXValueGetValue((AXValueRef)a, kAXValueTypeCGPoint, &o); AXValueGetValue((AXValueRef)b, kAXValueTypeCGSize, &s); } if (a) CFRelease(a); if (b) CFRelease(b); p = CGPointMake(o.x + s.width / 2, o.y + s.height / 2); return s.width > 0; }
  CFTypeRef c = nullptr; bool hit = false; if (deep < 12 && AXUIElementCopyAttributeValue(e, kAXChildrenAttribute, &c) == kAXErrorSuccess && c) { for (id x in (__bridge NSArray*)c) if (knob((__bridge AXUIElementRef)x, want, deep + 1, p)) { hit = true; break; } CFRelease(c); } return hit;
}
static std::string spot(const std::string& who, const std::string& button) {
  CGPoint p = CGPointZero; bool hit = false; for (NSRunningApplication* a in NSWorkspace.sharedWorkspace.runningApplications) if (!hit && [a.executableURL.lastPathComponent isEqual:@(who.c_str())]) { AXUIElementRef e = AXUIElementCreateApplication(a.processIdentifier); CFTypeRef w = nullptr; if (AXUIElementCopyAttributeValue(e, kAXWindowsAttribute, &w) == kAXErrorSuccess && w) { for (id x in (__bridge NSArray*)w) if (!hit) hit = knob((__bridge AXUIElementRef)x, @(button.c_str()), 0, p); CFRelease(w); } CFRelease(e); }
  return hit ? std::to_string((int)p.x) + " " + std::to_string((int)p.y) : "no button";
}
static std::string question(const std::string& who, const std::string& button) {
  NSMutableArray* said = [NSMutableArray array]; bool hit = false; for (NSRunningApplication* a in NSWorkspace.sharedWorkspace.runningApplications) if ([a.executableURL.lastPathComponent isEqual:@(who.c_str())]) { AXUIElementRef e = AXUIElementCreateApplication(a.processIdentifier); CFTypeRef w = nullptr; if (AXUIElementCopyAttributeValue(e, kAXWindowsAttribute, &w) == kAXErrorSuccess && w) { for (id x in (__bridge NSArray*)w) if (!hit) hit = walk((__bridge AXUIElementRef)x, button.empty() ? nil : @(button.c_str()), said, 0); CFRelease(w); } CFRelease(e); }
  std::string s = [[said componentsJoinedByString:@" | "] stringByReplacingOccurrencesOfString:@"\n" withString:@" "].UTF8String; return button.empty() ? s : hit ? "pressed" : "no such button: " + s;
}
int main(int argc, char** argv) {
  @autoreleasepool {
    if (argc > 1 && std::string(argv[1]) == "stray") {
      const std::string how = argc > 2 ? argv[2] : ""; const bool top = how == "top"; const int hang = how == "hang" && argc > 3 ? atoi(argv[3]) : -1;  /* hang: a smaller window that reaches down behind the Dock, with so much of it to be seen above it */ [NSApplication sharedApplication]; [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular]; NSRect s = NSScreen.mainScreen.frame; NSWindow* w = [[NSWindow alloc] initWithContentRect:hang < 0 ? NSMakeRect(20, s.size.height - 700, 900, 620) : NSMakeRect((s.size.width - 260) / 2, 200, 260, 420) styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable backing:NSBackingStoreBuffered defer:NO]; Pad* p = [[Pad alloc] initWithFrame:NSMakeRect(0, 0, hang < 0 ? 900 : 260, hang < 0 ? 620 : 420)]; p->text = [NSMutableString new]; p->slow = how == "slow" && argc > 3 ? atoi(argv[3]) : 0;  /* slow: at the first letter it stands still for so many milliseconds */ w.contentView = p; w.releasedWhenClosed = NO; if (top) w.level = NSFloatingWindowLevel; [w makeKeyAndOrderFront:nil]; if (hang >= 0) [w setFrameOrigin:NSMakePoint((s.size.width - 260) / 2, NSScreen.mainScreen.visibleFrame.origin.y + hang - 420)]; [w makeFirstResponder:p]; [p tell]; [NSApp activateIgnoringOtherApps:YES]; signal(SIGUSR1, SIG_IGN); dispatch_source_t up = dispatch_source_create(DISPATCH_SOURCE_TYPE_SIGNAL, SIGUSR1, 0, dispatch_get_main_queue()); dispatch_source_set_event_handler(up, ^{ [w orderFrontRegardless]; }); dispatch_resume(up);  /* on top of everything, while another program stays the active one */ [NSApp run]; return 0;
    }
    static const std::map<std::string, CGKeyCode> codes = {{"esc", 53}, {"tab", 48}, {"space", 49}, {"enter", 36}, {"a", 0}, {"s", 1}, {"n", 45}, {"w", 13}, {"q", 12}, {"x", 7}, {"v", 9}, {"f", 3}, {"left", 123}, {"right", 124}, {"cmd", 55}, {"shift", 56}, {"alt", 58}, {"ctrl", 59}}; static const std::map<std::string, CGEventFlags> mods = {{"cmd", kCGEventFlagMaskCommand}, {"shift", kCGEventFlagMaskShift}, {"alt", kCGEventFlagMaskAlternate}, {"ctrl", kCGEventFlagMaskControl}};
    CGEventSourceRef src = CGEventSourceCreate(kCGEventSourceStateHIDSystemState); auto key = [&](const std::string& k, bool down, CGEventFlags f) { auto i = codes.find(k); if (i == codes.end()) return; CGEventRef e = CGEventCreateKeyboardEvent(src, i->second, down); if (mods.count(k)) CGEventSetType(e, kCGEventFlagsChanged); CGEventSetFlags(e, f); send(e); usleep(6000); };
    auto press = [&](const std::vector<std::string>& k, int ms) { CGEventFlags f = 0; for (auto& x : k) { if (mods.count(x)) f |= mods.at(x); key(x, true, f); } usleep(ms * 1000); for (size_t i = k.size(); i--;) { if (mods.count(k[i])) f &= ~mods.at(k[i]); key(k[i], false, f); } };
    std::string line; while (std::getline(std::cin, line)) {
      std::istringstream in(line); std::string op; in >> op; if (op == "keys" || op == "hold") { int ms = 12; if (op == "hold") in >> ms; std::vector<std::string> k; std::string x; while (in >> x) k.push_back(x); press(k, ms); }
      else if (op == "wiggle") { CGEventRef e = CGEventCreate(nullptr); CGPoint p = CGEventGetLocation(e); CFRelease(e); for (int i = 0; i < 12; i++) { p.x += 6; p.y += i % 2 ? 4 : -4; CGEventRef m = CGEventCreateMouseEvent(src, kCGEventMouseMoved, p, kCGMouseButtonLeft); CGEventSetIntegerValueField(m, kCGMouseEventDeltaX, 6); send(m); usleep(8000); } }
      else if (op == "click") { double a, b; in >> a >> b; CGPoint p = CGPointMake(a, b); send(CGEventCreateMouseEvent(src, kCGEventMouseMoved, p, kCGMouseButtonLeft)); usleep(20000); send(CGEventCreateMouseEvent(src, kCGEventLeftMouseDown, p, kCGMouseButtonLeft)); usleep(20000); send(CGEventCreateMouseEvent(src, kCGEventLeftMouseUp, p, kCGMouseButtonLeft)); }
      else if (op == "move") { double a, b; in >> a >> b; send(CGEventCreateMouseEvent(src, kCGEventMouseMoved, CGPointMake(a, b), kCGMouseButtonLeft)); usleep(20000); }
      else if (op == "drag") { double a, b, c, d; in >> a >> b >> c >> d; auto m = [&](CGEventType t, double x, double y) { send(CGEventCreateMouseEvent(src, t, CGPointMake(x, y), kCGMouseButtonLeft)); }; m(kCGEventMouseMoved, a, b); usleep(200000); m(kCGEventLeftMouseDown, a, b); usleep(250000); for (int i = 1; i <= 40; i++) { m(kCGEventLeftMouseDragged, a + (c - a) * i / 40, b + (d - b) * i / 40); usleep(16000); } usleep(500000); m(kCGEventLeftMouseUp, c, d); }
      else if (op == "place") { double x, y; in >> x >> y; AXUIElementRef e = AXUIElementCreateApplication(NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier); CFTypeRef w = nullptr; if (AXUIElementCopyAttributeValue(e, kAXFocusedWindowAttribute, &w) == kAXErrorSuccess && w) { CGPoint o = CGPointMake(x, y); AXValueRef v = AXValueCreate(kAXValueTypeCGPoint, &o); AXUIElementSetAttributeValue((AXUIElementRef)w, kAXPositionAttribute, v); CFRelease(v); CFRelease(w); } CFRelease(e); }  /* moves the window in front */
      else if (op == "dark") { int on = 0; in >> on; void* h = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY); void (*f)(bool) = h ? (void (*)(bool))dlsym(h, "SLSSetAppearanceThemeLegacy") : nullptr; if (f) f(on != 0); }
      else if (op == "press") { CGEventRef e = CGEventCreate(nullptr); const CGPoint p = CGEventGetLocation(e); CFRelease(e); send(CGEventCreateMouseEvent(src, kCGEventLeftMouseDown, p, kCGMouseButtonLeft)); usleep(20000); send(CGEventCreateMouseEvent(src, kCGEventLeftMouseUp, p, kCGMouseButtonLeft)); }
      else if (op == "type") { std::string t; std::getline(in, t); if (!t.empty() && t[0] == ' ') t.erase(0, 1); NSString* s = [NSString stringWithUTF8String:t.c_str()]; for (NSUInteger i = 0; i < s.length; i++) { const UniChar c = [s characterAtIndex:i]; for (int up = 0; up < 2; up++) { CGEventRef e = CGEventCreateKeyboardEvent(src, c == ' ' ? 49 : 0, !up); CGEventSetFlags(e, 0); CGEventKeyboardSetUnicodeString(e, 1, &c); send(e); usleep(5000); } } }
      else if (op == "who") {  /* who has the keyboard, and who is in front? */
        typedef OSStatus (*K)(ProcessSerialNumber*, Boolean*); typedef OSStatus (*G)(ProcessSerialNumber*); typedef OSStatus (*P)(const ProcessSerialNumber*, pid_t*); void* h = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY); if (auto c = h ? (int (*)())dlsym(h, "SLSMainConnectionID") : nullptr) c(); K k = h ? (K)dlsym(h, "SLPSGetKeyFocusProcess") : nullptr; G g = (G)dlsym(RTLD_DEFAULT, "GetFrontProcess"); P p = (P)dlsym(RTLD_DEFAULT, "GetProcessPID"); ProcessSerialNumber a{0, 0}, b{0, 0}; Boolean o = 0; pid_t ka = 0, fb = 0, ax = 0; const int r = k ? k(&a, &o) : -1; if (p && !r) p(&a, &ka); if (g && p && g(&b) == noErr) p(&b, &fb);
        static AXUIElementRef all = AXUIElementCreateSystemWide(); CFTypeRef f = nullptr, role = nullptr; if (AXUIElementCopyAttributeValue(all, kAXFocusedUIElementAttribute, &f) == kAXErrorSuccess && f) { AXUIElementGetPid((AXUIElementRef)f, &ax); AXUIElementCopyAttributeValue((AXUIElementRef)f, kAXRoleAttribute, &role); } auto name = [](pid_t x) { NSString* n = [NSRunningApplication runningApplicationWithProcessIdentifier:x].localizedName; return std::string(n ? n.UTF8String : "-"); };
        std::cout << "key " << name(ka) << " (" << r << "," << (int)o << "), front " << name(fb) << ", ax " << name(ax) << " " << (role && CFGetTypeID(role) == CFStringGetTypeID() ? ((__bridge NSString*)role).UTF8String : "-") << std::endl; if (f) CFRelease(f); if (role) CFRelease(role); continue; }
      else if (op == "shown") {  /* how many large windows of a program can be seen, also those that stay on top of all others */
        std::string who; double high = 300; in >> who >> high; if (high <= 0) high = 300; int n = 0; CFArrayRef l = CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID); for (NSDictionary* d in (__bridge NSArray*)l) { CGRect r; if ([d[(id)kCGWindowOwnerName] isEqual:@(who.c_str())] && [d[(id)kCGWindowAlpha] doubleValue] > 0.05 && CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)d[(id)kCGWindowBounds], &r) && r.size.height > high) n++; } if (l) CFRelease(l); std::cout << n << std::endl; continue; }
      else if (op == "field") { std::string who; in >> who; [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.02]]; std::cout << field(who) << std::endl; continue; }
      else if (op == "spot") { std::string who, b; in >> who; std::getline(in, b); if (!b.empty()) b.erase(0, 1); [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.02]]; std::cout << spot(who, b) << std::endl; continue; }
      else if (op == "question") { std::string who, b; in >> who; for (char& c : who) if (c == '_') c = ' '; std::getline(in, b); if (!b.empty()) b.erase(0, 1); [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.02]]; std::cout << question(who, b) << std::endl; continue; }
      else if (op == "wheel") send(CGEventCreateScrollWheelEvent(src, kCGScrollEventUnitPixel, 1, -40));
      std::cout << "ok" << std::endl;
    }
  } return 0;
}
