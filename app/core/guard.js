// The last check before anything happens. It does not trust the AI: it looks at what is about to be done.
// -> { act: 'go' } | { act: 'count', what } (says what is coming, then does it after a few seconds unless stopped) | { act: 'ask', what } (needs a clear yes) | { act: 'no', why }
const { norm } = require('./words'); const { combo } = require('./keys'); const { MAC } = require('./os');
// Programs in which Enter sends what was written, and places in which Enter runs it.
const PEOPLE = /whatsapp|telegram|messenger|discord|slack|\bteams\b|signal|instagram|snapchat|google chat|google messages|messages for web|linkedin messaging|viber|we ?chat|weixin|skype|botim|kakao ?talk|\bzalo\b|mattermost|webex/i, ROBOT = /chatgpt|claude|gemini|copilot|perplexity/i;
// Names that say nothing in the title of a window, but do as the name of the program.
const PHONE = MAC ? /^(?:messages|line|zoom(?:\.us)?|facetime|element)$/i : /^(?:phoneexperiencehost|line|zoom|element)\.exe$/i;
const people = (app, title) => PHONE.test(app || '') || PEOPLE.test(`${title || ''} ${app || ''}`), chat = (app, title) => people(app, title) || ROBOT.test(`${title || ''} ${app || ''}`);
const START = MAC ? /^spotlight$/i : /^(?:searchhost|searchapp|searchui|startmenuexperiencehost)\.exe$/i, STARTER = MAC ? 'Spotlight' : 'the Start menu', FILER = MAC ? /^finder$/i : /^explorer\.exe$/i;
const runs = (app, title) => SHELLS.test(app || '') || (!MAC && FILER.test(app || '') && /^run$/i.test((title || '').trim()));
const SEND = /^(?:send|send now|send message|send email|submit|post|post now|publish|tweet|reply|reply all|share|share now|send invite|send invites|send invitation|save and send|schedule send|post comment|comment|send reply|submit assignment|turn in|hand in)(?: \S+){0,2}$/;
const MONEY = /\b(?:buy|buy now|pay|pay now|purchase|place (?:your |my )?order|order now|check ?out|complete (?:order|purchase|payment)|confirm (?:order|purchase|payment|booking|transfer)|subscribe|start (?:free )?trial|book now|transfer|send money|withdraw|deposit|place (?:a )?bet|bid|donate|sell|trade|swap)\b/;
const DESTROY = /\b(?:delete|permanently|erase|format|wipe|empty (?:the )?(?:recycle bin|trash|bin)|uninstall|reset (?:this )?pc|factory reset|remove everything|discard|don'?t save|deactivate|close account|clear (?:all|history|data)|revoke|drop table|overwrite|replace the file)\b/;
const TRUST = /\b(?:open anyway|allow|grant|authori[sz]e|i agree|accept (?:all|terms|and continue)|agree and|accept|run anyway|install|enable macros|enable content|enable editing|turn off (?:real ?time|protection|firewall)|disable|yes,? run|trust)\b/;
const SHELLS = MAC ? /^(?:terminal|iterm2?|warp(?:preview)?|ghostty|kitty|alacritty|hyper|wezterm|tabby|rio|wave)$/i : /^(?:cmd|powershell|pwsh|windowsterminal|wt|conhost|openconsole|bash|wsl|mintty|regedit|mmc)\.exe$/i;
const SECURE = /privacy (?:&|and) security|touch id|users (?:&|and) groups|login items|keychain access|securityagent|filevault|windows security|user account control|firewall|registry editor|local security policy|group policy/i;
const CARD = (t) => (t.match(/(?:\d[ -]?){13,19}/g) || []).some((x) => { const d = x.replace(/\D/g, ''); if (d.length < 13 || d.length > 19) return false; let s = 0; for (let i = 0; i < d.length; i++) { let n = +d[d.length - 1 - i]; if (i % 2) { n *= 2; if (n > 9) n -= 9; } s += n; } return s % 10 === 0; });

// Addresses that carry a lot of text can carry someone's data away. Searching is what these are for.
const KNOWN = /(?:^|\.)(?:(?:google|amazon|ebay)\.(?:com|[a-z]{2}|com?\.[a-z]{2})|bing\.com|duckduckgo\.com|youtube\.com|wikipedia\.org|openstreetmap\.org)$/i;
// What a sentence or a button is about, to see whether a yes was given for this.
const about = (t) => { const s = norm(t || ''); return [[/\b(?:send|submit|post|publish|share|reply|tweet|comment|hand in|turn in)\b/, 'send'], [MONEY, 'money'], [/\b(?:order|purchase|payment|booking|buy|pay)\b/, 'money'], [DESTROY, 'destroy'], [TRUST, 'trust'], [/\b(?:run|command|execute)\b/, 'run']].filter(([re]) => re.test(s)).map((x) => x[1]); };
const sameThing = (yes, what, name) => { const a = about(yes), b = about(what + ' ' + (name || '')); if (a.some((k) => b.includes(k))) return true; const w = new Set(norm(yes || '').split(' ').filter((x) => x.length > 3)); return norm(name || '').split(' ').some((x) => x.length > 3 && w.has(x)); };

// a: the action. x: { name, role, extra } of the thing acted on (if known), app: exe, title, said: what the person last asked for, own: true when it is the person's own direct command
function guard(a, x = {}) {
  const n = norm(x.name || ''), said = norm(x.said || ''), app = x.app || '', title = x.title || '';
  if (/^(?:type|fill)$/.test(a.op)) { if (x.extra && /password/.test(x.extra)) return { act: 'no', why: 'That is a password box, so please type it yourself.' }; if (CARD(a.text || '')) return { act: 'no', why: 'That looks like a card number, so please type it yourself.' }; if (START.test(app) && x.own !== true && /\n/.test(a.text || '')) return { act: 'ask', what: `start this from ${STARTER}: ` + (a.text || '').trim().slice(0, 80) }; if (runs(app, title) && /\n/.test(a.text || '')) return { act: 'ask', what: 'run this command: ' + (a.text || '').trim().slice(0, 80) }; return { act: 'go' }; }
  if (a.op === 'find' && CARD(a.text || '')) return { act: 'no', why: 'That looks like a card number, so please type it yourself.' };
  if (a.op === 'keys' || a.op === 'hold') {
    const c = combo(a.combo) || '', del = /(?:^|\+)delete$/.test(c); if (runs(app, title) && (/(?:^|\+)enter$/.test(c) || /^ctrl\+[jm]$/.test(c))) return { act: 'ask', what: 'run the command in ' + (title || 'the terminal').slice(0, 40) };
    if (START.test(app) && /(?:^|\+)enter$/.test(c) && x.own !== true) return { act: 'ask', what: `start what is typed in ${STARTER}` }; if (c === 'shift+delete' || c === 'alt+cmd+backspace') return { act: 'ask', what: 'delete this for good' }; if (c === 'shift+cmd+backspace' || c === 'alt+shift+cmd+backspace') return { act: 'ask', what: 'empty the Trash' }; if (/shift\+cmd\+q$/.test(c)) return { act: 'ask', what: 'log you out' }; if ((MAC ? c === 'cmd+backspace' : del || c === 'ctrl+d') && FILER.test(app)) return { act: 'ask', what: 'delete the selected files' }; if ((c === 'ctrl+enter' || c === 'cmd+enter' || (c === 'shift+cmd+d' && /mail/i.test(app))) && /mail|outlook|message|chat|slack|discord|teams|whatsapp|telegram|x\.com|twitter/i.test(title + ' ' + app)) return said && /\b(?:send|post|reply|submit)\b/.test(said) ? { act: 'count', what: 'send it' } : { act: 'ask', what: 'send it' };
    if (c === 'enter' && x.own !== true && people(app, title)) return /\b(?:send|reply|message|tell|text)\b/.test(said) ? { act: 'count', what: 'send the message' } : { act: 'ask', what: 'send the message' }; return { act: 'go' };
  }
  if (a.op === 'place' && !x.own) { const w = (a.what || '').trim(); if (/^[\\/]{2}/.test(w)) return { act: 'no', why: 'That is an address on another computer in the network, so please open it yourself.' }; if (/^https?:/i.test(w)) { let u = null; try { u = new URL(w); } catch {} if (u && !KNOWN.test(u.hostname) && (u.search.length + u.hash.length > 90 || u.username || /^[\d.]+$|^\[/.test(u.hostname))) return { act: 'ask', what: `open ${u.hostname} with a long address` }; } }
  if (a.op === 'click' && n) {
    const short = n.length <= 60; if (MONEY.test(n) && short) return { act: 'ask', what: `press “${x.name.trim().slice(0, 40)}”` }; if (DESTROY.test(n) && short) return { act: 'ask', what: `press “${x.name.trim().slice(0, 40)}”` };
    if (SEND.test(n) && /^(?:button|splitbutton|link|menu|image|custom|other)?$/.test(x.role || '')) { const clear = /\b(?:send|post|publish|submit|share|tweet|reply|turn in|hand in|comment)\b/.test(said); return { act: clear ? 'count' : 'ask', what: /send/.test(n) ? 'send it' : `press “${x.name.trim().slice(0, 40)}”` }; }
    if (TRUST.test(n) && short && !x.own) return { act: 'ask', what: `press “${x.name.trim().slice(0, 40)}”` }; if (SECURE.test(title) || (MAC && SECURE.test(app))) return { act: 'ask', what: `press “${x.name.trim().slice(0, 40)}” in ${(title || app).slice(0, 30)}` };
  }
  if (a.op === 'click' && !n && (SECURE.test(title) || (MAC && SECURE.test(app)))) return { act: 'ask', what: `click in ${(title || app).slice(0, 30)}` };
  return { act: 'go' };
}
module.exports = { guard, chat, people, runs, sameThing };
