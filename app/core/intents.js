// The instant layer: turns what is being said into actions with no AI call, often before the sentence is over.
// parse(text, ctx) -> { steps, rest, done }. `steps` are in order; `rest` is whatever this layer does not understand (it goes to the AI).
// Every step has a `pace`: "eager" may fire while the person is still talking, "normal" waits for a short breath, "breath" for a slightly longer one, "careful" for a clear pause.
const { norm, strip, tight, squash, sim, number, dist } = require('./words'); const { SITES, APPS } = require('./places');

const K = (combo, label, pace = 'eager', extra = {}) => ({ op: 'keys', combo, label, pace, ...extra });
const W = (what, label, pace) => ({ op: 'win', what, label, pace });
const PH = {}; const add = (list, step) => { for (const p of list.split('|')) PH[p] = step; };
for (const d of ['left', 'right', 'up', 'down']) add(`${d}|go ${d}|press ${d}|move ${d}|${d} arrow|arrow ${d}|press the ${d} arrow|press ${d} arrow`, K(d, d[0].toUpperCase() + d.slice(1), 'eager', { again: true }));
add('enter|press enter|hit enter|press return|hit return', K('enter', 'Press Enter', 'normal')); add('escape|press escape|hit escape', K('esc', 'Press Escape', 'normal')); add('press tab|hit tab|next field', K('tab', 'Press Tab', 'normal')); add('space|press space|hit space|space bar|press the space bar|press spacebar', K('space', 'Press Space', 'eager', { again: true })); add('backspace|press backspace', K('backspace', 'Backspace', 'eager', { again: true }));
add('copy|copy that|copy this|copy it', K('ctrl+c', 'Copy', 'normal')); add('paste|paste that|paste it|paste here|paste this', K('ctrl+v', 'Paste', 'normal')); add('cut that|cut this|cut it', K('ctrl+x', 'Cut', 'normal')); add('undo|undo that|undo it|undo this', K('ctrl+z', 'Undo', 'normal', { again: true })); add('redo|redo that|redo it', K('ctrl+y', 'Redo', 'normal', { again: true })); add('select all|select everything|select it all', K('ctrl+a', 'Select all', 'normal')); add('save|save it|save this|save that|save the file|save the document', K('ctrl+s', 'Save', 'normal'));
add('new tab|open a new tab|open new tab|open another tab|make a new tab', K('ctrl+t', 'New tab')); add('new window|open a new window', K('ctrl+n', 'New window', 'normal')); add('close the tab|close this tab|close tab|close that tab|close my tab', K('ctrl+w', 'Close the tab', 'careful')); add('reopen the tab|reopen tab|reopen the last tab|bring back the tab|bring the tab back|reopen that tab', K('ctrl+shift+t', 'Reopen the tab', 'normal')); add('next tab|go to the next tab|switch tab|switch tabs', K('ctrl+tab', 'Next tab', 'eager', { again: true })); add('previous tab|last tab|go to the previous tab', K('ctrl+shift+tab', 'Previous tab', 'normal', { again: true }));
add('refresh|refresh the page|refresh this page|reload|reload the page|refresh this|refresh it', K('f5', 'Refresh', 'normal')); add('go back|back|go back a page|previous page', K('alt+left', 'Go back', 'normal', { again: true })); add('go forward|forward|go forward a page', K('alt+right', 'Go forward', 'normal', { again: true })); add('zoom in', K('ctrl+plus', 'Zoom in', 'normal', { again: true })); add('zoom out', K('ctrl+minus', 'Zoom out', 'normal', { again: true })); add('reset zoom|reset the zoom', K('ctrl+0', 'Reset zoom', 'normal')); add('full screen|go full screen|fullscreen|exit full screen|leave full screen|make it full screen', K('f11', 'Full screen', 'normal'));
add('page down', K('pagedown', 'Page down', 'eager', { again: true })); add('page up', K('pageup', 'Page up', 'eager', { again: true }));
add('close the window|close this window|close window|close it|close this|close that|close the app|close this app|close the program|close that window', W('close', 'Close the window', 'careful')); add('minimize|minimize it|minimize this|minimize the window|minimize this window|minimize window|minimise|minimise it|minimise this|minimise the window|minimise this window', W('min', 'Minimize', 'normal')); add('maximize|maximize it|maximize this|maximize the window|maximize this window|maximize window|maximise|maximise it|maximise this|maximise the window|maximise this window|make it bigger|make the window bigger|make this window bigger', W('max', 'Maximize', 'normal')); add('restore|restore the window|restore it', W('restore', 'Restore', 'normal'));
add('snap left|snap it left|move it to the left|put it on the left|snap to the left|move this to the left|put this on the left|move this window left|move this window to the left', W('left', 'Snap left', 'normal')); add('snap right|snap it right|move it to the right|put it on the right|snap to the right|move this to the right|put this on the right|move this window right|move this window to the right', W('right', 'Snap right', 'normal'));
add('show the desktop|show desktop|show my desktop|go to the desktop|minimize everything|minimise everything|hide everything', K('win+d', 'Show the desktop', 'normal')); add('switch window|switch windows|next window|switch apps', K('alt+tab', 'Next window', 'normal')); add('open the start menu|start menu|open start', K('win', 'Start menu', 'normal'));
add('take a screenshot|screenshot|take a screen shot', K('win+printscreen', 'Screenshot', 'normal')); add('find|find on this page|find on page', K('ctrl+f', 'Find', 'normal'));
add('play|pause|resume|play it|pause it|play the video|pause the video|play the music|pause the music|resume the music|pause the song|play the song|pause this|play this|unpause', K('playpause', 'Play or pause', 'normal')); add('next song|skip|skip this|skip this song|skip song|skip the song|next track|play the next song', K('nexttrack', 'Next song', 'normal', { again: true })); add('previous song|last song|previous track|play the previous song|play the last song', K('prevtrack', 'Previous song', 'normal', { again: true }));
add('mute|mute it|mute the sound|mute the volume|mute the computer|mute that|turn off the sound', { op: 'volume', mute: true, label: 'Mute', pace: 'normal' }); add('unmute|unmute it|unmute the sound|turn on the sound|turn the sound on|unmute that', { op: 'volume', mute: false, label: 'Unmute', pace: 'normal' });
add('volume up|turn it up|turn the volume up|turn up the volume|turn volume up|louder|make it louder|increase the volume|raise the volume|turn that up', { op: 'volume', by: 0.1, label: 'Volume up', pace: 'normal' }); add('volume down|turn it down|turn the volume down|turn down the volume|turn volume down|quieter|make it quieter|decrease the volume|lower the volume|turn that down', { op: 'volume', by: -0.1, label: 'Volume down', pace: 'normal' });
// Complete as they stand: nobody goes on to say something that changes what these mean, so they need no pause after them.
for (const p of ['maximize the window|maximize this window|maximise the window|maximise this window|minimize the window|minimize this window|minimise the window|minimise this window|restore the window|make it bigger|make the window bigger|make this window bigger', 'snap left|snap right|snap it left|snap it right|snap to the left|snap to the right|move this window left|move this window right|move this window to the left|move this window to the right|put this on the left|put this on the right', 'refresh the page|refresh this page|reload the page|go forward|go full screen|full screen|fullscreen|exit full screen|leave full screen|make it full screen|reset the zoom', 'show the desktop|show desktop|show my desktop|minimize everything|minimise everything|hide everything|switch window|switch windows|next window|open the start menu|start menu|take a screenshot', 'next song|skip song|skip this song|skip the song|next track|previous song|previous track|play the next song|play the previous song|mute the sound|mute the volume|mute the computer|turn off the sound|turn the sound on|turn on the sound|unmute the sound', 'open a new window|previous tab|go to the previous tab|reopen the tab|reopen the last tab|select everything|undo that|undo it|redo that|redo it'].join('|').split('|')) PH[p] = { ...PH[p], pace: 'eager' };
// Said on their own these are commands, but they also begin longer requests ("go back to the first page", "paste the link into ..."): these wait for a slightly longer breath.
for (const p of ['go back', 'back', 'copy', 'paste', 'save', 'refresh', 'reload']) PH[p] = { ...PH[p], pace: 'breath' };
const CONTROL = {}; const ctl = (list, what) => { for (const p of list.split('|')) CONTROL[p] = what; };
ctl('stop|stop it|stop that|stop now|stop stop|stop there|cancel|cancel that|never mind|nevermind|abort|quit it|freeze|hold on|wait|wait wait|wait stop|no stop|stop everything|enough', 'stop'); ctl('hide|hide yourself|go away|stop listening|goodbye|bye|hang up|end the call|end session|you can go|dismiss', 'end');
ctl('clear|clear the screen|clear that|remove that|get rid of that|clear the drawing|clear your notes|hide that', 'clear');
const YES = new Set('yes|yeah|yep|yup|sure|go ahead|do it|confirm|send it|send|okay|ok|yes please|yes send it|yes do it|go for it|yes go ahead|press send|send now|approve|correct|that\'s right|delete it|yes delete it|go ahead and send it|yeah go ahead|yeah send it|yeah go ahead and send it'.split('|')); const NO = new Set('no|nope|don\'t|do not|don\'t do it|cancel|cancel that|stop|wait|no don\'t|no thanks|not yet|hold on|never mind|don\'t send it|no stop'.split('|'));

const KEYNAMES = { control: 'ctrl', ctrl: 'ctrl', command: 'ctrl', shift: 'shift', alt: 'alt', option: 'alt', windows: 'win', window: 'win', win: 'win', enter: 'enter', return: 'enter', escape: 'esc', esc: 'esc', tab: 'tab', space: 'space', spacebar: 'space', backspace: 'backspace', delete: 'delete', home: 'home', end: 'end', insert: 'insert', plus: 'plus', minus: 'minus', left: 'left', right: 'right', up: 'up', down: 'down', 'page up': 'pageup', 'page down': 'pagedown', slash: 'slash', period: 'period', comma: 'comma' };
const LETTER = { see: 'c', sea: 'c', be: 'b', bee: 'b', dee: 'd', ee: 'e', eff: 'f', gee: 'g', aitch: 'h', eye: 'i', jay: 'j', kay: 'k', el: 'l', em: 'm', en: 'n', oh: 'o', pee: 'p', pea: 'p', cue: 'q', queue: 'q', are: 'r', ar: 'r', ess: 's', tea: 't', tee: 't', you: 'u', vee: 'v', 'double you': 'w', ex: 'x', why: 'y', zee: 'z', zed: 'z' };
function combo(s) {
  let t = ' ' + norm(s).replace(/\+/g, ' ') + ' '; t = t.replace(/ page (up|down) /g, ' page$1 ').replace(/ space bar /g, ' space ').replace(/ double you /g, ' w ').replace(/ (?:the|key|button|and|arrow) /g, ' ').replace(/ (?:the|key|button|and|arrow) /g, ' '); const out = []; const w = t.trim().split(' ').filter(Boolean); if (!w.length || w.length > 4) return null;
  for (let i = 0; i < w.length; i++) { const x = w[i]; if (x === 'pageup' || x === 'pagedown') out.push(x); else if (KEYNAMES[x]) out.push(KEYNAMES[x]); else if (/^f([1-9]|1[0-2])$/.test(x)) out.push(x); else if (x === 'f' && number(w[i + 1]) >= 1 && number(w[i + 1]) <= 12) { out.push('f' + number(w[++i])); } else if (/^[a-z0-9]$/.test(x)) out.push(x); else if (out.length && LETTER[x]) out.push(LETTER[x]); else return null; }
  const mods = new Set(['ctrl', 'shift', 'alt', 'win']); if (out.filter((k) => !mods.has(k)).length > 1) return null; if (out.length > 1 && mods.has(out[out.length - 1])) return null; return out.join('+');
}

// --- apps, sites, open windows
const plain = (s) => norm(s).replace(/\+/g, ' plus').replace(/\s+/g, ' ').trim();  // "Notepad++" is said "notepad plus plus"
function scoreName(said, name) {
  const s = plain(said), n = plain(name); if (!s || !n) return 0; if (s === n || tight(s) === tight(n)) return 1; const nw = n.split(' '), sw = s.split(' ');
  if (sw.every((w) => nw.includes(w))) return 0.96 - 0.03 * (nw.length - sw.length); const q = sim(s, n); const part = nw.length > 1 ? Math.max(...nw.map((w) => (w.length > 3 ? sim(s, w) : 0))) * 0.93 : 0; return Math.max(q, part);
}
function resolvePlace(said, ctx, prefer) {
  const s = norm(said).replace(/^(?:the|my|a|an|up) /, '').replace(/ (?:app|application|program|website|site|page|dot com)$/, (m) => (m === ' dot com' ? m : '')); if (!s) return null; const c = [];
  const alias = APPS[s] || APPS[norm(said)]; const apps = ctx.apps || [];
  for (const a of apps) { let q = scoreName(s, a.n); if (alias) { const i = alias.indexOf(norm(a.n)); if (i >= 0) q = Math.max(q, 0.995 - i * 0.004); } if (q >= 0.66) c.push({ kind: 'app', q, name: a.n, id: a.a }); }
  for (const [n, url] of Object.entries(SITES)) { const q = s === n || tight(s) === tight(n) ? 1 : s.length > 3 && n.length > 3 ? sim(s, n) : 0; if (q >= 0.74) c.push({ kind: 'site', q: q - (prefer === 'site' ? 0 : 0.008), name: n, url }); }
  const dom = s.replace(/ dot /g, '.').replace(/ /g, ''); if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|io|co|ai|ae|app|dev|edu|gov|uk|in|me|tv|gg|site|store|info|xyz)(\/.*)?$/.test(dom)) c.push({ kind: 'site', q: 1, name: dom, url: 'https://' + dom });
  c.sort((x, y) => y.q - x.q || (x.name.length - y.name.length)); if (!c.length) return null; const best = c[0];
  // Could the person still be on the way to a longer name? ("notepad" ... "plus plus", "google" ... "docs")
  const longer = [...apps.map((a) => a.n), ...Object.keys(SITES)].some((n) => { const x = plain(n); return x !== plain(best.name) && x.startsWith(plain(s) + ' '); }); return { ...best, longer };
}

// --- things on screen, by name
const CLICKY = new Set(['button', 'link', 'menu', 'tab', 'item', 'checkbox', 'radio', 'dropdown', 'splitbutton', 'tree', 'field', 'image', 'row', 'text']);
function findOnScreen(said, els) {
  const raw = norm(said).replace(/^(?:the|on|on the|that|this) /, ''); const m = raw.match(/^(.*?) (button|link|tab|icon|field|box|checkbox|menu|option|dropdown)$/); const s = m ? m[1] : raw; const want = m && { icon: null, box: 'field', option: null }[m[2]] === undefined ? m[2] : null; if (!s) return null; const c = [];
  for (const e of els || []) { if (!CLICKY.has(e.r) || e.off) continue; const n = norm(e.n || ''); if (!n) continue; let q = tight(n) === tight(s) ? 1 : n.startsWith(s + ' ') ? 0.93 - Math.min(0.15, 0.01 * (n.length - s.length)) : (` ${n} `).includes(` ${s} `) ? 0.84 - Math.min(0.15, 0.004 * (n.length - s.length)) : sim(s, n) * 0.95; if (e.r === 'text') q -= 0.06; if (want && e.r !== want) q -= 0.08; if (q >= 0.7) c.push({ e, q }); }
  c.sort((x, y) => y.q - x.q); if (!c.length) return null; const [a, b] = c; const inside = b && b.e.x >= a.e.x - 2 && b.e.y >= a.e.y - 2 && b.e.x + b.e.w <= a.e.x + a.e.w + 2 && b.e.y + b.e.h <= a.e.y + a.e.h + 2 || b && a.e.x >= b.e.x - 2 && a.e.y >= b.e.y - 2 && a.e.x + a.e.w <= b.e.x + b.e.w + 2 && a.e.y + a.e.h <= b.e.y + b.e.h + 2;
  const alone = !(els || []).some((e) => e !== a.e && norm(e.n || '').startsWith(s + ' ')); return { el: a.e, q: a.q, alone, sure: a.q >= 0.8 && (!b || a.q - b.q > 0.05 || inside) };
}

const VERB = '(?:open|launch|start|close|type|press|hit|click|double click|right click|tap|scroll|go|search|google|look|write|make|play|pause|turn|set|mute|unmute|select|copy|paste|save|undo|redo|minimize|maximize|minimise|maximise|switch|show|find|draw|send|add|create|delete|move|drag|put|tell|say|explain|help|download|book|order|buy|read|check|fill|change|rename|zoom|refresh|reload|new tab|take)';
const SPLIT = new RegExp(`\\s*(?:,\\s*)?\\b(?:and then|and also|then|and|after that)\\b\\s*(?=${VERB}\\b)|\\s*,\\s*(?=${VERB}\\b)`, 'i');
const cap = (s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

const best = (t) => {  // closest fixed phrase, forgiving about stutters and one wrong letter
  if (PH[t]) return { step: PH[t], q: 1, phrase: t }; const k = squash(t); let b = null; for (const p in PH) { const x = squash(p); if (Math.abs(x.length - k.length) > 2) continue; const max = x.length >= 11 ? 2 : x.length >= 7 ? 1 : 0; if (x === k) return { step: PH[p], q: 0.98, phrase: p }; if (max) { const d = dist(k, x, max); if (d <= max && p.split(' ').length === t.split(' ').length && (!b || d < b.d)) b = { step: PH[p], q: 0.9 - d * 0.04, phrase: p, d }; } } return b;
};

// One clause -> one step, or null.
function clause(raw, ctx) {
  const said = strip(raw); const t = norm(said); if (!t) return null; let m;
  if (CONTROL[t]) return { op: 'control', what: CONTROL[t], label: cap(t), pace: CONTROL[t] === 'stop' ? 'eager' : 'normal' };
  const p = best(t); if (p) return { ...p.step, q: p.q };
  if ((m = [/^(.+) (twice)$/, /^(.+) (\w+) times$/, /^(.+) (\w+ \w+) times$/].map((r) => t.match(r)).find((x) => x && number(x[2]) !== null))) { const n = number(m[2]); const s = PH[m[1]] || PH['press ' + m[1]]; if (s && s.op === 'keys' && !/ctrl\+w|ctrl\+t$/.test(s.combo) && n >= 1 && n <= 100) return { ...s, repeat: n, label: `${s.label} ×${n}`, pace: 'normal' }; }
  if ((m = t.match(/^s?c?roll(?:ed|ing)? (?:to )?(?:the |all the way )?(?:to the )?(up|down|left|right|top|bottom)(?: (?:the page|this page|here))?(?: (a bit|a little|a little bit|a tiny bit|slightly|a lot|more|again|a page|fast|to the top|to the bottom|all the way))?$/))) {
    if (m[1] === 'top' || m[2] === 'to the top') return K('ctrl+home', 'Scroll to the top', 'normal'); if (m[1] === 'bottom' || m[2] === 'to the bottom') return K('ctrl+end', 'Scroll to the bottom', 'normal'); if (m[2] === 'all the way') return K(m[1] === 'up' ? 'ctrl+home' : 'ctrl+end', `Scroll all the way ${m[1]}`, 'normal');
    const n = /bit|little|slight|tiny/.test(m[2] || '') ? 2 : /lot|fast/.test(m[2] || '') ? 14 : m[2] === 'a page' ? 7 : 5; return { op: 'scroll', dir: m[1], n, label: `Scroll ${m[1]}`, pace: 'eager', again: true };
  }
  if ((m = t.match(/^(?:set|turn|put|change) (?:the |my )?(?:volume|sound)(?: up| down)? to (.+)$/)) || (m = t.match(/^volume (?:to )?(.+)$/))) { const n = number(m[1]); if (n !== null && n <= 100) return { op: 'volume', to: n / 100, label: `Volume ${n}%`, pace: 'normal' }; }
  if ((m = t.match(/^(?:turn |crank )?(?:it|that|the volume|the sound|volume)? ?(up|down) (a bit|a little|a little bit|a lot|slightly)$/)) && /volume|sound|turn|crank/.test(t)) return { op: 'volume', by: (m[1] === 'up' ? 1 : -1) * (/lot/.test(m[2]) ? 0.25 : 0.05), label: `Volume ${m[1]}`, pace: 'normal' };
  if ((m = said.match(/^(?:type|type in|type out|type the words?|dictate|tight|tipe)\b[\s:,]+(.+)$/is))) return { op: 'type', text: said.slice(said.length - m[1].length), label: 'Typing', pace: 'dictate' };
  if (/^(?:type|type in|dictate)$/.test(t)) return { op: 'type', text: '', label: 'Typing', pace: 'dictate', partial: true };
  if ((m = t.match(/^(?:press|hit|push) (?:the )?(.+)$/))) { const c = combo(m[1]); if (c) return K(c, `Press ${c.split('+').map(cap).join('+')}`, 'normal'); }
  if ((m = t.match(/^((?:control|ctrl|alt|shift|windows|command) .+)$/))) { const c = combo(m[1]); if (c) return K(c, `Press ${c.split('+').map(cap).join('+')}`, 'normal'); }
  if ((m = t.match(/^(?:search|google|look up|search up|search for|look for|search google for|search the web for|search online for)(?: for)? (.+?)(?: on (?:google|the web|the internet|chrome))?$/)) && !/^(?:it|that|this|for|up)$/.test(m[1])) {
    let q = m[1], y; if ((y = q.match(/^(?:youtube for )?(.+?) on youtube$/)) || (y = q.match(/^youtube for (.+)$/))) return { op: 'open', url: 'https://www.youtube.com/results?search_query=' + encodeURIComponent(y[1]), label: `Search YouTube for ${y[1]}`, pace: 'careful', open: true }; if (!/ (?:in|on) (?:this|my|the|here)\b/.test(q)) return { op: 'open', url: 'https://www.google.com/search?q=' + encodeURIComponent(q), label: `Search for ${q}`, pace: 'careful', open: true };
  }
  if ((m = t.match(/^(open|open up|launch|start|run|pull up|bring up|load|load up|go to|goto|take me to|navigate to|visit|show me|show|switch to|go back to|let me see)(?: the| my| up)? (.+)$/))) {
    const web = /^(?:go to|goto|take me|navigate|visit|load)/.test(m[1]), sw = /^(?:switch|go back)/.test(m[1]); let place = m[2]; let inside = false; const w = place.match(/^(.+?) (?:in|on|with) (?:google )?(?:chrome|edge|firefox|the browser|my browser|a new tab)$/); if (w) { place = w[1]; inside = true; }
    if (sw || !web) { const win = (ctx.windows || []).map((x) => ({ x, q: Math.max(scoreName(place, x.title.split(/ [-–—|] /).pop() || ''), scoreName(place, x.exe.replace(/\.exe$/i, '')), scoreName(place, x.title) * 0.97) })).sort((a, b) => b.q - a.q)[0]; if (win && win.q >= (sw ? 0.7 : 0.97) && sw) return { op: 'win', what: 'focus', hwnd: win.x.hwnd, label: `Switch to ${cap(place)}`, pace: 'normal' }; }
    const r = resolvePlace(place, ctx, web ? 'site' : 'app'); const loose = /^(?:show|show me|let me see|start|run)$/.test(m[1]);
    if (r && r.q >= (loose ? 0.93 : place.length <= 4 ? 0.9 : 0.68)) { const exact = r.q >= 0.93; if (r.kind === 'app' && !inside) return { op: 'launch', app: r.id, name: r.name, label: `Open ${r.name}`, pace: exact && !r.longer ? 'eager' : exact ? 'normal' : 'careful', open: r.longer, q: r.q }; if (r.kind === 'site' || inside) { if (r.kind === 'site') return { op: 'open', url: r.url, name: r.name, label: `Open ${cap(r.name)}`, pace: exact && !r.longer ? 'eager' : exact ? 'normal' : 'careful', open: r.longer, q: r.q }; } }
  }
  if ((m = t.match(/^(click|click on|press|press on|tap|tap on|hit|select|choose|double click|double click on|right click|right click on|hover|hover over)(?: the)? (.+)$/))) {
    const f = findOnScreen(m[2], ctx.els); if (f && f.sure) { const two = /^double/.test(m[1]), right = /^right/.test(m[1]), hover = /^hover/.test(m[1]); return { op: hover ? 'hover' : 'click', el: f.el, count: two ? 2 : 1, button: right ? 'right' : 'left', label: `${hover ? 'Point at' : 'Click'} ${f.el.n.slice(0, 32)}`, pace: f.q >= 0.97 ? (f.alone && !two && !right ? 'eager' : 'normal') : 'careful', q: f.q }; }
  }
  return null;
}

function parse(text, ctx = {}) {
  let rest = text.trim(); const steps = []; if (!rest) return { steps, rest: '', done: true };
  if (ctx.confirming) { const t = norm(strip(rest)) || norm(rest), r = norm(rest); if (NO.has(r) || NO.has(t)) return { steps: [{ op: 'answer', yes: false, pace: 'eager', label: 'No' }], rest: '', done: true }; if (YES.has(r) || YES.has(t)) return { steps: [{ op: 'answer', yes: true, pace: 'normal', label: 'Yes' }], rest: '', done: true }; }
  // "left, left, down": quick runs of one-word commands without a breath in between
  const run = norm(rest).split(' '); if (run.length > 1 && run.length <= 12 && run.every((w) => PH[w] && PH[w].again)) return { steps: run.map((w) => ({ ...PH[w], pace: 'eager', words: 1 })), rest: '', done: true };
  while (rest) {
    // "type ..." swallows everything after it: what follows is text, not commands. "and press enter" at the very end is the exception.
    const dict = strip(rest).match(/^(?:type|type in|type out|dictate|tight|tipe)\b[\s:,]+(.+)$/is);
    if (dict) { const e = dict[1].match(/^(.*?)[\s,.]*\b(?:and |then |and then )(?:press|hit) (?:enter|return)[.!]?$/is); const s = clause('type ' + (e ? e[1] : dict[1]), ctx); steps.push(s); if (e) steps.push({ ...PH['press enter'] }); return { steps, rest: '', done: true }; }
    const cut = rest.search(SPLIT); const mm = cut >= 0 ? rest.slice(cut).match(SPLIT) : null; const head = cut > 0 ? rest.slice(0, cut) : rest; const s = clause(head, ctx); if (!s) return { steps, rest, done: false };
    const closed = cut > 0; steps.push(closed ? { ...s, pace: s.pace === 'careful' && /^(?:keys|win)$/.test(s.op) ? 'careful' : 'eager', open: false } : s); rest = closed ? rest.slice(cut + mm[0].length).trim() : '';
    const dangling = !closed && /\b(?:and|then|and then)[\s,.]*$/i.test(head); if (dangling) { const again = clause(head.replace(/[\s,]*\b(?:and then|and|then)[\s,.]*$/i, ''), ctx); if (again) steps[steps.length - 1] = { ...again, pace: 'eager', open: false }; }
  }
  return { steps, rest: '', done: true };
}

module.exports = { parse, clause, combo, resolvePlace, findOnScreen, scoreName };
