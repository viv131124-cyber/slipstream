// The small window: it comes up when Slipstream is opened from its disk image and moves to the Applications folder, and when there is a new version.
const $ = (s) => document.querySelector(s); const { sky, fly } = soar($('#sky')); let S = null, n = 0, busyT = null;
const KEEP = 'Your settings, history and key stay.';
const SAY = {
  move: () => ['Move <em>in.</em>', 'Slipstream can’t stay on this disk. It copies itself to your Applications and opens from there.', 'Move and open', 'Not now'],
  replace: (s) => [s.was === s.version ? 'Once <em>more.</em>' : 'New for <em>old.</em>', s.was === s.version ? `You have version ${s.was} already. This copy takes its place, and the other one goes to the Trash. ${KEEP}` : `Version ${s.version} takes the place of ${s.was}. The older one closes and goes to the Trash. ${KEEP}`, 'Replace and open', 'Not now'],
  open: (s) => ['Already <em>newer.</em>', `You have version ${s.was} in your Applications. This one is ${s.version}.`, `Open ${s.was}`, 'Not now'],
  busy: (s) => ['Moving <em>in.</em>', s.does === 'open' ? 'Opening it.' : 'Copying to your Applications. It opens by itself in a moment.'],
  room: () => ['No <em>room.</em>', 'There is not enough space on this Mac. Slipstream needs about 450 MB. Nothing was changed.', '', 'Close'],
  start: () => ['It is <em>in.</em>', 'Slipstream is in your Applications now, but macOS did not open it. Open it from there.', '', 'Close'],
  place: (s) => ['One drag <em>more.</em>', `macOS did not let it in by itself. ${s.closed ? 'The older one is closed now, so drag' : 'Drag'} Slipstream onto Applications in the window of the disk${s.was ? ', and choose Replace' : ''}.`, 'Show the disk', 'Close'],
};
// An update. Most of it is the same on both systems.
const mb = (b) => Math.round((b || 0) / 1e6), stays = (s) => `You still have version ${s.was}, and it works as before.`;
const UP = {
  ask: (s) => ['A new update is <em>here.</em>', `Version ${s.version} takes the place of ${s.was}. It installs by itself and opens again. ${KEEP}`, 'Install', 'Cancel'],
  get: (s) => ['On its <em>way.</em>', `${mb(s.got)} of ${mb(s.size)} MB are here. You can go on working until it is all there.`, '', 'Cancel'],
  put: (s) => ['Moving <em>in.</em>', `${s.all ? 'Windows asks for permission first: choose Yes. ' : ''}Slipstream closes and opens again by itself in a moment.`],
  net: () => ['No <em>connection.</em>', 'The download stopped halfway. Nothing was changed, and what is here already is kept.', 'Try again', 'Cancel'],
  room: (s) => ['No <em>room.</em>', `There is not enough space on this computer. The update needs about ${s.room} MB for a moment. Nothing was changed.`, 'Try again', 'Cancel'],
  broken: () => ['Not in one <em>piece.</em>', 'What arrived is not what was sent, so it was thrown away. Nothing was changed.', 'Try again', 'Cancel'],
  no: (s) => ['Not this <em>time.</em>', `The installation stopped before anything was changed. ${stays(s)}`, 'Try again', 'Cancel'],
  start: (s) => ['Not this <em>time.</em>', `The new version did not open. ${stays(s)}`, 'Try again', 'Cancel'],
  place: (s) => ['Not let <em>in.</em>', `macOS did not let Slipstream replace itself. ${stays(s)} You can also get version ${s.version} by hand.`, 'Show the page', 'Close'],
  admin: (s) => ['Ask an <em>admin.</em>', `On this Mac only an administrator can replace Slipstream. They can get version ${s.version} from its page. ${stays(s)}`, 'Show the page', 'Close'],
};
let drawn = '', tens = 0; const on = () => { sky.go(++n); fly(); };
function draw(s) {
  S = s; const up = s.does === 'update', key = s.at === 'failed' ? s.why : up ? (/^(?:ask|get)$/.test(s.at) ? s.at : 'put') : s.at === 'ask' ? s.does : 'busy', [h, line, yes, no] = ((up ? UP : SAY)[key] || UP.start)(s), busy = key === 'busy' || key === 'put', part = key === 'get' && s.size ? s.got / s.size : 0; $('#line').textContent = line; $('#bar i').style.width = key === 'get' ? `${(part * 100).toFixed(1)}%` : '';
  const now = [key, s.version, ...(s.news || [])].join('|'); if (drawn === now) { if (Math.floor(part * 10) > tens) { tens = Math.floor(part * 10); on(); } return; } drawn = now; tens = Math.floor(part * 10);
  document.title = key === 'ask' ? 'A new update is here' : 'Slipstream'; $('#line').ariaLive = key === 'get' ? 'off' : 'polite'; $('#ver').textContent = 'Slipstream ' + s.version; $('h1').innerHTML = h; $('.go').hidden = busy; $('#bar').hidden = !busy && key !== 'get'; $('#bar').className = key === 'get' ? 'sure' : ''; $('#yes').hidden = !yes; $('#yes').textContent = yes || ''; $('#no').textContent = no || ''; if (!busy) (yes ? $('#yes') : $('#no')).focus({ focusVisible: false, preventScroll: true });
  const news = up && key === 'ask' ? s.news || [] : []; $('#news').hidden = !news.length; $('#news').textContent = ''; for (const t of news) { const l = document.createElement('li'); l.textContent = t; $('#news').append(l); } document.body.classList.toggle('told', !!news.length);
  clearInterval(busyT); if (busy) { on(); busyT = setInterval(on, 1300); } tall();
}
// How much room all of it needs: what lies above the small line with the version gives way, everything else does not.
function tall() { void document.body.offsetHeight; /* only now it knows which fonts it needs */ document.fonts.ready.then(() => { const r = (e) => e.getBoundingClientRect(), all = [...document.querySelectorAll('aside>*:not(canvas,.veil)')].filter((e) => e.offsetParent), list = $('#news'); host.ask('tall', Math.max(...all.map((e) => r(e).bottom)) + (list.hidden ? 0 : list.scrollHeight - list.clientHeight) + parseFloat(getComputedStyle($('aside')).paddingBottom) - Math.max(0, r($('#ver')).top - r($('.logo')).bottom) + 4); }); }
document.fonts.addEventListener('loadingdone', () => S && tall()); $('#yes').onclick = () => host.ask(/^Show the/.test($('#yes').textContent) ? 'show' : 'go'); $('#no').onclick = () => host.ask('no'); addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('.go').hidden) host.ask('no'); }); host.on((t, d) => { if (t === 'state') draw(d); }); host.ask('state').then(draw);
