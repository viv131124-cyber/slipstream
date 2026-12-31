// Screen capture. Uses Desktop Duplication (the GPU hands over each new frame), and falls back to GDI where that is not
// available (remote sessions, rotated screens, some virtual machines).
#pragma once
#include "common.hpp"
#include "../share/vision.hpp"
#include <d3d11.h>
#include <dxgi1_2.h>
#include <wincodec.h>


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
