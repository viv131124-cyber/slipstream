// A stand-in for a chat app on the Mac: a program of its own whose window shows chat.html.
#import <AppKit/AppKit.h>
// Only what is used here: some installations of Apple's tools miss headers that WebKit.h wants.
@interface WKWebView : NSView
- (id)loadFileURL:(NSURL*)u allowingReadAccessToURL:(NSURL*)r;
@end
@interface Chat : NSObject <NSApplicationDelegate> { NSWindow* w; WKWebView* v; } @end
@implementation Chat
- (void)applicationDidFinishLaunching:(NSNotification*)n {
  const NSRect s = NSScreen.mainScreen.visibleFrame; w = [[NSWindow alloc] initWithContentRect:NSMakeRect(60, NSMaxY(s) - 640, 900, 600) styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable backing:NSBackingStoreBuffered defer:NO]; w.releasedWhenClosed = NO; w.title = @"WhatsApp";
  v = [[WKWebView alloc] initWithFrame:w.contentView.bounds]; v.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable; [w.contentView addSubview:v]; NSURL* u = [NSURL fileURLWithPath:NSProcessInfo.processInfo.environment[@"CHAT_PAGE"] ?: [NSBundle.mainBundle pathForResource:@"chat" ofType:@"html"]]; [v loadFileURL:u allowingReadAccessToURL:u.URLByDeletingLastPathComponent];
  NSMenu* bar = [NSMenu new]; NSMenuItem* one = [bar addItemWithTitle:@"WhatsApp" action:nil keyEquivalent:@""]; one.submenu = [NSMenu new]; [one.submenu addItemWithTitle:@"Quit WhatsApp" action:@selector(terminate:) keyEquivalent:@"q"]; NSApp.mainMenu = bar; [w makeKeyAndOrderFront:nil]; [w makeFirstResponder:v]; [NSApp activateIgnoringOtherApps:YES];
}
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication*)a { return YES; }
@end
int main() { @autoreleasepool { [NSApplication sharedApplication]; [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular]; static Chat* c = [Chat new]; NSApp.delegate = c; [NSApp run]; } return 0; }
