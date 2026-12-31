// An older Slipstream on this PC (Windows). The installer removes it, but it only gets to see what belongs to the account it runs in: when this one was installed for everyone with somebody else's
// administrator password, the older one of this person is still there, and still running. So the first start looks once more. Settings, history and the saved key are never touched.
const { spawnSync, execFile } = require('child_process'), path = require('path').win32; const ID = 'io.github.viv131124-cyber.slipstream', FIRST = 'site.sideways.slipstream';  // the second name is that of the very first test version
const flat = (p) => path.normalize(String(p || '')).replace(/[\\/]+$/, '').toLowerCase(), programOf = (cmd) => { const m = String(cmd || '').match(/^\s*(?:"([^"]+)"|(\S+))/); return m ? m[1] || m[2] : ''; };
const num = (v) => String(v || '').split('.').map((x) => parseInt(x, 10) || 0), newer = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

// An older one, from another folder, is running and holds our settings: it ends, and this one goes on. `again` asks for its place.
function takeOver(helper, data, again, run = spawnSync) {
  let r; try { r = JSON.parse(run(helper, ['--take', data, String(process.pid)], { encoding: 'utf8', timeout: 9000, windowsHide: true }).stdout); } catch { return false; } if (!r.took) return false;
  for (const end = Date.now() + 4000; Date.now() < end;) { if (again()) return true; for (const t = Date.now(); Date.now() - t < 60;); } return false;
}

// What there is to do, from what the helper has found. `me`: this program; `login`: it should start with Windows.
function plan({ me, version, login, copies = [], starts = [] }) {
  const dir = flat(path.dirname(me)), out = { remove: [], start: null, forget: [] }, at = (id) => starts.find((s) => s.id === id), now = at(ID), first = at(FIRST);
  if (copies.some((c) => c.all && c.id === ID && flat(c.dir) === dir)) for (const c of copies) if (!c.all && flat(c.dir || path.dirname(programOf(c.un))) !== dir && !newer(c.v, version)) out.remove.push(programOf(c.un));  /* only the one that is installed for everyone clears up, and never something newer */
  if (first) out.forget.push(FIRST); if (login && (now || first) && !(now && flat(programOf(now.cmd)) === flat(me))) out.start = { enabled: !(now || first).off };  /* whoever has switched it off in Windows keeps it off */
  return out;
}

const run = (file, args) => new Promise((ok) => { try { execFile(file, args, { encoding: 'utf8', windowsHide: true, timeout: 120000 }, (e, o) => ok({ e, o })); } catch (e) { ok({ e }); } });
async function tidy({ helper, me, version, login, start, log, exec = run }) {
  const a = await exec(helper, ['--older']); let found; try { found = JSON.parse(a.o); } catch { return null; } const p = plan({ me, version, login, ...found });
  if (p.start) { start(p.start.enabled); log('starts with Windows from its new place'); } for (const n of p.forget) await exec('reg.exe', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', n, '/f']);
  for (const u of p.remove) { const r = await exec(u, ['/S', '/KEEP_APP_DATA', '/currentuser', '--updated']); log('an older copy in the folder of this person:', r.e ? 'could not be removed, ' + r.e.message : 'removed'); } return p;
}
module.exports = { takeOver, plan, tidy, ID, FIRST };
