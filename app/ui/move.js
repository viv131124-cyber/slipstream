// The small window that comes up when Slipstream is opened from its disk image: it moves to the Applications folder.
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
function draw(s) {
  S = s; const [h, line, yes, no] = SAY[s.at === 'failed' ? s.why : s.at === 'ask' ? s.does : 'busy'](s), busy = s.at === 'busy' || s.at === 'done'; $('#ver').textContent = 'Slipstream ' + s.version; $('h1').innerHTML = h; $('#line').textContent = line; $('.go').hidden = busy; $('#bar').hidden = !busy; $('#yes').hidden = !yes; $('#yes').textContent = yes || ''; $('#no').textContent = no || ''; if (!busy) (yes ? $('#yes') : $('#no')).focus({ focusVisible: false });
  clearInterval(busyT); if (busy) { const on = () => { sky.go(++n); fly(); }; on(); busyT = setInterval(on, 1300); }
}
$('#yes').onclick = () => host.ask(S.at === 'failed' ? 'show' : 'go'); $('#no').onclick = () => host.ask('no'); addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('.go').hidden) host.ask('no'); }); host.on((t, d) => { if (t === 'state') draw(d); }); host.ask('state').then(draw);
