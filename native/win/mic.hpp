// The microphone while Slipstream waits for its name.
// The browser engine opens every microphone as a phone call ("communications"), and during a phone call Windows turns all other sounds down, by 80 % unless somebody has changed that. For a session of a few seconds that is fine; nobody wants quiet music all day long.
// Here it is opened like any simple recorder does it, and Windows leaves the other sounds alone.
//
// slipstream-helper.exe --mic "<name of a microphone, or nothing for the usual one>"
// It runs as a process of its own: whatever a sound driver does, the mouse and the keyboard are not affected. The sound goes to the standard output, 16,000 values of 16 bits a second. One line on the error output says which microphone it is, or what is wrong.
// It ends when its input is closed or nobody reads (0), when the microphone goes away or another one becomes the usual one (3), when nothing has come for two seconds (4), and when it could not be opened (5: there is none, 6: Windows does not allow it, 7: anything else).
#pragma once
#include "common.hpp"
#include <audioclient.h>
#include <mmdeviceapi.h>

static const PROPERTYKEY MIC_NAME = {{0xa45c254e, 0xdf1c, 0x4efd, {0x80, 0x20, 0x67, 0xd1, 0x46, 0xa8, 0x50, 0xe0}}, 14};  // PKEY_Device_FriendlyName

inline std::wstring micName(IMMDevice* d) { Com<IPropertyStore> s; std::wstring n; PROPVARIANT v; PropVariantInit(&v); if (SUCCEEDED(d->OpenPropertyStore(STGM_READ, s.out())) && SUCCEEDED(s->GetValue(MIC_NAME, &v)) && v.vt == VT_LPWSTR && v.pwszVal) n = v.pwszVal; PropVariantClear(&v); return n; }
inline std::wstring micId(IMMDevice* d) { LPWSTR p = nullptr; std::wstring s; if (SUCCEEDED(d->GetId(&p)) && p) { s = p; CoTaskMemFree(p); } return s; }

// Says when it is time to open the microphone anew: another one is the usual one now, ours is gone, or the one that was wished for has come back.
struct MicMoved : IMMNotificationClient {
  HANDLE ev = nullptr; std::wstring id; bool usual = true, missing = false;
  ULONG STDMETHODCALLTYPE AddRef() override { return 2; }  // it lives as long as the process
  ULONG STDMETHODCALLTYPE Release() override { return 1; }
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID r, void** p) override { if (r == __uuidof(IUnknown) || r == __uuidof(IMMNotificationClient)) { *p = static_cast<IMMNotificationClient*>(this); return S_OK; } *p = nullptr; return E_NOINTERFACE; }
  HRESULT STDMETHODCALLTYPE OnDefaultDeviceChanged(EDataFlow f, ERole r, LPCWSTR d) override { if (usual && f == eCapture && r == eConsole && (!d || id != d)) SetEvent(ev); return S_OK; }
  HRESULT STDMETHODCALLTYPE OnDeviceStateChanged(LPCWSTR d, DWORD s) override { if (d && (id == d ? s != DEVICE_STATE_ACTIVE : missing && s == DEVICE_STATE_ACTIVE)) SetEvent(ev); return S_OK; }
  HRESULT STDMETHODCALLTYPE OnDeviceRemoved(LPCWSTR d) override { if (d && id == d) SetEvent(ev); return S_OK; }
  HRESULT STDMETHODCALLTYPE OnDeviceAdded(LPCWSTR) override { return S_OK; }
  HRESULT STDMETHODCALLTYPE OnPropertyValueChanged(LPCWSTR, const PROPERTYKEY) override { return S_OK; }
};

// The one with this name (the browser engine adds something in brackets to the names it knows), otherwise the usual one.
inline HRESULT micFind(IMMDeviceEnumerator* e, const std::wstring& want, Com<IMMDevice>& d, bool& usual) {
  usual = true; if (!want.empty()) { Com<IMMDeviceCollection> all; UINT n = 0; if (SUCCEEDED(e->EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE, all.out())) && SUCCEEDED(all->GetCount(&n))) for (UINT i = 0; i < n; i++) { if (FAILED(all->Item(i, d.out()))) continue; std::wstring s = micName(d.p); if (!s.empty() && want.compare(0, s.size(), s) == 0) { usual = false; return S_OK; } } }
  return e->GetDefaultAudioEndpoint(eCapture, eConsole, d.out());
}

// 16,000 values a second, one channel: Windows mixes and converts by itself. Room for a second of sound, so that nothing is lost while the computer is busy.
inline HRESULT micOpen(IAudioClient* c, DWORD more = 0) { WAVEFORMATEX f = {WAVE_FORMAT_PCM, 1, 16000, 32000, 2, 16, 0}; return c->Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY | more, 10000000, 0, &f, nullptr); }

// Hands on what comes, in pieces of at least 16 ms, until one of the two events is set, `put` says that nobody reads any more, or nothing comes.
template <class Put> int micRun(IAudioClient* c, HANDLE stop, HANDLE moved, Put put, HRESULT& hr) {
  HANDLE ev = CreateEventW(nullptr, FALSE, FALSE, nullptr); Com<IAudioCaptureClient> in; if (FAILED(hr = c->SetEventHandle(ev)) || FAILED(hr = c->GetService(__uuidof(IAudioCaptureClient), (void**)in.out())) || FAILED(hr = c->Start())) return 7;
  std::vector<int16_t> b; HANDLE w[] = {stop, moved, ev}; double last = nowMs();
  for (;;) {
    DWORD r = WaitForMultipleObjects(3, w, FALSE, 2000); if (r == WAIT_OBJECT_0) return 0; if (r == WAIT_OBJECT_0 + 1) return 3;
    for (UINT32 n = 0;;) { if (FAILED(hr = in->GetNextPacketSize(&n))) return 3; if (!n) break; BYTE* p = nullptr; DWORD f = 0; if (FAILED(hr = in->GetBuffer(&p, &n, &f, nullptr, nullptr))) return 3; if (!p || (f & AUDCLNT_BUFFERFLAGS_SILENT)) b.insert(b.end(), n, 0); else b.insert(b.end(), (int16_t*)p, (int16_t*)p + n); in->ReleaseBuffer(n); last = nowMs(); }
    if (b.size() >= 256) { if (!put(b.data(), b.size())) return 0; b.clear(); } if (nowMs() - last >= 1900) return 4;
  }
}

inline void micSay(const std::string& s) { DWORD n; WriteFile(GetStdHandle(STD_ERROR_HANDLE), (s + "\n").data(), (DWORD)s.size() + 1, &n, nullptr); }
inline int micWhy(HRESULT hr, const char* at) { char b[16]; snprintf(b, sizeof b, "0x%08lx", (unsigned long)hr); micSay(W().k("at").v(at).k("why").v(b).done()); return hr == E_ACCESSDENIED ? 6 : hr == HRESULT_FROM_WIN32(ERROR_NOT_FOUND) ? 5 : 7; }

// Did the command line ask for it? Then this is all the process does.
inline bool micAsked(int& code) {
  int n = 0; LPWSTR* a = CommandLineToArgvW(GetCommandLineW(), &n); bool yes = a && n > 1 && !wcscmp(a[1], L"--mic"); std::wstring want = yes && n > 2 ? a[2] : L""; if (a) LocalFree(a); if (!yes) return false;
  CoInitializeEx(nullptr, COINIT_MULTITHREADED); HANDLE stop = CreateEventW(nullptr, TRUE, FALSE, nullptr), moved = CreateEventW(nullptr, TRUE, FALSE, nullptr), out = GetStdHandle(STD_OUTPUT_HANDLE);
  std::thread([stop] { char b[64]; DWORD r = 0; while (ReadFile(GetStdHandle(STD_INPUT_HANDLE), b, sizeof b, &r, nullptr) && r) {} SetEvent(stop); }).detach();
  Com<IMMDeviceEnumerator> e; Com<IMMDevice> d; Com<IAudioClient> c; bool usual = true; static MicMoved m; HRESULT hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, __uuidof(IMMDeviceEnumerator), (void**)e.out()); if (FAILED(hr)) { code = micWhy(hr, "devices"); return true; }
  if (FAILED(hr = micFind(e.p, want, d, usual))) { code = micWhy(hr, "find"); return true; }
  m.ev = moved; m.id = micId(d.p); m.usual = usual; m.missing = usual && !want.empty(); e->RegisterEndpointNotificationCallback(&m);
  if (FAILED(hr = d->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, (void**)c.out()))) { code = micWhy(hr, "activate"); return true; } if (FAILED(hr = micOpen(c.p))) { code = micWhy(hr, "open"); return true; }
  micSay(W().k("name").v(u8(micName(d.p).c_str())).k("usual").v(usual).done());
  code = micRun(c.p, stop, moved, [out](const int16_t* p, size_t n) { const char* b = (const char*)p; DWORD left = (DWORD)(n * 2), k = 0; while (left) { if (!WriteFile(out, b, left, &k, nullptr) || !k) return false; b += k; left -= k; } return true; }, hr); if (code == 7) code = micWhy(hr, "start"); return true;
}
