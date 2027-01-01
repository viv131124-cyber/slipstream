// The ground everything on the Mac stands on: time, waiting, the pipe to the app, and "stop". Mirrors native/win/common.hpp.
// Places on the screen are in points, from the top left corner of the main screen, like the events, the windows and the names of macOS.
#pragma once
#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#include <dlfcn.h>
#include <pthread.h>
#include <time.h>
#include <unistd.h>
#include <atomic>
#include <algorithm>
#include <condition_variable>
#include <cstring>
#include <deque>
#include <functional>
#include <map>
#include <mutex>
#include <set>
#include <string>
#include <thread>
#include <vector>
#include "../share/json.hpp"

typedef int LONG;
struct RECT { LONG left = 0, top = 0, right = 0, bottom = 0; };
struct POINT { LONG x = 0, y = 0; };
inline bool IntersectRect(RECT* o, const RECT* a, const RECT* b) { o->left = std::max(a->left, b->left); o->top = std::max(a->top, b->top); o->right = std::min(a->right, b->right); o->bottom = std::min(a->bottom, b->bottom); if (o->right > o->left && o->bottom > o->top) return true; *o = RECT(); return false; }
inline bool inside(const RECT& r, POINT p) { return p.x >= r.left && p.y >= r.top && p.x < r.right && p.y < r.bottom; }
inline RECT rectOf(CGRect r) { return {(LONG)std::lround(r.origin.x), (LONG)std::lround(r.origin.y), (LONG)std::lround(r.origin.x + r.size.width), (LONG)std::lround(r.origin.y + r.size.height)}; }

// Marks every event we send, so that watching the mouse and the keyboard can tell our own input from the person's.
static const int64_t SLIP_MAGIC = 0x534C4950;
inline bool ourMark(int64_t u) { return (u & 0xFFFFFFFF) == SLIP_MAGIC; }
// Keys go through the queue of the system, questions about names and texts go straight to the program, so a question can overtake a key. Every key therefore carries a number (above the mark), and a second listener sees it leave for the program.
inline std::atomic<int64_t> g_sent{0}, g_passed{0}, g_done{0}; inline std::atomic<bool> g_counted{false};
// Cmd+A was the last key sent, and when: what is typed next has to take the place of everything.
inline std::atomic<int64_t> g_all{0}; inline std::atomic<double> g_allT{0};
inline std::atomic<double> g_lastUser{0}, g_lastHit{0};  // when the person last touched the mouse or the keyboard, and when they last pressed something

inline double nowMs() { return clock_gettime_nsec_np(CLOCK_UPTIME_RAW) / 1e6; }
// Short waits have to be exact, so the last part of each is spent looking at the clock.
inline void waitMs(double ms) { if (ms <= 0) return; const double end = nowMs() + ms; for (;;) { const double left = end - nowMs(); if (left <= 0) return; if (left > 1.2) { timespec t{0, (long)((left - 0.9) * 1e6)}; if (left > 900) { t.tv_sec = (time_t)((left - 1) / 1000); t.tv_nsec = 0; } nanosleep(&t, nullptr); } } }

inline std::string str(CFTypeRef s) { if (!s || CFGetTypeID(s) != CFStringGetTypeID()) return {}; const char* c = [(__bridge NSString*)s UTF8String]; return c ? c : ""; }
inline NSString* ns(const std::string& s) { NSString* r = [[NSString alloc] initWithBytes:s.data() length:s.size() encoding:NSUTF8StringEncoding]; return r ? r : @""; }
// Frees something from the C side of macOS at the end of the block.
template <class T> struct CF { T p = nullptr; CF() {} explicit CF(T x) : p(x) {} ~CF() { if (p) CFRelease(p); } CF(const CF&) = delete; CF& operator=(const CF&) = delete; CF(CF&& o) : p(o.p) { o.p = nullptr; } CF& operator=(CF&& o) { std::swap(p, o.p); return *this; } T* out() { if (p) { CFRelease(p); p = nullptr; } return &p; } explicit operator bool() const { return p != nullptr; } T keep() const { if (p) CFRetain(p); return p; } };

// --- Output: length-prefixed frames. kind 1 = JSON, kind 2 = [u32 header length][header JSON][image bytes]
struct Out {
  std::mutex m; std::condition_variable cv; std::deque<std::string> q; std::thread th; bool stop = false; int fd = 1;
  void start() { fd = dup(1); dup2(2, 1); th = std::thread([this] { run(); }); }  // a stray print of a library must not end up between two frames
  void run() {
    for (;;) {
      std::string f; { std::unique_lock<std::mutex> l(m); cv.wait(l, [this] { return stop || !q.empty(); }); if (q.empty()) return; f = std::move(q.front()); q.pop_front(); }
      size_t off = 0; while (off < f.size()) { ssize_t w = write(fd, f.data() + off, std::min<size_t>(f.size() - off, 1 << 20)); if (w <= 0) { if (w < 0 && errno == EINTR) continue; _exit(0); } off += (size_t)w; }
    }
  }
  void frame(char kind, const std::string& body) { std::string f; uint32_t n = (uint32_t)body.size() + 1; f.reserve(n + 4); f.append((const char*)&n, 4); f += kind; f += body; { std::lock_guard<std::mutex> l(m); q.push_back(std::move(f)); } cv.notify_one(); }
  void json(const std::string& s) { frame(1, s); }
  void image(const std::string& head, const std::vector<uint8_t>& img) { std::string b; uint32_t n = (uint32_t)head.size(); b.reserve(4 + n + img.size()); b.append((const char*)&n, 4); b += head; b.append((const char*)img.data(), img.size()); frame(2, b); }
  void close() { { std::lock_guard<std::mutex> l(m); stop = true; } cv.notify_one(); if (th.joinable()) th.join(); }
};
inline Out g_out;

// --- Shared state
inline std::atomic<bool> g_cancel{false};       // refuse everything until the app says it is starting again
inline std::atomic<int> g_epoch{0};             // goes up with every stop: whatever was asked for before that moment gives up
inline thread_local int t_epoch = 0;            // the epoch of the request this thread is working on
inline bool stopped() { return g_cancel || g_epoch != t_epoch; }
inline void stopAll() { g_cancel = true; g_epoch++; }
inline std::atomic<bool> g_agentBusy{false};    // the agent is acting: real input of the person must interrupt it
inline std::atomic<bool> g_confirmArmed{false}; // Tab answers a pending question
inline std::atomic<bool> g_overUs{false};       // the pointer is over our own pill or bar
inline std::atomic<bool> g_barKeys{false};      // the keyboard is with our own typing bar
inline pid_t g_us = 0;                          // the app that started us: its windows are ours, never targets

// Sleeps in small slices so "stop" is felt at once. Returns false when cancelled.
inline bool waitOrCancel(double ms) { const double end = nowMs() + ms; while (nowMs() < end) { if (stopped()) return false; waitMs(std::min(4.0, end - nowMs())); } return !stopped(); }
// macOS gives threads of programs nobody looks at less time; ours have to be quick.
inline void quick() { pthread_set_qos_class_self_np(QOS_CLASS_USER_INTERACTIVE, 0); }

// --- a queue with its own thread
inline void fail(int id, const std::string& why) { g_out.json(W().k("ok").v(false).k("err").v(why).k("id").v(id).done()); }
inline void reply(int id, W& w) { g_out.json(w.k("id").v(id).done()); }
struct Lane {
  std::mutex m; std::condition_variable cv; struct Job { Json j; int epoch; }; std::deque<Job> q; std::thread th; bool stop = false; std::function<void(Json&)> fn; std::function<void()> idle; int idleMs = -1;
  void start(std::function<void(Json&)> f, std::function<void()> init = nullptr) {
    fn = std::move(f); th = std::thread([this, init] { quick(); if (init) @autoreleasepool { init(); }
      for (;;) @autoreleasepool { Job j; bool got = false; { std::unique_lock<std::mutex> l(m); if (idleMs >= 0) cv.wait_for(l, std::chrono::milliseconds(idleMs), [this] { return stop || !q.empty(); }); else cv.wait(l, [this] { return stop || !q.empty(); }); if (stop) break; if (!q.empty()) { j = std::move(q.front()); q.pop_front(); got = true; } } if (got) { t_epoch = j.epoch; fn(j.j); } else if (idle) idle(); } });
  }
  void push(Json j) { { std::lock_guard<std::mutex> l(m); q.push_back({std::move(j), g_epoch}); } cv.notify_one(); }
  // Takes the next waiting request that `want` accepts, for a job that is busy but can answer small questions in between.
  bool steal(std::function<bool(Json&)> want, Json& out) { std::lock_guard<std::mutex> l(m); for (auto i = q.begin(); i != q.end(); ++i) if (want(i->j)) { out = std::move(i->j); q.erase(i); return true; } return false; }
  void clear() { std::deque<Job> old; { std::lock_guard<std::mutex> l(m); old.swap(q); } for (auto& j : old) if (j.j.has("id")) fail(j.j["id"].i(), "cancelled"); }
  void end() { { std::lock_guard<std::mutex> l(m); stop = true; } cv.notify_one(); if (th.joinable()) th.join(); }
};
// Something the main thread has to do for us (the keyboard layout, for example, is only given out there).
inline void onMain(void (^f)(void)) { if ([NSThread isMainThread]) f(); else dispatch_sync(dispatch_get_main_queue(), f); }
