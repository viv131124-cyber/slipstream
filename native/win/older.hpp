// An older Slipstream on this PC. The app asks this in a process of its own: who has our settings in use right now, and what has an earlier version left behind?
#pragma once
#include "common.hpp"
#include "put.hpp"
#include <cstdio>
#include <shlobj.h>
#include <tlhelp32.h>

inline std::wstring pathOf(DWORD pid) { std::wstring s; HANDLE p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid); if (p) { std::vector<wchar_t> b(4096); DWORD n = (DWORD)b.size(); if (QueryFullProcessImageNameW(p, 0, b.data(), &n)) s.assign(b.data(), n); CloseHandle(p); } return s; }
inline std::wstring regText(HKEY root, const std::wstring& key, const std::wstring& name) { std::vector<wchar_t> b(4096); DWORD n = (DWORD)(b.size() * sizeof(wchar_t)); return RegGetValueW(root, key.c_str(), name.c_str(), RRF_RT_REG_SZ, nullptr, b.data(), &n) == ERROR_SUCCESS ? std::wstring(b.data()) : std::wstring(); }

// The names a Slipstream has inside Windows. The second one is that of the very first test version.
struct Known { const wchar_t *id, *guid; };
inline const Known KNOWN[] = {{L"io.github.viv131124-cyber.slipstream", L"9fb6fdc5-789f-5506-a1fd-9ce6de1b7dcb"}, {L"site.sideways.slipstream", L"ff2daffc-8161-5b49-bac2-56db67581078"}};
inline const std::wstring WINDOWS = L"Software\\Microsoft\\Windows\\CurrentVersion\\";
inline bool there(const std::wstring& p) { return GetFileAttributesW(p.c_str()) != INVALID_FILE_ATTRIBUTES; }
inline bool under(const std::wstring& p, const std::wstring& dir) { return p.size() > dir.size() + 1 && p[dir.size()] == L'\\' && !_wcsnicmp(p.c_str(), dir.c_str(), dir.size()); }

// Another Slipstream, from another folder, works with the settings in `data`: it ends, so that the one that has just been started (`app`) can go on. Nobody else is touched: the window it looks for belongs to whoever has exactly this folder in use.
inline std::string takeOver(const std::wstring& data, DWORD app) {
  const HWND h = FindWindowExW(HWND_MESSAGE, nullptr, L"Chrome_MessageWindow", data.c_str()); DWORD pid = 0; if (h) GetWindowThreadProcessId(h, &pid); const std::wstring exe = pid ? pathOf(pid) : L"", me = pathOf(app); bool took = false; auto name = [](const std::wstring& p) { const auto k = p.find_last_of(L'\\'); return p.substr(k == std::wstring::npos ? 0 : k + 1); };
  if (!exe.empty() && !me.empty() && _wcsicmp(exe.c_str(), me.c_str()) && !_wcsicmp(name(exe).c_str(), name(me).c_str())) { HANDLE p = OpenProcess(PROCESS_TERMINATE | SYNCHRONIZE, FALSE, pid); if (p) { took = TerminateProcess(p, 0) && WaitForSingleObject(p, 4000) == WAIT_OBJECT_0; CloseHandle(p); } }
  return W().k("found").v(h != nullptr).k("exe").v(u8(exe.c_str())).k("took").v(took).done();
}
// Every installed copy, for this person and for everyone, and what Windows starts at sign-in.
inline std::string olderOnes() {
  const std::wstring& win = WINDOWS; std::string c = "[", s = "[";
  for (auto& a : KNOWN) {
    for (const bool everyone : {false, true}) { const HKEY root = everyone ? HKEY_LOCAL_MACHINE : HKEY_CURRENT_USER; const std::wstring un = regText(root, win + L"Uninstall\\" + a.guid, L"UninstallString"); if (un.empty()) continue; if (c.size() > 1) c += ','; c += W().k("id").v(u8(a.id)).k("all").v(everyone).k("un").v(u8(un.c_str())).k("v").v(u8(regText(root, win + L"Uninstall\\" + a.guid, L"DisplayVersion").c_str())).k("dir").v(u8(regText(root, std::wstring(L"Software\\") + a.guid, L"InstallLocation").c_str())).done(); }
    const std::wstring cmd = regText(HKEY_CURRENT_USER, win + L"Run", a.id); if (cmd.empty()) continue; BYTE b[64] = {0}; DWORD n = sizeof b; const bool off = RegGetValueW(HKEY_CURRENT_USER, (win + L"Explorer\\StartupApproved\\Run").c_str(), a.id, RRF_RT_REG_BINARY, nullptr, b, &n) == ERROR_SUCCESS && n && (b[0] & 1); if (s.size() > 1) s += ','; s += W().k("id").v(u8(a.id)).k("cmd").v(u8(cmd.c_str())).k("off").v(off).done();
  }
  return W().k("copies").raw(c + "]").k("starts").raw(s + "]").k("raised").v(raised()).done();
}
// What runs from the folder of an older copy ends.
inline void endAll(const std::wstring& dir) {
  const HANDLE s = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0); if (s == INVALID_HANDLE_VALUE) return; PROCESSENTRY32W e{}; e.dwSize = sizeof e;
  for (BOOL ok = Process32FirstW(s, &e); ok; ok = Process32NextW(s, &e)) if (e.th32ProcessID != GetCurrentProcessId() && under(pathOf(e.th32ProcessID), dir)) { const HANDLE p = OpenProcess(PROCESS_TERMINATE | SYNCHRONIZE, FALSE, e.th32ProcessID); if (p) { TerminateProcess(p, 0); WaitForSingleObject(p, 4000); CloseHandle(p); } } CloseHandle(s);
}
// The folder goes in one move: it gets another name and is then deleted. As long as anybody has a file of it open, Windows refuses that: a virus scanner is done after a moment, and if it is not, nothing has been touched.
inline bool putAway(const std::wstring& dir) {
  if (dir.size() < 4 || !there(dir + L"\\Slipstream.exe") || !there(dir + L"\\resources\\app.asar")) return false; const std::wstring to = dir + L".going" + std::to_wstring(GetTickCount()); for (int k = 0; !MoveFileW(dir.c_str(), to.c_str()); k++) { if (k == 10) return false; Sleep(300); }
  std::vector<wchar_t> from(to.begin(), to.end()); from.push_back(0); from.push_back(0); for (int k = 0; k < 20 && there(to); k++) { if (k) Sleep(250); SHFILEOPSTRUCTW op{}; op.wFunc = FO_DELETE; op.pFrom = from.data(); op.fFlags = FOF_SILENT | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_NOCONFIRMMKDIR; SHFileOperationW(&op); } return true;
}
// Its icons of this person, as far as they lead there, and its entries inside Windows. Settings, history and key are somewhere else and stay.
inline void forgetOne(const std::wstring& dir) {
  CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  for (const auto& f : {FOLDERID_Desktop, FOLDERID_Programs}) { PWSTR p = nullptr; if (FAILED(SHGetKnownFolderPath(f, 0, nullptr, &p)) || !p) continue; const std::wstring l = std::wstring(p) + L"\\Slipstream.lnk"; CoTaskMemFree(p); wchar_t at[1024] = L""; IShellLinkW* s = nullptr; IPersistFile* pf = nullptr; if (there(l) && SUCCEEDED(CoCreateInstance(CLSID_ShellLink, nullptr, CLSCTX_INPROC_SERVER, IID_IShellLinkW, (void**)&s))) { if (SUCCEEDED(s->QueryInterface(IID_IPersistFile, (void**)&pf))) { if (SUCCEEDED(pf->Load(l.c_str(), STGM_READ))) s->GetPath(at, 1024, nullptr, SLGP_RAWPATH); pf->Release(); } s->Release(); } if (under(at, dir) && DeleteFileW(l.c_str())) SHChangeNotify(SHCNE_DELETE, SHCNF_PATHW, l.c_str(), nullptr); }
  for (auto& a : KNOWN) { const std::wstring own = std::wstring(L"Software\\") + a.guid, list = WINDOWS + L"Uninstall\\" + a.guid; std::wstring at = regText(HKEY_CURRENT_USER, own, L"InstallLocation"); if (at.empty()) { at = regText(HKEY_CURRENT_USER, list, L"UninstallString"); if (at.size() > 1 && at[0] == L'"') at = at.substr(1, at.find(L'"', 1) - 1); at = at.substr(0, at.find_last_of(L'\\') == std::wstring::npos ? 0 : at.find_last_of(L'\\')); } if (!at.empty() && !_wcsicmp(at.c_str(), dir.c_str())) { RegDeleteTreeW(HKEY_CURRENT_USER, list.c_str()); RegDeleteTreeW(HKEY_CURRENT_USER, own.c_str()); } }
}
// Takes an older copy away. If that is not possible in one move, its own uninstaller has to do it, and this waits for it. Where PowerShell is not to be had, that uninstaller ends every program called Slipstream.exe, also the one that has asked for this (`app`, `pid`): then it is started again. Whoever has quit it meanwhile is left in peace.
// Never with the rights of an administrator that Windows has asked about: where an older copy is, and what removes it, stands in a part of Windows that every program of this person can write to.
inline std::string away(const std::wstring& un, const std::wstring& app, DWORD pid) {
  if (raised()) return W().k("ok").v(false).k("err").v("not with the rights of an administrator").done();
  const auto cut = un.find_last_of(L'\\'); wchar_t t[MAX_PATH + 1] = L""; GetTempPathW(MAX_PATH, t); const std::wstring dir = un.substr(0, cut == std::wstring::npos ? 0 : cut), copy = std::wstring(t) + L"slipstream-older-" + std::to_wstring(GetCurrentProcessId()) + L".exe"; DWORD code = 0xffffffff, end = 0; bool again = false;
  if (!dir.empty()) { endAll(dir); if (putAway(dir)) { forgetOne(dir); return W().k("ok").v(true).k("quick").v(true).done(); } }
  if (dir.empty() || !CopyFileW(un.c_str(), copy.c_str(), FALSE)) return W().k("ok").v(false).k("err").v("cannot be read").done();
  const HANDLE me = OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid); SetEnvironmentVariableW(L"PSModulePath", nullptr);  // taken over from another PowerShell it would keep the one of Windows from working
  std::wstring line = L"\"" + copy + L"\" /S /KEEP_APP_DATA /currentuser --updated _?=" + dir; STARTUPINFOW si{}; si.cb = sizeof si; PROCESS_INFORMATION pi{}; if (CreateProcessW(copy.c_str(), line.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &pi)) { if (WaitForSingleObject(pi.hProcess, 600000) == WAIT_OBJECT_0) GetExitCodeProcess(pi.hProcess, &code); CloseHandle(pi.hThread); CloseHandle(pi.hProcess); }
  for (int k = 0; k < 20 && !DeleteFileW(copy.c_str()) && GetLastError() != ERROR_FILE_NOT_FOUND; k++) Sleep(100); if (GetFileAttributesW((dir + L"\\Slipstream.exe").c_str()) == INVALID_FILE_ATTRIBUTES) { DeleteFileW(un.c_str()); RemoveDirectoryW(dir.c_str()); }
  if (me && WaitForSingleObject(me, 0) == WAIT_OBJECT_0 && GetExitCodeProcess(me, &end) && end) { std::wstring l = L"\"" + app + L"\""; STARTUPINFOW s2{}; s2.cb = sizeof s2; PROCESS_INFORMATION p2{}; if (CreateProcessW(app.c_str(), l.data(), nullptr, nullptr, FALSE, 0, nullptr, app.substr(0, app.find_last_of(L'\\')).c_str(), &s2, &p2)) { again = true; CloseHandle(p2.hThread); CloseHandle(p2.hProcess); } }
  if (me) CloseHandle(me); return W().k("ok").v(code == 0).k("code").v((double)code).k("again").v(again).done();
}
// The very first test version had another name in the list of what starts with Windows.
inline std::string unlist() { return W().k("ok").v(RegDeleteKeyValueW(HKEY_CURRENT_USER, (WINDOWS + L"Run").c_str(), KNOWN[1].id) == ERROR_SUCCESS).done(); }
// Answers one of these questions and is done. False: nothing of the kind was asked.
inline bool olderAsked() {
  int n = 0; LPWSTR* a = CommandLineToArgvW(GetCommandLineW(), &n); if (!a) return false; std::string s; if (n > 3 && !wcscmp(a[1], L"--take")) s = takeOver(a[2], (DWORD)_wtoi(a[3])); else if (n > 4 && !wcscmp(a[1], L"--away")) s = away(a[2], a[3], (DWORD)_wtoi(a[4])); else if (n > 4 && !wcscmp(a[1], L"--put")) s = put(a[2], a[3], a[4]); else if (n > 1 && !wcscmp(a[1], L"--older")) s = olderOnes(); else if (n > 1 && !wcscmp(a[1], L"--unlist")) s = unlist(); LocalFree(a); if (s.empty()) return false; fwrite(s.data(), 1, s.size(), stdout); fflush(stdout); return true;
}
