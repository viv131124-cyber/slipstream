// Feeds the code that both helpers share with nonsense: broken messages, numbers without end, areas outside the picture, pictures of every size.
// It is built with the compiler's own watchman (address and undefined behaviour), which stops it at the first byte that is read or written in the wrong place. Run by test/unit/native.test.js.
#include <cstdint>
typedef int32_t LONG; struct RECT { LONG left, top, right, bottom; }; struct POINT { LONG x, y; };
#include "../../native/share/json.hpp"
#include "../../native/share/reflex.hpp"
#include <chrono>
#include <random>
static std::mt19937 rnd(1); static int upTo(int n) { return n > 0 ? (int)(rnd() % (unsigned)n) : 0; } static void must(bool ok, const char* what) { if (!ok) { printf("wrong: %s\n", what); exit(1); } }
static int any() { static const int odd[] = {0, 1, -1, 2, 7, 8, 9, 255, 256, 32767, 32768, 65535, 65536, 1000000000, -1000000000, INT32_MAX, INT32_MIN}; return upTo(3) ? upTo(900) - 300 : odd[upTo(17)]; }
static Img picture() { Img m; m.w = 1 + upTo(upTo(4) ? 90 : 1300); m.h = 1 + upTo(upTo(4) ? 70 : 800); m.stride = m.w * 4; m.px.resize((size_t)m.stride * m.h); const int kind = upTo(3); for (size_t i = 0; i < m.px.size(); i++) m.px[i] = kind == 0 ? 90 : kind == 1 ? (uint8_t)rnd() : (uint8_t)((i / 64) % 2 * 200); return m; }

static void messages() {
  static const std::vector<std::string> good = {R"({"id":7,"op":"shot","w":1280,"h":800,"q":0.72,"crop":[10,20,300,200]})", R"({"id":8,"op":"type","text":"a\"b\\c\n\u00e9\ud83d\ude00 x","cps":0})", R"({"op":"reflex","rgb":[59,130,246],"tol":24,"area":[0,0,1e99,-1e99],"ms":60000,"nearest":true})", R"([[[[{"a":[null,true,false,-0.5e-3]}]]]])", R"({"a":"\ud800","b":"\ud800\u0041","c":"\udc00"})"};
  std::string s = good[upTo((int)good.size())]; for (int k = upTo(6); k > 0; k--) { const int at = upTo((int)s.size()); switch (upTo(5)) { case 0: s[at] = (char)rnd(); break; case 1: s.erase(at, 1 + upTo(5)); break; case 2: s.insert(at, s.substr(upTo((int)s.size()), upTo(20))); break; case 3: s.resize(at); break; default: s.insert(at, std::string(1 + upTo(60), "[{\"\\u9eE-"[upTo(10)])); } if (s.empty()) break; }
  std::vector<char> raw(s.begin(), s.end()); JsonParser p(raw.data(), raw.size()); Json j = p.value(); must(p.p <= p.e, "read past the end of a message"); const RECT r{j["crop"].at(0).i(), j["crop"].at(1).i(), j["crop"].at(0).i() + j["crop"].at(2).i(), j["area"].at(2).i() + j["area"].at(3).i()}; (void)r; j["ms"].num(5); j["text"].str(); j["nearest"].yes();
  W w; w.k("t").v(j["text"].str()).k("n").v(j["id"].num()); const std::string o = w.done(); JsonParser q(o.data(), o.size()); Json k = q.value(); must(q.ok && k["t"].str() == j["text"].str(), "a text is not the same after writing and reading it");
}
static void pictures() {
  const Img m = picture(); RECT c{any(), any(), any(), any()}; if (upTo(2)) c = {upTo(m.w), upTo(m.h), upTo(m.w + 40), upTo(m.h + 40)};
  std::vector<uint8_t> out; int st = 0, w = upTo(8) ? 1 + upTo(200) : any() % 3000, h = upTo(8) ? 1 + upTo(200) : any() % 3000; shrink(m, c, w, h, out, st); must(st >= 3 && out.size() % st == 0, "the small picture has an odd size");
  Rule q; q.r = (uint8_t)rnd(); q.g = q.b = 90; q.tol = upTo(200); q.area = c; q.minPx = upTo(50); std::vector<Blob> b; findBlobs(m, q, b); for (auto& x : b) must(x.n > 0 && x.cx() >= 0 && x.cy() >= 0 && x.cx() < m.w && x.cy() < m.h, "a place outside the picture would be clicked");
  const Sig a = Sig::of(m), d = Sig::of(picture()); RECT box; a.diff(d, &box); static Moving mv; static double t = 0; t += upTo(400); d.each(a, [&](int i) { mv.hit(i, t); }); mv.update(t); mv.at(upTo(Moving::N), t, t - upTo(3000));
}
int main(int n, char** a) { const auto end = std::chrono::steady_clock::now() + std::chrono::milliseconds(n > 1 ? atoi(a[1]) : 5000); if (n > 2) rnd.seed((unsigned)atoi(a[2])); long k = 0, l = 0; while (std::chrono::steady_clock::now() < end) { for (int i = 0; i < 200; i++, k++) messages(); for (int i = 0; i < 3; i++, l++) pictures(); } printf("%ld messages, %ld pictures\n", k, l); }
