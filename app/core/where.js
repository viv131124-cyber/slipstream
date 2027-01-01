// What a name means: an app, a site, an open window, their files or the web. Used to open things, and to find out where something should be looked for.
const { norm, tight, sim, phon, alike } = require('./words'); const { SITES, APPS, LOOK, OWN, local } = require('./places'); const { MAC } = require('./os');

const plain = (s) => norm(s).replace(/\+/g, ' plus').replace(/\s+/g, ' ').trim();  // "Notepad++" is said "notepad plus plus"
const EXTRA = new Set('desktop app beta messenger launcher client for windows workplace player classic web browser gx new'.split(' ')), base = (n) => { const w = plain(n).split(' '); while (w.length > 1 && EXTRA.has(w[w.length - 1])) w.pop(); return w.join(' '); };
// How the names of some apps are heard: "What's app", "what's up", "insta".
const HEARD = [[/\b(?:what'?s|watts|wat'?s|whatz|what|was) ?(?:app|ap|up|upp|sapp|zap|at|apt|apps?)\b/g, 'whatsapp'], [/\bwhats?a(?:pp|p|b)s?\b/g, 'whatsapp'], [/\bwh?[ao][sz]+[ae]?[bp]+s?\b/g, 'whatsapp'], [/\b(?:once|wants|ones|words|warts|vats|verts|worts) app\b/g, 'whatsapp'], [/^(?:once|wants|ones|what'?s|warts|vats|walks?|wax) (?:out|up|app?|at|sub|sup|ab|have)$/g, 'whatsapp'], [/\binsta\b/g, 'instagram'], [/\btele gram\b/g, 'telegram'], [/\bspot(?:ty| if| i) ?fy\b/g, 'spotify'], [/\bdis ?(?:cord|chord|court)\b/g, 'discord'], [/\bg ?mail\b/g, 'gmail'], [/\bout look\b/g, 'outlook'], [/\byou ?tube\b/g, 'youtube']];
const heard = (s) => HEARD.reduce((t, [a, b]) => t.replace(a, b), s);
// The names of the apps, prepared once: they are compared with every reading of every word.
let list = [], listOf = null, listN = -1; const known = (apps = []) => { if (listOf !== apps || listN !== apps.length) { list = apps.map((a) => { const n = plain(a.n), b = base(a.n); return { a, n, raw: norm(a.n), b, t: tight(n), p: phon(b) }; }); listOf = apps; listN = apps.length; } return list; };
// Everything something can be called, to see whether a name could still go on. `of` is what it opens.
const MAKER = /^(?:adobe|microsoft|google|apple|mozilla|autodesk) /; let ways = [], waysOf = null, waysN = -1;
const names = (apps) => { if (waysOf !== apps || waysN !== apps.length) { const l = [], add = (n, of) => { const p = plain(n), s = p.replace(MAKER, ''); for (const x of new Set([p, s])) l.push({ p: x, t: tight(x), of }); }; for (const x of known(apps)) add(x.a.n, x.n); for (const n of Object.keys(SITES)) add(n, n); for (const [n, to] of Object.entries(APPS)) { const x = to.map((r) => known(apps).find((k) => k.raw === r)).find(Boolean); if (x) add(n, x.n); } ways = l; waysOf = apps; waysN = apps.length; } return ways; };
// Could the person still be on the way to a longer name? 'word': another word may follow after a breath ("notepad" ... "plus plus", "google" ... "docs").
// 'inside': the word itself may go on. "Note" is heard as "Notes" before the "pad" comes, "photo" as "Photos" before the "shop", "word" before the "pad".
function longer(said, best, apps) {
  const t = tight(said), self = plain(best), like = (b) => { let i = 0; while (i < t.length && t[i] === b[i]) i++; return i; }; let way = null;
  for (const x of names(apps)) { if (x.of === self || x.p === self || x.t.length <= t.length) continue; if (x.p.startsWith(said + ' ')) way = way || 'word'; else if (x.t.startsWith(t) || (t.length >= 4 && like(x.t) >= Math.max(4, t.length - 1))) return 'inside'; } return way;
}
function scoreName(said, name) { return score(plain(said), plain(name)); }
function score(s, n, min = 0) {
  if (!s || !n) return 0; if (s === n || tight(s) === tight(n)) return 1; const nw = n.split(' '), sw = s.split(' ');
  if (sw.every((w) => nw.includes(w))) return 0.96 - 0.03 * (nw.length - sw.length); const q = sim(s, n, min); const part = nw.length > 1 ? Math.max(...nw.map((w) => (w.length > 3 ? sim(s, w, min) : 0))) * 0.93 : 0; return Math.max(q, part);
}
// For opening something. Forgiving, because what is opened by mistake is easily closed again. `prefer`: 'site' when they asked for the website.
function resolvePlace(said, ctx, prefer) {
  let s = norm(said).replace(/^(?:the|my|a|an|up) /, '').replace(/ (?:app|application|program|website|site|page|dot com)$/, (m) => (m === ' dot com' ? m : '')); if (!s) return null; const h = heard(s); if (h === 'whatsapp') s = h; const c = [];
  const alias = APPS[s] || APPS[norm(said)]; const apps = ctx.apps || [];
  const ps = plain(s); for (const { a, n, raw } of known(apps)) { let q = score(ps, n, 0.6); if (alias) { const i = alias.indexOf(raw); if (i >= 0) q = Math.max(q, 0.995 - i * 0.004); } if (q >= 0.66) c.push({ kind: 'app', q, name: a.n, id: a.a }); }
  if (!c.some((x) => x.q >= 0.9)) { const p = named(said, ctx); if (p && (p.id || p.url) && !(p.guess && c.some((x) => x.q >= 0.8))) c.push({ kind: p.id ? 'app' : 'site', q: p.guess ? 0.9 : 0.93, name: p.name, id: p.id, url: p.url }); }  /* "open Vart's app". What only sounds alike comes after what is spelled alike: "message" is Messages, not Music */
  for (const [n, url] of Object.entries(SITES)) { const q = s === n || tight(s) === tight(n) ? 1 : s.length > 3 && n.length > 3 ? sim(s, n, 0.7) : 0; if (q >= 0.74) c.push({ kind: 'site', q: q + (prefer === 'site' ? 0.02 : -0.008), name: n, url: local(url, ctx.country) }); }
  const dom = s.replace(/ dot /g, '.').replace(/ /g, ''); if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|io|co|ai|ae|app|dev|edu|gov|uk|in|me|tv|gg|site|store|info|xyz)(\/.*)?$/.test(dom)) c.push({ kind: 'site', q: 1, name: dom, url: 'https://' + dom });
  c.sort((x, y) => y.q - x.q || (x.name.length - y.name.length)); if (!c.length) return null; const best = c[0];
  return { ...best, longer: /^(?:note?|nod)$/.test(ps) ? 'inside' : longer(ps, best.name, apps) };
}

// --- the place in "look for X in Y". Strict: in "flights to London in May", May is not an app.
const WEB = /^(?:web|the web|internet|the internet|net|online|google|google search|browser|the browser|web browser|bing|duckduckgo)$/, FILES = /^(?:files?|my files?|computer|pc|laptop|hard drive|file explorer|windows explorer|explorer|documents|downloads|folders?|my folders?|this pc|this computer|finder|(?:my |this )?mac(?:book)?)$/;
const NET = /^(?:safari|google chrome|microsoft edge|firefox|mozilla firefox|opera|brave|vivaldi|arc|duckduckgo|chromium|tor)$/;
const siteName = (s) => Object.keys(SITES).find((n) => n === s || tight(n) === tight(s)), sameSite = (n) => (LOOK[n] ? n : Object.keys(LOOK).find((k) => SITES[k] && SITES[k] === SITES[n]) || n);
// A name that is on no list may be a known one that was heard wrong. Only for names that are long enough to be sure, and never for the words of a normal sentence in between.
const SOUNDS = Object.keys(SITES).map((n) => [n, phon(n)]);
const GLUED = /^(?:my|in|on|the|an?|and|inn?|en|em) ?(?=[a-z'])/;
const ORDINARY = /^(?:photos?|notes?|chats?|sports?|facts?|maps?|news|music|clock|cats?|hats?|bots?|dates?|weather) app$/;
function soundsLike(s, ctx) { if (ORDINARY.test(s)) return null; let b = null; const names = [...known(ctx.apps).map((x) => [x.b, x.p]), ...SOUNDS]; for (const t of new Set([s, s.replace(GLUED, '')])) if (phon(t).length >= 5) for (const [n, p] of names) if (p.length >= 5 && Math.abs(p.length - phon(t).length) <= 3) { const q = alike(t, n); if (q >= 0.86 && (!b || q > b.q)) b = { q, n }; } return b && b.n; }
let memo = new Map(), memoOf = null, memoN = 0;  // the same few words are asked about with every reading
function named(said, ctx = {}) { if (memoOf !== ctx.apps || memoN !== (ctx.apps || []).length) { memo.clear(); memoOf = ctx.apps; memoN = (ctx.apps || []).length; } const k = said + '|' + (ctx.country || ''); if (!memo.has(k)) { if (memo.size > 500) memo.clear(); memo.set(k, find(said, ctx)); } const p = memo.get(k); return p && { ...p }; }
function find(said, ctx) { return exactly(said, ctx) || (() => { const s = norm(said).replace(/^(?:the|my|our|a|an|your) /, ''), n = s.length < 30 && s.split(' ').length <= 4 && soundsLike(s, ctx); const p = n && exactly(n, ctx); return p ? { ...p, guess: true } : null; })(); }
function exactly(said, ctx) {
  const s = heard(norm(said)).replace(/^(?:the|my|our|a|an|your) /, '').replace(/ (?:app|application|program|website|site|page|account|desktop app|web app)$/, '').trim(); if (!s || s.length > 40) return null; if (WEB.test(s)) return { kind: 'web', key: 'google', name: 'the web' }; if (FILES.test(s)) return { kind: 'files', key: 'files', name: 'your files' };
  const p = plain(s), alias = APPS[s]; let b = null; const tp = tight(p); for (const { a, n, raw, t, b: bn } of known(ctx.apps)) { let q = n === p || t === tp ? 1 : 0; if (!q && alias) { const i = alias.indexOf(raw); if (i >= 0) q = 0.99 - i * 0.004; } if (!q && bn === p) q = 0.95; if (!q && n === 'microsoft ' + p) q = 0.94; if (q > (b ? b.q : 0)) b = { q, a }; }
  if (b && NET.test(base(b.a.n))) return { kind: 'browser', key: base(b.a.n), name: b.a.n, id: b.a.a };
  const site = siteName(s), key = sameSite(site || (b ? base(b.a.n) : '')), how = LOOK[b && LOOK[base(b.a.n)] ? base(b.a.n) : key] || {};
  if (b && !(site && how.q && !how.uri && /^google |^(?:google|gmail|youtube)$/.test(key))) return { kind: 'app', key: LOOK[base(b.a.n)] ? base(b.a.n) : site ? key : base(b.a.n), name: b.a.n, id: b.a.a, ...how };  /* an app that is on this PC always comes before its website */
  return site ? { kind: 'site', key, name: title(key), url: local(SITES[site], ctx.country), ...how, ...(how.q ? { q: local(how.q, ctx.country) } : {}) } : null;
}
const FIX = { youtube: 'YouTube', whatsapp: 'WhatsApp', tiktok: 'TikTok', ebay: 'eBay', github: 'GitHub', linkedin: 'LinkedIn', soundcloud: 'SoundCloud', 'youtube music': 'YouTube Music' }; const title = (n) => FIX[n] || n.replace(/\b[a-z]/g, (c) => c.toUpperCase());

const BROWSER = MAC ? /^(?:safari(?: technology preview)?|google chrome(?: beta| dev| canary| for testing)?|chromium|microsoft edge(?: beta| dev| canary)?|firefox(?: developer edition| nightly)?|opera(?: gx)?|brave browser|vivaldi|arc|dia|zen(?: browser)?|orion|duckduckgo|tor browser|waterfox|librewolf|chatgpt atlas|comet|helium)$/i : /^(?:chrome|msedge|firefox|opera|opera_gx|launcher|brave|vivaldi|arc|iexplore|waterfox|librewolf|duckduckgo|chromium|tor|zen)\.exe$/i, FILER = MAC ? /^finder$/i : /^explorer\.exe$/i, EXE = MAC ? { 'microsoft teams': /^microsoft teams/i, outlook: /^(?:microsoft )?outlook/i, 'microsoft store': /^app store$/i, 'app store': /^app store$/i, settings: /^system (?:settings|preferences)$/i, 'system settings': /^system (?:settings|preferences)$/i, 'file explorer': /^finder$/i, 'apple music': /^music$/i, mail: /^mail$/i } : { 'microsoft teams': /^(?:ms-)?teams/i, outlook: /^(?:olk|outlook)/i, 'microsoft store': /^winstore/i, settings: /^systemsettings/i, 'file explorer': /^explorer\.exe$/i, word: /^winword/i, powerpoint: /^powerpnt/i, 'visual studio code': /^code\.exe$/i, calculator: /^calculatorapp/i, 'command prompt': /^cmd\.exe$/i, 'windows powershell': /^(?:powershell|pwsh)\.exe$/i, terminal: /^windowsterminal/i, 'task manager': /^taskmgr/i, paint: /^mspaint/i, 'obs studio': /^obs(?:64|32)?\.exe$/i, 'phone link': /^phoneexperiencehost/i, photos: /^(?:microsoft\.)?photos/i, steam: /^steam/i, 'vlc media': /^vlc/i, vlc: /^vlc/i };
// The name of a program without what its makers put behind it: "WhatsApp.Root.exe", "DiscordPTB.exe", "Telegram Desktop". What is left has to be the whole name: WordPad is not Word.
const TAG = new Set('root ptb canary nightly insiders insider preview dev helper host lite us exe x64 x86 64 32'.split(' ')), short = (s) => { const w = plain(s).split(' '); while (w.length > 1 && (EXTRA.has(w[w.length - 1]) || TAG.has(w[w.length - 1]))) w.pop(); return tight(w.join(' ')); };
const program = (exe, k) => { const n = exe.replace(/\.exe$/i, '').replace(/[._]/g, ' '), t = tight(k); return short(n) === t || short(n.replace(/([a-z])([A-Z])/g, '$1 $2')) === t; };
// Does this window belong to that place? In a browser it is the name of the site in the title that counts, for apps the name of the program or of the window.
function isIn(w, place) {
  const k = place.key || base(place.name || ''), exe = w.exe || '', web = BROWSER.test(exe); if (!web && (EXE[k] ? EXE[k].test(exe) : k.length > 1 && program(exe, k))) return true; if (FILER.test(exe)) return false;
  return (w.title || '').replace(/[\u200b-\u200f\u202a-\u202e]/g, '').split(/ [-–—|•·:] | \| /).some((t) => { const x = plain(t.replace(/^\s*\(\d+\+?\)\s*/, '').replace(/\s*\(\d+\+?\)\s*$/, '')); return x === k || x === k + ' web' || (!web && base(x) === k); });
}
// "my downloads", "the pictures folder": the folders everyone has. What is also the name of a program or of something else needs the word "folder".
const FOLDER = /^(?:(?:my|the|our|your) )?(?:(downloads?|documents|pictures|videos|movies)(?: folder)?|(desktop|music|photos?|images?|home|user) folder)$/i, AS = { download: 'downloads', movies: 'videos', movie: 'videos', photo: 'pictures', photos: 'pictures', image: 'pictures', images: 'pictures', user: 'home' };
function folder(said, ctx = {}) { const m = norm(said || '').match(FOLDER); if (!m) return null; const w = m[1] || m[2]; if (m[1] && !/ folder$/.test(m[0]) && known(ctx.apps).some((x) => x.n === w)) return null; return AS[w] || w; }
// The window of a program they name. A browser is not meant because of the site that is open in it.
function windowOf(said, ctx) { const p = named(said, ctx); if (!p || !/^(?:app|browser|files)$/.test(p.kind)) return null; if (p.kind === 'files') { const w = (ctx.windows || []).find((x) => FILER.test(x.exe || '')); return w ? { ...w, name: MAC ? 'Finder' : 'File Explorer' } : null; } const w = (ctx.windows || []).find((x) => (BROWSER.test(x.exe || '') ? p.kind === 'browser' && (MAC ? plain(x.exe) === plain(p.name) : isIn(x, p)) : p.kind === 'app' && isIn(x, p))); return w ? { ...w, name: p.name } : null; }
// These come with Windows, so being installed does not mean that they are used. On a Mac they are what is left when there is nothing else.
const PRE = new Set(MAC ? ['messages', 'mail', 'music', 'apple music'] : ['microsoft teams', 'phone link', 'skype', 'outlook', 'mail']);
// Which of these is in front, open, was used last, or is installed.
function own(kind, ctx) {
  const list = OWN[kind], front = { title: ctx.title, exe: ctx.exe }, get = (k) => named(k, ctx) || { kind: 'app', key: k, name: title(k) }; let k = list.find((n) => isIn(front, { key: n })); if (k) return { ...get(k), front: true };
  for (const w of ctx.windows || []) if (!w.min && (k = list.find((n) => isIn(w, { key: n })))) return get(k); if (ctx.last && list.includes(ctx.last.key)) return ctx.last; for (const n of list) { if (PRE.has(n)) continue; const p = named(n, ctx); if (p && p.kind === 'app') return p; } if (MAC) for (const n of list) { const p = PRE.has(n) && named(n, ctx); if (p && p.kind === 'app') return p; } return null;
}
// The place in front, if it is one that has a search of its own.
const PLACES = [...new Set([...OWN.messages, ...OWN.music, ...OWN.mail, ...Object.keys(LOOK).filter((k) => k !== 'google'), 'settings', 'file explorer'])];
function inFront(ctx) { const f = { title: ctx.title, exe: ctx.exe }; if (!f.title && !f.exe) return null; const k = PLACES.find((n) => isIn(f, { key: n })); return k ? { ...(named(k, ctx) || { kind: 'app', key: k, name: title(k) }), front: true } : null; }
const NOLOOK = /^(?:notepad\+*|notepad plus plus|paint|calculator|word|excel|powerpoint|snipping tool|clock|camera|terminal|windows terminal|command prompt|windows powershell|task manager|wordpad|textedit|preview|stickies|activity monitor|iterm|pages|numbers|keynote|screenshot|quicktime player)$/;
module.exports = { NOLOOK, folder, windowOf, plain, base, scoreName, resolvePlace, named, isIn, own, inFront, heard, BROWSER, FILER };
