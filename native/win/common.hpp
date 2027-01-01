#pragma once
#ifndef UNICODE
#define UNICODE
#endif
#define _UNICODE
#define NOMINMAX
#define WIN32_LEAN_AND_MEAN
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#define WINVER 0x0A00
#include <windows.h>
#include <windowsx.h>
#include <objbase.h>
#include <shellapi.h>
#include <atomic>
#include <algorithm>
#include <condition_variable>
#include <cstring>
#include <deque>
#include <functional>
#include <set>
#include <mutex>
#include <string>
#include <thread>
#include <vector>
#include "../share/json.hpp"

// Marks every event we inject, so the hooks can tell our own input from the person's.
static const ULONG_PTR SLIP_MAGIC = 0x534C4950;

inline std::atomic<double> g_lastUser{0}, g_lastHit{0};  // when the person last touched the mouse or the keyboard, and when they last pressed something
inline double nowMs() {
  static LARGE_INTEGER f = [] { LARGE_INTEGER x; QueryPerformanceFrequency(&x); return x; }();
  LARGE_INTEGER c; QueryPerformanceCounter(&c); return c.QuadPart * 1000.0 / f.QuadPart;
}
inline std::string u8(const wchar_t* w, int n = -1) {
  if (!w) return {}; int l = WideCharToMultiByte(CP_UTF8, 0, w, n, nullptr, 0, nullptr, nullptr); std::string s(l > 0 ? l : 0, 0);
  if (l > 0) WideCharToMultiByte(CP_UTF8, 0, w, n, &s[0], l, nullptr, nullptr); if (n == -1 && !s.empty()) s.pop_back(); return s;
}
inline std::wstring u16(const std::string& s) {
  int l = MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), nullptr, 0); std::wstring w(l > 0 ? l : 0, 0);
  if (l > 0) MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), &w[0], l); return w;
}
template <class T> struct Com {
  T* p = nullptr; Com() {} ~Com() { reset(); } Com(const Com&) = delete; Com& operator=(const Com&) = delete;
  void reset() { if (p) { p->Release(); p = nullptr; } } T** out() { reset(); return &p; } T* operator->() const { return p; } explicit operator bool() const { return p != nullptr; }
};

// Precise waiting: Sleep() alone is far too coarse for a 1 ms loop.
inline void waitMs(double ms) {
  if (ms <= 0) return; double end = nowMs() + ms;
  while (true) { double left = end - nowMs(); if (left <= 0) return; if (left > 2.0) Sleep((DWORD)(left - 1.5)); else YieldProcessor(); }
}

// --- Output: length-prefixed frames on stdout. kind 1 = JSON, kind 2 = [u32 header length][header JSON][image bytes]
struct Out {
  std::mutex m; std::condition_variable cv; std::deque<std::string> q; std::thread th; bool stop = false; HANDLE h = nullptr;
  void start() { h = GetStdHandle(STD_OUTPUT_HANDLE); th = std::thread([this] { run(); }); }
  void run() {
    while (true) {
      std::string f; { std::unique_lock<std::mutex> l(m); cv.wait(l, [this] { return stop || !q.empty(); }); if (q.empty()) return; f = std::move(q.front()); q.pop_front(); }
      size_t off = 0; while (off < f.size()) { DWORD w = 0; if (!WriteFile(h, f.data() + off, (DWORD)std::min<size_t>(f.size() - off, 1 << 20), &w, nullptr) || !w) ExitProcess(0); off += w; }
    }
  }
  void frame(char kind, const std::string& body) {
    std::string f; uint32_t n = (uint32_t)body.size() + 1; f.reserve(n + 4); f.append((const char*)&n, 4); f += kind; f += body;
    { std::lock_guard<std::mutex> l(m); q.push_back(std::move(f)); } cv.notify_one();
  }
  void json(const std::string& s) { frame(1, s); }
  void image(const std::string& head, const std::vector<uint8_t>& img) {
    std::string b; uint32_t n = (uint32_t)head.size(); b.reserve(4 + n + img.size()); b.append((const char*)&n, 4); b += head; b.append((const char*)img.data(), img.size()); frame(2, b);
  }
  void close() { { std::lock_guard<std::mutex> l(m); stop = true; } cv.notify_one(); if (th.joinable()) th.join(); }
};
inline Out g_out;

// --- Shared state
inline std::atomic<bool> g_cancel{false};       // refuse everything until the app says it is starting again
inline std::atomic<int> g_epoch{0};             // goes up with every stop: whatever was asked for before that moment gives up
inline thread_local int t_epoch = 0;            // the epoch of the request this thread is working on
inline bool stopped() { return g_cancel || g_epoch != t_epoch; }
inline void stopAll() { g_cancel = true; g_epoch++; }
inline std::atomic<bool> g_agentBusy{false};    // the agent is acting: real user input must interrupt it
inline std::atomic<bool> g_confirmArmed{false}; // Tab answers a pending question
inline std::atomic<bool> g_quit{false};
inline std::atomic<HWND> g_ownWindows[16];      // our own overlay windows, never treated as targets

inline bool isOwn(HWND h) { if (!h) return false; HWND r = GetAncestor(h, GA_ROOT); for (auto& w : g_ownWindows) { HWND x = w.load(); if (x && (x == h || x == r)) return true; } return false; }

// Sleeps in small slices so "stop" is felt at once. Returns false when cancelled.
inline bool waitOrCancel(double ms) { double end = nowMs() + ms; while (nowMs() < end) { if (stopped()) return false; waitMs(std::min(4.0, end - nowMs())); } return !stopped(); }
inline std::string exeOf(DWORD pid) { std::string s; HANDLE p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid); if (p) { wchar_t b[MAX_PATH]; DWORD n = MAX_PATH; if (QueryFullProcessImageNameW(p, 0, b, &n)) { std::wstring w(b, n); auto k = w.find_last_of(L"\\"); s = u8(w.substr(k == std::wstring::npos ? 0 : k + 1).c_str()); } CloseHandle(p); } return s; }
