// Every way to close it, in every situation in which somebody wants to: with the keys and the mouse of a real person, and looked at from outside. Afterwards nothing of it may be left on the screen, it has to have closed exactly once, and it has to stay that way.
// `keys.short(ms)`: the shortcut, held for so long. `keys.twice(gap)`: Esc twice. `click(q)`: a click on something of ours. `shown()`: does the system itself see our layer?
const tools = ({ js, until, sleep, must, shown }) => {
  const e = () => slip.engine, state = () => js("({ mode, bar: !document.querySelector('#bar').hidden, hud: !document.querySelector('#hud').hidden })");
  const quiet = async () => { if (e().on_) e().end(); await sleep(500); await until(() => !slip.overlay.isVisible(), 3000); if (slip.home && !slip.home.isDestroyed()) { slip.home.close(); await until(() => !slip.home || slip.home.isDestroyed(), 4000); } };
  // Does it, and says what is left of it. '' = it has closed, once, and stays closed.
  const closes = async (press) => { let n = 0; const was = e(), ended = () => { n++; }; was.on('ended', ended); const t = performance.now(); await press(); const off = await until(() => !e().on_ && !slip.overlay.isVisible(), 2500, 20), ms = Math.round(performance.now() - t); await sleep(1100); const on = e().on_, seen = slip.overlay.isVisible(), real = await shown(); was.removeListener('ended', ended); return { ms, why: off && !on && !seen && !real && n === 1 ? '' : 'STAYS: ' + JSON.stringify({ on, mode: e().mode, seen, real, closed: n, busy: ['run', 'cand', 'asking', 'active', 'turning'].filter((k) => e()[k]), page: await state() }) }; };
  return { e, quiet, closes, state, must };
};

// `part`: 0 to 2, a third of the situations each.
async function closing(x, part) {
  const { me, until, sleep, must, barGets, notepad, playing, draftOpen, keys, click } = x, { e, quiet, closes } = tools(x), home = (id) => slip.home.webContents.executeJavaScript(`document.querySelector('#${id}').click()`, true);
  const window_ = async (id) => { slip.openHome(); must(await until(() => slip.home && !slip.home.isDestroyed() && slip.home.isVisible(), 9000), 'its window did not open'); await sleep(700); await home(id); must(await until(() => e().on_, 5000), `“${id}” did not start it`); await sleep(1100); };
  const bar = async () => { await slip.begin('text'); await barGets(); await sleep(250); };
  const states = {
    'listening': async () => { await slip.begin('voice'); await sleep(900); },
    'the typing bar with words in it': async () => { await bar(); await me.type('hello there'); await sleep(300); },
    'the typing bar, they work in another window': async () => { await notepad(); await bar(); await slip.link.request({ op: 'win', what: 'focus' }); await me.elsewhere(); await sleep(500); },
    'listening, started with Talk in its window': () => window_('talk'),
    'the typing bar': bar,
    'the AI at work': playing,
    'the typing bar, started with Type in its window': async () => { await window_('type'); await barGets(); },
    'the typing bar after a request, they have moved the mouse': async () => { await bar(); await me.type('open notepad'); await me.keys('enter'); await me.wiggle(); await sleep(2600); await me.wiggle(); await sleep(500); },
    'a question is open': draftOpen,
  };
  const ways = { 'Esc Esc': () => keys.twice(110), 'a slow Esc Esc': () => keys.twice(600), 'the shortcut': () => keys.short(90), 'the shortcut, held for a second': () => keys.short(1000), 'the mouse': () => click(e().mode === 'text' ? '#close' : '#stop') };
  const rows = [], bad = [];
  for (const [s, get] of Object.entries(states).filter((_, i) => i % 3 === part)) for (const [w, press] of Object.entries(ways)) {
    let why = '', ms = 0; for (let k = 0; k < 2; k++) { await quiet(); why = ''; try { await get(); } catch (err) { why = 'could not be tried: ' + err.message.slice(0, 160); } if (!why) ({ why, ms } = await closes(press)); /* a few minutes after the start of a test machine Edge opens a page of its own in front of everything, and that one gets the keys then */ const other = why && !k && (await require('./win/lib').test.others().catch(() => '')); if (!other) break; console.log(`        "${other}" had opened by itself, so this runs once more: ${s} · ${w}: ${why}`); } rows.push(`${s} · ${w}: ${why || `closed after ${ms} ms`}`); console.log('        ' + rows[rows.length - 1]); if (why) bad.push(rows[rows.length - 1]);
  }
  await quiet(); must(!bad.length, `${bad.length} of ${rows.length} do not`); return `${rows.length} times`;
}

// Pressed again at once: an even number of times leaves it closed, an odd number open. Also while it is still opening. `keys.burst(times, gap, stay)`: without any pause in between; stay: Ctrl and Shift are held all the time.
async function quickly(x) {
  const { until, sleep, must, keys } = x, { e, quiet } = tools(x), rows = [];
  for (const [n, gap, how] of [[2, 60], [2, 180], [3, 120], [4, 90], [2, 20], [5, 150], [2, 10, 'in one go'], [3, 15, 'in one go'], [4, 40, 'in one go'], [2, 30, 'Ctrl and Shift held'], [3, 90, 'Ctrl and Shift held']]) { await quiet(); await sleep(300); if (how) await keys.burst(n, gap, /held/.test(how)); else for (let i = 0; i < n; i++) { await keys.short(70); await sleep(gap); } await sleep(1600); const want = n % 2 === 1, on = e().on_, seen = slip.overlay.isVisible(); rows.push(`${n} times, ${gap} ms apart${how ? ', ' + how : ''}: ${on === want && seen === want ? (on ? 'open' : 'closed') : `WRONG: on ${on}, seen ${seen}`}`); console.log('        ' + rows[rows.length - 1]); }
  await quiet(); void until; must(!rows.some((r) => /WRONG/.test(r)), rows.filter((r) => /WRONG/.test(r)).join('; ')); return rows.join('; ');
}

// The computer was stuck for some seconds: `freeze` stops the helper meanwhile, and keys are pressed. Windows then takes its watcher of the keys away without a word. Esc Esc has to work again soon after.
async function stuck(x) {
  const { me, until, sleep, must, barGets, notepad, freeze, keys } = x, { e, quiet, closes } = tools(x); await quiet(); await notepad(); await slip.begin('text'); await barGets(); await slip.link.request({ op: 'win', what: 'focus' }); await me.elsewhere(); await sleep(400); const before = await closes(() => keys.twice(110)); must(!before.why, 'not even before it was stuck: ' + before.why);
  await slip.begin('text'); await barGets(); await slip.link.request({ op: 'win', what: 'focus' }); await sleep(300); const frozen = await freeze(); await me.elsewhere(); await sleep(1500); await me.elsewhere(); await sleep(2500); must(e().on_, 'it closed by itself'); const r = await closes(() => keys.twice(110)); must(!r.why, `after ${frozen} ms without an answer Esc Esc is dead: ${r.why}`); await quiet(); void until; return `after ${frozen} ms without an answer, Esc Esc closed it in ${r.ms} ms; ${slip.lines.filter((l) => /watching of the keys/.test(l)).length} time(s) the watcher was put back`;
}
module.exports = { closing, quickly, stuck };
