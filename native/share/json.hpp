// Small JSON reader/writer for the pipe protocol. Input always comes from our own app, but it is still parsed defensively.
#pragma once
#include <algorithm>
#include <map>
#include <memory>
#include <string>
#include <vector>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cstdint>

struct Json {
  enum T { Null, Bool, Num, Str, Arr, Obj } t = Null;
  bool b = false; double n = 0; std::string s; std::vector<Json> a; std::map<std::string, Json> o;
  const Json& operator[](const char* k) const { static const Json none; auto i = o.find(k); return i == o.end() ? none : i->second; }
  const Json& at(size_t i) const { static const Json none; return i < a.size() ? a[i] : none; }
  bool has(const char* k) const { return o.count(k) > 0 && o.at(k).t != Null; }
  double num(double d = 0) const { return t == Num ? n : d; }
  int i(int d = 0) const { return t == Num && n == n ? (int)std::lround(std::max(-1e9, std::min(1e9, n))) : d; }  // two of them always fit into an int together, so that no corner of an area runs over
  bool yes(bool d = false) const { return t == Bool ? b : d; }
  const std::string& str() const { static const std::string e; return t == Str ? s : e; }
};

struct JsonParser {
  const char* p; const char* e; int depth = 0; bool ok = true;
  JsonParser(const char* s, size_t n) : p(s), e(s + n) {}
  void ws() { while (p < e && (*p == ' ' || *p == '\n' || *p == '\r' || *p == '\t')) p++; }
  static void utf8(std::string& out, uint32_t c) {
    if (c < 0x80) out += (char)c;
    else if (c < 0x800) { out += (char)(0xC0 | c >> 6); out += (char)(0x80 | (c & 63)); }
    else if (c < 0x10000) { out += (char)(0xE0 | c >> 12); out += (char)(0x80 | (c >> 6 & 63)); out += (char)(0x80 | (c & 63)); }
    else { out += (char)(0xF0 | c >> 18); out += (char)(0x80 | (c >> 12 & 63)); out += (char)(0x80 | (c >> 6 & 63)); out += (char)(0x80 | (c & 63)); }
  }
  bool hex4(uint32_t& v) {
    if (e - p < 4) return false; v = 0;
    for (int i = 0; i < 4; i++) { char c = *p++; v <<= 4; if (c >= '0' && c <= '9') v |= c - '0'; else if (c >= 'a' && c <= 'f') v |= c - 'a' + 10; else if (c >= 'A' && c <= 'F') v |= c - 'A' + 10; else return false; }
    return true;
  }
  std::string string() {
    std::string out; p++;
    while (p < e && *p != '"') {
      if (*p == '\\' && p + 1 < e) {
        p++; char c = *p++;
        switch (c) {
          case 'n': out += '\n'; break; case 't': out += '\t'; break; case 'r': out += '\r'; break;
          case 'b': out += '\b'; break; case 'f': out += '\f'; break;
          case 'u': { uint32_t v; if (!hex4(v)) { ok = false; return out; }
            if (v >= 0xD800 && v < 0xDC00 && e - p >= 6 && p[0] == '\\' && p[1] == 'u') { p += 2; uint32_t w; if (!hex4(w)) { ok = false; return out; } if (w >= 0xDC00 && w < 0xE000) v = 0x10000 + ((v - 0xD800) << 10) + (w - 0xDC00); else p -= 6; }
            utf8(out, v >= 0xD800 && v < 0xE000 ? 0xFFFD : v); break; }
          default: out += c;
        }
      } else out += *p++;
    }
    if (p < e) p++; else ok = false;
    return out;
  }
  Json value() {
    Json j; ws(); if (p >= e || ++depth > 32) { ok = false; return j; }
    if (*p == '{') { j.t = Json::Obj; p++; ws(); while (ok && p < e && *p != '}') { ws(); if (p >= e || *p != '"') { ok = false; break; } std::string k = string(); ws(); if (p >= e || *p != ':') { ok = false; break; } p++; j.o[k] = value(); ws(); if (p < e && *p == ',') p++; ws(); } if (p < e) p++; else ok = false; }
    else if (*p == '[') { j.t = Json::Arr; p++; ws(); while (ok && p < e && *p != ']') { j.a.push_back(value()); ws(); if (p < e && *p == ',') p++; ws(); } if (p < e) p++; else ok = false; }
    else if (*p == '"') { j.t = Json::Str; j.s = string(); }
    else if (e - p >= 4 && !strncmp(p, "true", 4)) { j.t = Json::Bool; j.b = true; p += 4; }
    else if (e - p >= 5 && !strncmp(p, "false", 5)) { j.t = Json::Bool; p += 5; }
    else if (e - p >= 4 && !strncmp(p, "null", 4)) { p += 4; }
    else { char* q; std::string num(p, (size_t)std::min<ptrdiff_t>(e - p, 40)); j.t = Json::Num; j.n = strtod(num.c_str(), &q); if (q == num.c_str()) ok = false; p += q - num.c_str(); }
    depth--; return j;
  }
};

// Writer: W().k("ok").v(true).k("x").v(3).done()
struct W {
  std::string s = "{"; bool first = true;
  static void esc(std::string& o, const std::string& v) {
    o += '"';
    for (unsigned char c : v) { if (c == '"' || c == '\\') { o += '\\'; o += (char)c; } else if (c == '\n') o += "\\n"; else if (c == '\r') o += "\\r"; else if (c == '\t') o += "\\t"; else if (c < 0x20) { char b[8]; snprintf(b, 8, "\\u%04x", c); o += b; } else o += (char)c; }
    o += '"';
  }
  W& k(const char* key) { if (!first) s += ','; first = false; s += '"'; s += key; s += "\":"; return *this; }
  W& v(const std::string& x) { esc(s, x); return *this; }
  W& v(const char* x) { esc(s, x); return *this; }
  W& v(bool x) { s += x ? "true" : "false"; return *this; }
  W& v(double x) { char b[40]; if (std::fabs(x - std::round(x)) < 1e-9 && std::fabs(x) < 1e15) snprintf(b, 40, "%.0f", x); else snprintf(b, 40, "%.3f", x); s += b; return *this; }
  W& v(int x) { return v((double)x); }
  W& v(long x) { return v((double)x); }
  W& v(unsigned x) { return v((double)x); }
  W& v(unsigned long long x) { return v((double)x); }
  W& v(long long x) { return v((double)x); }
  W& raw(const std::string& x) { s += x; return *this; }
  std::string done() { return s + "}"; }
};
