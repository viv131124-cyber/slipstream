// A stand-in for programs in tests of the installer (uac.js): it only writes down that it was started, by whom, with which rights and with which words. With "stay" in its name it stays for a while.
// Built on a Mac: zig c++ -target x86_64-windows-gnu -std=c++20 -O2 -s -static -municode -Wl,--subsystem,windows test/win/mark.cpp -o mark.exe -ladvapi32
#include <windows.h>
#include <string>
static std::wstring raised() { HANDLE t = nullptr; TOKEN_ELEVATION_TYPE k = TokenElevationTypeDefault; DWORD n = 0; if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &t)) return L"?"; GetTokenInformation(t, TokenElevationType, &k, sizeof k, &n); TOKEN_ELEVATION e{}; GetTokenInformation(t, TokenElevation, &e, sizeof e, &n); CloseHandle(t); return std::to_wstring((int)k) + (e.TokenIsElevated ? L" high" : L" normal"); }
int WINAPI wWinMain(HINSTANCE, HINSTANCE, LPWSTR, int) {
  wchar_t me[1024] = L"", who[256] = L""; DWORD n = 256; GetModuleFileNameW(nullptr, me, 1024); GetUserNameW(who, &n); const std::wstring l = std::wstring(me) + L" | " + raised() + L" | " + who + L" | " + GetCommandLineW() + L"\r\n"; const int k = WideCharToMultiByte(CP_UTF8, 0, l.c_str(), -1, nullptr, 0, nullptr, nullptr); std::string s(k, 0); WideCharToMultiByte(CP_UTF8, 0, l.c_str(), -1, &s[0], k, nullptr, nullptr); s.resize(k - 1);
  for (int i = 0; i < 50; i++) { HANDLE f = CreateFileW(L"C:\\Users\\Public\\slip-marks.txt", FILE_APPEND_DATA, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_ALWAYS, 0, nullptr); if (f != INVALID_HANDLE_VALUE) { DWORD w; WriteFile(f, s.data(), (DWORD)s.size(), &w, nullptr); CloseHandle(f); break; } Sleep(50); }
  if (wcsstr(me, L"stay")) Sleep(25000); return 0;
}
