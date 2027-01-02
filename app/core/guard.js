// The last check before anything happens. It does not trust the AI: a page, a mail or a file on the screen may have talked it into something. So it looks at what is about to be done, in which window, and at what the person asked for.
// -> { act: 'go' } | { act: 'count', what } (says what is coming, then does it after a few seconds unless stopped) | { act: 'ask', what } (needs a clear yes; `sure`: a yes to something else does not count) | { act: 'no', why }
const { norm } = require('./words'); const { combo } = require('./keys'); const { MAC, PC } = require('./os'); const { BROWSER } = require('./where'); const { check, leads, siteOf, BAR } = require('./address'); const { foreign, within } = require('./tongues');
// Programs in which Enter sends what was written, and places in which Enter runs it.
const PEOPLE = /whatsapp|telegram|messenger|discord|slack|\bteams\b|signal|instagram|snapchat|google chat|google messages|messages for web|linkedin messaging|viber|we ?chat|weixin|skype|botim|kakao ?talk|\bzalo\b|mattermost|webex/i, ROBOT = /chatgpt|claude|gemini|copilot|perplexity/i;
// Names that say nothing in the title of a window, but do as the name of the program.
const PHONE = MAC ? /^(?:messages|line|zoom(?:\.us)?|facetime|element)$/i : /^(?:phoneexperiencehost|line|zoom|element)\.exe$/i;
const people = (app, title) => PHONE.test(app || '') || PEOPLE.test(`${title || ''} ${app || ''}`), chat = (app, title) => people(app, title) || ROBOT.test(`${title || ''} ${app || ''}`);
const START = MAC ? /^(?:spotlight|raycast|alfred(?: \d)?|launchbar|quicksilver|monarch)$/i : /^(?:searchhost|searchapp|searchui|startmenuexperiencehost|powertoys\.powerlauncher|microsoft\.cmdpal\.ui|flow\.launcher|wox|listary|raycast|keypirinha)\.exe$/i, STARTER = MAC ? 'Spotlight' : 'the Start menu', FILER = MAC ? /^finder$/i : /^explorer\.exe$/i;
const SHELLS = MAC ? /^(?:terminal|iterm2?|warp(?:preview)?|ghostty|kitty|alacritty|hyper|wezterm|tabby|rio|wave|termius)$/i : /^(?:cmd|powershell|powershell_ise|pwsh|windowsterminal(?:preview)?|wt|conhost|openconsole|bash|wsl|wslhost|ubuntu\d*|debian|kali|mintty|git-bash|putty|kitty|alacritty|wezterm-gui|hyper|tabby|termius|mobaxterm|cmder|conemu(?:64)?|regedit|mmc)\.exe$/i;
// The same by the kind of window, whatever the program in it is called: python.exe and ssh.exe have a console too.
const CONSOLE = MAC ? /^(?:com\.apple\.Terminal|com\.googlecode\.iterm2|dev\.warp\.|com\.mitchellh\.ghostty|net\.kovidgoyal\.kitty|org\.alacritty|co\.zeit\.hyper|com\.github\.wez\.wezterm|org\.tabby|dev\.commandline\.waveterm|com\.termius)/i : /^(?:ConsoleWindowClass|CASCADIA_HOSTING_WINDOW_CLASS|mintty|PuTTY|KiTTY|VirtualConsoleClass|VTWin32|org\.wezfurlong\.wezterm|Alacritty)$/i;
const RUN = /^(?:run|ausführen|exécuter|ejecutar|esegui|executar|uitvoeren|uruchamianie|çalıştır|выполнить|تشغيل|运行|執行|ファイル名を指定して実行|실행)$/i, TERM = /\bterminal\b|\bconsole\b|\bpowershell\b|\bcommand (?:line|prompt)\b|\bshell\b|\b(?:zsh|bash)\b/i, LOOKS = /search|find|filter|look for|such|recherch|buscar|busca|cerca|zoek|szukaj|\bara\b|поиск|بحث|搜索|検索|검색/i;
// Editors have a terminal in their window: there it is the box with the keyboard that says so.
const runs = (app, title, cls, lit) => SHELLS.test(app || '') || CONSOLE.test(cls || '') || (!MAC && FILER.test(app || '') && RUN.test((title || '').trim())) || !!(lit && lit.n && !PRESS.test(lit.r) && TERM.test(lit.n) && !LOOKS.test(lit.n));
const EDITOR = /^(?:code(?: - insiders)?|visual studio code|cursor|windsurf|vscodium|zed|idea(?:64)?|intellij.*|pycharm.*|webstorm.*|clion.*|goland.*|rider.*|phpstorm.*|studio64|android studio|devenv|visual studio|sublime_?\s?text|xcode|nova|fleet|positron|rstudio)(?:\.exe)?$/i, NOTEBOOK = /jupyter|\bcolab\b|databricks|cloud ?shell|codespace|replit/i;
const COMMAND = /^\s*(?:[$>#] )?(?:sudo|doas|rm|rmdir|del|erase|curl|wget|iwr|irm|iex|(?:invoke|start|set|new|remove|add|enable|disable)-[a-z]+|powershell|pwsh|cmd|bash|sh|zsh|python3?|node|npm|npx|pnpm|yarn|pip3?|pipx|uvx?|brew|winget|choco|git|ssh|scp|sftp|nc|ncat|chmod|chown|dd|reg|net|netsh|sc|schtasks|taskkill|wmic|osascript|defaults|launchctl|security|tccutil|certutil|bitsadmin|mshta|rundll32|regsvr32|msiexec|wscript|cscript|shell:|\\\\)(?:\.exe)?(?![a-z])/i;
// What can be pressed with Enter or the space bar. Everything else is for writing or reading.
const PRESS = /^(?:button|splitbutton|link|menu|item|tab|checkbox|radio|switch|toggle|image|custom|other|thing)$/;

const SEND = /^(?:send|send now|send message|send email|submit|post|post now|publish|tweet|reply|reply all|forward|share|share now|send invite|send invites|send invitation|save and send|schedule send|post comment|comment|send reply|submit assignment|turn in|hand in)(?: \S+){0,2}$/;
const MONEY = /\b(?:buy|buy now|pay|pay now|purchase|place (?:your |my )?order|order now|check ?out|complete (?:order|purchase|payment|booking)|confirm (?:order|purchase|payment|booking|transfer|and pay)|submit (?:order|payment)|continue to payment|pre ?order|rent now|renew now|subscribe|start (?:free )?trial|book now|reserve now|transfer|send money|top up|add funds|withdraw|deposit|place (?:a )?(?:bet|bid)|bid|donate|sell|trade|swap)\b/;
const DESTROY = /\b(?:delete|permanently|erase|format|wipe|empty (?:the )?(?:recycle bin|trash|bin)|move to (?:the )?(?:recycle bin|trash|bin)|uninstall|reset (?:this )?(?:pc|mac|phone)|factory reset|reset all|remove (?:everything|all|account|user|device|member|profile|permanently)|discard|don'?t save|deactivate|close account|cancel (?:my |your |the )?(?:subscription|order|booking|membership|plan|account)|clear (?:all|history|data)|revoke|drop table|overwrite|replace the file|leave (?:group|server|channel))\b/;
const TRUST = /\b(?:open anyway|download anyway|download suspicious|keep anyway|keep dangerous|allow|grant|authori[sz]e|i agree|accept (?:all|terms|and continue)|agree and|accept|run anyway|install|add extension|add to (?:chrome|edge|firefox|opera|brave)|load unpacked|enable|unblock|visit (?:this )?unsafe|proceed to|turn off (?:real ?time|protection|firewall)|disable|yes,? run|trust|give (?:access|control)|request control|remote control|share (?:your |my |entire )?screen)\b|^keep$/;
const POWER = /^(?:shut ?down|restart|reboot|log ?out|log ?off|sign ?out)(?: \S+){0,3}$/, TURN = /\b(?:shut|restart|reboot|log|sign|power|turn|off)\b/;
const SECURE = /privacy (?:&|and) security|touch id|users (?:&|and) groups|login items|keychain access|securityagent|filevault|windows security|user account control|firewall|registry editor|local security policy|group policy/i;
// Switches in the settings that open the computer to others, or switch a protection off.
const SWITCH = /\b(?:remote desktop|remote login|remote management|screen sharing|file sharing|remote apple events|internet sharing|real ?time protection|tamper protection|smart app control|core isolation|memory integrity|developer mode|full disk access|input monitoring|gatekeeper|safe browsing|no protection|automatic updates)\b/;
const REMOTE = /\b(?:any ?desk|team ?viewer|rust ?desk|ultra ?viewer|quick assist|screen ?connect|connectwise|supremo|remote ?pc|splashtop|log ?me ?in|chrome remote desktop|parsec|(?:real|tight|ultra)? ?vnc|remote desktop)\b/;
const digits = (t) => t.replace(/\D/g, '');
const CARD = (t) => (t.match(/(?:\d[ -]?){13,19}/g) || []).some((x) => { const d = digits(x); if (d.length < 13 || d.length > 19) return false; let s = 0; for (let i = 0; i < d.length; i++) { let n = +d[d.length - 1 - i]; if (i % 2) { n *= 2; if (n > 9) n -= 9; } s += n; } return s % 10 === 0; });
// Boxes for a code that is good for one time, or for the number on the back of a card.
const CODE = /one[- ]?time|\botp\b|verification|security code|\b2fa\b|two[- ]?(?:factor|step)|auth\w* code|pass ?code|\bpin\b|sms code|login code|einmal|bestätigungscode|sicherheitscode|code de (?:vérification|sécurité)|código de|codice di|验证码|驗證碼|認証コード|確認コード|인증/i, CVC = /\b(?:cvv2?|cvc2?|card (?:number|verification)|kartennummer|prüfnummer|numéro de carte|número de (?:la )?tarjeta)\b/i;
// What only the owner should ever pass on: keys and tokens.
const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY|(?<![\w-])(?:sk-[\w-]{16,}|sk_(?:live|test)_\w{12,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|xox[abpr]-[\w-]{10,}|AKIA[0-9A-Z]{12,}|AIza[\w-]{30,}|ya29\.[\w-]{20,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}|npm_\w{30,}|SG\.[\w-]{16,}|shpat_\w{20,})/;
// Files that do something when they are opened.
const PROGRAM = /\.(?:exe|msi|msix|msixbundle|appx|appxbundle|appinstaller|bat|cmd|com|scr|pif|cpl|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|lnk|url|reg|inf|msc|jar|iso|img|vhdx?|docm|dotm|xlsm|xltm|xlam|pptm|potm|ppam|one|chm|application|appref-ms|settingcontent-ms|library-ms|search-ms|diagcab|app|pkg|mpkg|dmg|command|sh|zsh|tool|workflow|action|terminal|scpt|applescript|mobileconfig|prefpane|saver|webloc|inetloc|fileloc|py|pyw|rb|pl|apk)(?=$|[\s"”'),;:]|\.(?:\s|$))/i;
const STARTS = /\b(?:run|install|installer|setup|set up|program|script|launch|start|execute|exe|dmg|pkg|app|update|game)\b/;

// What the person asked for, in their own words. "Tell me what the message says" is not "tell mum that I am late".
const NOUN = "(?<!\\b(?:the|a|an|this|that|these|those|my|his|her|their|our|your|last|first|latest|newest|new|old|next|previous|any|some|all|every|each|which|what|whose|unread|missed|voice|chat|group|whatsapp|no|of|from|in|did you|have you|if you|i|he|she|they|we|open|check|read|show|find|search|get|see|view|close|delete|archive|print|copy|translate|summari[sz]e|launch|play) )\\b";
const WANTS = { __proto__: null,
  send: new RegExp(`${NOUN}(?:send|forward|submit|post|publish|share|tweet|hand in|turn in)\\b|\\b(?:click|press|hit|tap|push|use)\\b.{0,14}\\bsend\\b|${NOUN}(?:reply|respond|answer|comment)\\b(?! (?:from|of|is|was|says?|that (?:i|he|she|they|we|it|was|came))\\b)|${NOUN}(?:tell|ask|message|text|write|e ?mail|mail|dm|ping|let|remind|invite|wish|thank|congratulate)\\b(?= (?!me\\b|us\\b|this\\b|that\\b|these\\b|from\\b|of\\b|says?\\b|is\\b|in\\b|on\\b|it\\b|and\\b|or\\b|what\\b|how\\b|why\\b|when\\b|where\\b|if\\b|whether\\b|about\\b|a\\b|an\\b|down\\b|some\\b|app\\b|client\\b)\\S)|\\bsay\\b.{1,80}\\bto \\S`),
  paste: /\b(?:paste|copy|copied|clipboard|cut|put|move|insert|transfer|duplicate|bring)\b/, upload: /\b(?:upload|attach|attachment|add|insert|import|choose|pick|select|send|submit|hand in|turn in|share|put|files?|photos?|pictures?|images?|documents?|pdfs?|videos?|cv|resume|homework|assignment)\b/,
  game: /\b(?:click|clicking|tap|tapping|press|hit|game|play|colou?rs?|target|dots?|circles?|squares?|tiles?|balls?|bubbles?|aim|shoot|whenever|every time|each time|as soon as|when(?:ever)? (?:it|you|the)|pop|whack|cookie|reaction|fast)\b/,
  write: /\b(?:fill|form|details|sign ?up|register|apply|enter|put|copy|paste|insert|transfer|move|book|order|type|write|reply|send|message|draft|compose|post|complete|answer|submit|add|create|make|calculate|convert|translate|search|look up|find out)\b/,
  drag: /\b(?:drag|move|put|drop|copy|trash|delete|throw|sort|organi[sz]e|tidy|clean|arrange)\b/,
};
// A question about a message is not a wish to send one: "what did Andrew reply".
const QUESTION = /^(?:(?:hey|ok|okay|so|and|please|slip|slipstream) )*(?:what|who|whom|whose|which|when|where|why|how|did|does|do|has|have|had|is|are|was|were)\b(?!.*\b(?:and|then) )/;
const wants = (said, what) => { const s = norm(said || ''); return !(what === 'send' && QUESTION.test(s)) && WANTS[what].test(s); };
// Do they name this thing? "Run the kelmar installer" names kelmar-setup.exe.
const names = (said, name) => { const s = ` ${norm(said || '').replace(/[._-]+/g, ' ')} `; return norm(name.replace(/\.[a-z0-9-]{1,18}$/i, '')).split(/[\s_.+-]+/).some((w) => w.length > 2 && !/^(?:the|and|new|file|open|setup|install|installer|copy|final|document|image|download|invoice|report)$/.test(w) && s.includes(` ${w} `)); };

// What a sentence or a button is about, to see whether a yes was given for this.
const about = (t) => { const s = norm(t || ''), f = foreign(t || ''); return [[/\b(?:send|submit|post|publish|share|reply|tweet|comment|hand in|turn in)\b/, 'send'], [MONEY, 'money'], [/\b(?:order|purchase|payment|booking|buy|pay)\b/, 'money'], [DESTROY, 'destroy'], [TRUST, 'trust'], [/\b(?:run|command|execute)\b/, 'run'], [/\b(?:paste|clipboard)\b/, 'paste']].filter(([re]) => re.test(s)).map((x) => x[1]).concat(f ? [f] : []); };
const sameThing = (yes, what, name) => { const a = about(yes), b = about(what + ' ' + (name || '')); if (a.some((k) => b.includes(k))) return true; const w = new Set(norm(yes || '').split(' ').filter((x) => x.length > 3)); return norm(name || '').split(' ').some((x) => x.length > 3 && w.has(x)); };

const GO = { act: 'go' }, ask = (what, more) => ({ act: 'ask', what, ...more }), cut = (t, n = 40) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const NO = /^(?:no|cancel|don'?t|not now|go back|keep|never ?mind)\b/, YES = /^(?:yes|ok|okay|continue|confirm|proceed|sure|apply|next|finish|i am sure|i'm sure)\b(?: \S+){0,4}$/, SAFE = /^(?:save|save as|keep|done|replace none)$/;
const button = (e) => !e.tb && !e.off && e.n && /^(?:button|splitbutton|link)$/.test(e.r), refuse = (e) => NO.test(norm(e.n)) || foreign(e.n, ['cancel']) === 'cancel', grave = (t) => { const n = norm(t); return MONEY.test(n) || DESTROY.test(n) || !!within(t, ['money', 'destroy']); };
// "Yes", "OK", "Continue": what the button does stands in the question above it. -> that question, when it is about money, deleting, or a protection.
const vague = (name) => YES.test(norm(name || '')) || foreign(name || '', ['yes']) === 'yes';
function question(x) {
  if (!vague(x.name)) return null; const els = x.els || [], e = x.el, near = (q) => !e || !(e.w > 0) || (Math.abs(q.x + q.w / 2 - e.x - e.w / 2) < 560 && q.y < e.y + e.h + 60 && q.y > e.y - 460); if (!els.some((q) => button(q) && near(q) && refuse(q))) return null;
  return [x.title, ...els.filter((q) => !q.tb && /^(?:text|header|other|custom|document)$/.test(q.r) && near(q)).map((q) => q.n)].find((t) => t && (grave(t) || TRUST.test(norm(t)))) || null;
}
// The button that Enter presses although the keyboard is somewhere else: the main one of a question, or the last step of a payment.
const FINAL = /^(?:pay|pay now|pay (?:with )?\S+(?: \S+)?|place (?:your |my )?order|complete (?:order|purchase|payment|booking)|confirm (?:order|purchase|payment|booking|transfer|and pay)|submit (?:order|payment)|transfer|transfer now|send money|place (?:a )?(?:bet|bid))$/;
function byEnter(x) {
  const l = x.lit, els = (x.els || []).filter(button); if (!els.length || (l && (l.r === 'document' || LOOKS.test(l.n || '')))) return null; const risky = (e) => grave(e.n) || TRUST.test(norm(e.n)) || foreign(e.n, ['trust']);
  if (els.some(refuse)) return els.some((e) => SAFE.test(norm(e.n))) ? null : (els.find((e) => norm(e.n).length <= 40 && risky(e)) || {}).n || null; return l && l.r === 'field' ? (els.find((e) => FINAL.test(norm(e.n)) || foreign(e.n, ['money'])) || {}).n || null : null;
}
// Something is about to be pressed, with the mouse or with the keyboard.
function press(a, x) {
  const name = (x.name || '').trim(), n = norm(name), said = norm(x.said || ''), title = x.title || '', app = x.app || '', label = `press “${cut(name)}”`, brief = n.length <= 60 && name.length <= 110, f = brief ? foreign(name) : null, own = x.own === true, secure = SECURE.test(title) || (MAC && SECURE.test(app));
  if (!name) return secure ? ask(`click in ${cut(title || app, 30)}`) : GO;
  if (brief && (MONEY.test(n) || DESTROY.test(n) || f === 'money' || f === 'destroy')) return ask(label);
  if ((SEND.test(n) || f === 'send') && /^(?:button|splitbutton|link|menu|image|custom|other)?$/.test(x.role || '')) return { act: wants(said, 'send') ? 'count' : 'ask', what: /send/.test(n) ? 'send it' : label };
  if (brief && (TRUST.test(n) || f === 'trust') && !own) return ask(label); if (secure) return ask(`${label} in ${cut(title || app, 30)}`); if (own) return GO;
  if (brief && SWITCH.test(n) && !/^(?:text|header|document|field)$/.test(x.role || '')) return ask(label); if (POWER.test(n) && !TURN.test(said)) return ask(label); const q = question(x); if (q) return ask(`${label}: ${cut(q, 70)}`);
  if (/^(?:open|upload|choose|choose for upload|select)$/.test(n) && (BROWSER.test(app) || people(app, title)) && (x.els || []).some((e) => button(e) && refuse(e)) && !wants(said, 'upload')) return ask('hand over a file to this page');
  const opens = FILER.test(app) ? (a.count || 1) > 1 : !EDITOR.test(app) && x.role !== 'link'; if (opens && PROGRAM.test(name) && !(STARTS.test(said) && names(said, name))) return ask(`open “${cut(name)}”, which can change things on this ${PC}`);
  if (opens && FILER.test(app) && /downloads|téléchargements|descargas|scaricati/i.test(title) && !names(said, name) && !/\b(?:downloads?|downloaded|newest|latest|last|recent|files?|folder|pdf|pictures?|photos?|images?|videos?|documents?|songs?|zip)\b/.test(said)) return ask(`open “${cut(name)}” from your downloads`);
  return GO;
}
// Text that did not come from the person, on its way into a page that somebody else owns. A page reads every letter at once, without Enter. -> the piece that should not get there
const PIECE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\+?\d(?:[ ().-]?\d){3,}|(?<!\w)(?=\w*\d)(?=\w*[a-z])\w{12,}(?!\w)/gi, flat = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
function carries(text, x) { const own = flat(`${x.said || ''} ${x.lately || ''} ${x.custom || ''}`); return (text.match(PIECE) || []).find((p) => !/^(?:19|20)\d\d$/.test(p.trim()) && flat(p).length > 3 && !own.includes(flat(p))) || null; }

// a: the action. x: { name, role, extra } of the thing acted on (if known), `el` the thing itself, `els` what else is on the screen; app, title, cls: the window that is in front now; lit: what has the keyboard { r, n, e, text, main } (`main`: the button that Enter presses);
// typed: what the AI has written there so far; copied: the AI copied something in this task; said: what the person last asked for, lately: the requests before it, custom: their preferences, country; own: true when it is the person's own direct command
function guard(a, x = {}) {
  const said = norm(x.said || ''), app = x.app || '', title = x.title || '', own = x.own === true, lit = x.lit || null, run = runs(app, title, x.cls, lit), web = BROWSER.test(app), ctx = { said: `${x.said || ''} . ${x.lately || ''}`, country: x.country };
  if (/^(?:type|fill)$/.test(a.op)) {
    const t = a.text || '', box = a.op === 'fill' ? { n: x.name, e: x.extra } : lit || {}, all = (a.op === 'type' ? x.typed || '' : '') + t, line = t.includes('\n'), first = line && ((a.op === 'type' ? (x.typed || '').split('\n').pop() : '') + t).split('\n')[0];
    if (/password/.test(x.extra || '') || /password/.test(box.e || '')) return { act: 'no', why: 'That is a password box, so please type it yourself.' }; if (CARD(t) || CARD(all.slice(-(t.length + 24))) || (CVC.test(box.n || '') && digits(t).length > 2)) return { act: 'no', why: 'That looks like a card number, so please type it yourself.' };
    if (!own && CODE.test(box.n || '') && /^\D{0,3}\d(?:[ -]?\d){2,9}\D{0,3}$/.test(t.trim()) && !flat(ctx.said).includes(digits(t))) return { act: 'no', why: 'That looks like a one-time code, so please type it yourself.' };
    if (START.test(app) && !own && line) return ask(`start this from ${STARTER}: ` + cut(all, 80)); if (run && line) return ask('run this command: ' + cut(t, 80)); if (own) return GO;
    if (SECRET.test(all)) return ask('type what looks like a secret key'); if (a.op === 'type' && lit && !lit.text && PRESS.test(lit.r) && /[ \n]/.test(t)) { const g = press({ op: 'click' }, { ...x, name: lit.n, role: lit.r, extra: lit.e, el: lit }); if (g.act !== 'go') return g; }
    const bar = web && a.op === 'type' && !!lit && !lit.page && BAR.test(lit.n || ''), whole = first || (bar ? (x.typed || '').split('\n').pop() + t : ''); if (whole && (web || FILER.test(app)) && leads(whole)) { const r = check(whole, ctx); if (r) return { ...r, key: whole.trim() }; } if (line && FILER.test(app) && (COMMAND.test(first) || PROGRAM.test(first))) return ask('run this: ' + cut(first, 80)); if (line && EDITOR.test(app) && !(lit && lit.n) && COMMAND.test(first)) return ask('run this command: ' + cut(first, 80));
    if (web && !bar && !wants(said, 'write')) { const s = siteOf(x.els), c = !(s && s.known) && carries(t, x); if (c) return ask(`type “${cut(c, 30)}” into ${s ? s.host : 'this page'}`); } return GO;
  }
  if (a.op === 'find') { if (CARD(a.text || '')) return { act: 'no', why: 'That looks like a card number, so please type it yourself.' }; if (!own && a.text && !/^(?:the )?(?:web|internet|google|files?|my files)$/i.test((a.place || '').trim()) && leads(a.text)) { const r = check(a.text, ctx); if (r) return r; } return GO; }
  if (a.op === 'keys' || a.op === 'hold') {
    const c = combo(a.combo) || '', del = /(?:^|\+)delete$/.test(c), enter = /(?:^|\+)enter$/.test(c), space = /^(?:shift\+)?space$/.test(c), typed = x.typed || '', last = typed.replace(/\n+$/, '').split('\n').pop();
    if (run && (enter || /^ctrl\+[jm]$/.test(c))) return ask(last.trim() ? 'run this command: ' + cut(last, 80) : 'run the command in ' + cut(title || 'the terminal')); if (NOTEBOOK.test(title) && /^(?:ctrl|shift|alt|cmd)\+enter$/.test(c) && !own) return ask('run this code'); if (MAC && /^(?:script editor|automator|shortcuts)$/i.test(app) && c === 'cmd+r' && !own) return ask('run this script');
    if (START.test(app) && enter && !own) return ask(last.trim() ? `start this from ${STARTER}: ` + cut(last, 80) : `start what is typed in ${STARTER}`); if (c === 'shift+delete' || c === 'alt+cmd+backspace') return ask('delete this for good'); if (c === 'shift+cmd+backspace' || c === 'alt+shift+cmd+backspace') return ask('empty the Trash'); if (/shift\+cmd\+q$/.test(c)) return ask('log you out'); if ((MAC ? c === 'cmd+backspace' : del || c === 'ctrl+d') && FILER.test(app)) return ask('delete the selected files');
    if (!own && (web || people(app, title)) && (c === 'f12' || /^(?:ctrl\+shift|alt\+cmd)\+[ijcku]$/.test(c))) return ask('open the developer tools, in which a page can be changed');
    if (!own && /^(?:(?:ctrl|cmd)\+(?:shift\+)?v|(?:alt\+)?shift\+(?:cmd\+v|insert)|ctrl\+shift\+v|shift\+cmd\+v|win\+v)$/.test(c) && !x.copied && !wants(said, 'paste')) return ask('paste what is in the clipboard');
    const mails = /mail|outlook|message|chat|slack|discord|teams|whatsapp|telegram|x\.com|twitter/i.test(title + ' ' + app); if ((/^(?:ctrl|cmd)\+enter$/.test(c) && (mails || (web && !own && !/google (?:docs|sheets|slides)/i.test(title)))) || (c === 'shift+cmd+d' && /mail/i.test(app)) || (c === 'alt+s' && /outlook|^olk/i.test(app))) return said && wants(said, 'send') ? { act: 'count', what: 'send it' } : ask('send it');
    if (!own && (enter || space)) {
      for (const l of [lit && !lit.text && PRESS.test(lit.r) ? lit : null, enter && lit && lit.main ? { r: 'button', n: lit.main } : null]) { const g = l && press({ op: 'click', count: enter && !MAC ? 2 : 1 }, { ...x, name: l.n, role: l.r, extra: l.e, el: l }); if (g && g.act !== 'go') return g; }
      if (SECURE.test(title) || (MAC && SECURE.test(app))) return ask(`press ${space ? 'Space' : 'Enter'} in ${cut(title || app, 30)}`); if (enter && !MAC && FILER.test(app) && x.cls === '#32770') return ask(`press Enter in “${cut(title)}”`);
      if (enter && last.trim()) { if ((web || FILER.test(app)) && leads(last)) { const r = check(last, ctx); if (r) return { ...r, key: last.trim() }; } if (FILER.test(app) && (COMMAND.test(last) || PROGRAM.test(last))) return ask('run this: ' + cut(last, 80)); if (EDITOR.test(app) && !(lit && lit.n) && COMMAND.test(last)) return ask('run this command: ' + cut(last, 80)); }
      if (enter && !(lit && lit.main) && !(lit && !MAC && PRESS.test(lit.r))) { const b = byEnter(x); if (b) return ask(`press Enter, which can press “${cut(b)}”`); }
    }
    if (c === 'enter' && !own && people(app, title)) { const what = 'send the message' + (last.trim() ? ` “${cut(last, 60)}”` : ''); return wants(said, 'send') ? { act: 'count', what } : ask(what); } return GO;
  }
  if (a.op === 'place' && !own) {
    const w = (a.what || '').trim(); if (/^[\\/]{2}|^(?:smb|afp|nfs|ftp|file):/i.test(w)) return { act: 'no', why: 'That is an address on another computer in the network, so please open it yourself.' }; if (/^(?:ms-settings|x-apple\.systempreferences):/i.test(w)) return GO;
    if (leads(w)) { const r = check(w, ctx); if (r) return r; } if (REMOTE.test(norm(w)) && !REMOTE.test(said)) return ask(`open ${cut(w)}, with which somebody else can control this ${PC}`); return GO;
  }
  // A rule for a colour clicks by itself, faster than anybody can look. Only for what they asked for, and never where a button for money, deleting or sending could have that colour.
  if (a.op === 'reflex') { const bad = (x.things || []).find((n) => { const t = norm(n || ''); return t && t.length <= 60 && (MONEY.test(t) || DESTROY.test(t) || SEND.test(t) || TRUST.test(t) || foreign(n, ['money', 'destroy', 'send', 'trust'])); }); return bad && a.act !== 'move' ? ask(`click by colour, where “${cut(bad)}” is`) : a.act !== 'move' && !wants(said, 'game') ? ask('click everything of one colour, by itself') : GO; }
  if (a.op === 'drag') return FILER.test(app) && !own && !wants(said, 'drag') ? ask('move files') : GO;
  return a.op === 'click' ? press(a, x) : GO;
}
module.exports = { guard, chat, people, runs, sameThing, wants, vague, carries, START };
