// Reads what is on the screen through the Accessibility interface of macOS: names, roles and places of buttons, fields, links and so on.
// Every question goes to the other program and back, so each thing is asked for everything at once, web pages are asked to do the searching themselves, and there is a limit on the time.
#pragma once
#include "common.hpp"
#include "apps.hpp"

struct Elem { int id = 0; std::string role, name, value, extra; RECT r; bool enabled = true, focused = false, taskbar = false; int state = -1; };
inline std::string clean(std::string s, size_t max) { std::string o; bool sp = false; for (char c : s) { if (c == '\n' || c == '\r' || c == '\t' || c == ' ') { sp = !o.empty(); continue; } if (sp) { o += ' '; sp = false; } o += c; } if (o.size() > max) { size_t n = max; while (n > 0 && (o[n] & 0xC0) == 0x80) n--; o.resize(n); o += "..."; } return tidyName(o); }
inline std::string elemJson(const Elem& e) {
  W w; w.k("i").v(e.id).k("r").v(e.role).k("n").v(e.name).k("x").v(e.r.left).k("y").v(e.r.top).k("w").v(e.r.right - e.r.left).k("h").v(e.r.bottom - e.r.top);
  if (!e.value.empty()) w.k("v").v(e.value); if (!e.extra.empty()) w.k("e").v(e.extra); if (!e.enabled) w.k("off").v(true); if (e.focused) w.k("f").v(true); if (e.taskbar) w.k("tb").v(true); if (e.state >= 0) w.k("s").v(e.state); return w.done();
}

typedef CF<AXUIElementRef> El;
inline El keepEl(CFTypeRef e) { El r; if (isEl(e)) r.p = (AXUIElementRef)CFRetain(e); return r; }
inline pid_t pidOf(AXUIElementRef e) { pid_t p = 0; if (e) AXUIElementGetPid(e, &p); return p; }

// Everything about one thing, asked for in one go.
struct Raw {
  std::string role, sub, title, desc, help, place, ident, text; RECT r; bool framed = false, enabled = true, focused = false, selected = false, open = false, hidden = false, wide = false; double num = -1; CF<CFArrayRef> kids; El label;
  static CFArrayRef names() { static CFArrayRef a = (CFArrayRef)CFBridgingRetain(@[ @"AXRole", @"AXSubrole", @"AXTitle", @"AXDescription", @"AXHelp", @"AXPlaceholderValue", @"AXIdentifier", @"AXValue", @"AXPosition", @"AXSize", @"AXEnabled", @"AXFocused", @"AXSelected", @"AXExpanded", @"AXChildren", @"AXTitleUIElement", @"AXHidden" ]); return a; }
  bool read(AXUIElementRef e) {
    CF<CFArrayRef> v; if (AXUIElementCopyMultipleAttributeValues(e, names(), 0, v.out()) != kAXErrorSuccess || !v || CFArrayGetCount(v.p) < 17) return false; auto at = [&](int i) { return CFArrayGetValueAtIndex(v.p, i); }; auto s = [&](int i) { return str(at(i)); }; auto yes = [&](int i) { return axYes(at(i)); };
    role = s(0); if (role.empty()) return false; sub = s(1); title = s(2); desc = s(3); help = s(4); place = s(5); ident = s(6); CFTypeRef x = at(7); if (x && sub != "AXSecureTextField") { if (CFGetTypeID(x) == CFStringGetTypeID()) { CFIndex n = CFStringGetLength((CFStringRef)x); if (n > 400) { CF<CFStringRef> c(CFStringCreateWithSubstring(nullptr, (CFStringRef)x, CFRangeMake(0, 400))); text = str(c.p); } else text = str(x); } else if (CFGetTypeID(x) == CFNumberGetTypeID()) CFNumberGetValue((CFNumberRef)x, kCFNumberDoubleType, &num); else if (CFGetTypeID(x) == CFBooleanGetTypeID()) num = axYes(x); else if (CFGetTypeID(x) == CFAttributedStringGetTypeID()) text = str(CFAttributedStringGetString((CFAttributedStringRef)x)); }
    CGPoint o; CGSize z; auto val = [&](int i, AXValueType t, void* p) { CFTypeRef q = at(i); return q && CFGetTypeID(q) == AXValueGetTypeID() && AXValueGetType((AXValueRef)q) == t && AXValueGetValue((AXValueRef)q, t, p); }; if (val(8, kAXValueTypeCGPoint, &o) && val(9, kAXValueTypeCGSize, &z)) { r = rectOf(CGRectMake(o.x, o.y, z.width, z.height)); framed = true; }
    CFTypeRef en = at(10); enabled = !(en && CFGetTypeID(en) == CFBooleanGetTypeID() && !axYes(en)); focused = yes(11); selected = yes(12); open = yes(13); hidden = yes(16); if (CFTypeRef k = at(14); k && CFGetTypeID(k) == CFArrayGetTypeID()) kids.p = (CFArrayRef)CFRetain(k); if (isEl(at(15))) label = keepEl(at(15)); return true;
  }
  int count() const { return kids ? (int)CFArrayGetCount(kids.p) : 0; } AXUIElementRef kid(int i) const { CFTypeRef k = CFArrayGetValueAtIndex(kids.p, i); return isEl(k) ? (AXUIElementRef)k : nullptr; }
  bool is(const char* x) const { return role == x; } bool sb(const char* x) const { return sub == x; }
};

// What a thing is called here. Empty: only something that others are in.
inline std::string roleName(const Raw& q) {
  static const std::map<std::string, const char*> m = {{"AXButton", "button"}, {"AXLink", "link"}, {"AXTextField", "field"}, {"AXTextArea", "field"}, {"AXDateTimeArea", "field"}, {"AXCheckBox", "checkbox"}, {"AXRadioButton", "radio"}, {"AXPopUpButton", "dropdown"}, {"AXComboBox", "dropdown"}, {"AXMenuButton", "button"}, {"AXMenuItem", "menu"}, {"AXMenuBarItem", "menu"}, {"AXSlider", "slider"}, {"AXIncrementor", "spinner"}, {"AXDisclosureTriangle", "button"}, {"AXColorWell", "button"}, {"AXDockItem", "button"}, {"AXStaticText", "text"}, {"AXHeading", "header"}, {"AXImage", "image"}, {"AXWebArea", "document"}};
  if (q.is("AXRow")) return q.sb("AXOutlineRow") ? "tree" : "item"; if (q.sb("AXTabButton")) return "tab"; auto i = m.find(q.role); return i == m.end() ? "" : i->second;
}
inline std::string nameOf(const Raw& q) {
  if (q.sb("AXCloseButton")) return "Close"; if (q.sb("AXMinimizeButton")) return "Minimize"; if (q.sb("AXFullScreenButton")) return "Full screen"; if (q.sb("AXZoomButton")) return "Zoom"; const bool words = q.is("AXStaticText") || q.is("AXHeading");
  for (const std::string* s : {words ? &q.text : &q.title, words ? &q.title : &q.desc, words ? &q.desc : &q.place}) if (!s->empty()) return clean(*s, 90); return "";
}
inline bool isField(const Raw& q) { return q.is("AXTextField") || q.is("AXTextArea") || q.is("AXComboBox") || q.is("AXDateTimeArea"); }

struct Names {
  std::vector<AXUIElementRef> kept; std::vector<Elem> last; struct Old { int gen; std::vector<AXUIElementRef> kept; }; std::deque<Old> olds; int gen = 0;  // earlier lists: the AI may still be answering about them
  std::vector<Elem> bar; std::vector<AXUIElementRef> barKept; pid_t barFor = 0; double barT = -1e9;  // the menu bar and the Dock, as they were a moment ago
  size_t most = 260; bool texts = false; double end = 0; int seenN = 0; std::set<std::string> seen; std::vector<RECT> covers; int pages = 0; bool filled = false;

  ~Names() { drop(); }
  static void free(std::vector<AXUIElementRef>& v) { for (auto e : v) if (e) CFRelease(e); v.clear(); }
  void drop() { free(kept); free(barKept); for (auto& o : olds) free(o.kept); olds.clear(); for (auto& h : held) CFRelease(h.second); held.clear(); }
  void shelve() { if (gen) { Old o; o.gen = gen; o.kept.swap(kept); olds.push_back(std::move(o)); while (olds.size() > 8) { free(olds.front().kept); olds.pop_front(); } } gen++; }
  bool full() const { return last.size() >= most || seenN > 4000 || nowMs() > end; }

  void add(AXUIElementRef e, const Raw& q, std::string role, std::string name, RECT clip, bool tb = false) {
    RECT x; if (!q.framed || !IntersectRect(&x, &q.r, &clip) || x.right - x.left < 3 || x.bottom - x.top < 3) return; Elem o; o.role = role; o.name = std::move(name); o.enabled = q.enabled; o.focused = q.focused; o.taskbar = tb; const bool field = role == "field" || role == "dropdown" || role == "spinner";
    if (q.sb("AXSecureTextField")) o.extra = "password"; else if (field && !q.text.empty()) { o.value = clean(q.text, 80); if (o.value == o.name) o.value.clear(); } else if (role == "slider" && q.num >= 0) { char b[32]; snprintf(b, sizeof b, "%g", q.num); o.value = b; }
    if (role == "checkbox" && q.num >= 0) o.state = (int)q.num; if (((role == "radio" || role == "tab") && q.num == 1) || ((role == "item" || role == "tree" || role == "tab" || role == "menu") && q.selected)) o.extra = "selected"; if (q.open) o.extra = o.extra.empty() ? "open" : o.extra + " open";
    if (o.name.empty() && !q.help.empty()) o.name = clean(q.help, 90); if (o.name.empty() && !field && o.state < 0 && role != "text") { const std::string& d = q.ident; if (d.size() > 2 && d.size() < 40 && d[0] != '_' && !isdigit((unsigned char)d[0]) && d.find("0x") == std::string::npos) o.name = "#" + clean(d, 40); }
    if (o.name.empty() && !field && o.state < 0 && role != "slider") return; if (role == "text" && o.name.size() < 2) return; const POINT c{(x.left + x.right) / 2, (x.top + x.bottom) / 2}; for (auto& k : covers) if (inside(k, c)) return;
    if (!seen.insert((role == "header" ? "text" : role) + "|" + o.name + "|" + std::to_string(x.left / 4) + "," + std::to_string(x.top / 4)).second) return; o.r = x; o.id = (int)last.size() + 1; last.push_back(std::move(o)); kept.push_back((AXUIElementRef)CFRetain(e));
  }
  // The words in a row, a cell or a link that has no name of its own.
  void words(AXUIElementRef e, const Raw& q, std::vector<std::string>& w, int deep) {
    if (deep < 0 || w.size() >= 6 || nowMs() > end) return; for (int i = 0; i < q.count() && i < 24 && w.size() < 6; i++) { AXUIElementRef k = q.kid(i); Raw c; if (!k || !c.read(k)) continue; seenN++; std::string s; if (c.is("AXStaticText") || c.is("AXHeading")) s = nameOf(c); else if (isField(c) && !c.sb("AXSecureTextField")) s = clean(c.text, 90); else if (c.is("AXImage") || c.is("AXButton")) s = clean(c.desc.empty() ? c.title : c.desc, 90); if (!s.empty()) { if (std::find(w.begin(), w.end(), s) == w.end()) w.push_back(s); } else words(k, c, w, deep - 1); }
  }
  static std::string join(const std::vector<std::string>& w) { std::string s; for (auto& x : w) { if (s.size() + x.size() > 88) break; if (!s.empty()) s += ", "; s += x; } return s; }
  std::string labelOf(const Raw& q) { if (!q.label) return ""; Raw l; return l.read(q.label.p) ? clean(l.text.empty() ? l.title : l.text, 90) : ""; }

  // Goes through a window from the outside in. `clip`: the part of it that can be seen from here. `row`: collects the words of the row that this is in.
  void walk(AXUIElementRef e, const Raw& q, RECT clip, int deep, std::vector<std::string>* row, const char* in) {
    if (full() || deep > 60 || q.hidden) return; const int w = q.r.right - q.r.left, h = q.r.bottom - q.r.top; RECT x; const bool sized = q.framed && w > 0 && h > 0; if (sized && !IntersectRect(&x, &q.r, &clip)) return;
    for (auto* s : {"AXScrollBar", "AXSplitter", "AXGrowArea", "AXRuler", "AXBusyIndicator", "AXProgressIndicator", "AXMenuBar", "AXValueIndicator"}) if (q.is(s)) return;
    if (q.is("AXWebArea")) { pages++; add(e, q, "document", nameOf(q), clip); return web(e, q, sized ? x : clip); } if ((q.is("AXScrollArea") || q.is("AXTable") || q.is("AXOutline") || q.is("AXList") || q.is("AXBrowser")) && sized) clip = x; std::string role = roleName(q); const bool inList = in && (!strcmp(in, "AXList") || !strcmp(in, "AXGrid"));
    if (role.empty() && inList && (q.is("AXGroup") || q.is("AXCell"))) role = "item"; else if (role.empty() && q.is("AXGroup") && !q.count() && !(q.title.empty() && q.desc.empty()) && sized && w * h < (clip.right - clip.left) * (clip.bottom - clip.top) / 4) role = "item";
    if (role == "item" || role == "tree") {
      const size_t at = last.size(); std::vector<std::string> ws; std::string n = nameOf(q); if (row == nullptr) { kidsOf(e, q, clip, deep, &ws, q.role.c_str()); if (n.empty()) n = join(ws); std::vector<Elem> tail(last.begin() + at, last.end()); std::vector<AXUIElementRef> tk(kept.begin() + at, kept.end()); last.resize(at); kept.resize(at); add(e, q, role, n, clip); for (size_t i = 0; i < tail.size(); i++) { tail[i].id = (int)last.size() + 1; last.push_back(tail[i]); kept.push_back(tk[i]); } /* the row first, then what is in it */ return; }
    }
    if (role == "text" || role == "header" || role == "image") { const std::string n = nameOf(q); if (row) { if (!n.empty() && std::find(row->begin(), row->end(), n) == row->end()) row->push_back(n); } else if (texts && (role != "image" || (w >= 12 && h >= 12))) add(e, q, role, n, clip); if (role != "header") return; }
    else if (!role.empty() && role != "item" && role != "tree") {
      std::string n = nameOf(q); if (row && q.is("AXTextField") && !q.focused && n.empty() && !q.sb("AXSecureTextField")) { const std::string s = clean(q.text, 90); if (!s.empty()) row->push_back(s); return; }  /* the name of a file, which can be changed there, is still a name */
      if (n.empty()) n = labelOf(q); if (n.empty() && q.count() && !isField(q)) { std::vector<std::string> ws; words(e, q, ws, 3); n = join(ws); } if (n.empty() && !lead.empty() && role != "button" && role != "link") n = lead; add(e, q, role, n, clip); if (!q.is("AXTextArea") && !q.is("AXComboBox")) return;
    }
    kidsOf(e, q, clip, deep, row, q.role.c_str());
  }
  std::string lead;  // the words right before a switch or a box that has no name: they say what it is for
  void kidsOf(AXUIElementRef e, const Raw& q, RECT clip, int deep, std::vector<std::string>* row, const char* in) {
    CF<CFTypeRef> v; if (q.is("AXTable") || q.is("AXOutline")) v = axGet(e, CFSTR("AXVisibleRows")); else if (q.is("AXList") && q.count() > 40) v = axGet(e, CFSTR("AXVisibleChildren")); CFArrayRef a = v && CFGetTypeID(v.p) == CFArrayGetTypeID() && CFArrayGetCount((CFArrayRef)v.p) ? (CFArrayRef)v.p : q.kids.p; if (!a) return; const std::string had = lead; lead.clear(); const CFIndex n = CFArrayGetCount(a); int past = 0;
    for (CFIndex i = 0; i < n && !full(); i++) { CFTypeRef k = CFArrayGetValueAtIndex(a, i); if (!isEl(k)) continue; Raw c; seenN++; if (!c.read((AXUIElementRef)k)) continue; if (c.framed && c.r.bottom > c.r.top && c.r.top > clip.bottom) { if (++past > 60) break; } walk((AXUIElementRef)k, c, clip, deep + 1, row, in); if (c.is("AXStaticText")) lead = nameOf(c); else if (!roleName(c).empty()) lead.clear(); } lead = had;
  }
  // A web page can have many thousands of parts. Browsers look for the ones that matter by themselves, and only among those that can be seen.
  CF<CFTypeRef> search(AXUIElementRef area, NSArray* keys, int limit) { return axAsk(area, CFSTR("AXUIElementsForSearchPredicate"), (__bridge CFTypeRef) @{@"AXSearchKey" : keys, @"AXDirection" : @"AXDirectionNext", @"AXImmediateDescendantsOnly" : @NO, @"AXVisibleOnly" : @YES, @"AXResultsLimit" : @(limit)}); }
  void web(AXUIElementRef e, const Raw& q, RECT clip) {
    const size_t before = last.size(); auto each = [&](CFTypeRef v, size_t upTo, bool words1) { if (!v || CFGetTypeID(v) != CFArrayGetTypeID()) return false; CFArrayRef a = (CFArrayRef)v; for (CFIndex i = 0; i < CFArrayGetCount(a) && last.size() < upTo && !full(); i++) { CFTypeRef k = CFArrayGetValueAtIndex(a, i); if (!isEl(k)) continue; Raw c; seenN++; if (!c.read((AXUIElementRef)k)) continue; thing((AXUIElementRef)k, c, clip, words1); } return CFArrayGetCount(a) > 0; };
    const bool any = each(search(e, @[ @"AXControlSearchKey", @"AXButtonSearchKey", @"AXLinkSearchKey", @"AXTextFieldSearchKey", @"AXCheckBoxSearchKey", @"AXKeyboardFocusableSearchKey" ], (int)most).p, most, false); if (!any) { Raw r; if (r.read(e)) kidsOf(e, r, clip, 0, nullptr, "AXWebArea"); } else if (texts) { const size_t upTo = std::min(most, last.size() + 80), keep = most; most = upTo; each(search(e, @[ @"AXHeadingSearchKey", @"AXStaticTextSearchKey" ], 240).p, upTo, true); most = keep; } if (last.size() > before) filled = true;
  }
  void thing(AXUIElementRef k, const Raw& c, RECT clip, bool words1) {
    std::string role = roleName(c); if (c.hidden) return; if (words1) { if (role != "text" && role != "header") return; const std::string n = nameOf(c); if (n.size() < 2) return; for (auto& o : last) if (o.role != "document" && o.name == n && c.r.left >= o.r.left - 4 && c.r.top >= o.r.top - 4 && c.r.right <= o.r.right + 4 && c.r.bottom <= o.r.bottom + 4) return; return add(k, c, role, n, clip); }
    if (role == "text" || role == "header" || role == "image" || role.empty()) role = "item"; if (role == "document") return; std::string n = nameOf(c); if (n.empty()) n = labelOf(c); if (n.empty() && c.count() && !isField(c)) { std::vector<std::string> ws; words(k, c, ws, 4); n = join(ws); } if (role == "item" && (n.empty() || (c.r.right - c.r.left) * (c.r.bottom - c.r.top) > (clip.right - clip.left) * (clip.bottom - clip.top) / 2)) return; add(k, c, role, n, clip);
  }

  // The outermost thing of a window that no list mentions: an open menu, a list of suggestions, a message of macOS.
  El topOf(pid_t p, const Win& w) { El at; const float cx = (w.r.left + w.r.right) / 2.f, cy = w.r.top + std::min(24, (w.r.bottom - w.r.top) / 2); if (AXUIElementCopyElementAtPosition(axApp(p), cx, cy, at.out()) != kAXErrorSuccess || !at) return El(); El top = keepEl(at.p); for (int k = 0; k < 24; k++) { const std::string r = axStr(at.p, kAXRoleAttribute); if (r == "AXApplication" || r == "AXMenuBar" || r == "AXMenuBarItem") break; top = keepEl(at.p); if (r == "AXMenu" || r == "AXWindow" || r == "AXPopover" || r == "AXSheet") break; auto up = axGet(at.p, kAXParentAttribute); if (!isEl(up.p)) break; at = keepEl(up.p); } RECT t; if (!axRect(top.p, t)) return El(); RECT x; return IntersectRect(&x, &t, &w.r) ? std::move(top) : El(); }

  // Everything that can be used in the front window; before that an open menu or a message in front of it; and at the end the menu bar and the Dock.
  const std::vector<Elem>& scan(const Win& w, bool tx, size_t max) {
    shelve(); last.clear(); seen.clear(); covers.clear(); lead.clear(); texts = tx; seenN = 0; pages = 0; filled = false; const double t0 = nowMs(); end = t0 + 1400; const size_t room = max > 80 ? 40 : 0; most = max - room; if (!AXIsProcessTrusted()) return last; const std::vector<Win> all = rawWindows(); int extra = 0;
    for (auto& o : all) { if (o.id == w.id) break; if (o.pid == g_us || o.alpha < 0.05 || extra > 3 || o.r.right - o.r.left < 40 || o.r.bottom - o.r.top < 18 || o.exe == "Window Server" || o.exe == "Dock") continue; if (o.pid != w.pid && (o.layer <= 0 || o.r.bottom - o.r.top < 40)) continue; if (o.pid == w.pid && o.layer == 0 && !o.title.empty()) continue; RECT x; El top = topOf(o.pid, o); Raw q; if (!top || !q.read(top.p)) continue; if (q.is("AXWindow") && axWindowId(top.p) == w.id) continue;  /* a hint that lets every click through, like that of a browser in full screen: what is below it stays within reach */ extra++; const size_t n = last.size(); RECT c = o.r; walk(top.p, q, c, 0, nullptr, nullptr); if (last.size() > n && IntersectRect(&x, &q.r, &c)) covers.push_back(x); }
    El win = w.pid ? axWindow(w.id, w.pid) : El(); Raw q; if (win && q.read(win.p)) {
      std::vector<int> first; for (int i = 0; i < q.count(); i++) { AXUIElementRef k = q.kid(i); const std::string r = k ? axStr(k, kAXRoleAttribute) : ""; if (r == "AXSheet" || r == "AXPopover") { Raw s; if (!s.read(k)) continue; first.push_back(i); walk(k, s, s.r, 0, nullptr, nullptr); if (s.framed) covers.push_back(s.r); } }
      RECT c = q.r; const std::string had = q.role; for (int i = 0; i < q.count() && !full(); i++) { if (std::find(first.begin(), first.end(), i) != first.end()) continue; AXUIElementRef k = q.kid(i); Raw s; if (!k || !s.read(k)) continue; seenN++; walk(k, s, c, 1, nullptr, nullptr); if (s.is("AXStaticText")) lead = nameOf(s); else if (!roleName(s).empty()) lead.clear(); } }
    lead.clear(); one(); if (room) addBar(w.pid, last.size() + room); return last;
  }
  // Only one thing has the keyboard. Safari and every app made of web pages say it of the whole page as well as of the box in it: the innermost counts.
  void one() { Elem* f = nullptr; for (auto& o : last) if (o.focused) { const bool box = o.role == "field" || o.role == "dropdown" || o.role == "spinner", had = f && (f->role == "field" || f->role == "dropdown" || f->role == "spinner"); if (!f || box || !had) { if (f) f->focused = false; f = &o; } else o.focused = false; } }
  void addBar(pid_t p, size_t upTo) {
    if (barFor != p || nowMs() - barT > 4000) {
      free(barKept); bar.clear(); const size_t from = last.size(); most = upTo; end = nowMs() + 250; covers.clear(); auto list = [&](CFTypeRef box, size_t max) { if (!isEl(box)) return; auto k = axGet((AXUIElementRef)box, kAXChildrenAttribute); if (!k || CFGetTypeID(k.p) != CFArrayGetTypeID()) return; CFArrayRef a = (CFArrayRef)k.p; for (CFIndex i = 0; i < CFArrayGetCount(a) && last.size() < upTo && (size_t)i < max; i++) { CFTypeRef e = CFArrayGetValueAtIndex(a, i); Raw q; if (!isEl(e) || !q.read((AXUIElementRef)e)) continue; const std::string r = roleName(q), n = nameOf(q); if (!r.empty() && !n.empty()) { RECT c{-100000, -100000, 100000, 100000}; add((AXUIElementRef)e, q, r, n, c, true); } } };
      if (p) list(axGet(axApp(p), kAXMenuBarAttribute).p, 14); static pid_t dock = 0, cc = 0; auto find = [](pid_t& id, NSString* b) { if (id && kill(id, 0) == 0) return; NSRunningApplication* a = [NSRunningApplication runningApplicationsWithBundleIdentifier:b].firstObject; id = a ? a.processIdentifier : 0; }; find(dock, @"com.apple.dock"); find(cc, @"com.apple.controlcenter"); if (cc) list(axGet(axApp(cc), CFSTR("AXExtrasMenuBar")).p, 8); if (dock) { auto k = axGet(axApp(dock), kAXChildrenAttribute); if (k && CFGetTypeID(k.p) == CFArrayGetTypeID() && CFArrayGetCount((CFArrayRef)k.p)) list(CFArrayGetValueAtIndex((CFArrayRef)k.p, 0), 30); }
      for (size_t i = from; i < last.size(); i++) { last[i].taskbar = true; bar.push_back(last[i]); barKept.push_back((AXUIElementRef)CFRetain(kept[i])); } barFor = p; barT = nowMs();
    } else for (size_t i = 0; i < bar.size(); i++) { Elem o = bar[i]; o.id = (int)last.size() + 1; last.push_back(o); kept.push_back((AXUIElementRef)CFRetain(barKept[i])); }
  }
  // Where a thing from a list is now: it may have moved since the list was made.
  // `hold`: a number under which this thing is remembered, however many lists come after. Words that lie beside it follow it for as long as they are shown.
  std::map<int, AXUIElementRef> held;
  bool where(int g, int id, RECT& r, int hold = 0) { AXUIElementRef e = nullptr; if (auto h = held.find(hold); hold && h != held.end()) e = h->second; else if (!g || g == gen) { if (id >= 1 && id <= (int)kept.size()) e = kept[id - 1]; } else for (auto& o : olds) if (o.gen == g && id >= 1 && id <= (int)o.kept.size()) e = o.kept[id - 1]; if (e && hold && !held.count(hold)) { held[hold] = (AXUIElementRef)CFRetain(e); if (held.size() > 24) { auto o = held.begin(); if (o->first == hold) ++o; CFRelease(o->second); held.erase(o); } } RECT n; if (!e || !axRect(e, n) || n.right - n.left < 2 || n.bottom - n.top < 2) return false; r = n; return true; }
};

// --- where the keyboard is
struct Mark { El e; CFIndex len = -1; CFRange r{-1, 0}; int64_t n = 0; bool many = false; };  /* how a text was before the last key: for Focus::settled */
struct Focus {
  static AXUIElementRef all() { static AXUIElementRef s = AXUIElementCreateSystemWide(); return s; }
  // Asked of everybody first: a panel like Spotlight has the keyboard while another program is still the one in front.
  static El now() { auto f = axGet(all(), kAXFocusedUIElementAttribute); if (isEl(f.p) && pidOf((AXUIElementRef)f.p) != g_us) return keepEl(f.p); const pid_t p = activePid(); if (!p || p == g_us) return El(); f = axGet(axApp(p), kAXFocusedUIElementAttribute); return keepEl(f.p); }
  static bool has(AXUIElementRef e, CFStringRef a) { CF<CFArrayRef> n; return e && AXUIElementCopyAttributeNames(e, n.out()) == kAXErrorSuccess && n && CFArrayContainsValue(n.p, CFRangeMake(0, CFArrayGetCount(n.p)), a); }
  static bool secureKeys() { if (!IsSecureEventInputEnabled()) return false; CF<CFDictionaryRef> d(CGSessionCopyCurrentDictionary()); NSNumber* p = d ? ((__bridge NSDictionary*)d.p)[@"kCGSSessionSecureInputPID"] : nil; return !p || p.intValue == activePid(); }
  static bool isPassword(AXUIElementRef e) { return e && axStr(e, kAXSubroleAttribute) == "AXSecureTextField"; }
  static bool password() { El f = now(); return isPassword(f.p) || secureKeys(); }
  // Does this thing take text? A web page is something to read, unless it says otherwise.
  static bool takesText(AXUIElementRef e) { if (!e) return false; const std::string r = axStr(e, kAXRoleAttribute); if (r == "AXTextField" || r == "AXTextArea" || r == "AXComboBox") return true; if (r == "AXWebArea" || !has(e, kAXSelectedTextRangeAttribute)) return false; Boolean b = false; return AXUIElementIsAttributeSettable(e, kAXValueAttribute, &b) == kAXErrorSuccess && b; }
  static bool inText() { El f = now(); return takesText(f.p); }
  // Is it a part of a page? The address bar of a browser never is, whatever a page calls its own boxes. Not known in time: yes, to be careful.
  static bool inPage(AXUIElementRef f) { const double t0 = nowMs(); El e = keepEl(f); for (int i = 0; e; i++) { const std::string r = axStr(e.p, kAXRoleAttribute); if (r == "AXWebArea" || r.empty() || i > 80 || nowMs() - t0 > 150) return true; if (r == "AXWindow" || r == "AXApplication") return false; auto p = axGet(e.p, kAXParentAttribute); if (!isEl(p.p)) return false; e = keepEl(p.p); } return false; }
  // The button that Enter presses in this window, wherever the keyboard is in it.
  static std::string mainButton(AXUIElementRef f, pid_t front) { CF<CFTypeRef> t; if (f) t = axGet(f, kAXTopLevelUIElementAttribute); if (!isEl(t.p) && front) t = axGet(axApp(front), kAXFocusedWindowAttribute); if (!isEl(t.p)) return ""; auto b = axGet((AXUIElementRef)t.p, kAXDefaultButtonAttribute); Raw q; return isEl(b.p) && q.read((AXUIElementRef)b.p) ? clean(nameOf(q), 160) : ""; }
  static void ready(double most) { const double t0 = nowMs(); while (!stopped() && !inText() && nowMs() - t0 < most) waitMs(20); }
  // Keys reach a program through the queue of the system, but a text that goes through its door is there at once. So after a key that changes something there, it is watched until that has happened, before a text follows.
  static inline Mark mark; static inline std::mutex markM;
  static bool changes(const std::string& combo) { auto k = splitKeys(combo); if (k.empty()) return false; bool cmd = false; for (auto& x : k) std::transform(x.begin(), x.end(), x.begin(), ::tolower); for (size_t i = 0; i + 1 < k.size(); i++) if (k[i] != "shift" && k[i] != "alt" && k[i] != "option") cmd = true; static const std::set<std::string> without = {"enter", "return", "kp_enter", "tab", "space", "backspace", "delete", "left", "right", "up", "down", "home", "end", "pageup", "pagedown"}, with = {"left", "right", "up", "down", "backspace", "v", "x", "z"}; const std::string& l = k.back(); return cmd ? with.count(l) > 0 : without.count(l) > 0 || l.size() == 1; }
  static void noted(AXUIElementRef e, bool many) { Mark m; m.len = length(e); if (m.len < 0 || !range(e, m.r)) return; m.e = keepEl(e); m.n = g_sent; m.many = many; std::lock_guard<std::mutex> l(markM); mark = std::move(m); }
  static void settled() {
    Mark m; { std::lock_guard<std::mutex> l(markM); if (!mark.e) return; m = std::move(mark); mark = Mark(); } if (g_sent <= m.n) return; double changed = 0;
    for (const double t0 = nowMs(); !stopped(); waitMs(3)) { CFRange b; const CFIndex l = length(m.e.p); if (l < 0 || !range(m.e.p, b)) return; if (l != m.len || b.location != m.r.location || b.length != m.r.length) { m.len = l; m.r = b; changed = nowMs(); } const double t = nowMs(); if (changed ? !m.many || t - changed > 30 || t - t0 > 1500 : t - t0 > 250) return; }
  }
  // Waits until the program has dealt with every key sent so far. It answers questions between two keys, so it is asked once for each key that has been sent since the last time.
  static void through() {
    const int64_t n = g_sent; if (g_done >= n) return; const double t0 = nowMs(), most = g_counted && !IsSecureEventInputEnabled() ? 500 : 45; while (g_passed < n && nowMs() - t0 < most) waitMs(0.5); waitMs(1); const pid_t p = activePid(); CF<CFTypeRef> v; const int64_t left = std::max<int64_t>(4, std::min<int64_t>(n - g_done, 200)); const double t1 = nowMs(); for (int64_t k = 0; p && p != g_us && k < left && nowMs() - t1 < 1500; k++) if (AXUIElementCopyAttributeValue(axApp(p), kAXRoleAttribute, v.out()) != kAXErrorSuccess) break; g_done = n; settled();
  }
  // The same before the keyboard goes somewhere else, or the window it is in changes: a slow program gets the time to take everything, with one answer for every key. One that does not answer at all is not waited for.
  static void landed(double most = 3000) {
    static int64_t took = 0; const int64_t n = g_sent; if (took >= n) return; int64_t left = std::min<int64_t>(n - took, 400); took = n; through(); const bool was = stopped(); const double t = nowMs(); const pid_t p = activePid(); CF<CFTypeRef> v;
    while (p && p != g_us && left > 0 && nowMs() - t < most && (was || !stopped())) { const double a = nowMs(); if (AXUIElementCopyAttributeValue(axApp(p), kAXRoleAttribute, v.out()) == kAXErrorSuccess) left--; else if (nowMs() - a < 300) return; }
  }
  static bool range(AXUIElementRef e, CFRange& r) { auto v = axGet(e, kAXSelectedTextRangeAttribute); return v && CFGetTypeID(v.p) == AXValueGetTypeID() && AXValueGetValue((AXValueRef)v.p, kAXValueTypeCFRange, &r); }
  static std::string part(AXUIElementRef e, CFRange r) { CF<AXValueRef> v(AXValueCreate(kAXValueTypeCFRange, &r)); auto s = axAsk(e, kAXStringForRangeParameterizedAttribute, v.p); return str(s.p); }
  // Programs for writing that come with the Mac take a text in one piece, through the door that dictation uses too. As single letters macOS would "correct" it: "new note" became "New note", and a name can become another word.
  static bool inPages(const std::string& bundle) { return bundle == "com.apple.TextEdit" || bundle == "com.apple.Notes" || bundle == "com.apple.Stickies"; }
  static CFIndex length(AXUIElementRef e) { auto v = axGet(e, kAXNumberOfCharactersAttribute); long long n = -1; return v && CFGetTypeID(v.p) == CFNumberGetTypeID() && CFNumberGetValue((CFNumberRef)v.p, kCFNumberLongLongType, &n) ? (CFIndex)n : -1; }
  // After Cmd+A everything has to be selected. On a busy Mac that comes late, and the spelling checker can put the cursor back where it was, so it is looked at, and done here when it is not so.
  static bool everything(AXUIElementRef e, CFRange& a) {
    const double t0 = nowMs(); for (double asked = 0; !stopped();) { const CFIndex n = length(e); if (n < 0 || !range(e, a)) return false; if (a.location == 0 && a.length >= n) return true; const double t = nowMs() - t0; if (t > 1200) return false; if (t > 40 && t - asked > 60) { asked = t; CFRange r = CFRangeMake(0, n); CF<AXValueRef> v(AXValueCreate(kAXValueTypeCFRange, &r)); AXUIElementSetAttributeValue(e, kAXSelectedTextRangeAttribute, v.p); } waitMs(4); } return false;
  }
  static inline std::string how;  /* what happened, for the log */
  static bool insert(AXUIElementRef e, const std::string& t) {
    through(); Boolean can = false; CFRange a{-1, 0}, b{-1, 0}; const bool anew = g_all && g_all == g_sent && g_allT > g_lastHit; how = !g_all ? "here" : anew ? "all" : g_all != g_sent ? "here, keys since" : "here, they pressed something"; auto note = [&](const char* s) { how += std::string(s) + " " + std::to_string(a.location) + "+" + std::to_string(a.length) + ">" + std::to_string(b.location) + "+" + std::to_string(b.length) + " of " + std::to_string((long)length(e)); }; if (!e || axStr(e, kAXRoleAttribute) != "AXTextArea" || AXUIElementIsAttributeSettable(e, kAXSelectedTextAttribute, &can) != kAXErrorSuccess || !can || !range(e, a)) { how += ", no door"; return false; } NSString* s = [[ns(t) stringByReplacingOccurrencesOfString:@"\r\n" withString:@"\n"] stringByReplacingOccurrencesOfString:@"\r" withString:@"\n"];
    for (int go = 0; go < 3; go++) {
      if (anew && !everything(e, a)) { note(", not selected"); return go > 0; } if (AXUIElementSetAttributeValue(e, kAXSelectedTextAttribute, (__bridge CFStringRef)s) != kAXErrorSuccess) { note(", refused"); return go > 0; } bool there = false; for (const double t0 = nowMs(); nowMs() - t0 < 500 && !there; ) { there = range(e, b) && b.length == 0 && b.location == a.location + (CFIndex)s.length; if (!there) waitMs(3); } note(there ? "," : ", elsewhere");
      if (!anew) return there || (range(e, b) && (b.location != a.location || b.length != a.length));  /* something has arrived: once more would be too much */ if (there && length(e) <= (CFIndex)s.length + 1) return true;  /* anything else is still there: once more in the place of everything */
    }
    return true;
  }
  // Letters are taken back through the same door, for the same reason: as keys they could come after the text that follows ("bring something warm.and then ho"). n < 0: those behind the cursor. What is selected goes with the first one, like with the key.
  static bool takeBack(AXUIElementRef e, int n) {
    const bool all = g_all && g_all == g_sent && g_allT > g_lastHit; through(); Boolean can = false, may = false; CFRange a{-1, 0}, b{-1, 0}; if (AXUIElementIsAttributeSettable(e, kAXSelectedTextAttribute, &can) != kAXErrorSuccess || !can || AXUIElementIsAttributeSettable(e, kAXSelectedTextRangeAttribute, &may) != kAXErrorSuccess || !may || !range(e, a) || a.location < 0 || (all && !everything(e, a))) return false;
    const CFIndex len = length(e); if (len < 0) return false; CFRange r = a; CFIndex left = std::abs(n) - (a.length > 0 ? 1 : 0);
    if (left > 0 && n > 0 && a.location > 0) { const CFIndex from = std::max<CFIndex>(0, a.location - left * 4 - 16); NSString* s = ns(part(e, CFRangeMake(from, a.location - from))); if ((CFIndex)s.length != a.location - from) return false; NSUInteger i = s.length; while (left-- > 0 && i > 0) i = [s rangeOfComposedCharacterSequenceAtIndex:i - 1].location; r = CFRangeMake(from + i, a.location + a.length - from - i); }
    else if (left > 0 && n < 0) { const CFIndex from = a.location + a.length, to = std::min<CFIndex>(len, from + left * 4 + 16); if (to > from) { NSString* s = ns(part(e, CFRangeMake(from, to - from))); if ((CFIndex)s.length != to - from) return false; NSUInteger i = 0; while (left-- > 0 && i < s.length) i = NSMaxRange([s rangeOfComposedCharacterSequenceAtIndex:i]); r.length = a.length + i; } }
    if (r.length <= 0) return true; auto set = [&](CFRange x) { CF<AXValueRef> v(AXValueCreate(kAXValueTypeCFRange, &x)); return AXUIElementSetAttributeValue(e, kAXSelectedTextRangeAttribute, v.p) == kAXErrorSuccess; }; auto is = [&](CFRange x, double most) { for (const double t0 = nowMs(); nowMs() - t0 < most; waitMs(2)) if (range(e, b) && b.location == x.location && b.length == x.length) return true; return false; };
    if ((r.location != a.location || r.length != a.length) && (!set(r) || !is(r, 500))) { set(a); return false; } if (AXUIElementSetAttributeValue(e, kAXSelectedTextAttribute, CFSTR("")) == kAXErrorSuccess && is(CFRangeMake(r.location, 0), 800)) return true; if (length(e) != len) return true;  /* something has gone: once more would be too much */ set(a); return false;
  }
  // The last `n` letters before the cursor, to see whether what was typed has arrived as it should. Nothing from a password box.
  static bool before(int n, std::string& out) { through(); El f = now(); if (!f || isPassword(f.p) || !takesText(f.p)) return false; CFRange r; if (range(f.p, r) && r.location >= 0) { const CFIndex from = std::max<CFIndex>(0, r.location - n); if (r.location == from) { out = ""; auto v = axGet(f.p, kAXValueAttribute); if (str(v.p).empty()) return true; } else { out = part(f.p, CFRangeMake(from, r.location - from)); if (!out.empty()) return true; } } auto v = axGet(f.p, kAXValueAttribute); if (!v || CFGetTypeID(v.p) != CFStringGetTypeID()) return false; out = str(v.p); return true; }
  static std::string selection(bool whole) { through(); El f = now(); if (!f || isPassword(f.p)) return ""; if (!whole) return str(axGet(f.p, kAXSelectedTextAttribute).p); auto v = axGet(f.p, kAXValueAttribute); std::string s = str(v.p); if (s.size() > 6000) { size_t n = 6000; while (n && (s[n] & 0xC0) == 0x80) n--; s.resize(n); } return s; }
  // After a click at p that was meant for a text box: is the keyboard there now? 1: yes. 0: no, it is still in the box where it was before (`was`). -1: the program does not say.
  static int entered(AXUIElementRef was, POINT p, double most) {
    const bool text = takesText(was); int none = 0; for (const double t0 = nowMs(); !stopped();) { El f = now(); if (!f) { if (++none > 2) return -1; waitMs(15); continue; } RECT q; axRect(f.p, q); const bool same = was && CFEqual(was, f.p); if (takesText(f.p) && (!same || inside(q, p))) return 1; if (nowMs() - t0 > most) return same && text ? 0 : -1; waitMs(12); } return -1;
  }
  // What is at this point? The innermost thing there may only be the words on a button, so what is around it is looked at too.
  static bool at(POINT p, Elem& o, std::string* why = nullptr) {
    const uint32_t h = hitAt(p); pid_t id = h ? pidOfWindow(h) : 0; if (!id || id == g_us || bundleOf(id).empty()) id = activePid(); El e; AXError r1 = AXUIElementCopyElementAtPosition(axApp(id), p.x, p.y, e.out()), r2 = kAXErrorSuccess; if (r1 != kAXErrorSuccess || !e) r2 = AXUIElementCopyElementAtPosition(all(), p.x, p.y, e.out()); if (!e || r2 != kAXErrorSuccess) { if (why) *why = "nothing there (" + appName(id) + " " + std::to_string((int)r1) + " " + std::to_string((int)r2) + ")"; return false; } bool got = false;
    for (int k = 0; k < 7 && e; k++) { Raw q; if (!q.read(e.p)) break; std::string r = roleName(q), n = nameOf(q); const bool acts = !r.empty() && r != "text" && r != "header" && r != "image" && r != "document"; if ((!got && !r.empty()) || acts) { o.role = r; if (!n.empty()) o.name = n; else if (acts && o.name.empty()) o.name = clean(q.text, 90); o.r = q.r; if (q.sb("AXSecureTextField")) { o.extra = "password"; o.name = n; } got = true; } if (acts || q.is("AXWindow") || q.is("AXWebArea")) break; auto up = axGet(e.p, kAXParentAttribute); e = keepEl(up.p); } return got;
  }
};

// Browsers, and apps that are made of web pages, only build the list of what is on a page once somebody has asked for it.
inline bool webInside(pid_t p) {
  static std::mutex m; static std::map<pid_t, bool> had; { std::lock_guard<std::mutex> l(m); auto i = had.find(p); if (i != had.end()) return i->second; } NSRunningApplication* a = [NSRunningApplication runningApplicationWithProcessIdentifier:p]; NSString* b = a.bundleIdentifier ?: @""; bool y = false; for (NSString* s in @[ @"com.apple.Safari", @"org.mozilla.", @"com.kagi.", @"org.torproject." ]) if ([b hasPrefix:s]) y = true;
  if (!y && a.bundleURL) for (NSString* f in [NSFileManager.defaultManager contentsOfDirectoryAtPath:[a.bundleURL.path stringByAppendingPathComponent:@"Contents/Frameworks"] error:nil]) if ([f hasSuffix:@" Framework.framework"]) y = true; std::lock_guard<std::mutex> l(m); had[p] = y; return y;
}
// Asks such a program to begin. `hard`: the way screen readers do it, for those that do not listen otherwise.
inline void wake(pid_t p, bool hard) { AXUIElementRef a = axApp(p); axGet(a, kAXRoleAttribute); AXUIElementSetAttributeValue(a, CFSTR("AXManualAccessibility"), kCFBooleanTrue); if (hard) AXUIElementSetAttributeValue(a, CFSTR("AXEnhancedUserInterface"), kCFBooleanTrue); }
