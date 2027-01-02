// A new version is put in. The file was checked when it arrived, but until the installer has started, and while Windows asks whether it may change anything, another program could exchange it. So it is held here in a way that nobody can write to it, rename it or delete it,
// it is looked at once more through that very handle, and it is started from where it really lies, not from where somebody says it does. The installer holds its own file in the same way until it is done. Answers when the installer has ended; usually it ends us first, together with Slipstream.
#pragma once
#include "common.hpp"
#include <bcrypt.h>
#include <cstdio>

// Did Windows ask before this program got the rights of an administrator? Then nothing that the person's other programs may have written is started or deleted with them. Where Windows never asks, every program has these rights anyway. Not known counts as yes.
inline bool raised() { HANDLE t = nullptr; if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &t)) return true; TOKEN_ELEVATION_TYPE k = TokenElevationTypeDefault; DWORD n = 0; const bool ok = GetTokenInformation(t, TokenElevationType, &k, sizeof k, &n); CloseHandle(t); return !ok || k == TokenElevationTypeFull; }

inline std::string sumOf(HANDLE f) {
  BCRYPT_ALG_HANDLE a = nullptr; BCRYPT_HASH_HANDLE h = nullptr; std::string s; if (BCryptOpenAlgorithmProvider(&a, BCRYPT_SHA512_ALGORITHM, nullptr, 0) < 0) return s;
  if (BCryptCreateHash(a, &h, nullptr, 0, nullptr, 0, 0) >= 0) {
    std::vector<BYTE> b(4u << 20); bool ok = true; for (DWORD n = 0; ok; ) { if (!ReadFile(f, b.data(), (DWORD)b.size(), &n, nullptr)) ok = false; else if (!n) break; else ok = BCryptHashData(h, b.data(), n, 0) >= 0; }
    BYTE d[64]; if (ok && BCryptFinishHash(h, d, sizeof d, 0) >= 0) for (const BYTE x : d) { char t[3]; snprintf(t, sizeof t, "%02x", x); s += t; } BCryptDestroyHash(h);
  }
  BCryptCloseAlgorithmProvider(a, 0); return s;
}

inline std::string put(const std::wstring& file, const std::wstring& want, const std::wstring& who) {
  const auto no = [](const char* why) { return W().k("ok").v(false).k("err").v(why).done(); }; if (want.size() != 128 || (who != L"all" && who != L"me")) return no("asked");
  HANDLE f = INVALID_HANDLE_VALUE; for (int k = 0; k < 30; k++) { f = CreateFileW(file.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_FLAG_SEQUENTIAL_SCAN, nullptr); if (f != INVALID_HANDLE_VALUE || GetLastError() != ERROR_SHARING_VIOLATION) break; Sleep(300); } if (f == INVALID_HANDLE_VALUE) return no("read");  // somebody may still be writing to it or looking at it
  if (sumOf(f) != u8(want.c_str())) { CloseHandle(f); return no("changed"); }
  std::vector<wchar_t> b(32768); const DWORD n = GetFinalPathNameByHandleW(f, b.data(), (DWORD)b.size(), FILE_NAME_NORMALIZED | VOLUME_NAME_DOS); std::wstring at(b.data(), n < b.size() ? n : 0); if (at.size() < 8 || at.compare(0, 4, L"\\\\?\\") || at[5] != L':') { CloseHandle(f); return no("place"); } at = at.substr(4);  // on a disk of this PC
  wchar_t sys[MAX_PATH + 1] = L""; GetSystemDirectoryW(sys, MAX_PATH); std::wstring line = L"\"" + at + L"\" --updated --force-run " + (who == L"all" ? L"/allusers" : L"/currentuser"); STARTUPINFOW si{}; si.cb = sizeof si; PROCESS_INFORMATION pi{};
  if (!CreateProcessW(at.c_str(), line.data(), nullptr, nullptr, FALSE, 0, nullptr, sys, &si, &pi)) { const DWORD e = GetLastError(); CloseHandle(f); return W().k("ok").v(false).k("err").v("start").k("code").v((double)e).done(); }
  CloseHandle(pi.hThread); WaitForSingleObject(pi.hProcess, INFINITE); DWORD code = 0; GetExitCodeProcess(pi.hProcess, &code); CloseHandle(pi.hProcess); CloseHandle(f); return W().k("ok").v(true).k("code").v((double)code).done();
}
