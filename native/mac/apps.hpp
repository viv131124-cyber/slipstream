// Apps, links, files, windows and the volume on the Mac.
#pragma once
#include "common.hpp"
#include "input.hpp"
#import <AudioToolbox/AudioToolbox.h>
#import <CoreAudio/CoreAudio.h>

// --- the names and windows of other programs come through the Accessibility interface of macOS. One frozen program must not freeze us, so nobody is waited for long.
extern "C" AXError _AXUIElementGetWindow(AXUIElementRef, CGWindowID*) __attribute__((weak_import));
inline CGWindowID axWindowId(AXUIElementRef e) { CGWindowID w = 0; if (e && _AXUIElementGetWindow && _AXUIElementGetWindow(e, &w) == kAXErrorSuccess) return w; return 0; }
inline std::mutex g_axM; inline std::map<pid_t, AXUIElementRef> g_axApps;
inline AXUIElementRef axApp(pid_t p) { std::lock_guard<std::mutex> l(g_axM); auto i = g_axApps.find(p); if (i != g_axApps.end()) return i->second; AXUIElementRef e = AXUIElementCreateApplication(p); AXUIElementSetMessagingTimeout(e, 0.6f); return g_axApps[p] = e; }
inline CF<CFTypeRef> axGet(AXUIElementRef e, CFStringRef a) { CF<CFTypeRef> v; if (e) AXUIElementCopyAttributeValue(e, a, v.out()); return v; }
inline CF<CFTypeRef> axAsk(AXUIElementRef e, CFStringRef a, CFTypeRef p) { CF<CFTypeRef> v; if (e && p) AXUIElementCopyParameterizedAttributeValue(e, a, p, v.out()); return v; }
inline bool isEl(CFTypeRef v) { return v && CFGetTypeID(v) == AXUIElementGetTypeID(); }
inline std::string axStr(AXUIElementRef e, CFStringRef a) { auto v = axGet(e, a); return str(v.p); }
inline bool axYes(CFTypeRef v) { return v && CFGetTypeID(v) == CFBooleanGetTypeID() && CFBooleanGetValue((CFBooleanRef)v); }
inline bool axRect(AXUIElementRef e, RECT& r) { auto p = axGet(e, kAXPositionAttribute), s = axGet(e, kAXSizeAttribute); CGPoint o; CGSize z; if (!p || !s || !AXValueGetValue((AXValueRef)p.p, kAXValueTypeCGPoint, &o) || !AXValueGetValue((AXValueRef)s.p, kAXValueTypeCGSize, &z)) return false; r = rectOf(CGRectMake(o.x, o.y, z.width, z.height)); return true; }

// --- which program is in front. Asked directly: the way through NSWorkspace only knows it a moment later.
inline std::atomic<pid_t> g_noted{0};
inline pid_t activePid() {
  typedef OSStatus (*G)(ProcessSerialNumber*); typedef OSStatus (*P)(const ProcessSerialNumber*, pid_t*); static G g = (G)dlsym(RTLD_DEFAULT, "GetFrontProcess"); static P p = (P)dlsym(RTLD_DEFAULT, "GetProcessPID"); ProcessSerialNumber n{0, 0}; pid_t id = 0; if (g && p && g(&n) == noErr && p(&n, &id) == noErr && id > 0) return id; return g_noted;
}
// Which program gets what is typed? A panel, like Spotlight or our own typing bar, has the keyboard while another program stays in front.
inline pid_t keyPid() {
  typedef OSStatus (*G)(ProcessSerialNumber*, Boolean*); typedef OSStatus (*P)(const ProcessSerialNumber*, pid_t*); static G g = [] { void* h = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY); void *f = h ? dlsym(h, "SLPSGetKeyFocusProcess") : nullptr, *c = h ? dlsym(h, "SLSMainConnectionID") : nullptr; if (c) ((int (*)())c)();  /* it only answers those who are connected to the window server */ return (G)f; }(); static P p = (P)dlsym(RTLD_DEFAULT, "GetProcessPID"); ProcessSerialNumber n{0, 0}; Boolean b = false; pid_t id = 0; return g && p && g(&n, &b) == noErr && p(&n, &id) == noErr && id > 0 ? id : 0;
}
struct Win { uint32_t id = 0; pid_t pid = 0; std::string title, exe; RECT r; int layer = 0; double alpha = 1; bool on = true; };
inline std::vector<Win> rawWindows(bool all = false) {  // from front to back, but macOS only promises that for those that can be seen (`all` = false)
  std::vector<Win> v; CF<CFArrayRef> l(CGWindowListCopyWindowInfo((all ? kCGWindowListOptionAll : kCGWindowListOptionOnScreenOnly) | kCGWindowListExcludeDesktopElements, kCGNullWindowID)); if (!l) return v;
  for (NSDictionary* d in (__bridge NSArray*)l.p) { Win w; w.id = [d[(id)kCGWindowNumber] unsignedIntValue]; w.pid = [d[(id)kCGWindowOwnerPID] intValue]; w.layer = [d[(id)kCGWindowLayer] intValue]; w.alpha = d[(id)kCGWindowAlpha] ? [d[(id)kCGWindowAlpha] doubleValue] : 1; w.on = [d[(id)kCGWindowIsOnscreen] boolValue]; CGRect r; if (CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)d[(id)kCGWindowBounds], &r)) w.r = rectOf(r); NSString *t = d[(id)kCGWindowName], *o = d[(id)kCGWindowOwnerName]; if (t) w.title = t.UTF8String ?: ""; if (o) w.exe = o.UTF8String ?: ""; v.push_back(std::move(w)); } return v;
}
// Marks that make right-to-left names readable are no part of a name ("\u200eWhatsApp").
inline std::string tidyName(std::string s) { for (const char* m : {"\u200e", "\u200f", "\u202a", "\u202c", "\u2068", "\u2069"}) for (size_t i; (i = s.find(m)) != std::string::npos;) s.erase(i, strlen(m)); return s; }
inline std::string appName(pid_t p) { NSRunningApplication* a = [NSRunningApplication runningApplicationWithProcessIdentifier:p]; NSString* n = a.localizedName; return n ? tidyName(n.UTF8String ?: "") : ""; }
inline std::string bundleOf(pid_t p) { NSString* b = [NSRunningApplication runningApplicationWithProcessIdentifier:p].bundleIdentifier; return b ? b.UTF8String : ""; }
inline bool ordinary(pid_t p) { static std::mutex m; static std::map<pid_t, std::pair<bool, double>> had; { std::lock_guard<std::mutex> l(m); auto i = had.find(p); if (i != had.end() && (i->second.first || nowMs() - i->second.second < 800)) return i->second.first; } NSRunningApplication* a = [NSRunningApplication runningApplicationWithProcessIdentifier:p]; const bool y = a && a.activationPolicy == NSApplicationActivationPolicyRegular; std::lock_guard<std::mutex> l(m); had[p] = {y, nowMs()}; return y; }
inline bool isAppWindow(const Win& w) { return w.layer == 0 && w.pid != g_us && w.alpha > 0.05 && w.r.right - w.r.left >= 60 && w.r.bottom - w.r.top >= 40 && ordinary(w.pid); }

// The window with the keyboard of a program. Browsers put small windows of their own above the real one (the address under the pointer, the list of suggestions), so the program is asked, and the order on the screen only counts when it does not say.
inline bool axFront(pid_t p, Win& w) {
  AXUIElementRef a = axApp(p); auto f = axGet(a, kAXFocusedWindowAttribute); if (!isEl(f.p)) f = axGet(a, kAXMainWindowAttribute); if (!isEl(f.p)) return false; AXUIElementRef e = (AXUIElementRef)f.p; w.id = axWindowId(e); if (!w.id) return false; w.pid = p; w.title = axStr(e, kAXTitleAttribute); axRect(e, w.r); return true;
}
inline std::atomic<pid_t> g_lastApp{0};  // where they worked before one of our own windows took over
inline Win frontWindow() {
  pid_t p = activePid(); if (p == g_us || !p) p = g_lastApp ? (pid_t)g_lastApp : p; else g_lastApp = p; Win w; w.pid = p; if (p && p != g_us) { if (axFront(p, w)) { w.exe = appName(p); return w; } }
  auto l = rawWindows(); const Win* b = nullptr; for (auto& x : l) if (x.pid == p && isAppWindow(x) && (!b || (b->title.empty() && !x.title.empty()))) { b = &x; if (!x.title.empty()) break; } if (b) { w = *b; w.exe = tidyName(w.exe); return w; }
  if (p && p != g_us) { w.exe = appName(p); w.title = w.exe; CGRect m = CGDisplayBounds(CGMainDisplayID()); w.r = rectOf(m); w.id = 0x40000000u + (uint32_t)p; return w; }  /* a program that has no window open: it still gets what is typed */ for (auto& x : l) if (isAppWindow(x)) { w = x; w.exe = tidyName(w.exe); return w; } return w;
}
// First those that can be seen, from front to back, and then the others: "go to Chrome" means the window that was used last.
inline std::vector<Win> inOrder() { std::vector<Win> v = rawWindows(); std::set<uint32_t> had; for (auto& w : v) had.insert(w.id); for (auto& w : rawWindows(true)) if (!had.count(w.id)) v.push_back(std::move(w)); return v; }
inline std::vector<Win> listWindows() {
  const Win f = frontWindow(); std::vector<Win> v; bool had = false; for (auto& w : inOrder()) { if (!isAppWindow(w)) continue; const bool front = w.id == f.id; if (!w.on && w.title.empty()) continue; if (w.on && !front && w.title.empty() && (w.r.right - w.r.left < 200 || w.r.bottom - w.r.top < 120)) continue; had = had || front; w.exe = tidyName(w.exe); if (front) { if (!f.title.empty()) w.title = f.title; v.insert(v.begin(), w); } else v.push_back(w); } if (!had && f.pid && f.id) v.insert(v.begin(), f); return v;
}
inline pid_t pidOfWindow(uint32_t win) { if (win >= 0x40000000u) return (pid_t)(win - 0x40000000u); CGWindowID one = win; const void* k[1] = {(const void*)(uintptr_t)one}; CF<CFArrayRef> q(CFArrayCreate(nullptr, k, 1, nullptr)), l(CGWindowListCreateDescriptionFromArray(q.p)); if (l && CFArrayGetCount(l.p)) { NSDictionary* d = ((__bridge NSArray*)l.p)[0]; return [d[(id)kCGWindowOwnerPID] intValue]; } return 0; }
inline CF<AXUIElementRef> axWindow(uint32_t id, pid_t p) {
  AXUIElementRef a = axApp(p); auto take = [](CFTypeRef e) { CF<AXUIElementRef> r; r.p = (AXUIElementRef)CFRetain(e); return r; }; auto f = axGet(a, kAXFocusedWindowAttribute); if (isEl(f.p) && (axWindowId((AXUIElementRef)f.p) == id || id >= 0x40000000u)) return take(f.p);
  auto l = axGet(a, kAXWindowsAttribute); if (l && CFGetTypeID(l.p) == CFArrayGetTypeID()) for (CFIndex i = 0; i < CFArrayGetCount((CFArrayRef)l.p); i++) { CFTypeRef e = CFArrayGetValueAtIndex((CFArrayRef)l.p, i); if (isEl(e) && axWindowId((AXUIElementRef)e) == id) return take(e); } return CF<AXUIElementRef>();
}

// --- bringing something to the front
// Right after a change, macOS can already call a program the active one while its window still lies under the one before. True: the first window of any program, from the front, is one of its own (or it has none).
inline bool onTop(pid_t p) { bool any = false; pid_t first = 0; for (auto& w : rawWindows()) if (isAppWindow(w)) { if (!first) first = w.pid; any = any || w.pid == p; } return !any || first == p; }
inline bool toFront(uint32_t id, pid_t p, double most = 400) {
  if (!p) p = pidOfWindow(id); if (!p) return false; auto w = axWindow(id, p); if (w) { if (axYes(axGet(w.p, kAXMinimizedAttribute).p)) AXUIElementSetAttributeValue(w.p, kAXMinimizedAttribute, kCFBooleanFalse); AXUIElementSetAttributeValue(w.p, kAXMainAttribute, kCFBooleanTrue); AXUIElementPerformAction(w.p, kAXRaiseAction); }
  NSRunningApplication* r = [NSRunningApplication runningApplicationWithProcessIdentifier:p]; if (r.hidden) [r unhide]; if (activePid() != p) { AXUIElementSetAttributeValue(axApp(p), kAXFrontmostAttribute, kCFBooleanTrue); if (activePid() != p) [r activateWithOptions:0]; }
  const double t = nowMs(); while (activePid() != p && nowMs() - t < most) waitMs(4); if (activePid() != p) return false; for (bool again = false; !onTop(p) && nowMs() - t < most;) { waitMs(8); if (!again && nowMs() - t > 120) { again = true; auto x = axWindow(id, p); if (x) AXUIElementPerformAction(x.p, kAXRaiseAction); [r activateWithOptions:NSApplicationActivateAllWindows]; } } if (!w || id >= 0x40000000u) return true; Win f; while (nowMs() - t < most) { if (axFront(p, f) && f.id == id) return true; waitMs(6); } return axFront(p, f) && f.id == id;
}
// What is typed must land in the window they work in, also right after the keyboard was with one of our own windows.
inline void keysToFront() { const pid_t p = activePid(); if (p && p != g_us) { g_lastApp = p; return; } const Win w = frontWindow(); if (w.pid && w.pid != g_us) toFront(w.id, w.pid); }

// --- the installed apps
struct App { std::string name, id; };
inline std::vector<App> listApps() {
  std::vector<App> v; std::set<std::string> had; NSFileManager* fm = NSFileManager.defaultManager; NSString* home = NSHomeDirectory();
  auto add = [&](NSString* p) { NSString* n = [fm displayNameAtPath:p]; if ([n hasSuffix:@".app"]) n = n.stringByDeletingPathExtension; std::string s = tidyName(n.UTF8String ?: ""); if (s.empty() || !had.insert(s).second) return; v.push_back({s, p.UTF8String}); };
  std::function<void(NSString*, int)> look = [&](NSString* d, int deep) { for (NSString* f in [[fm contentsOfDirectoryAtPath:d error:nil] sortedArrayUsingSelector:@selector(localizedStandardCompare:)]) { if ([f hasPrefix:@"."]) continue; NSString* p = [d stringByAppendingPathComponent:f]; if ([f.pathExtension isEqualToString:@"app"]) { add(p); continue; } BOOL dir = NO; if (deep > 0 && f.pathExtension.length == 0 ? [fm fileExistsAtPath:p isDirectory:&dir] && dir : [f hasSuffix:@".localized"] && deep > 0) look(p, deep - 1); } };
  add(@"/System/Library/CoreServices/Finder.app"); for (NSString* d in @[ @"/Applications", [home stringByAppendingPathComponent:@"Applications"], @"/System/Applications" ]) look(d, 1); return v;
}
inline bool safeFile(NSString* p) { static NSSet* s = [NSSet setWithArray:@[ @"txt", @"pdf", @"doc", @"docx", @"xls", @"xlsx", @"ppt", @"pptx", @"png", @"jpg", @"jpeg", @"heic", @"gif", @"webp", @"mp3", @"m4a", @"wav", @"mp4", @"mov", @"mkv", @"csv", @"md", @"rtf", @"html", @"pages", @"numbers", @"key" ]]; return [s containsObject:p.pathExtension.lowercaseString]; }

// A program that was just started does not always come to the front by itself. Unless they went to another one meanwhile, it is brought there as soon as it has a window.
inline void follow(pid_t from, NSString* path, pid_t known) {
  const int ep = t_epoch; std::thread([=] { quick(); t_epoch = ep; const double t0 = nowMs(); double seen = 0; pid_t p = known; while (nowMs() - t0 < 15000 && !stopped()) @autoreleasepool { const pid_t f = activePid(); if (!p && path) for (NSRunningApplication* a in NSWorkspace.sharedWorkspace.runningApplications) if ([a.bundleURL.path isEqualToString:path]) p = a.processIdentifier;
    if (p) { if (f == p) return; if (f && f != from && f != g_us) return; bool win = false; for (auto& w : rawWindows()) if (w.pid == p && w.layer == 0) win = true; if (win) { if (!seen) seen = nowMs(); if (nowMs() - seen > 120) { AXUIElementSetAttributeValue(axApp(p), kAXFrontmostAttribute, kCFBooleanTrue); waitMs(60); if (activePid() != p) [[NSRunningApplication runningApplicationWithProcessIdentifier:p] activateWithOptions:NSApplicationActivateAllWindows]; waitMs(120); } } } waitMs(15); } }).detach();
}
inline std::string openUrls(NSURL* app, NSURL* doc, NSArray* args = nil) {
  NSWorkspaceOpenConfiguration* c = [NSWorkspaceOpenConfiguration configuration]; c.activates = YES; c.promptsUserIfNeeded = YES; if (args) c.arguments = args; __block std::string why; __block pid_t pid = 0; dispatch_semaphore_t s = dispatch_semaphore_create(0); auto done = ^(NSRunningApplication* a, NSError* e) { if (e) why = e.localizedDescription.UTF8String ?: "it did not open"; if (a) pid = a.processIdentifier; dispatch_semaphore_signal(s); };
  const pid_t from = activePid(); if (doc) { if (app) [NSWorkspace.sharedWorkspace openURLs:@[ doc ] withApplicationAtURL:app configuration:c completionHandler:done]; else [NSWorkspace.sharedWorkspace openURL:doc configuration:c completionHandler:done]; } else [NSWorkspace.sharedWorkspace openApplicationAtURL:app configuration:c completionHandler:done];
  if (dispatch_semaphore_wait(s, dispatch_time(DISPATCH_TIME_NOW, 20 * NSEC_PER_SEC))) return "it did not answer"; if (!why.empty()) return "could not open: " + why; follow(from, app.path, pid); return "";
}
inline std::string launchApp(const std::string& id) {
  NSString* p = ns(id); if (![p hasPrefix:@"/"]) { NSURL* u = [NSWorkspace.sharedWorkspace URLForApplicationWithBundleIdentifier:p]; if (!u) return "that app is not here"; p = u.path; } if (![p.pathExtension isEqualToString:@"app"] || ![NSFileManager.defaultManager fileExistsAtPath:p]) return "that app is not here";
  NSArray* args = [p.lastPathComponent isEqualToString:@"TextEdit.app"] ? @[ @"-NSShowAppCentricOpenPanelInsteadOfUntitledFile", @"NO" ] : nil;  /* an empty page instead of the question which file to open */ return openUrls([NSURL fileURLWithPath:p], nil, args);
}
// Links, folders and documents only. Files that run code are refused here: they go through the normal, visible route instead.
inline std::string openTarget(const std::string& t) {
  NSString* s = ns(t); NSString* l = s.lowercaseString; for (NSString* k in @[ @"http://", @"https://", @"mailto:", @"spotify:", @"x-apple.systempreferences:", @"macappstore://" ]) if ([l hasPrefix:k]) { for (unsigned char c : t) if (c <= 32 || c > 126 || strchr("\"<>\\^`{|}", c)) return "that address is not right"; /* see link() in address.js */ NSURL* u = [NSURL URLWithString:s]; return u ? openUrls(nil, u) : "that address is not right"; }
  if ([s hasPrefix:@"~"]) s = s.stringByExpandingTildeInPath; if (![s hasPrefix:@"/"]) return "not found"; auto away = [](NSString* p) { for (NSString* k in @[ @"//", @"/Volumes/", @"/net/", @"/Network/", @"/System/Volumes/Data/Volumes/", @"/System/Volumes/Data/net/" ]) if ([p.lowercaseString hasPrefix:k.lowercaseString]) return true; return false; }; if (away(s)) return "network paths are not opened directly"; s = s.stringByResolvingSymlinksInPath.stringByStandardizingPath; if (away(s)) return "network paths are not opened directly";  /* a link on this Mac can lead there too */ BOOL dir = NO; if (![NSFileManager.defaultManager fileExistsAtPath:s isDirectory:&dir]) return "not found"; if (dir ? s.pathExtension.length && [NSWorkspace.sharedWorkspace isFilePackageAtPath:s] && !safeFile(s) : !safeFile(s)) return "this file type can run code, so it is not opened directly"; return openUrls(nil, [NSURL fileURLWithPath:s]);
}
// Looks for files, by name and by what is in them. The results come in a normal Finder window.
inline std::string searchFiles(const std::string& q) { __block BOOL ok = NO; const pid_t from = activePid(); onMain(^{ ok = [NSWorkspace.sharedWorkspace showSearchResultsForQueryString:ns(q)]; }); if (!ok) return "Finder did not start the search"; follow(from, @"/System/Library/CoreServices/Finder.app", 0); return ""; }

// --- windows
inline bool workArea(const RECT& of, RECT& out) { __block RECT r; __block bool ok = false; onMain(^{ const double top = NSMaxY(NSScreen.screens.firstObject.frame); double best = -1; for (NSScreen* s in NSScreen.screens) { NSRect f = s.frame, v = s.visibleFrame; RECT a = rectOf(CGRectMake(f.origin.x, top - NSMaxY(f), f.size.width, f.size.height)), x; const double n = IntersectRect(&x, &a, &of) ? (double)(x.right - x.left) * (x.bottom - x.top) : 0; if (n > best) { best = n; r = rectOf(CGRectMake(v.origin.x, top - NSMaxY(v), v.size.width, v.size.height)); ok = true; } } }); out = r; return ok; }
inline std::mutex g_wasM; inline std::map<uint32_t, RECT> g_was;  // how big a window was before we changed it
inline bool setFrame(AXUIElementRef w, pid_t p, const RECT& t) {
  AXUIElementRef a = axApp(p); const bool en = axYes(axGet(a, CFSTR("AXEnhancedUserInterface")).p); if (en) AXUIElementSetAttributeValue(a, CFSTR("AXEnhancedUserInterface"), kCFBooleanFalse);  /* with it, some programs slide to the new place instead of going there */
  CGPoint o = CGPointMake(t.left, t.top); CGSize z = CGSizeMake(t.right - t.left, t.bottom - t.top); CF<AXValueRef> vo(AXValueCreate(kAXValueTypeCGPoint, &o)), vz(AXValueCreate(kAXValueTypeCGSize, &z)); AXUIElementSetAttributeValue(w, kAXSizeAttribute, vz.p); const bool ok = AXUIElementSetAttributeValue(w, kAXPositionAttribute, vo.p) == kAXErrorSuccess; AXUIElementSetAttributeValue(w, kAXSizeAttribute, vz.p); if (en) AXUIElementSetAttributeValue(a, CFSTR("AXEnhancedUserInterface"), kCFBooleanTrue); return ok;
}
inline std::string windowDo(uint32_t id, pid_t p, const std::string& what) {
  if (!p) p = pidOfWindow(id); if (!p) return "no such window"; if (what == "focus") return toFront(id, p, 900) ? "" : "macOS would not bring it to the front"; if (what == "quit") { NSRunningApplication* a = [NSRunningApplication runningApplicationWithProcessIdentifier:p]; if (a && ![a.bundleIdentifier isEqualToString:@"com.apple.finder"]) return [a terminate] ? "" : "that program did not quit"; }  /* it is asked to quit, as with Cmd+Q, so it can still offer to save. Without the Finder there is no desktop: there only the window closes */ auto w = axWindow(id, p); if (!w) return "no such window"; RECT now; axRect(w.p, now); auto keep = [&] { std::lock_guard<std::mutex> l(g_wasM); g_was[id] = now; };
  if (what == "close" || what == "quit") { auto b = axGet(w.p, kAXCloseButtonAttribute); if (isEl(b.p) && AXUIElementPerformAction((AXUIElementRef)b.p, kAXPressAction) == kAXErrorSuccess) return ""; if (!toFront(id, p)) return "that window cannot be closed"; return pressKeys("cmd+w", 1); }
  if (what == "minimize" || what == "min") return AXUIElementSetAttributeValue(w.p, kAXMinimizedAttribute, kCFBooleanTrue) == kAXErrorSuccess ? "" : "that window cannot be minimized"; const bool full = axYes(axGet(w.p, CFSTR("AXFullScreen")).p);
  if (what == "restore") { if (axYes(axGet(w.p, kAXMinimizedAttribute).p)) { AXUIElementSetAttributeValue(w.p, kAXMinimizedAttribute, kCFBooleanFalse); return ""; } if (full) { AXUIElementSetAttributeValue(w.p, CFSTR("AXFullScreen"), kCFBooleanFalse); return ""; } RECT r; { std::lock_guard<std::mutex> l(g_wasM); auto i = g_was.find(id); if (i == g_was.end()) return ""; r = i->second; g_was.erase(i); } return setFrame(w.p, p, r) ? "" : "that window cannot be moved"; }
  if (what == "fit") {  // onto the part of the screen that is free, as far as it fits; it stays as big as it is if it can
    RECT a; if (full || !workArea(now, a)) return "it is on the screen already"; const int W = std::min(now.right - now.left, a.right - a.left), H = std::min(now.bottom - now.top, a.bottom - a.top), x = std::max((int)a.left, std::min((int)now.left, (int)a.right - W)), y = std::max((int)a.top, std::min((int)now.top, (int)a.bottom - H));
    if (x == now.left && y == now.top && W == now.right - now.left && H == now.bottom - now.top) return "it is on the screen already"; if (!setFrame(w.p, p, {x, y, x + W, y + H})) return "that window cannot be moved"; toFront(id, p); return "";  /* a person pulls a window up by its title bar, and that brings it to the front */
  }
  if (full) { AXUIElementSetAttributeValue(w.p, CFSTR("AXFullScreen"), kCFBooleanFalse); waitOrCancel(900); } RECT a; if (!workArea(now, a)) return "no screen"; RECT t = a; const int mx = (a.left + a.right) / 2, my = (a.top + a.bottom) / 2; if (what == "left") t.right = mx; else if (what == "right") t.left = mx; else if (what == "top") t.bottom = my; else if (what == "bottom") t.top = my; else if (what != "maximize" && what != "max") return "unknown window action"; keep(); return setFrame(w.p, p, t) ? "" : "that window cannot be moved";
}
inline bool isMax(const Win& w) { RECT a; return workArea(w.r, a) && std::abs(w.r.left - a.left) < 8 && std::abs(w.r.right - a.right) < 8 && std::abs(w.r.top - a.top) < 8 && w.r.bottom >= a.bottom - 24; }

// --- a window that comes up between the look at the screen and the click must not get the click: it may well have a button of its own in that place.
// So every picture and every list remembers which windows there were, from front to back, and right before a click the window that is there now is compared with them.
struct Tops { int n = 0; uint32_t front = 0; pid_t pid = 0; std::vector<Win> v; };
inline std::mutex g_topsM; inline std::deque<Tops> g_tops; inline int g_topsN = 0;
inline int noteTops(const Win& f) { Tops t; t.front = f.id; t.pid = f.pid; t.v = rawWindows(); std::lock_guard<std::mutex> l(g_topsM); t.n = ++g_topsN; g_tops.push_back(std::move(t)); while (g_tops.size() > 120) g_tops.pop_front(); return g_topsN; }
inline bool drawing(const Win& w) { return (w.pid == g_us && w.layer > 0) || w.alpha < 0.05; }  // our own drawings let clicks through
inline const Win* topAt(const std::vector<Win>& v, POINT p) { for (auto& w : v) if (!drawing(w) && inside(w.r, p)) return &w; return nullptr; }
// Which window would get a click at this point now? Some lie above everything and let clicks through (the Dock has one that is as big as the screen), so macOS itself is asked. 0: it does not say.
inline uint32_t hitAt(POINT p) { const NSInteger n = [NSWindow windowNumberAtPoint:NSMakePoint(p.x + 0.5, CGDisplayBounds(CGMainDisplayID()).size.height - p.y - 0.5) belowWindowWithWindowNumber:0]; return n > 0 ? (uint32_t)n : 0; }
inline const Win* topNow(const std::vector<Win>& v, POINT p) { const uint32_t id = hitAt(p); if (!id) return topAt(v, p); for (auto& w : v) if (w.id == id) return &w; return nullptr; }  // nullptr: the desktop
// `listed`: the click is for a thing out of the list, so it belongs to the window of the program in front. That one may have been under another window all the time: then what was seen on top there says nothing.
inline bool inTheWay(int n, POINT p, Win& now, uint32_t& meant, pid_t& whose, bool listed = false) {
  meant = 0; whose = 0; if (n <= 0) return false; Tops t; { std::lock_guard<std::mutex> l(g_topsM); for (auto& x : g_tops) if (x.n == n) { t = x; break; } } if (!t.n) return false; const auto v = rawWindows(); const Win* w = topNow(v, p); if (!w || (listed && w->id == t.front)) return false; if (listed && w->pid != t.pid && isAppWindow(*w)) for (auto& x : v) if (x.id == t.front && inside(x.r, p)) { now = *w; meant = t.front; whose = t.pid; return true; } std::set<uint32_t> through; for (auto& x : v) { if (x.id == w->id) break; if (inside(x.r, p)) through.insert(x.id); }  /* those above it that let clicks through here */ auto first = [&]() -> const Win* { for (auto& x : t.v) if (!drawing(x) && !through.count(x.id) && inside(x.r, p)) return &x; return nullptr; };
  for (auto& x : t.v) if (x.id == w->id) { /* it was there already: but was it in front of what they saw? */ const Win* then = first(); if (!then || then->id == w->id) return false; bool still = false; for (auto& y : v) if (y.id == then->id && inside(y.r, p)) still = true; if (!still) return false; now = *w; meant = then->id; whose = then->pid; return true; }
  if (w->pid == t.pid && (w->layer != 0 || w->title.empty())) return false;  /* its own menu, list or small window */ if (w->pid == g_us) { now = *w; } now = *w; meant = t.front; whose = t.pid; const Win* then = first(); if (then && then->pid != t.pid && then->layer == 0) { meant = then->id; whose = then->pid; } return true;
}
// Does another window lie over this one at this place? Then what is in it there cannot be seen. Its own menus and small windows and our drawings do not count (a program that fills the screen has its bar in a window of its own).
inline bool overIt(uint32_t id, POINT p) {
  const auto v = rawWindows(); const Win *w = topNow(v, p), *m = nullptr; for (auto& x : v) if (x.id == id) m = &x; if (!m) return true;
  return w && w->id != id && !drawing(*w) && !(w->pid == m->pid && (w->layer != 0 || w->title.empty()));
}
// Clears the way for a click. Says what is in it if that did not work.
inline std::string clearWay(int n, POINT p, bool listed = false) {
  Win over; uint32_t meant; pid_t whose; if (!inTheWay(n, p, over, meant, whose, listed)) return ""; if (meant && toFront(meant, whose)) for (int k = 0; k < 40 && !stopped(); k++) { if (!inTheWay(n, p, over, meant, whose, listed)) return ""; waitMs(6); } if (stopped()) return "cancelled"; return "covered: " + (over.title.empty() ? tidyName(over.exe) : over.title);
}
// A thing out of the list belongs to the window that was in front. What is always on top (the Dock, the menu bar, a small floating window) may lie over it, and a window can reach out of the screen.
// Then another spot of the thing is taken, one that can be seen: never the Dock instead. 1: the middle is fine, or nobody can say. 2: another spot, in p. 0: nothing of it can be seen, and `over` is there instead (empty: it is outside the screen).
// `sure`: right before the click. Then no window that has come up since may lie over the spot either.
inline int openSpot(int n, const RECT& b, POINT& p, std::string& over, bool sure = false) {
  over.clear(); uint32_t f = 0; pid_t pid = 0; if (n > 0) { std::lock_guard<std::mutex> l(g_topsM); for (auto& x : g_tops) if (x.n == n) { f = x.front; pid = x.pid; break; } } if (!f) return 1; const auto v = rawWindows();
  auto good = [&](POINT q) { CGDirectDisplayID d = 0; uint32_t c = 0; if (CGGetDisplaysWithPoint(CGPointMake(q.x + 0.5, q.y + 0.5), 1, &d, &c) != kCGErrorSuccess || !c) return false; if (Win a; sure) { uint32_t m; pid_t s; if (inTheWay(n, q, a, m, s, true)) { over = a.title.empty() ? tidyName(a.exe) : a.title; return false; } } const Win* w = topNow(v, q); if (!w || w->layer == 0 || w->id == f || w->pid == pid || w->pid == g_us) return true; over = w->exe == "Dock" ? "the Dock" : w->title.empty() ? tidyName(w->exe) : w->title; return false; };
  if (good(p)) return 1; const int w = b.right - b.left, h = b.bottom - b.top; const POINT mid = p; std::vector<POINT> l; for (int i = 1; i < 12; i++) for (int k = 1; k < 8; k++) l.push_back({b.left + w * i / 12, b.top + h * k / 8});
  auto far = [&](const POINT& q) { return std::hypot((double)(q.x - mid.x), (double)(q.y - mid.y)); }; std::sort(l.begin(), l.end(), [&](const POINT& a, const POINT& c) { return far(a) < far(c); }); for (auto& q : l) if (good(q)) { p = q; return 2; } return 0;
}
// Text and keys for the window that was clicked into. Another one may have come up since; right after a click it can take a moment until the right one has the keyboard.
inline bool elsewhere(uint32_t must) { if (!must) return false; const pid_t p = pidOfWindow(must); if (!p) return false; for (int k = 0; k < 60 && !stopped(); k++) { if (activePid() == p) return false; waitMs(5); } return !stopped(); }

// --- volume
inline bool volume(double* set, bool* mute, double& now, bool& muted) {
  AudioObjectPropertyAddress a{kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain}; AudioDeviceID d = 0; UInt32 n = sizeof d; if (AudioObjectGetPropertyData(kAudioObjectSystemObject, &a, 0, nullptr, &n, &d) || !d) return false;
  AudioObjectPropertyAddress v{kAudioHardwareServiceDeviceProperty_VirtualMainVolume, kAudioDevicePropertyScopeOutput, kAudioObjectPropertyElementMain}, m{kAudioDevicePropertyMute, kAudioDevicePropertyScopeOutput, kAudioObjectPropertyElementMain}; const bool hasV = AudioObjectHasProperty(d, &v), hasM = AudioObjectHasProperty(d, &m); if (!hasV && !hasM) return false;
  if (set && hasV) { Float32 f = (Float32)std::max(0.0, std::min(1.0, *set)); AudioObjectSetPropertyData(d, &v, 0, nullptr, sizeof f, &f); if (*set > 0 && hasM) { UInt32 z = 0; AudioObjectSetPropertyData(d, &m, 0, nullptr, sizeof z, &z); } } if (mute && hasM) { UInt32 z = *mute; AudioObjectSetPropertyData(d, &m, 0, nullptr, sizeof z, &z); }
  Float32 f = 0; n = sizeof f; if (hasV) AudioObjectGetPropertyData(d, &v, 0, nullptr, &n, &f); UInt32 z = 0; n = sizeof z; if (hasM) AudioObjectGetPropertyData(d, &m, 0, nullptr, &n, &z); now = f; muted = z; return true;
}
