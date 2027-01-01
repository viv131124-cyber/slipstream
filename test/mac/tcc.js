// Measuring, only for the test machines of GitHub: macOS keeps a list of what is allowed, and the tests write into it. Whoever keeps that list has to read it anew. How long does macOS need until it answers again, and which way is the quickest?
if (!process.env.GITHUB_ACTIONS) { console.log('This restarts a part of macOS, so it runs only on a test machine.'); process.exit(1); }
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process'); const eye = path.join(os.tmpdir(), 'eye.png'), uid = process.getuid();
const sh = (c, ...a) => { const r = spawnSync(c, a, { encoding: 'utf8', timeout: 60000 }); return ((r.stdout || '') + (r.stderr || '')).trim(); }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const look = () => { fs.rmSync(eye, { force: true }); const t = Date.now(), r = spawnSync('screencapture', ['-x', '-R0,0,40,40', eye], { encoding: 'utf8', timeout: 30000 }); return { ok: fs.existsSync(eye), ms: Date.now() - t, err: (r.stderr || '').trim().slice(0, 90) }; }, who = () => sh('pgrep', '-x', '-l', '-u', '0', 'tccd').split(' ')[0] + '/' + sh('pgrep', '-x', '-l', '-u', String(uid), 'tccd').split(' ')[0];
const ways = {
  'both, ended': () => sh('sudo', 'pkill', '-x', 'tccd'),
  'the one of the system, ended': () => sh('sudo', 'pkill', '-u', '0', '-x', 'tccd'),
  'both, started anew': () => sh('sudo', 'launchctl', 'kickstart', '-k', 'system/com.apple.tccd.system') + ' ' + sh('launchctl', 'kickstart', '-k', `gui/${uid}/com.apple.tccd`),
  'the one of the system, started anew': () => sh('sudo', 'launchctl', 'kickstart', '-k', 'system/com.apple.tccd.system'),
  'the one of this person, started anew': () => sh('launchctl', 'kickstart', '-k', `gui/${uid}/com.apple.tccd`),
};
(async () => {
  console.log('   ' + sh('sudo', 'launchctl', 'list').split('\n').filter((l) => /tccd/.test(l)).join(' | ') + ' || ' + sh('launchctl', 'list').split('\n').filter((l) => /tccd/.test(l)).join(' | ')); const l0 = look(); console.log(`   before: ${l0.ok} in ${l0.ms} ms, ${who()}`);
  for (const gap of [1500, 12000]) for (const [n, f] of Object.entries(ways)) for (let i = 1; i <= 4; i++) {
    const was = who(), t = Date.now(), said = f(), did = Date.now() - t, looks = []; let l; do { l = look(); looks.push(`${l.ok ? 'yes' : 'no'} ${l.ms}${l.err ? ' "' + l.err + '"' : ''}`); if (!l.ok) await sleep(300); } while (!l.ok && Date.now() - t < 60000); console.log(`   ${gap / 1000} s apart, ${n}, ${i}: ${l.ok ? 'answers' : 'NO ANSWER'} after ${Date.now() - t} ms (${did} ms for it${said ? ', it says "' + said.slice(0, 120) + '"' : ''}); ${was} -> ${who()}; ${looks.length} looks: ${looks.slice(0, 3).join(', ')}${looks.length > 3 ? ' ... ' + looks[looks.length - 1] : ''}`); await sleep(gap);
  }
})();
