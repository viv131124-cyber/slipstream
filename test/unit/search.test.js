// What people say when they look for something, and where it should be looked for. The app they name is the one that is used, never the browser instead.
const test = require('node:test'), assert = require('node:assert'); const { parse } = require('../../app/core/intents'), { named, isIn } = require('../../app/core/where');
const apps = ['WhatsApp', 'Opera GX Browser', 'Spotify', 'Telegram Desktop', 'Microsoft Teams', 'Outlook (new)', 'Word', 'Excel', 'Settings', 'File Explorer', 'Microsoft Store', 'Discord', 'Notepad', 'Windows Security', 'Steam', 'Google Chrome', 'Clock', 'Photos', 'Calculator', 'Paint'].map((n) => ({ n, a: 'id:' + n }));
const short = (s) => s.op === 'find' ? `find in ${s.where.name}: ${s.text}`.trim() : s.op === 'open' ? 'open ' + s.url : s.op === 'tell' ? 'ask which app' : `${s.op} ${s.name || s.combo || s.what || s.dir || s.text || ''}`.trim();
const run = (t, extra) => { const r = parse(t, { apps, windows: [], els: [], country: 'AE', ...extra }); return r.steps.map(short).join(' | ') + (r.rest ? (r.steps.length ? ' | ' : '') + 'AI' : ''); };
const T = (name, extra, table) => test(name, () => { const bad = []; for (const [said, want] of table) { const got = run(said, extra); if (got !== want) bad.push(`"${said}"\n     got  ${got}\n     want ${want}`); } assert.equal(bad.length, 0, '\n' + bad.join('\n')); });

T('the app they name is the one that is searched', {}, [
  ['search for my messages in WhatsApp', 'find in WhatsApp:'],
  ['Search for my WhatsApp messages.', 'find in WhatsApp:'],
  ['search my WhatsApp messages', 'find in WhatsApp:'],
  ['Search for my messages in What\'s App.', 'find in WhatsApp:'],
  ['search for my messages in what\'s up', 'find in WhatsApp:'],
  ['search for some messages', 'find in WhatsApp:'],
  ['search for my messages', 'find in WhatsApp:'],
  ['search for my messages from Andrew in WhatsApp', 'find in WhatsApp: Andrew'],
  ['search WhatsApp for Andrew', 'find in WhatsApp: Andrew'],
  ['search for Andrew on WhatsApp', 'find in WhatsApp: Andrew'],
  ['search my WhatsApp for the party', 'find in WhatsApp: party'],
  ['search my WhatsApp messages for dinner on Friday', 'find in WhatsApp: dinner on Friday'],
  ['find my messages from mum in WhatsApp', 'find in WhatsApp: mum'],
  ['look for my messages in WhatsApp', 'find in WhatsApp:'],
  ['look through my WhatsApp messages', 'find in WhatsApp:'],
  ['look through my WhatsApp chats for the address', 'find in WhatsApp: address'],
  ['in WhatsApp, search for mum', 'find in WhatsApp: mum'],
  ['open WhatsApp and search for Andrew', 'launch WhatsApp | find in WhatsApp: Andrew'],
  ['open WhatsApp and search for my messages', 'launch WhatsApp | find in WhatsApp:'],
  ['go to WhatsApp and look for the football group', 'launch WhatsApp | find in WhatsApp: football group'],
  ['search for my messages from Andrew about the party in WhatsApp', 'find in WhatsApp: Andrew'],
  ['search for lofi beats on Spotify', 'open spotify:search:lofi%20beats'],
  ['search for low fiber beets on Spotify', 'open spotify:search:lofi%20beats'], ['Search for Lofy Beets on Spotify.', 'open spotify:search:lofi%20beats'], ['Search for LFI Beats on Spotify.', 'open spotify:search:lofi%20beats'], ['Search for Lofi Bees on Spotify.', 'open spotify:search:lofi%20beats'], ['search for low five beats on Spotify', 'open spotify:search:lofi%20beats'], ['search for lowfy music on YouTube', 'open https://www.youtube.com/results?search_query=lofi%20music'], ['search for Lofi hip hop on Spotify', 'open spotify:search:lofi%20hip%20hop'], ['search for low fiber foods', 'open https://www.google.com/search?q=low%20fiber%20foods'], ['search for low on Spotify', 'open spotify:search:low'],
  ['search Spotify for Adele', 'open spotify:search:Adele'],
  ['search for songs by Adele', 'open spotify:search:Adele'],
  ['search for lofi on YouTube', 'open https://www.youtube.com/results?search_query=lofi'],
  ['search YouTube for cat videos', 'open https://www.youtube.com/results?search_query=cat%20videos'],
  ['look up piano lessons on YouTube', 'open https://www.youtube.com/results?search_query=piano%20lessons'],
  ['search for shoes on Amazon', 'open https://www.amazon.ae/s?k=shoes'],
  ['search Amazon for headphones', 'open https://www.amazon.ae/s?k=headphones'],
  ['search for emails from school', 'ask which app'],
  ['search my Gmail for the invoice', 'open https://mail.google.com/mail/u/0/#search/invoice'],
  ['search for the invoice in my email', 'ask which app'],
  ['search for a file called homework', 'find in your files: homework'],
  ['search my files for homework', 'find in your files: homework'],
  ['search for bluetooth in settings', 'find in Settings: bluetooth'],
  ['search for Minecraft in the Microsoft Store', 'open ms-windows-store://search/?query=Minecraft'],
  ['search for flights to London in May', 'open https://www.google.com/search?q=flights%20to%20London%20in%20May'],
  ['search for restaurants in Dubai Marina', 'open https://www.google.com/search?q=restaurants%20in%20Dubai%20Marina'],
  ['Google the weather', 'open https://www.google.com/search?q=the%20weather'],
  ['google how to copy and paste', 'open https://www.google.com/search?q=how%20to%20copy%20and%20paste'],
  ['search for how to find and open a zip file', 'open https://www.google.com/search?q=how%20to%20find%20and%20open%20a%20zip%20file'],
  ['search the web for WhatsApp news', 'open https://www.google.com/search?q=WhatsApp%20news'],
  ['search for whatsapp', 'launch WhatsApp'],
  ['search for YouTube for kids', 'open https://www.google.com/search?q=YouTube%20for%20kids'],
  ['search for cats in Chrome', 'find in Google Chrome: cats'],
  ['search for the word budget on this page', 'find in this page: budget'],
  ['search for the blue folder in this window', 'AI'],
  ['search for chat GPT', 'open https://www.google.com/search?q=chat%20GPT'],
  ['search for text to speech software', 'open https://www.google.com/search?q=text%20to%20speech%20software'],
  ['search for message board software', 'open https://www.google.com/search?q=message%20board%20software'],
  ['open my WhatsApp messages', 'launch WhatsApp'],
  ['go to my WhatsApp messages', 'launch WhatsApp'],
  ['show me my messages', 'launch WhatsApp'],
  ['open my messages', 'launch WhatsApp'],
  ['go to WhatsApp', 'launch WhatsApp'],
  ['open WhatsApp', 'launch WhatsApp'],
  ['open WhatsApp web', 'open https://web.whatsapp.com'],
  ['visit the WhatsApp website', 'open https://web.whatsapp.com'],
  ['check my WhatsApp messages', 'launch WhatsApp'],
  ['read my WhatsApp messages', 'launch WhatsApp'],
  ['go to YouTube', 'open https://www.youtube.com'],
  ['open my browser', 'open https://www.google.com'],
  ['reply to Andrew on WhatsApp that I am late', 'AI'],
  ['send mum a WhatsApp saying I am on my way', 'AI'],
  ['write a poem in Notepad', 'AI'],
  ['message Andrew on Discord', 'AI'],
  ['play some jazz on Spotify', 'AI'],
  ['how do I do this in Excel', 'AI'],
  ['find the cheapest flight', 'AI'],
  ['search for my phone number', 'open https://www.google.com/search?q=my%20phone%20number'],
  ['search', 'AI'],
  ['search for', 'AI'],
  ['look at this', 'AI'],
  ['find Andrew', 'AI'],
  ['find Andrew in WhatsApp', 'find in WhatsApp: Andrew'],
  ['in WhatsApp search for my messages', 'find in WhatsApp:'],
  ['search for Andrew in my messages', 'find in WhatsApp: Andrew'],
  ['search for messages in the WhatsApp app', 'find in WhatsApp:'],
  ['can you search for my messages in WhatsApp please', 'find in WhatsApp:'],
  ['I want you to search for my messages in WhatsApp', 'find in WhatsApp:'],
  ['search up my messages in WhatsApp', 'find in WhatsApp:'],
  ['search my messages in WhatsApp', 'find in WhatsApp:'],
  ['search my messages on WhatsApp for Andrew', 'find in WhatsApp: Andrew'],
  ['search in WhatsApp for my messages with Andrew', 'find in WhatsApp: Andrew'],
  ['open up WhatsApp and search for mum\'s message', 'launch WhatsApp | find in WhatsApp: mum'],
  ['find the message from mum in WhatsApp', 'find in WhatsApp: mum'],
  ['search WhatsApp', 'find in WhatsApp:'],
  ['search in WhatsApp', 'find in WhatsApp:'],
  ['go on WhatsApp and search for Andrew', 'launch WhatsApp | find in WhatsApp: Andrew'],
  ['go into WhatsApp and search for Andrew', 'launch WhatsApp | find in WhatsApp: Andrew'],
  ['use WhatsApp to search for Andrew', 'find in WhatsApp: Andrew'],
  ['go on YouTube and search for lofi', 'open https://www.youtube.com | open https://www.youtube.com/results?search_query=lofi'],
  ['go on WhatsApp', 'launch WhatsApp'],
  ['search for Andrew\'s messages in WhatsApp', 'find in WhatsApp: Andrew'],
  ['search for the messages Andrew sent me in WhatsApp', 'find in WhatsApp: Andrew'],
  ['search for my chat with mum in WhatsApp', 'find in WhatsApp: mum'],
  ['search for my messages with mum', 'find in WhatsApp: mum'],
  ['search for my group chats in WhatsApp', 'find in WhatsApp:'],
  ['Search for my messages on Discord.', 'find in Discord:'],
  ['search for my friend Andrew on Instagram', 'find in Instagram: Andrew'],
  ['search for WhatsApp messages', 'find in WhatsApp:'],
  ['search for messages on WhatsApp and open the first one', 'find in WhatsApp: | AI'],
  ['search for my DMs on Instagram', 'find in Instagram:'],
  ['search for the song Hello', 'open spotify:search:Hello'],
  ['search for my playlist on Spotify', 'find in Spotify:'],
  ['search for my playlists', 'find in Spotify:'],
  ['look at my WhatsApp messages', 'launch WhatsApp'],
  ['look at my WhatsApp', 'launch WhatsApp'],
]);
T('with the AI: what needs thinking goes to it, and the app is opened at once', { ai: true }, [
  ['search for my messages from Andrew about the party in WhatsApp', 'launch WhatsApp | AI'],
  ['search for emails from school', 'AI'],
  ['search for the invoice in my email', 'AI'],
  ['search for whatsapp', 'AI'],
  ['check my WhatsApp messages', 'launch WhatsApp | AI'],
  ['read my WhatsApp messages', 'launch WhatsApp | AI'],
  ['reply to Andrew on WhatsApp that I am late', 'launch WhatsApp | AI'],
  ['send mum a WhatsApp saying I am on my way', 'launch WhatsApp | AI'],
  ['write a poem in Notepad', 'launch Notepad | AI'],
  ['message Andrew on Discord', 'launch Discord | AI'],
  ['play some jazz on Spotify', 'launch Spotify | AI'],
  ['search for my phone number', 'AI'],
  ['search for the messages Andrew sent me in WhatsApp', 'find in WhatsApp: Andrew'],
  ['search for the messages Andrew sent me about the trip in WhatsApp', 'launch WhatsApp | AI'],
  ['how do I search for my messages in WhatsApp', 'AI'],
  ['look at my WhatsApp messages', 'launch WhatsApp | AI'],
]);
T('the name of the app was heard wrong', {}, [
  ['Search for my messages from Andrew Invats App.', 'find in WhatsApp: Andrew'],
  ['Search for my messages from Andrew in Wasab.', 'find in WhatsApp: Andrew'],
  ['Parts app search for Mum.', 'find in WhatsApp: Mum'],
  ['In what\'s I\'ve searched for mom.', 'find in WhatsApp: mom'],
  ['Invats app search for Mum', 'find in WhatsApp: Mum'],
  ['Search for my Hearts App messages', 'find in WhatsApp:'],
  ['Search for MyV Hearts app messages.', 'find in WhatsApp:'],
  ['Search for my messages in Varts app.', 'find in WhatsApp:'],
  ['Search Gart\'s app for the Football Group.', 'find in WhatsApp: Football Group'],
  ['Open Vart\'s app and search for Andrew.', 'launch WhatsApp | find in WhatsApp: Andrew'],
  ['Search for Bluetooth and settings.', 'find in Settings: Bluetooth'],
  ['Search for Bluetoothin settings.', 'find in Settings: Bluetooth'],
  ['search for my messages WhatsApp', 'find in WhatsApp:'],
  ['search for news about WhatsApp', 'open https://www.google.com/search?q=news%20about%20WhatsApp'],
  ['search for the best photos app', 'open https://www.google.com/search?q=the%20best%20photos%20app'],
  ['search for a notes app', 'launch Notepad'],
  ['search for hotels in Istanbul', 'open https://www.google.com/search?q=hotels%20in%20Istanbul'],
  ['search for things to do in Berlin in summer', 'open https://www.google.com/search?q=things%20to%20do%20in%20Berlin%20in%20summer'],
  ['search for a dentist in Discovery Gardens', 'open https://www.google.com/search?q=a%20dentist%20in%20Discovery%20Gardens'],
  ['search for schools in the Marina', 'open https://www.google.com/search?q=schools%20in%20the%20Marina'],
  ['search for music in the park', 'open https://www.google.com/search?q=music%20in%20the%20park'],
  ['search for a word in the dictionary', 'open https://www.google.com/search?q=a%20word%20in%20the%20dictionary'],
  ['search for jobs in teams', 'find in Microsoft Teams: jobs'],
  ['search for how to use WhatsApp', 'open https://www.google.com/search?q=how%20to%20use%20WhatsApp'],
  ['search for the difference between Discord and Telegram', 'find in Telegram Desktop: difference between Discord'],
  ['search for restaurants on the beach', 'open https://www.google.com/search?q=restaurants%20on%20the%20beach'],
  ['search for a gift for my mum', 'open https://www.google.com/search?q=a%20gift%20for%20my%20mum'],
  ['search for my school', 'open https://www.google.com/search?q=my%20school'],
  ['open Hearts app', 'launch WhatsApp'],
  ['Search once app for the football group.', 'find in WhatsApp: football group'],
  ['Search once out for the football group.', 'find in WhatsApp: football group'],
  ['Search for Bluetooth Vin settings.', 'find in Settings: Bluetooth'],
  ['Search for Bluetooth then settings.', 'find in Settings: Bluetooth'],
  ['search for once upon a time', 'open https://www.google.com/search?q=once%20upon%20a%20time'],
  ["search for what's out in cinemas", "open https://www.google.com/search?q=what's%20out%20in%20cinemas"],
  ['Search for my messages from Andrew in Wazab.', 'find in WhatsApp: Andrew'],
  ['search for cats in the maps app', 'open https://www.google.com/maps/search/cats'],
]);

const at = (key, age = 1000) => ({ last: { ...named(key, { apps }), age } });
T('after an app was opened, a search means that app', at('whatsapp'), [['and search for Andrew', 'find in WhatsApp: Andrew'], ['search for Andrew', 'find in WhatsApp: Andrew'], ['can search for Andrew.', 'find in WhatsApp: Andrew'], ['and search for flights to London on Google', 'open https://www.google.com/search?q=flights%20to%20London'], ['and search YouTube for lofi', 'open https://www.youtube.com/results?search_query=lofi']]);
T('but not for ever', at('whatsapp', 20000), [['search for Andrew', 'open https://www.google.com/search?q=Andrew']]);
T('nor in an app that has nothing to search in', at('notepad'), [['search for flights to London', 'open https://www.google.com/search?q=flights%20to%20London']]);

const before = (text, asked, place = null) => ({ before: { text, place, asked, t: 0 } });
test('the place may still follow, or be the answer to a question', () => {
  const wa = named('whatsapp', { apps }), B = [[before('search for my messages', null, wa), 'on Discord', 'find in Discord:'], [before('search for Andrew'), 'in WhatsApp', 'find in WhatsApp: Andrew'], [before('search for my messages', 'where'), 'WhatsApp', 'find in WhatsApp:'], [before('search for my messages from Andrew', 'where'), 'in Telegram', 'find in Telegram Desktop: Andrew'], [before('search for my messages in WhatsApp', 'what', wa), 'Andrew', 'find in WhatsApp: Andrew'], [before('search for my messages in WhatsApp', 'what', wa), 'scroll down', 'scroll down'], [before('search for my messages in WhatsApp', 'what', wa), 'stop', 'control stop']];
  const bad = B.filter(([c, said, want]) => run(said, c) !== want).map(([c, said, want]) => `"${c.before.text}" ... "${said}": got ${run(said, c)}, want ${want}`); assert.equal(bad.length, 0, '\n' + bad.join('\n'));
});
test('the app in front is searched when they name none', () => { assert.equal(run('search for Andrew', { title: 'WhatsApp', exe: 'WhatsApp.exe' }), 'find in WhatsApp: Andrew'); assert.equal(run('search for my messages', { title: 'Telegram (3)', exe: 'Telegram.exe' }), 'find in Telegram Desktop:'); assert.equal(run('search for flights', { title: 'Notes - Notepad', exe: 'Notepad.exe' }), 'open https://www.google.com/search?q=flights'); });
test('without the app: its website, and without any chat app: a question', () => { const few = apps.filter((a) => !/WhatsApp|Discord|Telegram|Spotify/.test(a.n)); assert.equal(run('search for my messages in WhatsApp', { apps: few }), 'find in WhatsApp:'); const p = named('whatsapp', { apps: few }); assert.equal(p.kind, 'site'); assert.equal(p.url, 'https://web.whatsapp.com'); assert.equal(run('search for my messages', { apps: few }), 'ask which app'); });
test('which window belongs to an app', () => {
  const wa = named('whatsapp', { apps }), yes = [{ title: 'WhatsApp', exe: 'WhatsApp.exe' }, { title: 'WhatsApp', exe: 'ApplicationFrameHost.exe' }, { title: '(3) WhatsApp - Google Chrome', exe: 'chrome.exe' }, { title: 'WhatsApp - Opera', exe: 'opera.exe' }, { title: 'WhatsApp', exe: 'WhatsApp.Root.exe' }], no = [{ title: 'how to use WhatsApp - Google Search - Opera', exe: 'opera.exe' }, { title: 'WhatsApp', exe: 'explorer.exe' }, { title: 'WhatsApp notes.txt - Notepad', exe: 'Notepad.exe' }];
  for (const w of yes) assert.ok(isIn(w, wa), 'should be: ' + JSON.stringify(w)); for (const w of no) assert.ok(!isIn(w, wa), 'should not be: ' + JSON.stringify(w));
});

// Said to the first test build, which opened the browser each time.
const MESSAGES = ['look for my messages', 'Look for my messages.', 'look for messages', 'look for some messages', 'look for a message', 'look through my messages', 'look up my messages', 'look for the messages', 'look for my chats', 'search for my messages', 'search for some messages', 'search for a message', 'find my messages', 'can you look for my messages', 'I want to look for my messages', 'I want you to look for my messages', 'I said look for my messages', 'No, look for my messages.', 'no no look for my messages', 'not Google, look for my messages', 'not in Opera, look for my messages'];
for (const ai of [false, true]) T(`"look for my messages" opens the messages, however it is said${ai ? ', with the AI' : ''}`, { ai }, MESSAGES.map((t) => [t, 'find in WhatsApp:']));
for (const ai of [false, true]) T(`and with the name of the app${ai ? ', with the AI' : ''}`, { ai }, ['look for my messages in WhatsApp', 'look for my WhatsApp messages', 'I said look for my messages in WhatsApp', 'No, look for my messages in WhatsApp.', 'no, not in Opera, search for my messages in WhatsApp', 'I need to find my messages in WhatsApp', "I'm trying to find my messages in WhatsApp", 'let me search for my messages on WhatsApp'].map((t) => [t, 'find in WhatsApp:']));
test('without any app for messages it asks, and never searches the web for them', () => { const few = ['Opera GX Browser', 'Notepad', 'Settings', 'File Explorer', 'Microsoft Teams', 'Outlook (new)'].map((n) => ({ n, a: n })); for (const t of MESSAGES) { assert.equal(run(t, { apps: few }), 'ask which app', t); assert.equal(run(t, { apps: few, ai: true }).replace(/^.* \| /, ''), 'AI', t); assert.equal(run(t, { apps: few, windows: [{ title: '(3) WhatsApp - Opera', exe: 'opera.exe', hwnd: 5 }] }), 'find in WhatsApp:', t); } });
test('a wrong search can be corrected with a few words', () => { const before = { text: 'search for my messages', place: null, asked: null, age: 9000 }; for (const t of ['No, in WhatsApp.', 'no, WhatsApp', 'not Google, WhatsApp', 'not in Opera, in WhatsApp', 'I said in WhatsApp', 'I meant WhatsApp', 'no, use WhatsApp']) assert.equal(run(t, { before }), 'find in WhatsApp:', t); for (const t of ['no', 'no stop', 'not bad', 'no, Notepad', 'no thanks']) assert.doesNotMatch(run(t, { before }), /find/, t); assert.equal(run('in WhatsApp', { before }), 'AI'); assert.equal(run('in WhatsApp', { before: { ...before, age: 2000 } }), 'find in WhatsApp:'); });
T('their own work is looked for on this PC, and the words on a page on that page', {}, [
  ['look for my homework', 'find in your files: homework'],
  ['search for my science project', 'find in your files: science project'],
  ['find my CV', 'find in your files: CV'],
  ['search this page for price', 'find in this page: price'],
  ['look through this document for the total', 'find in this page: total'],
  ['search for homework help', 'open https://www.google.com/search?q=homework%20help'],
]);

// What was used a moment ago is meant only for things that can be there: right after the browser, "my messages" are still not in the browser.
for (const ai of [false, true]) for (const [last, l] of Object.entries({
  'opera gx': [['search for my messages', 'find in WhatsApp:'], ['search for some messages', 'find in WhatsApp:'], ['search for my messages from Andrew', 'find in WhatsApp: Andrew'], ['search for a file called homework', 'find in your files: homework'], ['find my music', 'find in Spotify:'], ['search for cat videos', 'find in Opera GX Browser: cat videos']],
  whatsapp: [['search for a file called homework', 'find in your files: homework'], ['search for my homework', 'find in your files: homework'], ['search for my messages', 'find in WhatsApp:'], ['search for Andrew', 'find in WhatsApp: Andrew']],
  spotify: [['search for my messages from mum', 'find in WhatsApp: mum'], ['find my music', 'find in Spotify:']],
  'my files': [['search for my messages', 'find in WhatsApp:'], ['search for Andrew', 'find in your files: Andrew']],
})) T(`right after using ${last}${ai ? ', with the AI' : ''}`, { ai, last: { ...named(last, { apps }), age: 1500 } }, l);
// "My email" is whatever they really use: Outlook comes with Windows, so having it says nothing.
test('"my email" means the mail that is open', () => {
  const have = ['WhatsApp', 'Opera GX Browser', 'Outlook', 'Spotify', 'File Explorer'].map((n) => ({ n, a: n })), say = ['search my email for the bank', 'search for the bank in my email', 'in my email search for the bank', 'look in my mail for the bank', 'search my inbox for the bank'];
  const open = (title, exe) => ({ apps: have, windows: [{ title, exe, hwnd: 5 }] });
  for (const t of say) { assert.match(run(t, open('Inbox (3) - someone@example.com - Gmail - Opera', 'opera.exe')), /mail\.google\.com.*bank/, t); assert.equal(run(t, open('Mail - Someone - Outlook', 'olk.exe')), 'find in Outlook: bank', t); assert.equal(run(t, { apps: have }), 'ask which app', t); assert.equal(run(t, { apps: have, ai: true }).replace(/^.* \| /, ''), 'AI', t); assert.equal(run(t, { apps: [...have, { n: 'Thunderbird', a: 'tb' }] }), 'find in Thunderbird: bank', t); }
});

test('a program is recognized by its own name, whatever its window is called', () => {
  const is = (exe, key, title = 'a song') => isIn({ exe, title }, { key }); for (const [exe, key] of [['Spotify.exe', 'spotify'], ['WhatsApp.exe', 'whatsapp'], ['WhatsApp.Root.exe', 'whatsapp'], ['Discord.exe', 'discord'], ['DiscordPTB.exe', 'discord'], ['Telegram.exe', 'telegram'], ['Notepad.exe', 'notepad'], ['notepad++.exe', 'notepad plus plus'], ['WINWORD.EXE', 'word'], ['EXCEL.EXE', 'excel'], ['Code.exe', 'visual studio code'], ['CalculatorApp.exe', 'calculator'], ['olk.exe', 'outlook'], ['ms-teams.exe', 'microsoft teams'], ['LINE.exe', 'line'], ['steamwebhelper.exe', 'steam'], ['explorer.exe', 'file explorer']]) assert.ok(is(exe, key), `${exe} is ${key}`);
  for (const [exe, key] of [['WordPad.exe', 'word'], ['notepad++.exe', 'notepad'], ['Linear.exe', 'line'], ['Notion Calendar.exe', 'notion'], ['chrome.exe', 'spotify'], ['X.exe', 'x']]) assert.ok(!is(exe, key), `${exe} is not ${key}`);
});
const OPEN = [{ hwnd: 1, title: 'YouTube - Google Chrome', exe: 'chrome.exe', front: true }, { hwnd: 2, title: 'Daft Punk - One More Time', exe: 'Spotify.exe' }, { hwnd: 3, title: 'essay.txt - Notepad', exe: 'Notepad.exe' }, { hwnd: 4, title: 'WhatsApp', exe: 'WhatsApp.Root.exe' }, { hwnd: 5, title: 'Downloads - File Explorer', exe: 'explorer.exe' }, { hwnd: 6, title: 'WhatsApp - Opera', exe: 'opera.exe' }];
const closes = (t, windows = OPEN) => { const r = parse(t, { apps, windows, els: [], country: 'AE' }); return r.steps.map((s) => (s.op === 'win' ? `${s.what} ${s.hwnd || 'front'}` : s.op)).join(' | ') + (r.rest ? 'AI' : ''); };
test('a program is closed by its name, and a browser never because of a site in it', () => { for (const [t, want] of [['close spotify', 'close 2'], ['close Notepad.', 'close 3'], ['close WhatsApp', 'close 4'], ['quit whatsapp', 'close 4'], ['close the file explorer', 'close 5'], ['close chrome', 'close 1'], ['close opera', 'close 6'], ['close the app', 'close front'], ['quit the app', 'close front'], ['close youtube', 'AI'], ['close discord', 'AI'], ['close the door', 'AI'], ['close all the tabs except this one', 'AI'], ['close notepad without saving', 'AI'], ['close spotify and open notepad', 'close 2 | launch']]) assert.equal(closes(t), want, t); assert.equal(closes('close whatsapp', OPEN.filter((w) => w.hwnd !== 4)), 'AI', 'WhatsApp is only a tab in the browser'); });
test('music that is playing is still Spotify', () => { const r = parse('search for lofi', { apps, windows: OPEN, els: [], title: 'Daft Punk - One More Time', exe: 'Spotify.exe', country: 'AE' }); assert.match(r.steps[0].url || '', /spotify:search:lofi/); });
T('folders everyone has', {}, [['open downloads', 'place downloads'], ['open my downloads folder', 'place downloads'], ['open the documents', 'place documents'], ['show me my pictures', 'place pictures'], ['open my videos', 'place videos'], ['open the music folder', 'place music'], ['open music', 'launch Spotify'], ['open photos', 'launch Photos'], ['go to the desktop', 'keys win+d'], ['open the desktop folder', 'place desktop'], ['open downloads and search for homework', 'place downloads | find in your files: homework'], ['open the documents about history', 'AI']]);
test('Enter sends in every program for talking to people', () => { const { guard, chat } = require('../../app/core/guard'), g = (app, title, x = {}) => guard({ op: 'keys', combo: 'enter' }, { app, title, ...x }).act; for (const [app, title] of [['WhatsApp.Root.exe', 'WhatsApp'], ['Viber.exe', 'Viber'], ['WeChat.exe', 'WeChat'], ['Skype.exe', 'Skype'], ['LINE.exe', 'LINE'], ['Botim.exe', 'BOTIM'], ['PhoneExperienceHost.exe', 'Phone Link'], ['chrome.exe', 'Messages for web - Google Chrome'], ['Zoom.exe', 'Zoom Meeting']]) { assert.equal(g(app, title), 'ask', app); assert.equal(g(app, title, { said: 'send Andrew a message' }), 'count', app); assert.equal(g(app, title, { own: true }), 'go', app); assert.ok(chat(app, title)); } for (const [app, title] of [['EXCEL.EXE', 'Line chart.xlsx - Excel'], ['Notepad.exe', 'messages.txt - Notepad']]) assert.equal(g(app, title), 'go', title); });
test('their messages never go to the web, however badly the name of the app was heard', () => {
  const at = (t, ai) => { const p = parse(t, { apps: ['WhatsApp', 'Opera GX', 'Google Chrome', 'Notepad'].map((n) => ({ n, a: n })), els: [], windows: [], title: '', ai }), s = p.steps[0]; return !s ? 'the AI' : s.op === 'find' ? `${s.where.name}: ${s.text}` : s.op === 'open' ? 'the web' : s.op; };
  for (const ai of [true, false]) {
    for (const verb of ['search for', 'look for', 'find', 'search']) for (const what of ['my messages', 'my chats', 'all my messages', 'my text messages']) for (const name of ['WhatsApp', 'what', 'what?', "what's", 'whats', 'wats', 'watts', "what's up", "what's a"]) for (const w of ['in', 'on']) assert.equal(at(`${verb} ${what} ${w} ${name}`, ai), 'WhatsApp: ', `${verb} ${what} ${w} ${name}`);
    assert.equal(at('search for my messages from Andrew in what', ai), 'WhatsApp: Andrew'); assert.equal(at('search for my messages in', ai), 'WhatsApp: '); for (const t of ['search for my messages in kelmar', 'look for my emails in the kelmar', 'search for all of my messages on kelmar']) assert.equal(at(t, ai), ai ? 'the AI' : 'tell', t);
    for (const t of ['Search walks out for the football group.', 'Serge wants out for the football group.', 'Serge WhatsApp for the football group']) assert.equal(at(t, ai), 'WhatsApp: football group', t); for (const t of ['Serge is coming for dinner on Friday', 'church services for Christmas in Dubai']) assert.equal(at(t, ai), 'the AI', t);
    for (const t of ['search for cats in what', 'search for texts in Latin', 'search for messages in a bottle', 'search for what to do in Dubai', "search for what's on"]) assert.equal(at(t, ai), 'the web', t);
  }
});
