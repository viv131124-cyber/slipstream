// Carries out actions, and keeps an up-to-date view of the screen ready so that nobody has to wait for one.
const { listThings } = require('./prompt'); const { findOnScreen } = require('./intents'); const { resolvePlace, isIn, plain, base, BROWSER, FILER, folder } = require('./where'); const { seek } = require('./look'); const { norm, dist } = require('./words');
const { chat, runs, START } = require('./guard'); const { link } = require('./address'); const { MAC, key } = require('./os'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Which thing on the screen is the search box of this app? Not the address bar of a browser, not the box in which a message is written, and not the search of Windows on the taskbar.
const LOOKING = /\b(?:search|find|look for|filter|what do you want to (?:play|listen))|suchen|recherche|buscar|cerca|zoeken|pesquisar|поиск|بحث|खोज|搜索|検索|검색/i, ADDRESS = /address|web ?address|\burl\b|location bar/i, WRITING = /message|compose|reply|comment|write|chat with/i;
function searchBox(els, p) {
  let b = null; for (const e of els) { if (e.off || e.tb || e.w < 12 || e.h < 10) continue; const n = `${e.n || ''} ${e.r === 'field' ? e.v || '' : ''}`, box = /^(?:field|dropdown)$/.test(e.r); if (!LOOKING.test(n) || ADDRESS.test(n) || (!box && !/^(?:button|link|tab|item|splitbutton|menu)$/.test(e.r)) || (!box && (e.n || '').length > 40)) continue; const s = (box ? 3 : 1) + (/chat|conversation|message|start|setting/i.test(n) ? 0.5 : 0) + (/web|google|bing/i.test(n) && p.kind !== 'site' ? -1.5 : 0) + (e.f ? 0.6 : 0) - e.y / 4000 - (box ? 0 : e.x / 9000); if (!b || s > b.s) b = { e, s }; } return b && b.e;
}

// Is this what was typed? Programs may change a little on the way (capitals, spaces, a suggestion added at the end), but a number has to be the same number.
const flat = (t) => String(t).normalize('NFC').toLowerCase().replace(/[“”„«»]/g, '"').replace(/[‘’]/g, "'").replace(/[\s\u00a0\u200b\ufeff]+/g, ' ').trim(), digits = (t) => t.replace(/\D/g, ''), amount = (t) => (/^[^\d]{0,4}\d[\d,. ]*[^\d]{0,4}$/.test(t) ? Number(t.replace(/[^\d.]/g, '')) : NaN);
function same(got, want) { const g = flat(got), w = flat(want); if (!w || g.includes(w)) return true; if (digits(w) && !digits(g).includes(digits(w)) && amount(g) !== amount(w)) return false; const end = g.slice(-(w.length + 2)); return dist(end, w) <= Math.floor(w.length * 0.25) + (g.length > w.length ? 2 : 0); }
const cut = (t) => { const s = String(t).replace(/\s+/g, ' ').trim(); return s.length > 60 ? s.slice(0, 58) + '…' : s; };

// Could this window be showing what a link leads to?
const shows = (w, target = '') => (/^https?:/i.test(target) ? BROWSER.test(w.exe) : /^ms-settings:/i.test(target) ? /^(?:SystemSettings|ApplicationFrameHost)\.exe$/i.test(w.exe) : /^x-apple\.systempreferences:/i.test(target) ? /^System (?:Settings|Preferences)$/i.test(w.exe) : (MAC ? /^[~/]/ : /^(?:[a-z]:[\\/]|%)/i).test(target) && FILER.test(w.exe));
// Programs that come back with what was written in them the last time.
const KEEPS = MAC ? /textedit|\bnotes\b|stickies/i : /notepad/i;

const whole = (o) => ({ x: Math.round(o.x + o.w / 2), y: Math.round(o.y + o.h / 2), box: [o.x, o.y, o.w, o.h] });  // the middle of a thing, and all of it
class Hands {
  constructor(link, { size = [1280, 800], onCursor = () => {}, log = () => {} } = {}) {
    this.genOf = new WeakMap(); this.homeOf = new WeakMap(); this.times = new Map(); this.holds = 0; this.scrollT = -1e9; this.beats = []; this.link = link; this.size = size; this.onCursor = onCursor; this.log = log; this.view = null; this.dirty = true; this.busyLook = null; this.apps = []; this.windows = []; this.speed = 'fast'; this.keepPointer = true; this.alive = false; this.changeT = 0; this.els = []; this.quietTimer = null; this.watching = false; this.ripe = new Set();
    link.on('change', (e) => { if (e && e.calm === false) { this.old = true; return; }  /* only a video or something else that never stops moving: the picture is old, but nothing has happened */ this.dirty = true; this.changeT = performance.now(); this.beats.push({ t: this.changeT, n: (e && e.cells) || 1000 }); if (this.beats.length > 60) this.beats.shift(); if (this.alive) { clearTimeout(this.quietTimer); this.quietTimer = setTimeout(() => this.look().catch(() => {}), e && e.cells < 12 && this.changeT - this.scrollT < 1300 ? 600 : 60); } });  /* half a second after a scroll the button under the pointer lights up: no reason for another list, which would only be in the way of a click */
  }
  async begin() { await this.refreshApps(true); await this.refreshWindows(); }
  // Which apps are installed. Read again when a session starts, so that a program that came in the meantime is known too, and its website is not opened instead.
  async refreshApps(now) {
    if (this.reading || (!now && performance.now() - this.appsT < 60000)) return; this.reading = true; const r = await this.link.request({ op: 'apps' }, 20000).catch(() => null); this.reading = false; const l = (r && r.ok && r.apps) || []; this.appsT = performance.now();
    if (l.length && (l.length !== this.apps.length || l.some((a, i) => a.n !== this.apps[i].n || a.a !== this.apps[i].a))) { this.apps = l; if (this.onApps) this.onApps(l); }
  }
  async refreshWindows() { this.windows = (await this.link.request({ op: 'windows' }).catch(() => ({ wins: [] }))).wins || []; return this.windows; }
  async watch(on) { if (this.watching === on) return; this.watching = on; if (on) this.ripe.clear();  /* browsers switch the list off again when nobody has asked for a while */ await this.link.request({ op: 'watch', on }).catch(() => {}); }

  // The current screen: a small picture plus the list of things on it. Reuses the last one when nothing has changed since.
  // The picture and the name of the window are there at once. The list of a heavy page can take most of a second: whoever asks for the screen waits for it a little, not for all of it, and it is added as soon as it comes.
  look(force) {
    if (this.pending && !force) { const p = this.pending; return this.arrived(5000).then(() => this.look(this.pending === p)); } if (this.busyLook && !force) return this.busyLook.then((v) => this.listed(v));  /* first of all: until the new picture is there, the last one is out of date */ if (!force && this.view && !this.dirty && !this.old && !this.rolled) return this.listed(this.view); this.dirty = this.old = false; const t = performance.now();
    const p = (async () => {
      const ui = this.scan(), behind = !!this.nextScan, shot = await this.link.request({ op: 'shot', w: this.size[0], h: this.size[1], q: 0.7 }); if (!shot.ok) throw new Error(shot.err || 'no picture'); const known = shot.title !== undefined, was = this.view || {}; if (known && (await this.follow(shot))) return this.look(true);
      const v = { img: shot.img, w: shot.w, h: shot.h, k: shot.sw / shot.w, ox: shot.ox + shot.sx, oy: shot.oy + shot.sy, t: performance.now(), ms: Math.round(performance.now() - t), els: [], title: known ? shot.title : was.title, exe: known ? shot.exe : was.exe, hwnd: known ? shot.hwnd : was.hwnd, cls: known ? shot.cls : was.cls, admin: known ? shot.admin : was.admin, tops: shot.tops, behind }; v.list = listThings([], () => null);
      if (known && this.elsOf !== undefined && this.elsOf !== shot.hwnd) this.els = [];  /* what was in the last window is not in this one */
      v.wait = ui.then(async (u) => {
        v.wait = null; if (!u || !u.ok || (known && u.hwnd !== undefined && u.hwnd !== v.hwnd)) { if (this.view === v) this.dirty = true; return; } if (!known) { Object.assign(v, { title: u.title, exe: u.exe, hwnd: u.hwnd, cls: u.cls, admin: u.admin }); if (await this.follow(u)) { v.moved = true; return; } }
        this.take(v, u); v.page = new Promise((k) => { v.ready = k; }); this.ripen(v, u).catch(() => {}).finally(v.ready);
      }); this.view = v; return v;
    })().finally(() => { if (this.busyLook === p) this.busyLook = null; }); this.busyLook = p; return p.then((v) => this.listed(v));
  }
  // Every thing knows the list it came in and the window it is in.
  listedIn(u) { for (const e of u.els) { this.genOf.set(e, u.gen); this.homeOf.set(e, u.hwnd); } }
  known(u) { this.listedIn(u); this.els = u.els; this.elsOf = u.hwnd; this.elsTops = u.tops; this.web = u.lazy; }
  take(v, u) { this.listedIn(u); v.els = u.els; v.gen = u.gen; if (v.tops === undefined) v.tops = u.tops; v.lazy = !!u.lazy; v.list = listThings(v.els, (x, y) => this.toPicture(v, x, y)); if (this.view === v || !this.view) this.known(u); }
  // How long a list of this window takes: the better one of the last two. The very first one in a program often takes several times as long as all that follow.
  took(u) { if (!(u.ms >= 0)) return; const l = this.times.get(u.hwnd) || []; this.times.delete(u.hwnd); this.times.set(u.hwnd, [u.ms, ...l].slice(0, 2)); if (this.times.size > 60) this.times.delete(this.times.keys().next().value); }
  usual(h) { const l = this.times.get(h); return l && Math.min(...l); }
  // Waits for the list for a little longer than it usually takes (and longer still when it has to wait for another one that is being made). One that takes far too long is not waited for: the picture says enough to go on with.
  // The first time in a browser window, the page is worth waiting for a little longer: without it there is only the frame of the window.
  async listed(v) {
    if (v.wait) { const s = this.usual(v.hwnd), ms = s === undefined ? 700 : s > 600 ? 60 : Math.min(800, Math.max(450, s * (v.behind ? 2.2 : 1.3))); await Promise.race([v.wait, sleep(ms)]); if (v.wait) this.log(`no list after ${Math.round(ms)} ms (${s === undefined ? 'the first one' : 'usually ' + Math.round(s)}${v.behind ? ', behind another one' : ''}): only the picture`); }
    if (v.lazy && v.page && !this.ripe.has(v.hwnd) && !(this.usual(v.hwnd) > 600)) await Promise.race([v.page, sleep(900)]); while (v.next) v = v.next; return v.moved ? this.look(true) : v;
  }
  // Browsers, and apps that are made of web pages, only build the list of what is on a page once somebody has asked for it, and say nothing when it is ready or different: on the screen nothing moves.
  // So such a window is asked again and again until the page is in the list and stays the same, and once more after every change. Each new list goes into a new view with the same picture: the AI may still be answering with the numbers of an earlier one.
  async ripen(v, u) {
    const h = u.hwnd, page = (l) => { const d = l.find((e) => e.r === 'document'); return !!d && l.some((e) => e.r !== 'document' && e.x + e.w / 2 > d.x && e.x + e.w / 2 < d.x + d.w && e.y + e.h / 2 > d.y && e.y + e.h / 2 < d.y + d.h); }, old = this.ripe.has(h) || (u.lazy && page(u.els)), sign = (l) => l.map((e) => `${e.r}|${e.n}|${e.v || ''}|${e.x},${e.y}`).join('\n'); let s = sign(u.els), same = 0; if (old) this.ripe.add(h);
    for (const gap of old ? (u.lazy ? [350, 400, 600] : []) : u.lazy ? [60, 80, 120, 180, 250, 350, 500, 700, 900] : [250, 700]) {
      await sleep(gap); if (!this.alive || this.view !== v || this.dirty || this.busyLook) return; const n = await this.scan(); if (!n || !n.ok || n.hwnd !== h || this.view !== v) return; const z = sign(n.els);
      if (z === s) { if (old || (page(n.els) && ++same > 1)) break; continue; } s = z; same = 0; const w = { ...v, next: null }; this.view = v.next = w; this.take(w, n); if (page(n.els)) { this.ripe.add(h); w.ready(); } v = w;
    }
    this.ripe.add(h);
  }
  // Is the list of what is on the screen still on its way? If so, waits for it, but not longer than `ms`.
  // `stale`: something has changed since, or a new picture is on its way, so the list may be that of another window.
  stale() { return this.dirty || !!this.busyLook; }
  coming() { const v = this.view; return !v || !!v.wait || !!this.rolled || !this.els.length || !!(v.lazy && v.page && !this.ripe.has(v.hwnd)); }
  async list(ms = 1500) { const end = performance.now() + ms; if (this.rolled) { await Promise.race([this.scan(), sleep(ms + 1500)]); if (!this.rolled && this.els.length) return; } await this.look(); while (this.alive && this.coming() && performance.now() < end) { const v = this.view; await Promise.race([(v && (v.wait || v.page)) || sleep(40), sleep(Math.max(5, end - performance.now()))]); await sleep(15); if (!this.els.length && !(v && v.wait)) { this.dirty = true; await this.look(); } } }
  // One scan at a time, and at most one waiting: a heavy page would otherwise fall further and further behind. One that is still waiting for a page to arrive has not begun to read, so it is as good as a new one.
  scan() {
    if (this.scanning) return !this.begun ? this.scanning : this.nextScan || (this.nextScan = this.scanning.then(() => { this.nextScan = null; return this.scan(); }));
    const p = this.asked().catch(() => null).finally(() => { if (this.scanning === p) this.scanning = null; }); this.scanning = p; return p;
  }
  // The list, asked for again when it had to be made too early: they have scrolled once more, or things have moved while it was being made.
  // `stiff`: a window in whose list nothing ever moves (a map, a PDF) is not waited for a third time.
  async asked() {
    const get = () => { this.begun = true; return this.link.request({ op: 'ui', max: 220, texts: true }, 6000).then((r) => { if (r && r.ok && r.els) { this.listedIn(r); this.took(r); } return r; }, () => null); }; let u = null;
    for (let k = 0; k < 4; k++) {
      const s = this.rolled; if (!s) return u || get(); this.begun = false; await s.go; await this.landed(s); const was = s.last; u = await get(); if (this.rolled !== s) continue;
      if (u && u.ok && u.hwnd === s.hwnd && performance.now() - s.t < 2500 && s.marks.length && (await this.places(s)) !== was) continue;
      if (s.marks.length && s.start) this.stiff = s.told ? null : { hwnd: s.hwnd, n: (this.stiff && this.stiff.hwnd === s.hwnd ? this.stiff.n : 0) + 1 }; this.rolled = null; if (u && u.ok && u.els.length) this.known(u); break;
    }
    return u;
  }
  // Waits after a scroll until the system knows where everything has ended up. Browsers, and apps that are made of web pages, say so at the first movement of a page, and after that only once every half second:
  // measured, the final places come 510 to 540 ms after the page began to move, however soon it stood still. Until then a click by the list would go to the wrong place. Other programs tell every movement at once.
  // A list of a heavy page can take half a second, a single place 1 ms. So four things near the pointer are asked for theirs again and again, and there is one list, made when the last message has come.
  async landed(s) {
    const stiff = this.stiff && this.stiff.hwnd === s.hwnd && this.stiff.n > 1;
    for (;;) {
      const p = await this.places(s), t = performance.now(), fresh = p !== s.last; if (fresh) { s.last = p; s.told = t; }
      const all = this.beats.filter((b) => b.t > s.t0), big = Math.max(12, ...all.map((b) => b.n / 4)), moves = all.filter((b) => b.n >= big), moved = moves.length ? moves[moves.length - 1].t : 0;  /* a button that lights up under the pointer is not the page */
      if (!s.start && (moved || s.told)) s.start = Math.min(moved ? moves[0].t : Infinity, s.told || Infinity);
      if (!s.start) { if (t - s.t > 350) return; }  /* a slow computer needs that long to begin; then there was nothing left to scroll */
      else if (stiff || (!s.web && s.told)) { let gap = 0; for (let i = 1; i < moves.length; i++) gap = Math.max(gap, moves[i].t - moves[i - 1].t); if (t - Math.max(moved, s.told) > Math.max(100, Math.min(300, gap * 2.5))) return; }  /* a slow computer stops for a moment again and again while it glides */
      else if (fresh && t - s.start > 350 && moved < t - 160) return;  /* half a second later, and everything stood still before it: that was the last message */
      else if (t - Math.max(s.told, s.start) > 590 && t - moved > 160) return;  /* no other message has come: the first one was the last */
      if (t - s.t > 2500) return; await sleep(10);
    }
  }
  places(s) { return Promise.all(s.marks.map((e) => this.link.request({ op: 'where', i: e.i, gen: this.genOf.get(e) }, 600).catch(() => null))).then((l) => l.map((w) => (w && w.ok ? `${w.x},${w.y}` : '-')).join(' ')); }
  // A few things of the page that will move with it: the ones nearest to the place where the wheel is turned.
  marks(p) {
    const l = this.els.filter((e) => this.genOf.get(e) && !e.tb && !e.off && !/^document$|scroll|thumb|slider/.test(e.r)), docs = this.els.filter((e) => e.r === 'document').sort((a, b) => b.w * b.h - a.w * a.h), c = p || (docs[0] ? { x: docs[0].x + docs[0].w / 2, y: docs[0].y + docs[0].h / 2 } : { x: this.size[0] / 2, y: this.size[1] / 2 });
    const has = (d, x, y) => x >= d.x && y >= d.y && x <= d.x + d.w && y <= d.y + d.h, d = docs.filter((x) => has(x, c.x, c.y)).pop(), mid = (e) => [e.x + e.w / 2, e.y + e.h / 2], inside = d ? l.filter((e) => has(d, ...mid(e))) : l, far = (e) => { const [x, y] = mid(e); return Math.hypot(x - c.x, y - c.y); };
    return (inside.length ? inside : l).map((e) => [far(e), e]).sort((a, b) => a[0] - b[0]).slice(0, 4).map((x) => x[1]);
  }
  // They went on working on another screen: go there too. A window that is on no screen at all changes nothing.
  async follow(u) {
    const q = this.screen; if (!q || !this.elsewhere || !(u.ww > 60)) return false; const cx = u.wx + u.ww / 2, cy = u.wy + u.wh / 2; if (cx >= q.x && cy >= q.y && cx <= q.x + q.w && cy <= q.y + q.h) return false;
    const before = this.screenN; await this.elsewhere(cx, cy); return this.screenN !== before;
  }
  toPicture(v, x, y) { const px = Math.round((x - v.ox) / v.k), py = Math.round((y - v.oy) / v.k); return px >= 0 && py >= 0 && px < v.w && py < v.h ? { x: px, y: py } : null; }
  toScreen(v, p) { return { x: Math.round(v.ox + p.x * v.k), y: Math.round(v.oy + p.y * v.k) }; }
  thing(v, at) { if (!at) return null; if (at.name) { for (const n of new Set([at.name, at.name.replace(/\s*(?:\(.*\)|#.*|\/\/.*|[–—-]\s.*)$/, '')])) { const f = n && findOnScreen(n, v.els); if (f && f.sure) return f.el; } return null; } if (at.el) return v.els.find((e) => e.i === at.el) || null; const p = this.toScreen(v, at); let b = null; for (const e of v.els) if (p.x >= e.x && p.y >= e.y && p.x <= e.x + e.w && p.y <= e.y + e.h && (!b || e.w * e.h < b.w * b.h) && e.r !== 'document') b = e; return b; }
  // What an action by place is about to touch. Where the list shows nothing, or has not come yet, Windows is asked about that one point: a click on "Delete" has to be noticed either way.
  // Something that is not there yet, but should be once the last action has had its effect ("click Compose", then "fill Subject"): looks for it by name for a moment.
  // Gives a view with the new list, or null. The picture stays the old one, so places in it are not used after this.
  async expect(name, v, ms = 1600) { const t = performance.now(); do { const n = await this.scan(); if (n && n.ok) { const w = { ...v, els: n.els, gen: n.gen, tops: n.tops, hwnd: n.hwnd, title: n.title ?? v.title, exe: n.exe ?? v.exe, cls: n.cls ?? v.cls, admin: n.admin ?? v.admin, t: performance.now(), next: null }; if (this.thing(w, { name })) return w; } await sleep(40); } while (this.alive && performance.now() - t < ms); return null; }
  // Where a thing out of the list is, for a command that needs no AI. After scrolling, the page has to arrive first; then the system is asked right before the click, until the thing stands still.
  async placeOf(e) {
    const gen = this.genOf.get(e), mid = (o) => ({ x: o.x + o.w / 2 | 0, y: o.y + o.h / 2 | 0, box: [o.x, o.y, o.w, o.h] }), ask = async () => { const w = gen && (await this.link.request({ op: 'where', i: e.i, gen }, 600).catch(() => null)); return w && w.ok ? w : null; }; let now = null;
    if (this.rolled) { const u = await this.scan(); if (u && u.ok && u.els.length && u.hwnd === this.elsOf) now = u.els; } if (!gen || performance.now() - this.scrollT > 1800) return mid(e);
    let w = await ask(); for (let k = 0; k < 12 && w; k++) { await sleep(16); const n = await ask(); if (!n) break; const rest = Math.abs(n.x - w.x) + Math.abs(n.y - w.y) < 2; w = n; if (rest) break; }
    if (w && this.seen(w, e)) return mid(w); const l = (now || (await this.scan().then((u) => u && u.ok && u.els, () => null)) || []).filter((x) => x.n === e.n && x.r === e.r); if (l.length) return mid(l[0]); if (!w) return mid(e); throw Object.assign(new Error(`“${cut(e.n)}” is no longer there`), { known: true });
  }
  // Can this place still be seen? What has been scrolled out of a page would otherwise be clicked on the bars around the page.
  seen(w, e) { const within = (a, b) => { const x = a.x + a.w / 2, y = a.y + a.h / 2; return x >= b.x && y >= b.y && x <= b.x + b.w && y <= b.y + b.h; }, d = this.els.filter((x) => x.r === 'document' && x !== e && within(e, x)).sort((a, b) => a.w * a.h - b.w * b.h)[0]; return !d || within(w, d); }
  // For a place in the picture it is always asked, because the list may be older than what is there now. `also`: what the list says, if that is something else.
  async whatIs(v, at) { const e = this.thing(v, at); if (!at || at.el || at.name || at.box) return e; const p = this.toScreen(v, at), r = await this.link.request({ op: 'at', x: p.x, y: p.y }, 900).catch(() => null), b = r && r.ok && r.r ? { i: 0, r: r.r, n: r.n || '', e: r.e || '', x: r.x, y: r.y, w: r.w, h: r.h } : null; return !b ? e : !e ? b : b.n === e.n && b.r === e.r ? e : { ...b, also: e }; }
  // What is in front at this very moment, and what has the keyboard there: { exe, title, cls, hwnd, lit: { r, n, e, text }, main }. null: it did not say in time.
  async focus() { const r = await this.link.request({ op: 'focus' }, 1500).catch(() => null); if (!r || !r.ok) return null; if (r.kexe && (START.test(r.kexe) || runs(r.kexe, '', r.kcls))) Object.assign(r, { exe: r.kexe, title: r.kexe, cls: r.kcls }); return r; }
  // Where to act, on the real screen. Things may have moved since the list was made, so ask again when that is likely.
  async spot(v, at) { if (this.rolled && !Number.isFinite(at.x)) await this.scan(); if (at.name) { const e = this.thing(v, at); if (!e) return null; at = { el: e.i }; } if (at.el) { const e = v.els.find((x) => x.i === at.el); if (!e) return null; if (performance.now() - v.t > 200 || this.changeT > v.t) { const w = await this.link.request({ op: 'where', i: e.i, gen: v.gen }, 600).catch(() => null); if (w && w.ok && (performance.now() - this.scrollT > 4000 || this.seen(w, e))) return { ...whole(w), e }; if (w && e.n) { const n = await this.again(e, v); if (n === false) throw Object.assign(new Error(`“${cut(e.n)}” is no longer there`), { known: true }); if (n) return { ...whole(n), e: n }; } } return { ...whole(e), e }; } return { ...this.toScreen(v, at), e: this.thing(v, at) }; }
  // Windows no longer knows this thing. Often the page has only been drawn again and it is still there; then it is found once more by its name. If it is really gone, nothing is pressed in its old place.
  // When another window has come up since, the thing is in the one behind it, so that one is brought back first. null: nobody can say, so the old place has to do.
  async again(e, v) {
    const same = (u) => u.els.filter((x) => x.n === e.n && x.r === e.r); let u = await this.scan(); if (!u || !u.ok) return null;
    if (v && v.hwnd && u.hwnd && u.hwnd !== v.hwnd) {
      const other = u.title, b = await this.link.request({ op: 'win', what: 'focus', hwnd: v.hwnd }, 8000).catch(() => null); if (b && !b.ok && /no such window/.test(b.err || '')) return false; if (!b || !b.ok) throw this.inFront(other);
      const end = performance.now() + 1500; do { u = await this.scan(); } while (this.alive && (!u || !u.ok || u.hwnd !== v.hwnd || !same(u).length) && performance.now() < end && (await sleep(40), true)); if (!u || !u.ok) return null; if (u.hwnd !== v.hwnd) throw this.inFront(u.title);
    }
    if (!u.els.length) return null; const l = same(u); if (!l.length) return u.els.some((x) => x.r === 'document' || x.n) ? false : null; const far = (x) => Math.hypot(x.x - e.x, x.y - e.y); return l.reduce((a, b) => (far(b) < far(a) ? b : a));
  }
  inFront(title) { return Object.assign(new Error(`${title ? `“${cut(title)}”` : 'another window'} came up in front of that, so nothing was clicked`), { known: true }); }
  // A click. Another window may have come up in that place since they looked: the helper brings the right one back to the front, or says what is in the way.
  // `box`: all of the thing `e`, unless it is on the taskbar itself. If its middle lies behind the taskbar or the Dock, the helper clicks another spot of it that can be seen.
  async press(m, box, e, hwnd, once) {
    const all = box && e && !e.tb ? { box: box.map(Math.round) } : {};
    try { return await this.req({ op: 'click', ...m, ...all }); } catch (x) {
      const h = /^hidden: ?(.*)$/.exec(x.message), c = /^covered: ?(.*)$/.exec(x.message); if (!h && !c) throw x; this.dirty = true; if (c) throw Object.assign(this.inFront(c[1]), { about: e });
      const n = once || !e.n ? null : await this.uncover(e, hwnd); if (n) this.onCursor({ x: n.x, y: n.y, ms: 110, click: true }); if (n) return this.press({ ...m, x: n.x, y: n.y, ...(n.tops ? { tops: n.tops } : {}) }, n.box, e, hwnd, true);
      throw Object.assign(new Error(`${e.n ? `“${cut(e.n)}”` : 'that'} is ${h[1] ? `hidden behind ${/^the /.test(h[1]) ? h[1] : `“${cut(h[1])}”`}` : 'outside the screen'}, so nothing was clicked`), { known: true, about: e });
    }
  }
  // Nothing of it can be seen: its window reaches behind the taskbar or out of the screen. A person would pull the window up, and so does this. Then the thing is looked for again, until it stands still.
  async uncover(e, hwnd) {
    const r = await this.link.request({ op: 'win', what: 'fit', ...(hwnd ? { hwnd } : {}) }, 8000).catch(() => null); if (!r || !r.ok) return null; let was = '', t = performance.now(), no = 0; const end = t + 4500;
    while (this.alive && performance.now() < end) {
      await sleep(50); const t0 = performance.now(), u = await this.scan(), l = u && u.ok && (!hwnd || u.hwnd === hwnd) ? u.els.filter((x) => x.n === e.n && x.r === e.r && !x.tb) : [], s = l.map((x) => `${x.x},${x.y},${x.w},${x.h}`).join(' '); if (s !== was) { was = s; t = performance.now(); continue; } if (!l.length || t0 - t < (u.lazy ? 620 : 120)) continue;
      const far = (x) => Math.hypot(x.x - e.x, x.y - e.y), p = whole(l.reduce((a, b) => (far(b) < far(a) ? b : a))); if (u.lazy && ++no < 9 && !(await this.isAt(p, e))) continue; return { ...p, tops: u.tops };
    }
    return null;
  }
  // Is it really at this place? The list of a web page can be behind, but the page itself can be asked about one point. Its first answer may still come from the list, so it is asked twice.
  async isAt(p, e) { let r = null; for (let k = 0; k < 2; k++) { if (k) await sleep(90); r = await this.link.request({ op: 'at', x: p.x, y: p.y }, 900).catch(() => null); } const a = norm((r && r.ok && r.n) || ''), b = norm(e.n); return !a || a.includes(b) || b.includes(a); }
  // --- what words are about: where that is, so that they can be shown beside it. Nothing is done for this: no window is brought to the front and nothing is scrolled.
  // `at`: a place as the AI gives it, or `e`: a thing. null: it cannot be seen. `tie`: what now() needs to find it again when it moves.
  async beside(v, at, e = null) {
    if (at && !at.box && v.wait) await Promise.race([v.wait, sleep(160)]);  /* the answer came before the list: with it, a place in the picture is a thing */
    if (at && at.box) return { x: v.ox + at.box[0] * v.k, y: v.oy + at.box[1] * v.k, w: at.box[2] * v.k, h: at.box[3] * v.k }; if (!e && at) e = this.thing(v, at) || (at.name && v.els !== this.els ? this.thing({ ...v, els: this.els }, at) : null);
    const p = at && Number.isFinite(at.x) ? this.toScreen(v, at) : null; if (!e && p) e = v.els.filter((d) => d.r === 'document' && p.x >= d.x && p.y >= d.y && p.x <= d.x + d.w && p.y <= d.y + d.h).sort((a, b) => a.w * a.h - b.w * b.h)[0]; /* in the middle of a page: it goes along with that */ if (!e) return p && { x: p.x, y: p.y, w: 0, h: 0 }; if (!e.i) return e.w > 0 && e.h > 0 ? { x: e.x, y: e.y, w: e.w, h: e.h } : null;  /* only known from asking about one point: nobody can say later where it is */
    const tie = { e, hold: ++this.holds, gen: this.genOf.get(e) || v.gen, hwnd: e.tb ? 0 : this.homeOf.get(e) || v.hwnd, off: p && [p.x - e.x, p.y - e.y] }, b = await Promise.race([this.now(tie), sleep(160)]); return b === null ? null : { ...(b || { x: e.x, y: e.y, w: e.w, h: e.h, ...(p ? { px: p.x, py: p.y } : {}) }), tie };  /* a program that does not answer in time does not hold the words up: until it does, the place in the list has to do */
  }
  // Where it is now. null: it is gone, scrolled away, or another window lies over it. undefined: no answer in time, so nobody can say.
  async now(o, twice) {
    const w = o.gen ? await this.link.request({ op: 'where', i: o.e.i, gen: o.gen, hold: o.hold, ...(o.hwnd ? { win: o.hwnd } : {}) }, 600).catch(() => undefined) : null; if (w === undefined) return w; o.ms = w && w.ms;  /* how long the program took, without the time in the line */
    if (!w || !w.ok) { /* drawn again by the page: the one of the same name in the newest list */ if (twice || (o.hwnd && this.elsOf !== o.hwnd)) return null; const far = (x) => Math.hypot(x.x - o.e.x, x.y - o.e.y), s = this.els.filter((x) => x !== o.e && x.n === o.e.n && x.r === o.e.r && this.genOf.get(x) && (o.e.n || far(x) < 6)); if (!s.length) return null; o.e = s.reduce((a, x) => (far(x) < far(a) ? x : a)); o.gen = this.genOf.get(o.e); o.hold = ++this.holds; return this.now(o, true); }
    return w.over || !this.seen(w, o.e) ? null : { x: w.x, y: w.y, w: w.w, h: w.h, ...(o.off ? { px: w.x + o.off[0], py: w.y + o.off[1] } : {}) };
  }
  // The box that has the keyboard at this moment.
  async lit() { const u = await Promise.race([this.scan(), sleep(800)]); return ((u && u.ok && u.els) || this.els).find((x) => x.f) || null; }
  // What lies around it, so that the words do not cover more than they have to.
  around(b, els) { return els.filter((x) => x.r !== 'document' && x.w > 0 && x.h > 0 && !(x.x <= b.x + 2 && x.y <= b.y + 2 && x.x + x.w >= b.x + b.w - 2 && x.y + x.h >= b.y + b.h - 2)).map((x) => [x.x, x.y, x.w, x.h]); }
  missing(at) { return Object.assign(new Error(at.name ? `nothing on the screen is clearly called "${at.name}"; use its number from the list, or x,y` : 'there is no thing number ' + at.el), { known: true }); }
  // In a chat, Enter sends: a new line inside a message has to be Shift+Enter, and sending is a separate step that is checked.
  // A program that has just been opened may not take any text yet: `ready` waits for that. `unseen`: it was opened by the same request, so nobody has seen what is in it. Notepad brings back old notes, and new text gets a page of its own then.
  async write(text, cps, { unseen, ...how } = {}) {
    const soon = !!this.openedT && performance.now() - this.openedT < 9000, v = (soon && this.windows.find((w) => w.front)) || this.view; let first = soon ? { ready: 1800, ...(unseen && this.launched && KEEPS.test(this.launched.id) ? { fresh: true } : {}) } : {}; this.openedT = 0;
    const put = (t) => { const o = first; first = {}; return this.req({ op: 'type', text: t, cps, ...how, ...o }, 60000); }; if (!text.includes('\n') || !v || !chat(v.exe, v.title)) return put(text);
    let r = { ok: true }; const p = text.split('\n'); for (let i = 0; i < p.length; i++) { if (i) await this.req({ op: 'keys', combo: MAC && /^messages$/i.test(v.exe || '') ? 'alt+enter' : 'shift+enter', repeat: 1, ...(how.win ? { win: how.win } : {}) }); if (p[i]) r = await put(p[i]); } return r;
  }
  // Reads back what was typed, and types it once more, slowly, if it came out wrong. In most programs letters always arrive; `fast: false` says that this one is not known to be like that. `whole`: there is nothing else in the box.
  async proof(text, r, whole) {
    const want = whole ? text : text.split('\n').pop(); if (want.trim().length < 2 || text.length > 1500 || !(whole || (r && r.fast === false))) return r;
    const wrong = (got) => Object.assign(new Error(`the text there should be "${cut(want)}", but it is "${cut(got)}"`), { known: true });
    const read = async () => { let got = null; for (let i = 0; i < 8; i++) { const x = await this.link.request({ op: 'typed', n: want.length + 4 }, 900).catch(() => null); if (!x || !x.ok || x.text === undefined) return true; got = x.text; if (same(got, want)) return true; await sleep(25); } return got || (whole ? '' : true); };  /* true: right, or it cannot be read */
    let got = await read(); if (got === true) return r; this.log('what was typed came out wrong: once more, slowly');
    const win = r && r.win ? { win: r.win } : {}; if (whole) await this.req({ op: 'keys', combo: key('ctrl+a'), repeat: 1, ...win }); else { let n = [...text].length; if (want !== text || [...got].length < n) throw wrong(got); for (; n > 0; n -= 100) await this.req({ op: 'keys', combo: 'backspace', repeat: Math.min(100, n), ...win }); }
    await this.write(text, 0, { how: 'packet', gap: 24, rounds: 3, ...win }); got = await read(); if (got && got !== true) throw wrong(got); return r;
  }
  lead() { return { deliberate: 420, balanced: 150, fast: 0 }[this.speed] ?? 0; }

  async req(m, ms) { const r = await this.link.request(m, ms); if (!r.ok) { const e = new Error(r.err || 'failed'); e.known = true; throw e; } return r; }
  async arrive(p, click) { const lead = this.lead(); this.onCursor({ x: p.x, y: p.y, ms: Math.max(lead, 110), click }); if (lead) await sleep(lead); }

  // After opening something, whatever comes next (typing, keys, clicks by place) waits until it is really there.
  // `app`: the installed app that is being opened. A slow one gets time to come: what is meant for it must never go into the window that is still in front.
  opening(app) { const f = this.windows.find((w) => w.front), a = app && this.apps.find((x) => x.a === app); return (this.pending = { hwnd: f && f.hwnd, title: f && f.title, t: performance.now(), app: a && { key: base(a.n), name: a.n }, had: new Set(this.windows.map((w) => w.hwnd)) }); }
  // Has it come? A window that looks like the one that was asked for counts at once. Any other one gets a moment to turn out to be something else that came to the front, longer if it was open before.
  // Often it is in front already, with the same name as before: the same site once more, or another page of the settings. Then it is enough that the screen has changed.
  async there(p, limit) {
    let odd = 0; for (;;) {
      if (this.pending !== p) return false; const f = (await this.refreshWindows()).find((w) => w.front), t = performance.now(), age = t - p.t, other = !!f && (f.hwnd !== p.hwnd || f.title !== p.title), its = !!f && (p.app ? isIn(f, p.app) : shows(f, p.target));
      if (its ? other || age > (this.changeT > p.t ? 500 : 1200) : other && !p.app) return true; if (!other) odd = 0; else if (t - (odd = odd || t) > (p.had.has(f.hwnd) ? 2500 : 400)) return true;
      if (age > limit || !this.alive) return false; await sleep(30);
    }
  }
  // Everybody who needs the new window waits for the same thing here: whoever looks at the screen, and whoever types. `limit`: how long after the opening to give up waiting.
  arrived(limit) {
    const p = this.pending; if (!p) return Promise.resolve(true);
    if (!p.come) p.come = this.there(p, p.app ? 15000 : 4000).then(async (seen) => { if (this.pending !== p) return seen; this.openedT = performance.now(); await this.settle({ quiet: 90, after: seen ? 120 : 200, max: 1500, cells: 2 }); this.dirty = true; if (this.pending === p) this.pending = null; return seen; });
    return limit ? Promise.race([p.come, sleep(Math.max(0, limit - (performance.now() - p.t))).then(() => null)]) : p.come;
  }
  // The same for something that is meant for the new window. It must not go anywhere else: not if nothing opened, and not if they stopped it meanwhile.
  async reach(must) { const p = this.pending, n = this.jobN; if (!this.halt) { let k; this.halt = { p: new Promise((r) => { k = r; }) }; this.halt.k = k; } const ok = await Promise.race([this.arrived(), this.halt.p]); if (this.jobN !== n || !this.alive) throw Object.assign(new Error('cancelled'), { quiet: true }); if (this.pending && this.pending !== p) return this.reach(must); if (!ok && must && (p.app || p.failed)) throw Object.assign(new Error((p.app ? p.app.name : 'that') + ' did not open'), { known: true }); }
  // Opens something. If that fails, what was meant for it is not done either.
  async start(m) { const p = this.pending; if (p) p.target = m.target; if (m.op === 'open' && /^[a-z][a-z0-9+.-]+:/i.test(m.target)) { const l = link(m.target); if (!l) { this.lost(p); throw Object.assign(new Error('that address is not right, so it is not opened'), { known: true }); } m = { ...m, target: l }; } try { const r = await this.req(m); this.arrived(); return r; } catch (e) { this.lost(p); throw e; } }
  lost(p) { if (!p || this.pending !== p) return; p.failed = true; p.come = Promise.resolve(false); setTimeout(() => { if (this.pending === p) this.pending = null; }, 4000); }
  // A place by its name, as the AI gives it: an app, a site, a folder or an address.
  async place(what) {
    const no = (m) => { this.lost(this.pending); throw Object.assign(new Error(m), { known: true }); }, to = (id) => { this.launched = { id, t: performance.now() }; return this.start({ op: 'open', target: id }); };
    if ((MAC ? /^(?:https?|mailto|x-apple\.systempreferences|spotify):/i : /^(?:https?|mailto|ms-settings|spotify):/i).test(what)) return to(what); const own = folder(what, { apps: this.apps }); if (own && this.folders && this.folders[own]) return to(this.folders[own]); const r = resolvePlace(what, { apps: this.apps, country: this.country }, 'app');
    if (r && r.q >= 0.72) { if (r.kind !== 'app') return to(r.url); this.opening(r.id); this.launched = { id: r.id, t: performance.now() }; return this.start({ op: 'launch', app: r.id }); }
    if (/^[\\/]{2}|^(?:smb|afp|nfs|ftp):/i.test(what)) no('addresses of other computers on the network are not opened directly'); if ((MAC ? /^(?:\/|~(?:\/|$))/ : /^[a-z]:[\\/]|^%/i).test(what)) return to(what); if (/^\S+\.\S{2,}$/.test(what)) return to('https://' + what); return no(`could not find an app called ${what}`);
  }
  // Windows silently ignores what a normal program presses in a window that runs as administrator. Say so instead of pretending it worked.
  async outOfReach() {
    if (!this.view || !this.view.admin || !this.link.hello || this.link.hello.admin) return; const u = await this.link.request({ op: 'front' }, 1500).catch(() => null); if (!u || !u.ok || !u.admin) return;  // they have moved on to another window since
    throw Object.assign(new Error('that window runs as administrator, and Windows lets no other program control it. That part you would have to do yourself'), { known: true });
  }
  // a: action from the AI or the instant layer. v: the view its numbers refer to.
  async do(a, v = this.view) {
    if (/^(?:click|hover|type|fill|keys|hold|scroll|drag|reflex)$/.test(a.op)) await this.outOfReach();
    if (this.pending && /^(?:type|keys|fill|scroll|drag|hold|reflex|find)$/.test(a.op)) await this.reach(a.op !== 'find'); if (/^(?:open|launch|place)$/.test(a.op)) { if (this.pending && performance.now() - this.pending.t < 900) await this.arrived(900); else { this.pending = null; await this.refreshWindows(); } this.opening(a.op === 'launch' ? a.app : undefined); }
    switch (a.op) {
      case 'click': case 'hover': { const p = a.el ? await this.placeOf(a.el) : await this.spot(v, a.at); if (!p) throw this.missing(a.at); await this.arrive(p, a.op === 'click'); if (a.op === 'hover') return this.req({ op: 'move', x: p.x, y: p.y, ms: 0 }); const tops = a.el ? this.elsTops : v && v.tops; return this.press({ x: p.x, y: p.y, button: a.button || 'left', count: a.count || 1, mods: a.mods || '', back: this.keepPointer && !a.stay, ...(tops ? { tops } : {}) }, p.box, a.el || p.e, a.el ? this.elsOf : v && v.hwnd); }
      case 'type': return this.proof(a.text, await this.write(a.text, { deliberate: 60, balanced: 180 }[this.speed] || 0, { unseen: a.unseen, ...(a.win ? { win: a.win } : {}) }));
      case 'fill': { const p = await this.spot(v, a.at); if (!p) throw this.missing(a.at); await this.arrive(p, true); const c = await this.press({ x: p.x, y: p.y, button: 'left', count: 1, mods: '', into: true, ...(v && v.tops ? { tops: v.tops } : {}) }, p.box, p.e, v && v.hwnd), win = c.win ? { win: c.win } : {}; if (c.in === false) throw Object.assign(new Error('the keyboard did not go into that box, so nothing was typed'), { known: true });  /* or the text of another box would be replaced */ if (c.in === undefined) await sleep(25); await this.req({ op: 'keys', combo: key('ctrl+a'), repeat: 1, ...win }); if (!a.text) return this.req({ op: 'keys', combo: 'backspace', repeat: 1, inText: true, ...win });  /* not Delete, and only in a text box: in a list of files that would be the end of all of them */ return this.proof(a.text, await this.write(a.text, 0, win), true); }
      case 'keys': return this.req({ op: 'keys', combo: a.combo, repeat: a.repeat || 1, ...(a.win ? { win: a.win } : {}) });
      case 'hold': return this.req({ op: 'hold', combo: a.combo, ms: a.ms, ...(a.win ? { win: a.win } : {}) });
      case 'scroll': { let p = a.at && v ? await this.spot(v, a.at) : null; if (!p && v && v.ow) p = v.ow; const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[a.dir]; if (p) this.onCursor({ x: p.x, y: p.y, ms: 110 }); const t0 = this.scrollT = performance.now(), s = this.rolled = { t0, t: t0, hwnd: this.elsOf, web: this.web !== false, marks: this.marks(p), last: '', told: 0, start: 0 }, was = this.places(s).then((l) => { s.last = l; }), go = this.req({ op: 'scroll', ...(p ? { x: p.x, y: p.y } : {}), dx: d[0] * a.n, dy: d[1] * a.n, gap: 5 }); s.go = Promise.all([was, go.then(() => {}, () => {}).then(() => { s.t = performance.now(); })]); return go; }
      case 'drag': { const pts = []; for (const q of a.path) { const p = await this.spot(v, q); if (!p) throw Object.assign(new Error('a point of that drag is missing'), { known: true }); pts.push([p.x, p.y]); } let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); const ms = Math.min(1500, Math.max(90, len * (this.speed === 'fast' ? 0.35 : 0.9))); await this.arrive({ x: pts[0][0], y: pts[0][1] }); const last = pts[pts.length - 1]; this.onCursor({ x: last[0], y: last[1], ms, path: pts }); return this.req({ op: 'drag', path: pts, ms, ...(v && v.tops ? { tops: v.tops } : {}) }, 9000); }
      case 'open': { const p = a.where, just = p && p.url && this.launched && this.launched.id === p.url && performance.now() - this.launched.t < 15000; if (just && this.windows.some((w) => w.front && BROWSER.test(w.exe) && isIn(w, p))) { await this.req({ op: 'keys', combo: key('ctrl+l'), repeat: 1 }); await sleep(40); await this.req({ op: 'type', text: a.url }); return this.req({ op: 'keys', combo: 'enter', repeat: 1 }); }  /* "open YouTube and search for lofi": in the tab that was just opened */ this.launched = { id: a.url, t: performance.now() }; return this.start({ op: 'open', target: a.url }); }
      case 'launch': this.launched = { id: a.app, t: performance.now() }; return this.start({ op: 'launch', app: a.app });
      case 'find': { if (a.where) return this.find(a); const s = seek(a.place, a.text, { apps: this.apps, windows: this.windows, country: this.country }); if (!s) throw Object.assign(new Error(`there is no app or site called ${a.place} here`), { known: true }); return this.do(s, v); }
      case 'place': return this.place(a.what);
      case 'win': { let hwnd = a.hwnd; if (a.title) { const t = norm(a.title), w = (await this.refreshWindows()).find((x) => norm(x.title).includes(t) || norm(x.exe).startsWith(t)); if (!w) throw Object.assign(new Error('no window called ' + a.title), { known: true }); hwnd = w.hwnd; } return this.req({ op: 'win', what: { min: 'minimize', max: 'maximize' }[a.what] || a.what, ...(hwnd ? { hwnd } : {}) }); }
      case 'volume': return this.req({ op: 'volume', ...(a.to !== undefined ? { to: a.to } : {}), ...(a.by !== undefined ? { by: a.by } : {}), ...(a.mute !== undefined ? { mute: a.mute } : {}) });
      case 'wait': await sleep(a.ms); return { ok: true };
      case 'reflex': { const m = a.rgb.match(/[0-9a-f]{2}/gi).map((h) => parseInt(h, 16)); const area = a.area && v ? [a.area[0] * v.k, a.area[1] * v.k, a.area[2] * v.k, a.area[3] * v.k].map(Math.round) : await this.frontArea(); return this.req({ op: 'reflex', rgb: m, tol: a.tol, act: a.act, ms: a.secs * 1000, min: Math.round(36 * (v ? v.k * v.k : 1)), ...(area ? { area } : {}), ...(v && v.tops ? { tops: v.tops } : {}) }); }
      default: throw Object.assign(new Error('unknown action ' + a.op), { known: true });
    }
  }
  // A rule for a colour is meant for the window they are looking at. Without this, a wallpaper of the same blue gets the clicks.
  async frontArea() { const f = await this.link.request({ op: 'front' }, 1500).catch(() => null), v = this.view; return f && f.ok && f.ww > 60 && f.wh > 60 && v ? [f.wx - v.ox, f.wy - v.oy, f.ww, f.wh] : undefined; }
  // --- looking for something inside an app: the app comes to the front, the keyboard goes into its own search box, and the words are written there.
  // A window of this place that is open. An installed app is preferred to a browser tab with the same name.
  openAt(p) { const l = this.windows.filter((w) => isIn(w, p) && (!p.id || !BROWSER.test(w.exe) || (p.front && w.front) || plain(w.title) === p.key)); return l.find((w) => w.front) || l.find((w) => !w.min) || l[0] || null; }
  async find(a) {
    let its = {};  /* the window that it is about: every key says so, and is refused when another one has the keyboard */ const p = a.where, n = (this.jobN = (this.jobN || 0) + 1), go = () => { if (this.jobN !== n) throw Object.assign(new Error('cancelled'), { quiet: true }); }, press = (combo) => this.req({ op: 'keys', combo, repeat: 1 }), put = (combo) => this.req({ op: 'keys', combo: key(combo), repeat: 1, ...its }), fail = (m) => { throw Object.assign(new Error(m), { known: true }); };
    if (p.kind === 'files' && a.text) { this.opening(); return this.req({ op: 'files', text: a.text }); } if (p.kind === 'page') { const f = await this.focus(); if (f && runs(f.exe, f.title, f.cls, f.lit)) fail('nothing can be looked for in there this way');  /* in a terminal the words would become a command */ await press(key('ctrl+f')); if (!a.text) return { ok: true }; await sleep(140); await this.req({ op: 'type', text: a.text }); return press('enter'); }
    if (p.kind === 'files') p.id = (resolvePlace('file explorer', { apps: this.apps }, 'app') || {}).id;
    await this.refreshWindows(); const w = this.openAt(p), just = this.launched && this.launched.id === (p.id || p.url) && performance.now() - this.launched.t < 15000, fresh = !w;
    if (w) { if (!w.front) await this.req({ op: 'win', what: 'focus', hwnd: w.hwnd }); } else if (!just) { if (!p.id && !p.url) fail('could not find ' + p.name); this.opening(p.id); this.launched = { id: p.id || p.url, t: performance.now() }; await this.start(p.id ? { op: 'launch', app: p.id } : { op: 'open', target: p.url }); }
    if (p.kind === 'files') return { ok: true };
    /* Until it is there, moving the mouse stops nothing: only what is pressed for them can be in their way. */
    const t0 = performance.now(), limit = fresh ? 20000 : 4000; let here = 0, box = null, tried = false; await this.busy(false);
    try {
      for (;;) {
        go(); const u = await this.scan(); go(); const t = performance.now(); if (u && u.ok && isIn(u, p)) { here = here || t; if (u.hwnd) its = { win: u.hwnd }; if (p.kind === 'browser') break; box = searchBox(u.els, p); if (box && (box.r !== 'button' || t - here > (fresh ? 2500 : 500))) { box = { ...box, gen: u.gen, tops: u.tops }; break; } box = null; if (t - here > (fresh ? 6000 : 1200)) break; } else if (here && t - here > 400 && u && u.ok) throw Object.assign(new Error('they went somewhere else'), { quiet: true });
        if (t - t0 > limit) fail(here ? `the search box in ${p.name} did not show up` : `${p.name} did not open`); await sleep(60);
      }
    } finally { if (this.jobN === n) await this.busy(true); }
    this.pending = null; this.dirty = true; if (p.kind === 'browser') { if (!a.text) return { ok: true }; await put('ctrl+t'); await sleep(160); await this.req({ op: 'type', text: a.text, ...its }); return put('enter'); }
    { const f = await this.focus(); if (f && runs(f.exe, f.title, f.cls, f.lit)) fail('nothing can be looked for in there this way'); }
    /* From here on nothing may go to another program. On a computer that is stuck, the one before can come up once more: then this one is brought back, once. */
    let on = null, backs = 0; const still = async (u) => { if (!u || !u.ok || u.hwnd === its.win || isIn(u, p)) return true; if (backs++) return false; await this.refreshWindows(); go(); const q = this.openAt(p); if (q) await this.req({ op: 'win', what: 'focus', hwnd: q.hwnd }); return false; }, sure = async () => { for (let k = 0; k < 12; k++) { go(); if (await still(await this.scan())) return; await sleep(50); } fail(`${p.name} did not stay in front`); };
    const inBox = async () => { for (let k = 0; k < 9; k++) { go(); const u = await this.scan(); if (!(await still(u))) { await sleep(40); continue; } const lit = u && u.ok ? u.els.filter((e) => e.f) : [], f = on = lit.find((e) => /^(?:field|dropdown)$/.test(e.r)) || lit[0] || null; if (f && (LOOKING.test(`${f.n || ''} ${f.v || ''}`) || (box && f.r === box.r && Math.abs(f.x - box.x) < 60 && Math.abs(f.y - box.y) < 40) || (tried && /^(?:field|dropdown)$/.test(f.r) && !WRITING.test(f.n || '')))) return true; await sleep(40); } return false; };
    let ok = false; if (box) { const q = await this.link.request({ op: 'where', i: box.i, gen: box.gen }, 600).catch(() => null), b = q && q.ok ? q : box, at = { x: Math.round(b.x + Math.min(b.w / 2, 120)), y: Math.round(b.y + b.h / 2) }; await this.arrive(at, true); await this.press({ x: at.x, y: at.y, button: 'left', count: 1, mods: '', back: this.keepPointer, ...(box.tops ? { tops: box.tops } : {}) }, [b.x, b.y, b.w, b.h], box, this.elsOf); if (box.r === 'button') tried = true; ok = await inBox(); }
    if (!ok) { tried = true; await sure(); await put(p.keys || 'ctrl+f'); ok = await inBox(); if (!ok && (!p.keys || box || (on && WRITING.test(on.n || '')))) fail(`the search box in ${p.name} did not show up`); }  /* some apps do not say what is in them: there the keys have to be trusted */
    if (a.text) { if (!ok) await sure(); await put('ctrl+a'); await this.proof(a.text, await this.req({ op: 'type', text: a.text, ...its }), true); if (p.enter) await put('enter'); } return { ok: true, empty: !a.text, about: on || box };
  }
  settle({ quiet = 90, max = 2500, after = 220, cells = 2 } = {}) { return this.link.request({ op: 'settle', quiet, max, after, cells }, max + 2000).catch(() => null); }
  zoom(v, b) { return this.link.request({ op: 'shot', w: 1100, h: 800, q: 0.8, crop: b.map((n) => Math.round(n * v.k)) }).then((r) => (r.ok ? r.img : null)); }
  cancel() { this.jobN = (this.jobN || 0) + 1; if (this.halt) { this.halt.k(); this.halt = null; } return this.link.request({ op: 'cancel' }).catch(() => {}); }
  busy(on) { return this.link.request({ op: 'busy', on }).catch(() => {}); }
  arm(on) { return this.link.request({ op: 'arm', on }).catch(() => {}); }
}
module.exports = { Hands, sleep, same };
