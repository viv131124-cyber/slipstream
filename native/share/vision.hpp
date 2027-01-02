// What both systems do with a picture of the screen: compare two of them, leave out what never stops moving, make them smaller.
// The including file brings RECT, POINT and LONG along: Windows has them, native/mac/common.hpp defines the same.
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <string>
#include <thread>
#include <vector>

struct Img { int w = 0, h = 0, stride = 0; std::vector<uint8_t> px; double t = 0; };  // BGRA, top-down
// The part of an area that is on the picture. The picture can have become smaller since the area was worked out, when somebody changes the size of the screen.
inline RECT inside(const RECT& r, const Img& m) { RECT o{std::max<LONG>(0, r.left), std::max<LONG>(0, r.top), std::min<LONG>(m.w, r.right), std::min<LONG>(m.h, r.bottom)}; return o.right > o.left && o.bottom > o.top ? o : RECT{0, 0, 0, 0}; }

// A coarse picture of the screen used to tell "still changing" from "done". 160x90 cells, 4 samples each.
struct Sig {
  static const int GW = 160, GH = 90; std::vector<uint8_t> v;
  static Sig of(const Img& m) {
    Sig s; s.v.resize(GW * GH * 4); if (!m.w) return s;
    for (int gy = 0; gy < GH; gy++) for (int gx = 0; gx < GW; gx++) for (int k = 0; k < 4; k++) {
      int x = std::min(m.w - 1, (gx * 2 + (k & 1)) * m.w / (GW * 2) + m.w / (GW * 4)), y = std::min(m.h - 1, (gy * 2 + (k >> 1)) * m.h / (GH * 2) + m.h / (GH * 4));
      const uint8_t* p = &m.px[(size_t)y * m.stride + x * 4]; s.v[(gy * GW + gx) * 4 + k] = (uint8_t)((p[0] * 29 + p[1] * 150 + p[2] * 77) >> 8); }
    return s;
  }
  // Calls `f` with every cell that differs. Returns how many there are.
  template <class F> int each(const Sig& o, F f) const {
    if (v.size() != o.v.size()) return GW * GH; int n = 0;
    for (int i = 0; i < GW * GH; i++) { bool ch = false; for (int k = 0; k < 4; k++) if (abs(v[i * 4 + k] - o.v[i * 4 + k]) > 10) ch = true; if (ch) { n++; f(i); } } return n;
  }
  // The same as a number, with the box around them in cells.
  int diff(const Sig& o, RECT* box = nullptr) const { RECT b{GW, GH, 0, 0}; int n = each(o, [&](int i) { LONG x = i % GW, y = i / GW; b.left = std::min(b.left, x); b.top = std::min(b.top, y); b.right = std::max(b.right, x + 1); b.bottom = std::max(b.bottom, y + 1); }); if (box) *box = b; return n; }
};
// A video, an advert or a spinner never stops moving, and with one of them on the screen nothing would ever count as settled. So a place that keeps changing without a break is left out:
// after half a second if it was moving before we did anything, later if it only began then, because that may be the sign that something is loading.
// The edges and the calm parts of a moving picture change only now and then, so everything close to steady movement belongs to it.
struct Moving {
  static const int N = Sig::GW * Sig::GH, ROUND = 4; static constexpr double NEVER = 1e18;
  struct Cell { double since = 0, last = -1e12; int n = 0; }; std::vector<Cell> c = std::vector<Cell>(N); std::vector<double> from = std::vector<double>(N, NEVER), row = from; bool any = false;
  void hit(int i, double t) { Cell& k = c[i]; if (t - k.last > 260) { k.since = t; k.n = 0; } k.last = t; k.n++; }
  // Since when each place has been part of something that moves all the time.
  void update(double t) {
    any = false; for (int i = 0; i < N; i++) { const Cell& k = c[i]; const bool m = k.n >= 6 && t - k.last < 260 && k.last - k.since >= 500; from[i] = m ? k.since : NEVER; any = any || m; } if (!any) return;
    for (int y = 0; y < Sig::GH; y++) for (int x = 0; x < Sig::GW; x++) { double m = NEVER; for (int q = std::max(0, x - ROUND); q <= std::min(Sig::GW - 1, x + ROUND); q++) m = std::min(m, from[y * Sig::GW + q]); row[y * Sig::GW + x] = m; }
    for (int y = 0; y < Sig::GH; y++) for (int x = 0; x < Sig::GW; x++) { double m = NEVER; for (int q = std::max(0, y - ROUND); q <= std::min(Sig::GH - 1, y + ROUND); q++) m = std::min(m, row[q * Sig::GW + x]); from[y * Sig::GW + x] = m; }
  }
  bool at(int i, double t, double acted) const { return any && from[i] < NEVER && (from[i] < acted - 60 || t - from[i] >= 1200); }
};

// Area-average downscale (keeps small text readable), BGRA -> BGR.
inline void shrink(const Img& s, RECT c, int dw, int dh, std::vector<uint8_t>& out, int& stride) {
  c = inside(c, s); int cw = c.right - c.left, ch = c.bottom - c.top; dw = std::max(1, std::min(dw, 16384)); dh = std::max(1, std::min(dh, 16384)); stride = (dw * 3 + 3) & ~3; out.assign((size_t)stride * dh, 0); if (!cw || !ch) return;
  if (cw == dw && ch == dh) { for (int y = 0; y < dh; y++) { const uint8_t* p = &s.px[(size_t)(y + c.top) * s.stride + c.left * 4]; uint8_t* q = &out[(size_t)y * stride]; for (int x = 0; x < dw; x++, p += 4, q += 3) { q[0] = p[0]; q[1] = p[1]; q[2] = p[2]; } } return; }
  struct Span { int a, n; uint16_t w[10]; }; std::vector<Span> xs(dw);
  auto span = [](int i, int d, int src) { Span sp{}; double a = (double)i * src / d, b = (double)(i + 1) * src / d; sp.a = (int)a; int last = std::min(src - 1, (int)std::ceil(b) - 1); sp.n = std::min(10, last - sp.a + 1); int tot = 0; for (int k = 0; k < sp.n; k++) { double lo = std::max(a, (double)(sp.a + k)), hi = std::min(b, (double)(sp.a + k + 1)); sp.w[k] = (uint16_t)std::lround(256 * std::max(0.0, hi - lo) / (b - a)); tot += sp.w[k]; } sp.w[0] = (uint16_t)(sp.w[0] + 256 - tot); return sp; };
  for (int x = 0; x < dw; x++) xs[x] = span(x, dw, cw);
  int threads = std::max(1, std::min(4, (int)std::thread::hardware_concurrency() / 2)); std::vector<std::thread> ts;
  auto work = [&](int y0, int y1) {
    std::vector<uint32_t> acc((size_t)cw * 3);
    for (int y = y0; y < y1; y++) {
      Span sy = span(y, dh, ch); std::fill(acc.begin(), acc.end(), 0);
      for (int k = 0; k < sy.n; k++) { const uint8_t* p = &s.px[(size_t)(c.top + sy.a + k) * s.stride + c.left * 4]; uint32_t w = sy.w[k]; uint32_t* q = acc.data(); for (int x = 0; x < cw; x++) { q[x * 3] += p[x * 4] * w; q[x * 3 + 1] += p[x * 4 + 1] * w; q[x * 3 + 2] += p[x * 4 + 2] * w; } }
      uint8_t* d = &out[(size_t)y * stride];
      for (int x = 0; x < dw; x++) { const Span& sx = xs[x]; uint32_t b = 0, g = 0, r = 0; const uint32_t* q = &acc[(size_t)sx.a * 3]; for (int k = 0; k < sx.n; k++, q += 3) { b += q[0] * sx.w[k]; g += q[1] * sx.w[k]; r += q[2] * sx.w[k]; } d[x * 3] = (uint8_t)(b >> 16); d[x * 3 + 1] = (uint8_t)(g >> 16); d[x * 3 + 2] = (uint8_t)(r >> 16); }
    }
  };
  for (int t = 1; t < threads; t++) ts.emplace_back(work, dh * t / threads, dh * (t + 1) / threads);
  work(0, dh / threads); for (auto& t : ts) t.join();
}
