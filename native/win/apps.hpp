// Opening apps and links, and handling windows.
#pragma once
#include "common.hpp"
#include <shlobj.h>
#include <shobjidl.h>
#include <propkey.h>
#include <propvarutil.h>
#include <dwmapi.h>
#include <psapi.h>
#include <endpointvolume.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <audiopolicy.h>

struct App { std::string name, id; };
// Everything in the Start menu, classic programs and Store apps alike.
inline std::vector<App> listApps() {
  std::vector<App> v; Com<IShellItem> f; if (FAILED(SHGetKnownFolderItem(FOLDERID_AppsFolder, KF_FLAG_DEFAULT, nullptr, __uuidof(IShellItem), (void**)f.out()))) return v;
  Com<IEnumShellItems> en; if (FAILED(f->BindToHandler(nullptr, BHID_EnumItems, __uuidof(IEnumShellItems), (void**)en.out()))) return v; IShellItem* it = nullptr;
  while (en->Next(1, &it, nullptr) == S_OK) { LPWSTR n = nullptr, p = nullptr; if (SUCCEEDED(it->GetDisplayName(SIGDN_NORMALDISPLAY, &n)) && SUCCEEDED(it->GetDisplayName(SIGDN_PARENTRELATIVEPARSING, &p)) && n && p) v.push_back({u8(n), u8(p)}); if (n) CoTaskMemFree(n); if (p) CoTaskMemFree(p); it->Release(); }
  return v;
}
// Lets the new window come to the front: Windows only allows this right after some input.
inline void allowFront() { AllowSetForegroundWindow(ASFW_ANY); }
inline std::string launchApp(const std::string& id) {
  allowFront(); std::wstring w = L"shell:AppsFolder\\" + u16(id); SHELLEXECUTEINFOW s{}; s.cbSize = sizeof s; s.fMask = SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC; s.lpFile = w.c_str(); s.nShow = SW_SHOWNORMAL; if (ShellExecuteExW(&s)) return ""; char b[48]; snprintf(b, 48, "could not start (error %lu)", GetLastError()); return b;
}
// Links and folders only. Files that run code are refused here: they go through the normal, visible route instead.
inline std::string openTarget(const std::string& t) {
  std::string l = t; std::transform(l.begin(), l.end(), l.begin(), ::tolower); bool link = l.rfind("http://", 0) == 0 || l.rfind("https://", 0) == 0 || l.rfind("mailto:", 0) == 0 || l.rfind("ms-settings:", 0) == 0 || l.rfind("spotify:", 0) == 0 || l.rfind("ms-windows-store://search/", 0) == 0;
  if (link) for (unsigned char c : t) if (c <= 32 || c > 126 || strchr("\"<>\\^`{|}", c)) return "that address is not right";  // a link may become a part of the command line of another program: see link() in address.js
  std::wstring w = u16(t); if (!link) { wchar_t ex[1024]; DWORD n = ExpandEnvironmentStringsW(w.c_str(), ex, 1024); if (n && n <= 1024) w = ex; if (w.size() > 1 && (w[0] == L'\\' || w[0] == L'/') && (w[1] == L'\\' || w[1] == L'/')) return "network paths are not opened directly"; DWORD a = GetFileAttributesW(w.c_str()); if (a == INVALID_FILE_ATTRIBUTES) return "not found";
    if (!(a & FILE_ATTRIBUTE_DIRECTORY)) { auto d = w.find_last_of(L'.'); std::wstring e = d == std::wstring::npos ? L"" : w.substr(d); for (auto& c : e) c = towlower(c); static const std::set<std::wstring> safe = {L".txt", L".pdf", L".doc", L".docx", L".xls", L".xlsx", L".ppt", L".pptx", L".png", L".jpg", L".jpeg", L".gif", L".webp", L".mp3", L".wav", L".mp4", L".mov", L".mkv", L".csv", L".md", L".rtf", L".html"}; if (!safe.count(e)) return "this file type can run code, so it is not opened directly"; } }
  allowFront(); SHELLEXECUTEINFOW s{}; s.cbSize = sizeof s; s.fMask = SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC; s.lpFile = w.c_str(); s.nShow = SW_SHOWNORMAL; if (ShellExecuteExW(&s)) return ""; char b[48]; snprintf(b, 48, "could not open (error %lu)", GetLastError()); return b;
}

// Looks for files, by name and by what is in them, in the person's own folders. The results come in a normal Explorer window. The address is put together here, so it can only ever point at this PC.
inline std::string searchFiles(const std::string& q) {
  PWSTR p = nullptr; if (FAILED(SHGetKnownFolderPath(FOLDERID_Profile, 0, nullptr, &p)) || !p) return "your folders were not found"; std::string home = u8(p); CoTaskMemFree(p);
  auto enc = [](const std::string& s) { std::string o; char b[8]; for (unsigned char c : s) if (isalnum(c)) o += (char)c; else { snprintf(b, 8, "%%%02X", c); o += b; } return o; };
  std::wstring w = u16("search-ms:displayname=Search%20results&crumb=System.Generic.String%3A" + enc(q) + "&crumb=location:" + enc(home)); allowFront(); SHELLEXECUTEINFOW s{}; s.cbSize = sizeof s; s.fMask = SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC; s.lpFile = w.c_str(); s.nShow = SW_SHOWNORMAL; if (ShellExecuteExW(&s)) return ""; char b[48]; snprintf(b, 48, "could not search (error %lu)", GetLastError()); return b;
}

struct Win { HWND h; std::string title, cls, exe; RECT r; bool min, max; DWORD pid; };
// A program that runs as administrator does not even let a normal one ask: being refused is the answer.
inline bool isElevated(DWORD pid) { bool e = false; HANDLE p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid), t = nullptr; if (p) { if (OpenProcessToken(p, TOKEN_QUERY, &t)) { TOKEN_ELEVATION x{}; DWORD n = 0; if (GetTokenInformation(t, TokenElevation, &x, sizeof x, &n)) e = x.TokenIsElevated != 0; CloseHandle(t); } else e = GetLastError() == ERROR_ACCESS_DENIED; CloseHandle(p); } return e; }
inline RECT frameOf(HWND h) { RECT r{}; if (FAILED(DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, &r, sizeof r)) || r.right <= r.left) GetWindowRect(h, &r); return r; }
inline bool isAppWindow(HWND h) {
  if (!IsWindowVisible(h) || isOwn(h)) return false; LONG ex = GetWindowLongW(h, GWL_EXSTYLE); if ((ex & WS_EX_TOOLWINDOW) && !(ex & WS_EX_APPWINDOW)) return false; if (GetWindow(h, GW_OWNER) && !(ex & WS_EX_APPWINDOW)) return false; if (GetWindowTextLengthW(h) == 0) return false;
  int cl = 0; if (SUCCEEDED(DwmGetWindowAttribute(h, DWMWA_CLOAKED, &cl, sizeof cl)) && cl) return false; wchar_t c[64] = L""; GetClassNameW(h, c, 64); return wcscmp(c, L"Progman") && wcscmp(c, L"WorkerW") && wcscmp(c, L"Shell_TrayWnd");
}
// Browsers, and apps that are made of web pages, only build the list of what is on a page after somebody has asked for it.
inline bool webInside(HWND h) { wchar_t c[64] = L""; GetClassNameW(h, c, 64); if (!wcsncmp(c, L"Chrome_WidgetWin", 16) || !wcsncmp(c, L"Mozilla", 7)) return true; bool f = false; EnumChildWindows(h, [](HWND k, LPARAM p) -> BOOL { wchar_t n[64] = L""; GetClassNameW(k, n, 64); if (wcsncmp(n, L"Chrome_", 7)) return TRUE; *(bool*)p = true; return FALSE; }, (LPARAM)&f); return f; }
inline Win describe(HWND h) { Win w; w.h = h; wchar_t b[512] = L""; GetWindowTextW(h, b, 512); w.title = u8(b); GetClassNameW(h, b, 512); w.cls = u8(b); w.pid = 0; GetWindowThreadProcessId(h, &w.pid); w.exe = exeOf(w.pid); w.r = frameOf(h); w.min = IsIconic(h); w.max = IsZoomed(h); return w; }
inline std::vector<Win> listWindows() { std::vector<Win> v; EnumWindows([](HWND h, LPARAM lp) -> BOOL { if (isAppWindow(h)) ((std::vector<Win>*)lp)->push_back(describe(h)); return TRUE; }, (LPARAM)&v); return v; }
// The taskbar, or a window that is there but not shown. Windows hands the keyboard to one of these when another window lets go of it; nobody works in them.
inline bool isNobody(HWND h) { wchar_t c[64] = L""; GetClassNameW(h, c, 64); if (!wcscmp(c, L"Shell_TrayWnd") || !wcscmp(c, L"Shell_SecondaryTrayWnd")) return true; int cl = 0; return SUCCEEDED(DwmGetWindowAttribute(h, DWMWA_CLOAKED, &cl, sizeof cl)) && cl; }
inline std::atomic<HWND> g_lastFront{nullptr};  // the last window that was really in front: the person was working there before our own bar took the keyboard
// Our mark and our small window lie on top of everything. But a window that another program opens in the very moment in which one of ours goes on top can land above all of these, the taskbar included, although it is none of them, and stays there: Windows itself does not notice. So this is looked at whenever another window comes to the front, and put right.
// Left alone is what Windows has taken down on purpose: while a game or a film fills the screen.
inline std::atomic<HWND> g_high[4];
inline int keepOnTop() {
  bool any = false; for (auto& w : g_high) any = any || w.load(); if (!any) return 0; struct S { bool low; std::vector<HWND> v; } s{false, {}};
  EnumWindows([](HWND h, LPARAM p) -> BOOL { S* s = (S*)p; if (GetWindowLongW(h, GWL_EXSTYLE) & WS_EX_TOPMOST) { if (s->low) for (auto& w : g_high) if (w.load() == h) s->v.push_back(h); return TRUE; } if (s->low || !IsWindowVisible(h) || IsIconic(h)) return TRUE; RECT r; int away = 0; if (GetWindowRect(h, &r) && r.right - r.left > 1 && r.bottom - r.top > 1 && (FAILED(DwmGetWindowAttribute(h, DWMWA_CLOAKED, &away, sizeof away)) || !away)) s->low = true; return TRUE; }, (LPARAM)&s);
  for (HWND h : s.v) SetWindowPos(h, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS); return (int)s.v.size();
}
inline void noteFront(HWND h) { if (h && !isOwn(h) && IsWindowVisible(h) && !isNobody(h) && isAppWindow(GetAncestor(h, GA_ROOT))) g_lastFront = GetAncestor(h, GA_ROOT); }
// The window the person is working in, looking through our own overlay.
inline HWND frontWindow() {
  HWND h = GetForegroundWindow(); if (h && !isOwn(h) && IsWindowVisible(h) && !isNobody(h)) { noteFront(h); return GetAncestor(h, GA_ROOT); }
  HWND b = g_lastFront; if (b && IsWindow(b) && isAppWindow(b) && !IsIconic(b)) return b; struct S { HWND r; } s{nullptr}; EnumWindows([](HWND w, LPARAM lp) -> BOOL { if (isAppWindow(w) && !IsIconic(w)) { ((S*)lp)->r = w; return FALSE; } return TRUE; }, (LPARAM)&s); return s.r; }
// An open Start menu (or its search) stays on top of everything and takes whatever is typed. It is closed the way a person would do it, before another window is brought to the front.
inline bool isStart(HWND h) { if (!h) return false; wchar_t c[64] = L""; GetClassNameW(h, c, 64); if (wcscmp(c, L"Windows.UI.Core.CoreWindow")) return false; std::string e = describe(h).exe; for (auto& x : e) x = (char)tolower((unsigned char)x); return e == "startmenuexperiencehost.exe" || e == "searchhost.exe" || e == "searchapp.exe" || e == "searchui.exe"; }
inline void closeStart() {
  for (WORD vk : {(WORD)VK_ESCAPE, (WORD)VK_LWIN}) {
    if (!isStart(GetForegroundWindow())) return; INPUT i[2]{}; i[0].type = i[1].type = INPUT_KEYBOARD; i[0].ki.wVk = i[1].ki.wVk = vk; i[1].ki.dwFlags = KEYEVENTF_KEYUP; if (vk == VK_LWIN) { i[0].ki.dwFlags |= KEYEVENTF_EXTENDEDKEY; i[1].ki.dwFlags |= KEYEVENTF_EXTENDEDKEY; } i[0].ki.dwExtraInfo = i[1].ki.dwExtraInfo = SLIP_MAGIC; SendInput(2, i, sizeof(INPUT));
    for (int k = 0; k < 50 && isStart(GetForegroundWindow()); k++) Sleep(5);
  }
}
inline bool toFront(HWND h) {
  if (!IsWindow(h)) return false; if (GetForegroundWindow() != h) landed(); if (IsIconic(h)) ShowWindow(h, SW_RESTORE); if (GetForegroundWindow() == h) return true; if (!isStart(h)) closeStart();
  static const bool hard = GetEnvironmentVariableW(L"SLIP_HARD", nullptr, 0) > 0;  // for the tests: as if Windows had refused the first way
  DWORD me = GetCurrentThreadId(), fg = GetWindowThreadProcessId(GetForegroundWindow(), nullptr), th = GetWindowThreadProcessId(h, nullptr); if (!hard) { bool a = fg && fg != me && AttachThreadInput(me, fg, TRUE), b = th && th != me && th != fg && AttachThreadInput(me, th, TRUE);
  BringWindowToTop(h); SetForegroundWindow(h); if (a) AttachThreadInput(me, fg, FALSE); if (b) AttachThreadInput(me, th, FALSE); }
  if (GetForegroundWindow() != h) { INPUT i[2]{}; i[0].type = i[1].type = INPUT_KEYBOARD; i[0].ki.wVk = i[1].ki.wVk = VK_LMENU; i[1].ki.dwFlags = KEYEVENTF_KEYUP; i[0].ki.dwExtraInfo = i[1].ki.dwExtraInfo = SLIP_MAGIC; SendInput(1, &i[0], sizeof(INPUT)); SetForegroundWindow(h); nobodysKey(); SendInput(1, &i[1], sizeof(INPUT)); }  // Windows allows it while Alt is down
  for (int k = 0; k < 20 && GetForegroundWindow() != h; k++) Sleep(5); return GetForegroundWindow() == h;
}
// Our typing bar and the keyboard. Electron has a switch for this ("focusable"), but turning that off also hands the keyboard to the next window in Windows' own order, and behind our layer that is the taskbar: what is typed next opens the Start menu.
// So that switch stays as it is, Windows is told once that our layer is never the next one, and the keyboard goes straight back to the very window it came from.
inline void neverNext(HWND h) { if (!IsWindow(h)) return; const LONG_PTR s = GetWindowLongPtrW(h, GWL_EXSTYLE); if (!(s & WS_EX_NOACTIVATE)) SetWindowLongPtrW(h, GWL_EXSTYLE, s | WS_EX_NOACTIVATE); }
inline std::atomic<HWND> g_barFrom{nullptr};
// A slow program first takes all of what was typed into it, however long that takes: nobody waits for the bar. False: they have pressed something meanwhile, so the keyboard stays where they want it.
inline bool takeKeyboard(HWND h) { const double t = nowMs(); landed(30000); if (g_lastHit > t) return false; HWND f = GetForegroundWindow(); if (f && !isOwn(f) && !isNobody(f) && !isStart(f)) g_barFrom = f; toFront(h); return true; }
inline void giveKeyboard(HWND h) {
  HWND b = g_barFrom.exchange(nullptr); if (GetForegroundWindow() != h) return;  // they have gone somewhere else themselves
  if (!b || !IsWindow(b) || !IsWindowVisible(b) || IsIconic(b) || isNobody(b)) b = frontWindow(); if (b || (b = GetShellWindow())) toFront(b);
}
// What is typed must land in the window they work in, also right after the keyboard was with our own bar, the taskbar or nobody.
inline void keysToFront() { HWND f = GetForegroundWindow(); if (f && !isOwn(f) && !isNobody(f)) return; HWND w = frontWindow(); if (w) toFront(w); }
// A window that comes up between the look at the screen and the click must not get the click: it may well have a button of its own in that place.
// So every picture and every list remembers which windows there were, from front to back, and right before a click the window that is there now is compared with them.
struct Tops { int n = 0; HWND front = nullptr; std::vector<HWND> v; };
inline std::mutex g_topsM; inline std::deque<Tops> g_tops; inline int g_topsN = 0;
inline int noteTops(HWND front) {
  Tops t; t.front = front; EnumWindows([](HWND h, LPARAM p) -> BOOL { if (IsWindowVisible(h) && !IsIconic(h)) ((Tops*)p)->v.push_back(h); return TRUE; }, (LPARAM)&t);
  std::lock_guard<std::mutex> l(g_topsM); t.n = ++g_topsN; g_tops.push_back(std::move(t)); while (g_tops.size() > 120) g_tops.pop_front(); return g_topsN;
}
// Is it a part of that window: its own menu, list or dialog? A second window of the same program is another window. Apps from the Store live in a frame that belongs to another program.
inline bool belongs(HWND h, HWND to) {
  if (h == to) return true; for (HWND o = GetWindow(h, GW_OWNER); o; o = GetWindow(o, GW_OWNER)) if (o == to || GetAncestor(o, GA_ROOT) == to) return true; if (isStart(h) && isStart(to)) return true;
  struct S { DWORD p; bool y; } s{pidOf(h), false}; if (s.p != pidOf(to)) { EnumChildWindows(to, [](HWND k, LPARAM l) -> BOOL { S* q = (S*)l; if (pidOf(k) != q->p) return TRUE; q->y = true; return FALSE; }, (LPARAM)&s); if (!s.y) return false; } return !isAppWindow(h);
}
// The window that would get a click at this place now, if it is not one that was there when they looked. `meant`: the window the click is for, to be brought back to the front.
inline HWND inTheWay(int n, POINT p, HWND& meant) {
  meant = nullptr; if (n <= 0) return nullptr; HWND now = WindowFromPoint(p); if (now) now = GetAncestor(now, GA_ROOT); if (!now) return nullptr; Tops t; { std::lock_guard<std::mutex> l(g_topsM); for (auto& x : g_tops) if (x.n == n) { t = x; break; } } if (!t.n) return nullptr;
  const bool own = isOwn(now); if (own && (GetWindowLongW(now, GWL_EXSTYLE) & WS_EX_TOPMOST)) return nullptr;  // our drawings let clicks through; our big window does not
  auto here = [&](HWND h) { RECT r; return h && IsWindow(h) && IsWindowVisible(h) && !IsIconic(h) && GetWindowRect(h, &r) && PtInRect(&r, p); };
  if (here(t.front)) { if (belongs(now, t.front)) return nullptr; if (!own) for (HWND h : t.v) { if (h == t.front) break; if (h == now) return nullptr; } meant = t.front; return now; }  // what was above it before may stay: the taskbar, or a small window that is always on top
  if (!own) { for (HWND h : t.v) if (h == now || (pidOf(h) == pidOf(now) && !isAppWindow(now))) return nullptr; } for (HWND h : t.v) if (!isOwn(h) && isAppWindow(h) && here(h)) { meant = h; break; } return now;
}
// Does another window lie over this one at this place? Then what is in it there cannot be seen. Its own menus and our drawings do not count.
inline bool overIt(HWND h, POINT p) {
  if (!IsWindow(h) || !IsWindowVisible(h) || IsIconic(h)) return true; HWND now = WindowFromPoint(p); if (now) now = GetAncestor(now, GA_ROOT); if (!now) return true;
  return now != h && !belongs(now, h) && !(isOwn(now) && (GetWindowLongW(now, GWL_EXSTYLE) & WS_EX_TOPMOST));
}
// Clears the way for a click. Says what is in it if that did not work.
inline std::string clearWay(int n, POINT p) {
  HWND meant, over = inTheWay(n, p, meant); if (!over) return ""; if (meant && toFront(meant)) for (int k = 0; k < 30 && (over = inTheWay(n, p, meant)) && !stopped(); k++) waitMs(5); if (stopped()) return "cancelled"; return over ? "covered: " + describe(over).title : "";
}
// A thing out of the list belongs to the window that was in front. What is always on top (the taskbar, a small floating window) may lie over it, and a window can reach out of the screen.
// Then another spot of the thing is taken, one that can be seen: never the taskbar instead. 1: the middle is fine, or nobody can say. 2: another spot, in p. 0: nothing of it can be seen, and `over` is there instead (nullptr: it is outside the screen).
// `sure`: right before the click, when its window has been brought to the front. Then the spot has to belong to that window, and nothing else will do.
inline int openSpot(int n, const RECT& b, POINT& p, HWND& over, bool sure = false) {
  over = nullptr; HWND f = nullptr; if (n > 0) { std::lock_guard<std::mutex> l(g_topsM); for (auto& x : g_tops) if (x.n == n) { f = x.front; break; } } if (!f || !IsWindow(f)) return 1;
  auto good = [&](POINT q) { if (!MonitorFromPoint(q, MONITOR_DEFAULTTONULL)) return false; HWND h = WindowFromPoint(q); if (h) h = GetAncestor(h, GA_ROOT); const bool top = h && (GetWindowLongW(h, GWL_EXSTYLE) & WS_EX_TOPMOST); if (h ? (isOwn(h) ? top : belongs(h, f)) || (!sure && !top && !isNobody(h)) : !sure) return true; over = h; return false; };
  if (good(p)) return 1; const LONG w = b.right - b.left, h = b.bottom - b.top; const POINT mid = p; std::vector<POINT> v; for (int i = 1; i < 12; i++) for (int k = 1; k < 8; k++) v.push_back({b.left + w * i / 12, b.top + h * k / 8});
  auto gap = [&](const POINT& q) { return std::hypot((double)(q.x - mid.x), (double)(q.y - mid.y)); }; std::sort(v.begin(), v.end(), [&](const POINT& a, const POINT& c) { return gap(a) < gap(c); }); for (auto& q : v) if (good(q)) { p = q; return 2; } return 0;
}
inline std::string hiddenBy(HWND over) { if (!over) return "hidden: "; if (isNobody(over)) return "hidden: the taskbar"; const Win w = describe(over); return "hidden: " + (w.title.empty() ? w.exe : w.title); }
// Text and keys for the window that was clicked into. Another one may have come up since; right after a click it can take a moment until the right one has the keyboard.
inline bool elsewhere(HWND must) {
  if (!must || !IsWindow(must)) return false;  /* a box that has done its work and is gone, like the one for a file name: what comes next is for the window behind it */ for (int k = 0; k < 60 && !stopped(); k++) { HWND f = GetForegroundWindow(); if (f) f = GetAncestor(f, GA_ROOT); if (f && (f == must || pidOf(f) == pidOf(must) || belongs(f, must))) return false; waitMs(5); } return !stopped();
}
// A program that was just started does not always get the keyboard: Windows may only let it blink in the taskbar, and an open Start menu stays on top of it.
// Call before() first; after() then brings the new window to the front if that has not happened by itself, unless they went to another window meanwhile.
struct Follow {
  std::shared_ptr<std::set<HWND>> had = std::make_shared<std::set<HWND>>(); HWND from = nullptr;
  void before() { landed(); closeStart(); for (auto& w : listWindows()) had->insert(w.h); from = GetForegroundWindow(); }
  void after() { std::thread([had = had, from = from, ep = t_epoch] { t_epoch = ep; HWND n = nullptr; double t0 = nowMs(), seen = 0; while (nowMs() - t0 < 15000 && !stopped()) { HWND f = GetForegroundWindow(); if (!n) { struct S { std::set<HWND>* had; HWND r; } s{had.get(), nullptr}; EnumWindows([](HWND w, LPARAM lp) -> BOOL { auto* s = (S*)lp; if (!s->had->count(w) && isAppWindow(w) && !IsIconic(w)) { s->r = w; return FALSE; } return TRUE; }, (LPARAM)&s); if (s.r) { n = s.r; seen = nowMs(); } } if (n) { if (f == n || !IsWindow(n)) return; if (f && f != from && !isOwn(f) && !isNobody(f)) return; if (nowMs() - seen > 90) { toFront(n); return; } } Sleep(12); } }).detach(); }
};
inline std::string windowDo(HWND h, const std::string& what, const RECT& work) {
  if (!IsWindow(h)) return "no such window"; landed();
  if (what == "close") { PostMessageW(h, WM_CLOSE, 0, 0); return ""; } if (what == "minimize" || what == "min") { ShowWindow(h, SW_MINIMIZE); return ""; } if (what == "maximize" || what == "max") { ShowWindow(h, SW_MAXIMIZE); return ""; } if (what == "restore") { ShowWindow(h, SW_RESTORE); return ""; } if (what == "focus") return toFront(h) ? "" : "Windows would not bring it to the front";
  int w = work.right - work.left, hh = work.bottom - work.top; if (what == "fit") {  // onto the part of the screen that is free, as far as it fits; it stays as big as it is if it can
    if (IsZoomed(h) || IsIconic(h)) return "it is on the screen already"; RECT o; GetWindowRect(h, &o); const RECT f = frameOf(h); int W = f.right - f.left, H = f.bottom - f.top; if (GetWindowLongW(h, GWL_STYLE) & WS_THICKFRAME) { W = std::min(W, w); H = std::min(H, hh); }
    const int x = std::max((int)work.left, std::min((int)f.left, (int)work.right - W)), y = std::max((int)work.top, std::min((int)f.top, (int)work.bottom - H)); if (x == f.left && y == f.top && W == f.right - f.left && H == f.bottom - f.top) return "it is on the screen already";
    if (!SetWindowPos(h, nullptr, x - (f.left - o.left), y - (f.top - o.top), W + (f.left - o.left) + (o.right - f.right), H + (f.top - o.top) + (o.bottom - f.bottom), SWP_NOZORDER | SWP_NOACTIVATE)) return "that window cannot be moved"; toFront(h); return "";  /* a person pulls a window up by its title bar, and that brings it to the front */
  }
  RECT t = work; if (what == "left") t.right = work.left + w / 2; else if (what == "right") t.left = work.left + w / 2; else if (what == "top") t.bottom = work.top + hh / 2; else if (what == "bottom") t.top = work.top + hh / 2; else return "unknown window action";
  ShowWindow(h, SW_RESTORE); RECT o, f; GetWindowRect(h, &o); f = frameOf(h); SetWindowPos(h, nullptr, t.left - (f.left - o.left), t.top - (f.top - o.top), (t.right - t.left) + (f.left - o.left) + (o.right - f.right), (t.bottom - t.top) + (f.top - o.top) + (o.bottom - f.bottom), SWP_NOZORDER); return "";
}
inline bool volume(double* set, bool* mute, double& now, bool& muted) {
  Com<IMMDeviceEnumerator> e; Com<IMMDevice> d; Com<IAudioEndpointVolume> v; if (FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, __uuidof(IMMDeviceEnumerator), (void**)e.out())) || FAILED(e->GetDefaultAudioEndpoint(eRender, eConsole, d.out())) || FAILED(d->Activate(__uuidof(IAudioEndpointVolume), CLSCTX_ALL, nullptr, (void**)v.out()))) return false;
  if (set) { v->SetMasterVolumeLevelScalar((float)std::max(0.0, std::min(1.0, *set)), nullptr); if (*set > 0) v->SetMute(FALSE, nullptr); } if (mute) v->SetMute(*mute, nullptr); float f = 0; BOOL m = FALSE; v->GetMasterVolumeLevelScalar(&f); v->GetMute(&m); now = f; muted = m; return true;
}
