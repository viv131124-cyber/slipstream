// For the tests on a Mac: plays the person at the keyboard and the mouse (their input carries no mark of ours), or, as `person stray [top]`, another program whose window comes up at the wrong moment.
#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#include <iostream>
#include <map>
#include <sstream>
#include <string>
#include <unistd.h>
#include <vector>

@interface Pad : NSView { @public int clicks; NSMutableString* text; } @end
@implementation Pad
- (BOOL)acceptsFirstResponder { return YES; } - (BOOL)acceptsFirstMouse:(NSEvent*)e { return YES; }
- (void)tell { self.window.title = [NSString stringWithFormat:@"stray %d [%@]", clicks, text]; std::cout << self.window.title.UTF8String << std::endl; }
- (void)mouseDown:(NSEvent*)e { clicks++; [self tell]; } - (void)rightMouseDown:(NSEvent*)e { clicks++; [self tell]; }
- (void)keyDown:(NSEvent*)e { [text appendString:e.characters ?: @""]; [self tell]; }
- (void)drawRect:(NSRect)r { [NSColor.systemOrangeColor setFill]; NSRectFill(r); }
@end

static void send(CGEventRef e) { CGEventPost(kCGHIDEventTap, e); CFRelease(e); }
int main(int argc, char** argv) {
  @autoreleasepool {
    if (argc > 1 && std::string(argv[1]) == "stray") {
      const bool top = argc > 2; [NSApplication sharedApplication]; [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular]; NSRect s = NSScreen.mainScreen.frame; NSWindow* w = [[NSWindow alloc] initWithContentRect:NSMakeRect(20, s.size.height - 700, 900, 620) styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable backing:NSBackingStoreBuffered defer:NO]; Pad* p = [[Pad alloc] initWithFrame:NSMakeRect(0, 0, 900, 620)]; p->text = [NSMutableString new]; w.contentView = p; w.releasedWhenClosed = NO; if (top) w.level = NSFloatingWindowLevel; [w makeKeyAndOrderFront:nil]; [w makeFirstResponder:p]; [p tell]; [NSApp activateIgnoringOtherApps:YES]; [NSApp run]; return 0;
    }
    static const std::map<std::string, CGKeyCode> codes = {{"esc", 53}, {"tab", 48}, {"space", 49}, {"enter", 36}, {"a", 0}, {"s", 1}, {"n", 45}, {"w", 13}, {"q", 12}, {"x", 7}, {"left", 123}, {"right", 124}, {"cmd", 55}, {"shift", 56}, {"alt", 58}, {"ctrl", 59}}; static const std::map<std::string, CGEventFlags> mods = {{"cmd", kCGEventFlagMaskCommand}, {"shift", kCGEventFlagMaskShift}, {"alt", kCGEventFlagMaskAlternate}, {"ctrl", kCGEventFlagMaskControl}};
    CGEventSourceRef src = CGEventSourceCreate(kCGEventSourceStateHIDSystemState); auto key = [&](const std::string& k, bool down, CGEventFlags f) { auto i = codes.find(k); if (i == codes.end()) return; CGEventRef e = CGEventCreateKeyboardEvent(src, i->second, down); if (mods.count(k)) CGEventSetType(e, kCGEventFlagsChanged); CGEventSetFlags(e, f); send(e); usleep(6000); };
    auto press = [&](const std::vector<std::string>& k, int ms) { CGEventFlags f = 0; for (auto& x : k) { if (mods.count(x)) f |= mods.at(x); key(x, true, f); } usleep(ms * 1000); for (size_t i = k.size(); i--;) { if (mods.count(k[i])) f &= ~mods.at(k[i]); key(k[i], false, f); } };
    std::string line; while (std::getline(std::cin, line)) {
      std::istringstream in(line); std::string op; in >> op; if (op == "keys" || op == "hold") { int ms = 12; if (op == "hold") in >> ms; std::vector<std::string> k; std::string x; while (in >> x) k.push_back(x); press(k, ms); }
      else if (op == "wiggle") { CGEventRef e = CGEventCreate(nullptr); CGPoint p = CGEventGetLocation(e); CFRelease(e); for (int i = 0; i < 12; i++) { p.x += 6; p.y += i % 2 ? 4 : -4; CGEventRef m = CGEventCreateMouseEvent(src, kCGEventMouseMoved, p, kCGMouseButtonLeft); CGEventSetIntegerValueField(m, kCGMouseEventDeltaX, 6); send(m); usleep(8000); } }
      else if (op == "click") { double a, b; in >> a >> b; CGPoint p = CGPointMake(a, b); send(CGEventCreateMouseEvent(src, kCGEventMouseMoved, p, kCGMouseButtonLeft)); usleep(20000); send(CGEventCreateMouseEvent(src, kCGEventLeftMouseDown, p, kCGMouseButtonLeft)); usleep(20000); send(CGEventCreateMouseEvent(src, kCGEventLeftMouseUp, p, kCGMouseButtonLeft)); }
      else if (op == "move") { double a, b; in >> a >> b; send(CGEventCreateMouseEvent(src, kCGEventMouseMoved, CGPointMake(a, b), kCGMouseButtonLeft)); usleep(20000); }
      else if (op == "press") { CGEventRef e = CGEventCreate(nullptr); const CGPoint p = CGEventGetLocation(e); CFRelease(e); send(CGEventCreateMouseEvent(src, kCGEventLeftMouseDown, p, kCGMouseButtonLeft)); usleep(20000); send(CGEventCreateMouseEvent(src, kCGEventLeftMouseUp, p, kCGMouseButtonLeft)); }
      else if (op == "wheel") send(CGEventCreateScrollWheelEvent(src, kCGScrollEventUnitPixel, 1, -40));
      std::cout << "ok" << std::endl;
    }
  } return 0;
}
