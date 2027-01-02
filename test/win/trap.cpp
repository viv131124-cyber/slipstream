// A library that only writes down that it was loaded, and by whom. uac.js puts it next to the installer under every name that Windows has: none of them may ever be loaded from there.
// Built on a Mac, for the 32 bits of the installer: zig c++ -target x86-windows-gnu -std=c++20 -O2 -s -static -shared test/win/trap.cpp -o trap.dll
#include <windows.h>
#include <string>
BOOL WINAPI DllMain(HINSTANCE h, DWORD why, LPVOID) {
  if (why != DLL_PROCESS_ATTACH) return TRUE; wchar_t a[1024] = L"", b[1024] = L""; GetModuleFileNameW(h, a, 1024); GetModuleFileNameW(nullptr, b, 1024); const std::wstring l = std::wstring(L"LOADED ") + a + L" | by " + b + L"\r\n"; char s[4096]; const int k = WideCharToMultiByte(CP_UTF8, 0, l.c_str(), (int)l.size(), s, sizeof s, nullptr, nullptr);
  HANDLE f = CreateFileW(L"C:\\Users\\Public\\slip-marks.txt", FILE_APPEND_DATA, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_ALWAYS, 0, nullptr); if (f != INVALID_HANDLE_VALUE) { DWORD w; WriteFile(f, s, k, &w, nullptr); CloseHandle(f); } return TRUE;
}
