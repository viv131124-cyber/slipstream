// Reflexes: the AI looks once and sets a rule ("click anything this colour in this area"); the loop below then carries it out by itself,
// frame by frame, without asking the AI again. Finds connected blobs of a colour.
#pragma once
#include "capture.hpp"

struct Blob { int x0, y0, x1, y1, n; long long sx, sy; int cx() const { return (int)(sx / n); } int cy() const { return (int)(sy / n); } };

struct Rule { uint8_t r = 0, g = 0, b = 0; int tol = 28; RECT area{}; int minPx = 40, maxPx = 1 << 30; std::string act = "click"; int maxHits = 1 << 30; double maxMs = 60000, gapMs = 0; bool nearest = false; };

// Two-pass labelling on a grid with step `st` (1 = every pixel). Returns blobs, largest first.
inline void findBlobs(const Img& m, const Rule& q, std::vector<Blob>& out) {
  out.clear(); int W = q.area.right - q.area.left, H = q.area.bottom - q.area.top; if (W <= 0 || H <= 0) return; int st = (long long)W * H > 700000 ? 2 : 1; int gw = W / st, gh = H / st; static std::vector<int> lab; static std::vector<int> par; lab.assign((size_t)gw * gh, 0); par.assign(1, 0);
  auto root = [&](int a) { while (par[a] != a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (int y = 0; y < gh; y++) { const uint8_t* p = &m.px[(size_t)(q.area.top + y * st) * m.stride + q.area.left * 4]; int* L = &lab[(size_t)y * gw]; int* U = y ? L - gw : nullptr;
    for (int x = 0; x < gw; x++, p += 4 * st) { if (abs(p[0] - q.b) > q.tol || abs(p[1] - q.g) > q.tol || abs(p[2] - q.r) > q.tol) continue; int a = x ? L[x - 1] : 0, u = U ? U[x] : 0; if (!a && !u) { par.push_back((int)par.size()); L[x] = (int)par.size() - 1; } else if (a && u) { int ra = root(a), ru = root(u); if (ra != ru) par[std::max(ra, ru)] = std::min(ra, ru); L[x] = std::min(ra, ru); } else L[x] = a ? a : u; } }
  std::vector<int> idx(par.size(), -1); std::vector<Blob> all;
  for (int y = 0; y < gh; y++) for (int x = 0; x < gw; x++) { int l = lab[(size_t)y * gw + x]; if (!l) continue; l = root(l); if (idx[l] < 0) { idx[l] = (int)all.size(); all.push_back({x, y, x, y, 0, 0, 0}); } Blob& b = all[idx[l]]; b.x0 = std::min(b.x0, x); b.x1 = std::max(b.x1, x); b.y0 = std::min(b.y0, y); b.y1 = std::max(b.y1, y); b.n++; b.sx += x; b.sy += y; }
  for (auto& b : all) { int px = b.n * st * st; if (px < q.minPx || px > q.maxPx) continue; b.x0 = q.area.left + b.x0 * st; b.x1 = q.area.left + b.x1 * st + st - 1; b.y0 = q.area.top + b.y0 * st; b.y1 = q.area.top + b.y1 * st + st - 1; b.sx = b.sx * st + (long long)q.area.left * b.n; b.sy = b.sy * st + (long long)q.area.top * b.n; out.push_back(b); }
  std::sort(out.begin(), out.end(), [](const Blob& a, const Blob& b) { return a.n > b.n; });
}
