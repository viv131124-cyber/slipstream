// The eyes: ScreenCaptureKit hands over every new picture of the screen as soon as something on it has changed. Our own windows are left out of it.
// The stream runs only while it is needed: macOS shows a sign in the menu bar as long as somebody watches the screen, and that should be true.
#pragma once
#include "common.hpp"
#include "../share/vision.hpp"
#import <CoreMedia/CoreMedia.h>
#import <CoreVideo/CoreVideo.h>
#import <ImageIO/ImageIO.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>

struct Monitor { CGDirectDisplayID id; RECT r; bool primary; double px; };  // px: pixels per point
inline std::vector<Monitor> monitors() {
  std::vector<Monitor> v; CGDirectDisplayID d[16]; uint32_t n = 0; if (CGGetActiveDisplayList(16, d, &n)) return v;
  for (uint32_t i = 0; i < n; i++) { if (CGDisplayMirrorsDisplay(d[i]) != kCGNullDirectDisplay) continue; CGRect b = CGDisplayBounds(d[i]); CGDisplayModeRef m = CGDisplayCopyDisplayMode(d[i]); const double px = m && CGDisplayModeGetWidth(m) ? (double)CGDisplayModeGetPixelWidth(m) / CGDisplayModeGetWidth(m) : 1; if (m) CGDisplayModeRelease(m); v.push_back({d[i], rectOf(b), (bool)CGDisplayIsMain(d[i]), px}); }
  std::stable_sort(v.begin(), v.end(), [](const Monitor& a, const Monitor& b) { return a.primary > b.primary; }); return v;
}

@interface SlipFrames : NSObject <SCStreamOutput, SCStreamDelegate> { @public std::mutex m; std::condition_variable cv; CVPixelBufferRef px; double t, wholeT; long n; bool dead; NSString* why; } @end
@implementation SlipFrames
- (void)stream:(SCStream*)s didOutputSampleBuffer:(CMSampleBufferRef)b ofType:(SCStreamOutputType)k {
  if (k != SCStreamOutputTypeScreen || !CMSampleBufferIsValid(b)) return; NSArray* a = (__bridge NSArray*)CMSampleBufferGetSampleAttachmentsArray(b, false); if ([a.firstObject[SCStreamFrameInfoStatus] integerValue] != SCFrameStatusComplete) return;
  CVPixelBufferRef p = CMSampleBufferGetImageBuffer(b); if (!p) return; const double w = CVPixelBufferGetWidth(p), h = CVPixelBufferGetHeight(p); NSArray* parts = a.firstObject[SCStreamFrameInfoDirtyRects]; bool whole = !parts.count;  // was everything drawn anew, or only what has changed?
  for (id x in parts) { CGRect c; if (CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)x, &c) && (c.size.width < 1 || (c.size.width >= w && c.size.height >= h))) whole = true; }
  CVPixelBufferRetain(p); CVPixelBufferRef old; { std::lock_guard<std::mutex> l(m); old = px; px = p; t = nowMs(); if (whole) wholeT = t; n++; } if (old) CVPixelBufferRelease(old); cv.notify_all();
}
- (void)stream:(SCStream*)s didStopWithError:(NSError*)e { { std::lock_guard<std::mutex> l(m); dead = true; why = e.localizedDescription; } cv.notify_all(); }
- (void)dealloc { if (px) CVPixelBufferRelease(px); }
@end

struct Capture {
  static constexpr int FASTEST = 8300;  // millionths of a second between two pictures: up to 120 in a second
  Monitor mon{}; SCStream* st = nil; SlipFrames* fr = nil; long seen = 0; Img cur; std::string why; double openT = -1e9, startMs = 0, wholeT = -1e9, drawT = -1e9; bool on = false; SCStreamConfiguration* conf = nil; int turn = 0;

  static bool allowed() { return CGPreflightScreenCaptureAccess(); }
  // Everything on this screen except ourselves.
  static SCContentFilter* filter(CGDirectDisplayID id, NSError** err) {
    __block SCShareableContent* c = nil; __block NSError* er = nil; dispatch_semaphore_t s = dispatch_semaphore_create(0); [SCShareableContent getShareableContentExcludingDesktopWindows:NO onScreenWindowsOnly:NO completionHandler:^(SCShareableContent* x, NSError* e) { c = x; er = e; dispatch_semaphore_signal(s); }];
    if (dispatch_semaphore_wait(s, dispatch_time(DISPATCH_TIME_NOW, 6 * NSEC_PER_SEC))) { if (err) *err = [NSError errorWithDomain:@"slip" code:1 userInfo:@{NSLocalizedDescriptionKey : @"macOS did not say what is on the screen"}]; return nil; } if (!c) { if (err) *err = er; return nil; }
    SCDisplay* d = nil; for (SCDisplay* x in c.displays) if (x.displayID == id) d = x; if (!d) { if (err) *err = [NSError errorWithDomain:@"slip" code:2 userInfo:@{NSLocalizedDescriptionKey : @"that screen is not there"}]; return nil; }
    NSMutableArray* us = [NSMutableArray array]; if (!getenv("SLIP_SHOW")) for (SCRunningApplication* a in c.applications) if (a.processID == g_us) [us addObject:a]; return [[SCContentFilter alloc] initWithDisplay:d excludingApplications:us exceptingWindows:@[]];
  }
  bool open(const Monitor& m) { if (on && m.id == mon.id) return true; close(); mon = m; return start(); }
  bool start() {
    if (on) return true; if (nowMs() - openT < 700) return false; openT = nowMs(); if (!allowed()) { why = "macOS does not let Slipstream see the screen yet"; return false; } NSError* e = nil; SCContentFilter* f = filter(mon.id, &e); if (!f) { why = e.localizedDescription.UTF8String ?: "no picture"; return false; }
    SCStreamConfiguration* c = [SCStreamConfiguration new]; c.width = (size_t)(mon.r.right - mon.r.left); c.height = (size_t)(mon.r.bottom - mon.r.top); c.pixelFormat = kCVPixelFormatType_32BGRA; c.colorSpaceName = kCGColorSpaceSRGB; c.showsCursor = NO; c.minimumFrameInterval = CMTimeMake(FASTEST, 1000000); c.queueDepth = 5; c.scalesToFit = YES;
    conf = c; wholeT = drawT = -1e9; fr = [SlipFrames new]; seen = 0; st = [[SCStream alloc] initWithFilter:f configuration:c delegate:fr]; if (![st addStreamOutput:fr type:SCStreamOutputTypeScreen sampleHandlerQueue:dispatch_queue_create("slip.frames", dispatch_queue_attr_make_with_qos_class(DISPATCH_QUEUE_SERIAL, QOS_CLASS_USER_INTERACTIVE, 0)) error:&e]) { why = e.localizedDescription.UTF8String ?: "no stream"; st = nil; return false; }
    __block NSError* er = nil; dispatch_semaphore_t s = dispatch_semaphore_create(0); [st startCaptureWithCompletionHandler:^(NSError* x) { er = x; dispatch_semaphore_signal(s); }]; if (dispatch_semaphore_wait(s, dispatch_time(DISPATCH_TIME_NOW, 6 * NSEC_PER_SEC)) || er) { why = er ? er.localizedDescription.UTF8String : "the screen stream did not start"; st = nil; return false; } on = true; startMs = nowMs() - openT; return true;
  }
  // Starts looking and stops again with the first picture, which is only 2 pixels wide: that is when macOS asks whether this program may do so without the system's own window picker.
  void first() { if (on || !allowed()) return; NSError* e = nil; SCContentFilter* f = filter(mon.id, &e); if (!f) return; SCStreamConfiguration* c = [SCStreamConfiguration new]; c.sourceRect = CGRectMake(0, 0, 2, 2); c.width = c.height = 2; c.showsCursor = NO; SlipFrames* r = [SlipFrames new]; SCStream* s = [[SCStream alloc] initWithFilter:f configuration:c delegate:r]; if (![s addStreamOutput:r type:SCStreamOutputTypeScreen sampleHandlerQueue:dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0) error:&e]) return; dispatch_semaphore_t w = dispatch_semaphore_create(0); [s startCaptureWithCompletionHandler:^(NSError*) { dispatch_semaphore_signal(w); }]; dispatch_semaphore_wait(w, dispatch_time(DISPATCH_TIME_NOW, 5 * NSEC_PER_SEC)); { std::unique_lock<std::mutex> l(r->m); r->cv.wait_for(l, std::chrono::milliseconds(600), [&] { return r->n > 0 || r->dead; }); } [s stopCaptureWithCompletionHandler:^(NSError*) {}]; }
  void close() { if (st) { SCStream* s = st; st = nil; [s stopCaptureWithCompletionHandler:^(NSError*) {}]; } on = false; openT = -1e9; }
  // macOS hands over what has changed, and now and then it forgets something: on macOS 15 every 25th new window stayed out of its pictures until something in that place changed again. A new setting makes it draw everything anew; that picture comes 10 to 40 ms later.
  void draw() { if (!on || !st || nowMs() - drawT < 50) return; drawT = nowMs(); conf.minimumFrameInterval = CMTimeMake(FASTEST - ++turn % 64, 1000000); [st updateConfiguration:conf completionHandler:^(NSError*) {}]; }  // the setting has to be another one than before, so it is a few millionths of a second less each time
  // Waits up to `ms` for a new picture. 1 = new one in `cur`, 0 = nothing changed, -1 = failed.
  int grab(int ms) {
    if (!on && !start()) return -1; CVPixelBufferRef p = nullptr; double t = 0; bool dead = false; { std::unique_lock<std::mutex> l(fr->m); if (fr->n == seen && !fr->dead && ms > 0) fr->cv.wait_for(l, std::chrono::milliseconds(ms), [&] { return fr->n != seen || fr->dead; }); dead = fr->dead; if (dead) why = fr->why.UTF8String ?: "the stream stopped"; if (fr->n != seen && fr->px) { p = CVPixelBufferRetain(fr->px); t = fr->t; wholeT = fr->wholeT; seen = fr->n; } }
    if (dead) { st = nil; on = false; openT = nowMs() - 500; if (!p) return -1; } if (!p) return 0; bool ok = false;
    if (CVPixelBufferLockBaseAddress(p, kCVPixelBufferLock_ReadOnly) == kCVReturnSuccess) { const int w = (int)CVPixelBufferGetWidth(p), h = (int)CVPixelBufferGetHeight(p); const size_t row = CVPixelBufferGetBytesPerRow(p); const uint8_t* b = (const uint8_t*)CVPixelBufferGetBaseAddress(p); if (b && w > 0 && h > 0) { cur.w = w; cur.h = h; cur.stride = w * 4; cur.px.resize((size_t)cur.stride * h); if (row == (size_t)cur.stride) memcpy(cur.px.data(), b, cur.px.size()); else for (int y = 0; y < h; y++) memcpy(&cur.px[(size_t)y * cur.stride], b + y * row, cur.stride); cur.t = t; ok = true; } CVPixelBufferUnlockBaseAddress(p, kCVPixelBufferLock_ReadOnly); }
    CVPixelBufferRelease(p); return ok ? 1 : -1;
  }
  // One sharp picture of a part of the screen, with every pixel there is. For reading small print.
  bool sharp(RECT c, Img& out) {
    if (@available(macOS 14.0, *)) {
      NSError* e = nil; SCContentFilter* f = filter(mon.id, &e); if (!f) return false; SCStreamConfiguration* k = [SCStreamConfiguration new]; const int w = c.right - c.left, h = c.bottom - c.top; k.sourceRect = CGRectMake(c.left, c.top, w, h); k.width = (size_t)std::lround(w * mon.px); k.height = (size_t)std::lround(h * mon.px); k.pixelFormat = kCVPixelFormatType_32BGRA; k.colorSpaceName = kCGColorSpaceSRGB; k.showsCursor = NO;
      __block CGImageRef im = nullptr; dispatch_semaphore_t s = dispatch_semaphore_create(0); [SCScreenshotManager captureImageWithFilter:f configuration:k completionHandler:^(CGImageRef i, NSError*) { if (i) im = CGImageRetain(i); dispatch_semaphore_signal(s); }]; if (dispatch_semaphore_wait(s, dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_SEC)) || !im) return false;
      out.w = (int)CGImageGetWidth(im); out.h = (int)CGImageGetHeight(im); out.stride = out.w * 4; out.px.assign((size_t)out.stride * out.h, 0); CGColorSpaceRef sp = CGColorSpaceCreateWithName(kCGColorSpaceSRGB); CGContextRef x = CGBitmapContextCreate(out.px.data(), out.w, out.h, 8, out.stride, sp, (CGBitmapInfo)kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Little); CGColorSpaceRelease(sp); if (x) { CGContextDrawImage(x, CGRectMake(0, 0, out.w, out.h), im); CGContextRelease(x); } CGImageRelease(im); out.t = nowMs(); return x != nullptr;
    } return false;
  }
};

inline bool jpeg(std::vector<uint8_t>& bgr, int w, int h, int stride, double q, std::vector<uint8_t>& out) {
  std::vector<uint8_t> px((size_t)w * h * 4); for (int y = 0; y < h; y++) { const uint8_t* s = &bgr[(size_t)y * stride]; uint8_t* d = &px[(size_t)y * w * 4]; for (int x = 0; x < w; x++, s += 3, d += 4) { d[0] = s[0]; d[1] = s[1]; d[2] = s[2]; d[3] = 255; } }
  CGColorSpaceRef sp = CGColorSpaceCreateWithName(kCGColorSpaceSRGB); CGContextRef c = CGBitmapContextCreate(px.data(), w, h, 8, (size_t)w * 4, sp, (CGBitmapInfo)kCGImageAlphaNoneSkipFirst | kCGBitmapByteOrder32Little); CGColorSpaceRelease(sp); if (!c) return false; CGImageRef i = CGBitmapContextCreateImage(c); CGContextRelease(c); if (!i) return false;
  NSMutableData* d = [NSMutableData data]; CGImageDestinationRef e = CGImageDestinationCreateWithData((__bridge CFMutableDataRef)d, CFSTR("public.jpeg"), 1, nullptr); bool ok = false; if (e) { CGImageDestinationAddImage(e, i, (__bridge CFDictionaryRef) @{(__bridge NSString*)kCGImageDestinationLossyCompressionQuality : @(q)}); ok = CGImageDestinationFinalize(e); CFRelease(e); } CGImageRelease(i); if (ok) out.assign((const uint8_t*)d.bytes, (const uint8_t*)d.bytes + d.length); return ok;
}
