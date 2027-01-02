// Reads what is on screen through Windows UI Automation: names, roles and positions of buttons, fields, links and so on.
// One cached query per window keeps this fast: every property arrives in a single cross-process call.
#pragma once
#include "common.hpp"
#include <uiautomation.h>
#include <map>
#include <set>

struct Elem { int id = 0; std::string role, name, value, extra; RECT r{}; bool enabled = true, focused = false, offscreen = false, taskbar = false; bool canInvoke = false, canToggle = false, canValue = false, canSelect = false, canExpand = false; int state = -1; };

inline const char* roleName(CONTROLTYPEID t) {
  switch (t) {
    case UIA_ButtonControlTypeId: return "button"; case UIA_HyperlinkControlTypeId: return "link"; case UIA_EditControlTypeId: return "field"; case UIA_DocumentControlTypeId: return "document";
    case UIA_CheckBoxControlTypeId: return "checkbox"; case UIA_RadioButtonControlTypeId: return "radio"; case UIA_ComboBoxControlTypeId: return "dropdown"; case UIA_ListItemControlTypeId: return "item";
    case UIA_MenuItemControlTypeId: return "menu"; case UIA_TabItemControlTypeId: return "tab"; case UIA_TreeItemControlTypeId: return "tree"; case UIA_SliderControlTypeId: return "slider"; case UIA_SpinnerControlTypeId: return "spinner";
    case UIA_SplitButtonControlTypeId: return "splitbutton"; case UIA_DataItemControlTypeId: return "row"; case UIA_HeaderItemControlTypeId: return "header"; case UIA_ImageControlTypeId: return "image"; case UIA_TextControlTypeId: return "text";
    case UIA_WindowControlTypeId: return "window"; case UIA_PaneControlTypeId: return "pane"; case UIA_GroupControlTypeId: return "group"; case UIA_ListControlTypeId: return "list"; case UIA_CustomControlTypeId: return "custom"; default: return "other"; }
}

struct Uia {
  Com<IUIAutomation> a; Com<IUIAutomationCacheRequest> cr; Com<IUIAutomationCondition> cond, textCond; bool ok = false;
  std::vector<IUIAutomationElement*> kept; std::vector<Elem> last; HWND lastWin = nullptr; double lastT = 0;

  ~Uia() { drop(); }
  struct Old { int gen; std::vector<IUIAutomationElement*> kept; std::vector<RECT> r; }; std::deque<Old> olds; int gen = 0;  // earlier lists: the AI may still be answering about them
  std::vector<Elem> bar; std::vector<IUIAutomationElement*> barKept; HWND barWin = nullptr, barFor = nullptr; double barT = 0;  // the taskbar, as it was a moment ago
  void dropBar() { for (auto* e : barKept) e->Release(); barKept.clear(); bar.clear(); }
  void drop() { dropBar(); for (auto* e : kept) if (e) e->Release(); kept.clear(); for (auto& o : olds) for (auto* e : o.kept) if (e) e->Release(); olds.clear(); for (auto& h : held) h.second->Release(); held.clear(); }
  void shelve() { if (gen) { Old o; o.gen = gen; o.kept.swap(kept); for (auto& e : last) o.r.push_back(e.r); olds.push_back(std::move(o)); while (olds.size() > 8) { for (auto* e : olds.front().kept) if (e) e->Release(); olds.pop_front(); } } gen++; }

  bool init() {
    if (FAILED(CoCreateInstance(CLSID_CUIAutomation8, nullptr, CLSCTX_INPROC_SERVER, __uuidof(IUIAutomation), (void**)a.out())) && FAILED(CoCreateInstance(CLSID_CUIAutomation, nullptr, CLSCTX_INPROC_SERVER, __uuidof(IUIAutomation), (void**)a.out()))) return false;
    Com<IUIAutomation2> a2; if (SUCCEEDED(a->QueryInterface(__uuidof(IUIAutomation2), (void**)a2.out()))) { a2->put_ConnectionTimeout(1500); a2->put_TransactionTimeout(1500); }  // one frozen app must not freeze us
    if (FAILED(a->CreateCacheRequest(cr.out()))) return false;
    for (PROPERTYID p : {UIA_NamePropertyId, UIA_ControlTypePropertyId, UIA_BoundingRectanglePropertyId, UIA_IsEnabledPropertyId, UIA_IsOffscreenPropertyId, UIA_HasKeyboardFocusPropertyId, UIA_AutomationIdPropertyId, UIA_HelpTextPropertyId, UIA_IsPasswordPropertyId,
                         UIA_ValueValuePropertyId, UIA_ToggleToggleStatePropertyId, UIA_SelectionItemIsSelectedPropertyId, UIA_ExpandCollapseExpandCollapseStatePropertyId, UIA_IsInvokePatternAvailablePropertyId, UIA_IsTogglePatternAvailablePropertyId, UIA_IsValuePatternAvailablePropertyId, UIA_IsSelectionItemPatternAvailablePropertyId, UIA_IsExpandCollapsePatternAvailablePropertyId, UIA_ValueIsReadOnlyPropertyId}) cr->AddProperty(p);
    cr->put_AutomationElementMode(AutomationElementMode_Full);
    ok = makeCond(cond, {UIA_ButtonControlTypeId, UIA_HyperlinkControlTypeId, UIA_EditControlTypeId, UIA_DocumentControlTypeId, UIA_CheckBoxControlTypeId, UIA_RadioButtonControlTypeId, UIA_ComboBoxControlTypeId, UIA_ListItemControlTypeId, UIA_MenuItemControlTypeId, UIA_TabItemControlTypeId, UIA_TreeItemControlTypeId, UIA_SliderControlTypeId, UIA_SpinnerControlTypeId, UIA_SplitButtonControlTypeId, UIA_DataItemControlTypeId})
      && makeCond(textCond, {UIA_TextControlTypeId, UIA_HeaderItemControlTypeId});
    return ok;
  }
  bool makeCond(Com<IUIAutomationCondition>& out, std::initializer_list<long> types) {
    std::vector<IUIAutomationCondition*> v; for (long t : types) { VARIANT x; VariantInit(&x); x.vt = VT_I4; x.lVal = t; IUIAutomationCondition* c = nullptr; if (SUCCEEDED(a->CreatePropertyCondition(UIA_ControlTypePropertyId, x, &c))) v.push_back(c); }
    VARIANT f; VariantInit(&f); f.vt = VT_BOOL; f.boolVal = VARIANT_FALSE; Com<IUIAutomationCondition> any, on; HRESULT h = a->CreateOrConditionFromNativeArray(v.data(), (int)v.size(), any.out()); for (auto* c : v) c->Release();
    if (FAILED(h) || FAILED(a->CreatePropertyCondition(UIA_IsOffscreenPropertyId, f, on.out()))) return false; return SUCCEEDED(a->CreateAndCondition(any.p, on.p, out.out()));
  }
  static std::string bs(VARIANT& v) { std::string s; if (v.vt == VT_BSTR && v.bstrVal) s = u8(v.bstrVal, (int)SysStringLen(v.bstrVal)); return s; }
  static std::string clean(std::string s, size_t max) { std::string o; bool sp = false; for (char c : s) { if (c == '\n' || c == '\r' || c == '\t' || c == ' ') { sp = !o.empty(); continue; } if (sp) { o += ' '; sp = false; } o += c; } if (o.size() > max) { size_t n = max; while (n > 0 && (o[n] & 0xC0) == 0x80) n--; o.resize(n); o += "..."; } return o; }

  bool read(IUIAutomationElement* e, Elem& o) {
    CONTROLTYPEID ct = 0; e->get_CachedControlType(&ct); o.role = roleName(ct); RECT r{}; e->get_CachedBoundingRectangle(&r); if (r.right - r.left < 3 || r.bottom - r.top < 3) return false; o.r = r;
    BSTR b = nullptr; if (SUCCEEDED(e->get_CachedName(&b)) && b) { o.name = clean(u8(b, (int)SysStringLen(b)), 90); SysFreeString(b); }
    BOOL t = FALSE; e->get_CachedIsEnabled(&t); o.enabled = t; t = FALSE; e->get_CachedHasKeyboardFocus(&t); o.focused = t; BOOL pw = FALSE; e->get_CachedIsPassword(&pw);
    auto flag = [&](PROPERTYID p) { VARIANT v; VariantInit(&v); bool y = SUCCEEDED(e->GetCachedPropertyValueEx(p, TRUE, &v)) && v.vt == VT_BOOL && v.boolVal; VariantClear(&v); return y; };
    o.canInvoke = flag(UIA_IsInvokePatternAvailablePropertyId); o.canToggle = flag(UIA_IsTogglePatternAvailablePropertyId); o.canValue = flag(UIA_IsValuePatternAvailablePropertyId); o.canSelect = flag(UIA_IsSelectionItemPatternAvailablePropertyId); o.canExpand = flag(UIA_IsExpandCollapsePatternAvailablePropertyId);
    VARIANT v; VariantInit(&v);
    if (pw) o.extra = "password";  // never read what is in a password field
    else if (o.canValue && SUCCEEDED(e->GetCachedPropertyValueEx(UIA_ValueValuePropertyId, TRUE, &v))) { std::string s = clean(bs(v), 80); if (s != o.name && !(o.role == "link")) o.value = s; } VariantClear(&v);
    if (o.canToggle) { VariantInit(&v); if (SUCCEEDED(e->GetCachedPropertyValueEx(UIA_ToggleToggleStatePropertyId, TRUE, &v)) && v.vt == VT_I4) o.state = v.lVal; VariantClear(&v); }
    if (o.canSelect && flag(UIA_SelectionItemIsSelectedPropertyId)) o.extra = "selected";
    if (o.canExpand) { VariantInit(&v); if (SUCCEEDED(e->GetCachedPropertyValueEx(UIA_ExpandCollapseExpandCollapseStatePropertyId, TRUE, &v)) && v.vt == VT_I4 && v.lVal == ExpandCollapseState_Expanded) o.extra = o.extra.empty() ? "open" : o.extra + " open"; VariantClear(&v); }
    if (o.name.empty()) { b = nullptr; if (SUCCEEDED(e->get_CachedHelpText(&b)) && b) { o.name = clean(u8(b, (int)SysStringLen(b)), 90); SysFreeString(b); } }
    if (o.name.empty()) { b = nullptr; if (SUCCEEDED(e->get_CachedAutomationId(&b)) && b) { std::string s = clean(u8(b, (int)SysStringLen(b)), 40); if (!s.empty() && !isdigit((unsigned char)s[0])) o.name = "#" + s; SysFreeString(b); } }
    return true;
  }
  void collect(IUIAutomationElement* root, IUIAutomationCondition* c, RECT clip, size_t max, bool text) {
    Com<IUIAutomationElementArray> arr; if (!root || FAILED(root->FindAllBuildCache(TreeScope_Descendants, c, cr.p, arr.out())) || !arr) return; int n = 0; arr->get_Length(&n);
    std::set<std::string> seen;
    for (int i = 0; i < n && last.size() < max; i++) {
      IUIAutomationElement* e = nullptr; if (FAILED(arr->GetElement(i, &e)) || !e) continue; Elem o;
      if (read(e, o)) { RECT x; bool in = IntersectRect(&x, &o.r, &clip) && (x.right - x.left) >= 3 && (x.bottom - x.top) >= 3; bool dull = o.name.empty() && !o.canValue && !o.canToggle; std::string key = o.role + "|" + o.name + "|" + std::to_string(o.r.left / 4) + "," + std::to_string(o.r.top / 4);
        if (in && !dull && !(text && o.name.size() < 2) && seen.insert(key).second) { o.r = x; o.id = (int)last.size() + 1; last.push_back(o); kept.push_back(e); continue; } }
      e->Release();
    }
  }
  // Everything usable in the front window, plus an open menu or popup if there is one, plus the taskbar.
  const std::vector<Elem>& scan(HWND w, bool texts, size_t max) {
    shelve(); last.clear(); lastWin = w; if (!ok) return last; std::vector<HWND> roots;
    struct P { std::vector<HWND>* v; HWND main; DWORD pid; } p{&roots, w, 0}; if (w) GetWindowThreadProcessId(w, &p.pid);
    EnumWindows([](HWND h, LPARAM lp) -> BOOL { P* q = (P*)lp; if (h == q->main || !IsWindowVisible(h) || isOwn(h)) return TRUE; wchar_t c[64] = L""; GetClassNameW(h, c, 64); DWORD pid = 0; GetWindowThreadProcessId(h, &pid); RECT r; GetWindowRect(h, &r); if (r.right - r.left < 8 || r.bottom - r.top < 8) return TRUE;
      bool menu = !wcscmp(c, L"#32768") || wcsstr(c, L"Popup") || wcsstr(c, L"DropDown") || wcsstr(c, L"ComboLBox"); bool samePop = pid == q->pid && (GetWindowLongW(h, GWL_STYLE) & WS_POPUP) && !(GetWindowLongW(h, GWL_EXSTYLE) & WS_EX_TRANSPARENT) && GetWindow(h, GW_OWNER) == q->main; if ((menu || samePop) && q->v->size() < 4) q->v->push_back(h); return TRUE; }, (LPARAM)&p);
    // Menus and popups first: on a page with hundreds of things they would not fit in any more, and they are what matters now. The taskbar always gets a few places at the end.
    const size_t room = max > 80 ? 40 : 0; auto read1 = [&](HWND h, size_t upTo, bool tx) { Com<IUIAutomationElement> el; if (FAILED(a->ElementFromHandle(h, el.out()))) return; RECT c; GetWindowRect(h, &c); collect(el.p, cond.p, c, upTo, false); if (tx) collect(el.p, textCond.p, c, upTo + 80, true); };
    for (HWND h : roots) read1(h, max - room, texts); if (w) read1(w, max - room, texts);
    HWND tb = FindWindowW(L"Shell_TrayWnd", nullptr); if (tb && tb != w && room && IsWindowVisible(tb)) {
      if (barWin != tb || barFor != w || nowMs() - barT > 4000) { dropBar(); size_t from = last.size(); read1(tb, from + room, false); for (size_t i = from; i < last.size(); i++) { last[i].taskbar = true; bar.push_back(last[i]); kept[i]->AddRef(); barKept.push_back(kept[i]); } barWin = tb; barFor = w; barT = nowMs(); }
      else for (size_t i = 0; i < bar.size(); i++) { Elem o = bar[i]; o.id = (int)last.size() + 1; last.push_back(o); barKept[i]->AddRef(); kept.push_back(barKept[i]); } }
    lastT = nowMs(); return last;
  }
  const Elem* byId(int id) const { return id >= 1 && id <= (int)last.size() ? &last[id - 1] : nullptr; }

  // Current position of a remembered element: it may have scrolled since the list was made.
  // `hold`: a number under which this thing is remembered, however many lists come after. Words that lie beside it follow it for as long as they are shown.
  std::map<int, IUIAutomationElement*> held;
  bool where(int g, int id, RECT& r, int hold = 0) { IUIAutomationElement* e = nullptr; if (auto h = held.find(hold); hold && h != held.end()) e = h->second; else if (!g || g == gen) { if (id >= 1 && id <= (int)kept.size()) e = kept[id - 1]; } else for (auto& o : olds) if (o.gen == g && id >= 1 && id <= (int)o.kept.size()) e = o.kept[id - 1]; if (!e) return false; if (hold && !held.count(hold)) { e->AddRef(); held[hold] = e; if (held.size() > 24) { auto o = held.begin(); if (o->first == hold) ++o; o->second->Release(); held.erase(o); } } RECT n{}; if (FAILED(e->get_CurrentBoundingRectangle(&n))) return false; if (n.right - n.left < 2 || n.bottom - n.top < 2) return false; r = n; return true; }

  // Text the person has selected, or the text of the focused field. Skips password fields.
  std::string selection(bool whole) {
    Com<IUIAutomationElement> f; if (!ok || FAILED(a->GetFocusedElement(f.out())) || !f) return ""; BOOL pw = FALSE; f->get_CurrentIsPassword(&pw); if (pw) return "";
    Com<IUIAutomationTextPattern> tp; std::string out; if (SUCCEEDED(f->GetCurrentPatternAs(UIA_TextPatternId, __uuidof(IUIAutomationTextPattern), (void**)tp.out())) && tp) {
      if (whole) { Com<IUIAutomationTextRange> r; if (SUCCEEDED(tp->get_DocumentRange(r.out())) && r) { BSTR b = nullptr; if (SUCCEEDED(r->GetText(6000, &b)) && b) { out = u8(b, (int)SysStringLen(b)); SysFreeString(b); } } }
      else { Com<IUIAutomationTextRangeArray> ra; int n = 0; if (SUCCEEDED(tp->GetSelection(ra.out())) && ra) { ra->get_Length(&n); for (int i = 0; i < n; i++) { Com<IUIAutomationTextRange> r; BSTR b = nullptr; if (SUCCEEDED(ra->GetElement(i, r.out())) && r && SUCCEEDED(r->GetText(6000, &b)) && b) { out += u8(b, (int)SysStringLen(b)); SysFreeString(b); } } } } }
    return out;
  }
  bool passwordAt(POINT p) { Com<IUIAutomationElement> f; if (!ok || FAILED(a->ElementFromPoint(p, f.out())) || !f) return false; BOOL pw = FALSE; f->get_CurrentIsPassword(&pw); return pw; }
};

inline DWORD pidOf(HWND h) { DWORD p = 0; GetWindowThreadProcessId(h, &p); return p; }
// Is the keyboard in a password box? Typing is refused there. This has a reader of its own, so that typing never waits for a long scan of the screen to finish.
struct Focus {
  Com<IUIAutomation> a;
  void init() { if (FAILED(CoCreateInstance(CLSID_CUIAutomation8, nullptr, CLSCTX_INPROC_SERVER, __uuidof(IUIAutomation), (void**)a.out()))) CoCreateInstance(CLSID_CUIAutomation, nullptr, CLSCTX_INPROC_SERVER, __uuidof(IUIAutomation), (void**)a.out()); Com<IUIAutomation2> b; if (a && SUCCEEDED(a->QueryInterface(__uuidof(IUIAutomation2), (void**)b.out()))) { b->put_ConnectionTimeout(400); b->put_TransactionTimeout(400); } }
  bool password() {
    GUITHREADINFO g{}; g.cbSize = sizeof g; if (GetGUIThreadInfo(GetWindowThreadProcessId(GetForegroundWindow(), nullptr), &g) && g.hwndFocus) { wchar_t c[32] = L""; GetClassNameW(g.hwndFocus, c, 32); if (!_wcsicmp(c, L"Edit")) return (GetWindowLongW(g.hwndFocus, GWL_STYLE) & ES_PASSWORD) != 0; }  // classic boxes can be asked directly
    for (int k = 0; a && k < 2; k++) { Com<IUIAutomationElement> f; if (FAILED(a->GetFocusedElement(f.out())) || !f) continue; BOOL pw = FALSE; if (SUCCEEDED(f->get_CurrentIsPassword(&pw))) return pw; } return false;
  }
  // The last `n` characters before the cursor, to see whether what was typed has arrived as it should. Nothing from a password box.
  bool before(int n, std::string& out) {
    Com<IUIAutomationElement> f; if (!a || FAILED(a->GetFocusedElement(f.out())) || !f) return false; BOOL pw = FALSE; f->get_CurrentIsPassword(&pw); if (pw) return false; auto take = [&](BSTR b) { out = u8(b, (int)SysStringLen(b)); SysFreeString(b); return true; }; BSTR b = nullptr;
    Com<IUIAutomationTextPattern> tp; if (SUCCEEDED(f->GetCurrentPatternAs(UIA_TextPatternId, __uuidof(IUIAutomationTextPattern), (void**)tp.out())) && tp) { Com<IUIAutomationTextRangeArray> ra; Com<IUIAutomationTextRange> r; int k = 0, m = 0; if (SUCCEEDED(tp->GetSelection(ra.out())) && ra && SUCCEEDED(ra->get_Length(&k)) && k > 0 && SUCCEEDED(ra->GetElement(0, r.out())) && r && SUCCEEDED(r->MoveEndpointByUnit(TextPatternRangeEndpoint_Start, TextUnit_Character, -n, &m)) && SUCCEEDED(r->GetText(n * 2 + 8, &b)) && b) return take(b); }
    CONTROLTYPEID t = 0; f->get_CurrentControlType(&t); if (t != UIA_EditControlTypeId && t != UIA_ComboBoxControlTypeId && t != UIA_DocumentControlTypeId) return false;  /* the day in a date, for example, is only a part of what was typed */ Com<IUIAutomationValuePattern> vp; if (SUCCEEDED(f->GetCurrentPatternAs(UIA_ValuePatternId, __uuidof(IUIAutomationValuePattern), (void**)vp.out())) && vp && SUCCEEDED(vp->get_CurrentValue(&b)) && b) return take(b); return false;
  }
  // Is the keyboard in something that takes text? Classic boxes, and everything that says it holds text.
  bool writable() {
    HWND fg = GetForegroundWindow(); if (!fg || isOwn(fg)) return false; GUITHREADINFO g{}; g.cbSize = sizeof g; if (GetGUIThreadInfo(GetWindowThreadProcessId(fg, nullptr), &g) && g.hwndFocus) { wchar_t c[64] = L""; GetClassNameW(g.hwndFocus, c, 64); if (!_wcsicmp(c, L"Edit") || !_wcsnicmp(c, L"RichEdit", 8)) return true; }
    Com<IUIAutomationElement> f; if (!a || FAILED(a->GetFocusedElement(f.out())) || !f) return false; CONTROLTYPEID t = 0; f->get_CurrentControlType(&t); if (t == UIA_EditControlTypeId || t == UIA_DocumentControlTypeId) return true;
    VARIANT v; VariantInit(&v); bool y = SUCCEEDED(f->GetCurrentPropertyValue(UIA_IsTextPatternAvailablePropertyId, &v)) && v.vt == VT_BOOL && v.boolVal; VariantClear(&v); return y;
  }
  // Does this thing take text? A web page is a document as well, but one to read.
  static bool takesText(IUIAutomationElement* f) {
    CONTROLTYPEID t = 0; f->get_CurrentControlType(&t); if (t == UIA_EditControlTypeId || t == UIA_ComboBoxControlTypeId) return true; auto yes = [&](PROPERTYID p) { VARIANT v; VariantInit(&v); bool y = SUCCEEDED(f->GetCurrentPropertyValue(p, &v)) && v.vt == VT_BOOL && v.boolVal; VariantClear(&v); return y; };
    return yes(UIA_IsTextPatternAvailablePropertyId) && !(yes(UIA_IsValuePatternAvailablePropertyId) && yes(UIA_ValueIsReadOnlyPropertyId));
  }
  bool inText() { Com<IUIAutomationElement> f; return a && SUCCEEDED(a->GetFocusedElement(f.out())) && f && takesText(f.p); }
  // Is it a part of a page or a document? The address bar of a browser never is, whatever a page calls its own boxes. Not known in time: yes, to be careful.
  bool inPage(IUIAutomationElement* f) {
    Com<IUIAutomationTreeWalker> w; if (!a || FAILED(a->get_ControlViewWalker(w.out())) || !w) return true; Com<IUIAutomationElement> e; if (FAILED(w->GetParentElement(f, e.out()))) return true; const double t0 = nowMs();
    for (int i = 0; e; i++) { CONTROLTYPEID t = 0; if (i > 80 || nowMs() - t0 > 150 || FAILED(e->get_CurrentControlType(&t))) return true; if (t == UIA_DocumentControlTypeId) return true; Com<IUIAutomationElement> n; if (FAILED(w->GetParentElement(e.p, n.out()))) return true; std::swap(e.p, n.p); } return false;
  }
  // What has the keyboard: its kind and its name, and whether it takes text. Enter and the space bar press it if it is a button.
  bool lit(Elem& o, bool& text, bool& page) {
    Com<IUIAutomationElement> f; if (!a || FAILED(a->GetFocusedElement(f.out())) || !f) return false; CONTROLTYPEID t = 0; if (FAILED(f->get_CurrentControlType(&t))) return false; o.role = roleName(t); BSTR b = nullptr; if (SUCCEEDED(f->get_CurrentName(&b)) && b) { o.name = Uia::clean(u8(b, (int)SysStringLen(b)), 160); SysFreeString(b); } BOOL pw = FALSE; f->get_CurrentIsPassword(&pw); if (pw) o.extra = "password"; text = takesText(f.p); page = text && inPage(f.p); return true;
  }
  // The button that Enter presses in a classic question, wherever the keyboard is in it.
  static std::string mainButton(HWND h) {
    wchar_t c[32] = L""; GetClassNameW(h, c, 32); if (wcscmp(c, L"#32770")) return ""; DWORD_PTR r = 0; if (!SendMessageTimeoutW(h, DM_GETDEFID, 0, 0, SMTO_ABORTIFHUNG, 150, &r) || HIWORD(r) != DC_HASDEFID) return ""; HWND b = GetDlgItem(h, LOWORD(r)); if (!b || !IsWindowVisible(b) || !IsWindowEnabled(b)) return "";
    wchar_t t[160] = L""; DWORD_PTR n = 0; if (!SendMessageTimeoutW(b, WM_GETTEXT, 160, (LPARAM)t, SMTO_ABORTIFHUNG, 150, &n)) return ""; t[159] = 0; std::wstring s; for (wchar_t* p = t; *p; p++) if (*p != L'&') s += *p; return Uia::clean(u8(s.c_str(), (int)s.size()), 160);
  }
  // After a click at p that was meant for a text box: is the keyboard there now? 1: yes. 0: no, it is still in the box where it was before (`was`). -1: the program does not say.
  int entered(IUIAutomationElement* was, POINT p, double most) {
    const bool text = was && takesText(was); int none = 0; for (double t0 = nowMs(); !stopped();) {
      Com<IUIAutomationElement> f; if (!a || FAILED(a->GetFocusedElement(f.out())) || !f) { if (++none > 2) return -1; waitMs(15); continue; } RECT q{}; f->get_CurrentBoundingRectangle(&q); BOOL same = FALSE; if (was && FAILED(a->CompareElements(was, f.p, &same))) same = FALSE;
      if (takesText(f.p) && (!same || PtInRect(&q, p))) return 1; if (nowMs() - t0 > most) return same && text ? 0 : -1; waitMs(12);
    } return -1;
  }
  // Is the keyboard on something that takes no letters: a button of the toolbar, a list, or only the window itself?
  bool onKnob() {
    Com<IUIAutomationElement> f; CONTROLTYPEID t = 0; if (!a || FAILED(a->GetFocusedElement(f.out())) || !f || FAILED(f->get_CurrentControlType(&t))) return false;
    for (long k : {UIA_WindowControlTypeId, UIA_ButtonControlTypeId, UIA_SplitButtonControlTypeId, UIA_MenuControlTypeId, UIA_MenuBarControlTypeId, UIA_MenuItemControlTypeId, UIA_ToolBarControlTypeId, UIA_TabControlTypeId, UIA_TabItemControlTypeId, UIA_ListItemControlTypeId, UIA_CheckBoxControlTypeId, UIA_RadioButtonControlTypeId, UIA_HyperlinkControlTypeId}) if (t == k) return true; return false;
  }
  // An editor has one large field for text. Puts the keyboard there.
  bool intoEditor() {
    HWND fg = GetForegroundWindow(); RECT w{}; if (!a || !fg || isOwn(fg) || !GetWindowRect(fg, &w)) return false; Com<IUIAutomationCondition> c[2], both; const long kinds[2] = {UIA_DocumentControlTypeId, UIA_EditControlTypeId}; for (int i = 0; i < 2; i++) { VARIANT v; VariantInit(&v); v.vt = VT_I4; v.lVal = kinds[i]; if (FAILED(a->CreatePropertyCondition(UIA_ControlTypePropertyId, v, c[i].out()))) return false; }
    Com<IUIAutomationElement> root, best; Com<IUIAutomationElementArray> l; if (FAILED(a->CreateOrCondition(c[0].p, c[1].p, both.out())) || FAILED(a->ElementFromHandle(fg, root.out())) || !root || FAILED(root->FindAll(TreeScope_Descendants, both.p, l.out())) || !l) return false;
    int n = 0; l->get_Length(&n); double most = 0.3 * (w.right - w.left) * (w.bottom - w.top); for (int i = 0; i < std::min(n, 40); i++) { Com<IUIAutomationElement> e; RECT r{}; BOOL on = FALSE; if (FAILED(l->GetElement(i, e.out())) || !e || FAILED(e->get_CurrentBoundingRectangle(&r)) || FAILED(e->get_CurrentIsEnabled(&on)) || !on) continue; const double s = double(r.right - r.left) * (r.bottom - r.top); if (s > most && takesText(e.p)) { most = s; std::swap(best.p, e.p); } }
    return best && SUCCEEDED(best->SetFocus());
  }
  // A program that has just been opened shows its window before it can take any text. Waits for that, so that the first letters are not lost; programs that never say so get them after `most` ms.
  // The Notepad of Windows 11 can need several seconds when it is started for the very first time on a PC, and until then the keyboard is on a button of its toolbar: letters would be lost there, and the space bar would press it. So the keyboard is put into the large field for text as soon as there is one, and Notepad, which always has one, is waited for longer.
  // Says how long it took, whether it had to help, and whether another program has come to the front of Notepad meanwhile: then the words are not for that one.
  struct Ready { double ms; bool helped, gone; };
  Ready ready(double most) {
    const double t0 = nowMs(); double look = most / 2, end = most; bool helped = false; HWND pad = nullptr; while (!stopped() && !writable()) {
      const double t = nowMs() - t0; if (t >= look) { look = t + 300; wchar_t c[32] = L""; HWND fg = GetForegroundWindow(); GetClassNameW(fg, c, 32); if (!wcscmp(c, L"Notepad")) { end = 10000; pad = fg; } if (onKnob() && intoEditor()) { if (!helped) end = std::max(end, t + 1000); helped = true; } if (nowMs() - t0 >= end) break; }
      waitMs(20);
    } HWND fg = GetForegroundWindow(); return {nowMs() - t0, helped, pad && fg && !isOwn(fg) && pidOf(fg) != pidOf(pad)};
  }
  // What is at this point? The innermost thing there may only be the words on a button, so it looks at what is around it too.
  bool at(POINT p, Elem& o) {
    Com<IUIAutomationElement> e; if (!a || FAILED(a->ElementFromPoint(p, e.out())) || !e) return false; Com<IUIAutomationTreeWalker> w; a->get_ControlViewWalker(w.out()); IUIAutomationElement* c = e.p; c->AddRef(); bool got = false;
    for (int k = 0; k < 6 && c; k++) {
      CONTROLTYPEID t = 0; c->get_CurrentControlType(&t); std::string n; BSTR b = nullptr; if (SUCCEEDED(c->get_CurrentName(&b)) && b) { n = Uia::clean(u8(b, (int)SysStringLen(b)), 90); SysFreeString(b); }
      bool acts = false; for (long x : {UIA_ButtonControlTypeId, UIA_HyperlinkControlTypeId, UIA_EditControlTypeId, UIA_CheckBoxControlTypeId, UIA_RadioButtonControlTypeId, UIA_ComboBoxControlTypeId, UIA_ListItemControlTypeId, UIA_MenuItemControlTypeId, UIA_TabItemControlTypeId, UIA_TreeItemControlTypeId, UIA_SplitButtonControlTypeId, UIA_DataItemControlTypeId}) if (t == x) acts = true;
      if (!got || acts) { o.role = roleName(t); if (!n.empty()) o.name = n; c->get_CurrentBoundingRectangle(&o.r); BOOL pw = FALSE; c->get_CurrentIsPassword(&pw); if (pw) o.extra = "password"; got = true; } if (acts) break;
      IUIAutomationElement* up = nullptr; if (!w || FAILED(w->GetParentElement(c, &up))) up = nullptr; c->Release(); c = up;
    }
    if (c) c->Release(); return got;
  }
};

inline std::string elemJson(const Elem& e) {
  W w; w.k("i").v(e.id).k("r").v(e.role).k("n").v(e.name).k("x").v(e.r.left).k("y").v(e.r.top).k("w").v(e.r.right - e.r.left).k("h").v(e.r.bottom - e.r.top);
  if (!e.value.empty()) w.k("v").v(e.value); if (!e.extra.empty()) w.k("e").v(e.extra); if (!e.enabled) w.k("off").v(true); if (e.focused) w.k("f").v(true); if (e.taskbar) w.k("tb").v(true); if (e.state >= 0) w.k("s").v(e.state); return w.done();
}
