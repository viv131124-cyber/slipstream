// Screen capture. Uses Desktop Duplication (the GPU hands over each new frame), and falls back to GDI where that is not
// available (remote sessions, rotated screens, some virtual machines).
#pragma once
#include "common.hpp"
#include <d3d11.h>
#include <dxgi1_2.h>
#include <wincodec.h>

struct Img { int w = 0, h = 0, stride = 0; std::vector<uint8_t> px; double t = 0; };  // BGRA, top-down

struct Monitor { HMONITOR h; RECT r; bool primary; std::wstring dev; };
inline std::vector<Monitor> monitors() {
  std::vector<Monitor> v;
  EnumDisplayMonitors(nullptr, nullptr, [](HMONITOR h, HDC, LPRECT, LPARAM lp) -> BOOL {
    MONITORINFOEXW mi; mi.cbSize = sizeof mi; if (GetMonitorInfoW(h, &mi)) ((std::vector<Monitor>*)lp)->push_back({h, mi.rcMonitor, (mi.dwFlags & MONITORINFOF_PRIMARY) != 0, mi.szDevice}); return TRUE; }, (LPARAM)&v);
  std::stable_sort(v.begin(), v.end(), [](const Monitor& a, const Monitor& b) { return a.primary > b.primary; });
  return v;
}

struct Capture {
  RECT area{}; std::wstring dev; bool dxgi = false; std::string why;
  Com<ID3D11Device> d3d; Com<ID3D11DeviceContext> ctx; Com<IDXGIOutputDuplication> dup; Com<ID3D11Texture2D> stage; UINT sw = 0, sh = 0;
  HDC mem = nullptr; HBITMAP bmp = nullptr; void* bits = nullptr; int bw = 0, bh = 0;
  Img cur;  // latest full frame
  bool had = false, fresh = true; double retryT = 0, gdiMs = 0;  // the fast way worked here before; nothing seen since it was opened; how long the slow way takes

  ~Capture() { if (bmp) DeleteObject(bmp); if (mem) DeleteDC(mem); }

  bool open(const Monitor& m) { area = m.r; dev = m.dev; dxgi = had = openDxgi(); retryT = nowMs(); return true; }
  static bool black(const Img& m) { for (size_t i = 0; i + 2 < m.px.size(); i += 4 * 997) if (m.px[i] | m.px[i + 1] | m.px[i + 2]) return false; return true; }

  bool openDxgi() {
    dup.reset(); stage.reset(); sw = sh = 0;
    Com<IDXGIFactory1> f; if (FAILED(CreateDXGIFactory1(__uuidof(IDXGIFactory1), (void**)f.out()))) { why = "no DXGI factory"; return false; }
    for (UINT i = 0;; i++) {
      Com<IDXGIAdapter1> ad; if (f->EnumAdapters1(i, ad.out()) != S_OK) break;
      for (UINT j = 0;; j++) {
        Com<IDXGIOutput> o; if (ad->EnumOutputs(j, o.out()) != S_OK) break;
        DXGI_OUTPUT_DESC d; o->GetDesc(&d); if (dev != d.DeviceName) continue;
        if (d.Rotation > DXGI_MODE_ROTATION_IDENTITY) { why = "rotated screen"; return false; }
        d3d.reset(); ctx.reset(); D3D_FEATURE_LEVEL fl;
        HRESULT hr = D3D11CreateDevice(ad.p, D3D_DRIVER_TYPE_UNKNOWN, nullptr, D3D11_CREATE_DEVICE_BGRA_SUPPORT, nullptr, 0, D3D11_SDK_VERSION, d3d.out(), &fl, ctx.out());
        if (FAILED(hr)) { why = "no D3D11 device"; return false; }
        Com<IDXGIOutput1> o1; if (FAILED(o->QueryInterface(__uuidof(IDXGIOutput1), (void**)o1.out()))) { why = "no IDXGIOutput1"; return false; }
        hr = o1->DuplicateOutput(d3d.p, dup.out()); if (FAILED(hr)) { char b[64]; snprintf(b, 64, "DuplicateOutput 0x%08lx", (unsigned long)hr); why = b; return false; }
        fresh = true; return true;
      }
    }
    why = "screen not found on any adapter"; return false;
  }

  // Waits up to `ms` for a new frame. 1 = new frame in `cur`, 0 = nothing changed, -1 = failed.
  int grab(int ms) {
    if (!dxgi && had && nowMs() - retryT > 2000) { retryT = nowMs(); dxgi = openDxgi(); }  // an admin prompt, a full-screen game or a locked screen takes it away for a while only
    if (dxgi) { int r = grabDxgi(ms); if (r < 0 && openDxgi()) r = grabDxgi(ms); if (r == 1 && fresh) { fresh = false; if (black(cur)) grabGdi(); } if (r >= 0) return r; dxgi = false; retryT = nowMs(); }  // the very first picture can come out black
    return grabGdi();
  }
  int grabDxgi(int ms) {
    DXGI_OUTDUPL_FRAME_INFO fi; Com<IDXGIResource> res; HRESULT hr = dup->AcquireNextFrame(ms, &fi, res.out());
    if (hr == DXGI_ERROR_WAIT_TIMEOUT) return 0; if (FAILED(hr)) return -1;
    if (fi.LastPresentTime.QuadPart == 0 && cur.w) { dup->ReleaseFrame(); return 0; }  // only the pointer moved
    double t = nowMs(); Com<ID3D11Texture2D> tex; int ok = -1;
    if (SUCCEEDED(res->QueryInterface(__uuidof(ID3D11Texture2D), (void**)tex.out()))) {
      D3D11_TEXTURE2D_DESC d; tex->GetDesc(&d);
      if (!stage || sw != d.Width || sh != d.Height) { d.Usage = D3D11_USAGE_STAGING; d.BindFlags = 0; d.CPUAccessFlags = D3D11_CPU_ACCESS_READ; d.MiscFlags = 0; d.MipLevels = 1; d.ArraySize = 1; d.SampleDesc.Count = 1; d.SampleDesc.Quality = 0; if (FAILED(d3d->CreateTexture2D(&d, nullptr, stage.out()))) { dup->ReleaseFrame(); return -1; } sw = d.Width; sh = d.Height; }
      ctx->CopyResource(stage.p, tex.p); D3D11_MAPPED_SUBRESOURCE map;
      if (SUCCEEDED(ctx->Map(stage.p, 0, D3D11_MAP_READ, 0, &map))) {
        cur.w = sw; cur.h = sh; cur.stride = sw * 4; cur.px.resize((size_t)cur.stride * sh);
        for (UINT y = 0; y < sh; y++) memcpy(&cur.px[(size_t)y * cur.stride], (uint8_t*)map.pData + (size_t)y * map.RowPitch, cur.stride);
        ctx->Unmap(stage.p, 0); cur.t = t; ok = 1;
      }
    }
    dup->ReleaseFrame(); return ok;
  }
  int grabGdi() {
    int w = area.right - area.left, h = area.bottom - area.top; HDC scr = GetDC(nullptr); if (!scr) return -1;
    if (!mem || bw != w || bh != h) {
      if (bmp) DeleteObject(bmp); if (mem) DeleteDC(mem); mem = CreateCompatibleDC(scr); BITMAPINFO bi{}; bi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER); bi.bmiHeader.biWidth = w; bi.bmiHeader.biHeight = -h; bi.bmiHeader.biPlanes = 1; bi.bmiHeader.biBitCount = 32;
      bmp = CreateDIBSection(scr, &bi, DIB_RGB_COLORS, &bits, nullptr, 0); if (!bmp) { ReleaseDC(nullptr, scr); return -1; } SelectObject(mem, bmp); bw = w; bh = h;
    }
    double t = nowMs(); BOOL ok = BitBlt(mem, 0, 0, w, h, scr, area.left, area.top, SRCCOPY); ReleaseDC(nullptr, scr); if (!ok) return -1; GdiFlush(); gdiMs = gdiMs * 0.7 + (nowMs() - t) * 0.3;
    size_t n = (size_t)w * h * 4; bool same = cur.w == w && cur.h == h && cur.px.size() == n && !memcmp(cur.px.data(), bits, n);
    if (same) return 0; cur.w = w; cur.h = h; cur.stride = w * 4; cur.px.resize(n); memcpy(cur.px.data(), bits, n); cur.t = t; return 1;
  }
};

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
  int cw = c.right - c.left, ch = c.bottom - c.top; stride = (dw * 3 + 3) & ~3; out.assign((size_t)stride * dh, 0);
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

inline bool jpeg(IWICImagingFactory* f, std::vector<uint8_t>& bgr, int w, int h, int stride, float q, std::vector<uint8_t>& out) {
  IStream* st = nullptr; if (FAILED(CreateStreamOnHGlobal(nullptr, TRUE, &st))) return false; bool ok = false;
  { Com<IWICBitmapEncoder> enc; Com<IWICBitmapFrameEncode> fr; IPropertyBag2* bag = nullptr;
    if (SUCCEEDED(f->CreateEncoder(GUID_ContainerFormatJpeg, nullptr, enc.out())) && SUCCEEDED(enc->Initialize(st, WICBitmapEncoderNoCache)) && SUCCEEDED(enc->CreateNewFrame(fr.out(), &bag))) {
      wchar_t nm[] = L"ImageQuality"; PROPBAG2 pb{}; pb.pstrName = nm; VARIANT v; VariantInit(&v); v.vt = VT_R4; v.fltVal = q; bag->Write(1, &pb, &v);
      GUID fmt = GUID_WICPixelFormat24bppBGR;
      if (SUCCEEDED(fr->Initialize(bag)) && SUCCEEDED(fr->SetSize(w, h)) && SUCCEEDED(fr->SetPixelFormat(&fmt)) && SUCCEEDED(fr->WritePixels(h, stride, (UINT)bgr.size(), bgr.data())) && SUCCEEDED(fr->Commit()) && SUCCEEDED(enc->Commit())) {
        STATSTG s; if (SUCCEEDED(st->Stat(&s, STATFLAG_NONAME))) { out.resize((size_t)s.cbSize.QuadPart); LARGE_INTEGER z{}; st->Seek(z, STREAM_SEEK_SET, nullptr); ULONG rd = 0; st->Read(out.data(), (ULONG)out.size(), &rd); ok = rd == out.size(); } }
    }
    if (bag) bag->Release(); }
  st->Release(); return ok;
}
