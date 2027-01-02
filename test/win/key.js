// The saved Claude key on real Windows: is it still there when the program is ended the hard way, as when the power goes off, right after the key was typed in?
// Windows keeps the key encrypted. What it is encrypted with lies in another file ("Local State"), and the browser inside the app writes that one ten seconds after the very first start, a little later on a slow machine. Nobody has a key typed in by then, and from then on it has to hold.
// Run: node test/win/key.js <Slipstream-Setup.exe>
const { execFileSync, spawn } = require('child_process'); const fs = require('fs'), path = require('path'), crypto = require('crypto'); const { sleep, until, must, test, done, pageOf } = require('./lib'); const { mock } = require('../mock-claude'), { MINE, DATA, clean } = require('./pc');
const setup = path.resolve(process.argv[2]), EXE = path.join(MINE, 'Slipstream.exe'), PORT = 18561, DBG = 9337, KEY = 'sk-ant-right-' + crypto.randomBytes(3).toString('hex'), STATE = path.join(DATA, 'Local State');
(async () => {
  const srv = await mock({ first: 200, script: () => 'done', port: PORT, key: KEY }); clean.SLIP_API = 'http://127.0.0.1:' + PORT; let home;
  const stop = async () => { try { execFileSync('taskkill', ['/F', '/T', '/IM', 'Slipstream.exe'], { stdio: 'ignore' }); } catch {} await sleep(1200); }, inFile = () => { try { return !!JSON.parse(fs.readFileSync(STATE, 'utf8')).os_crypt.encrypted_key; } catch { return false; } };
  const start = async () => { spawn(EXE, ['--remote-debugging-port=' + DBG, '--remote-allow-origins=*'], { detached: true, stdio: 'ignore', env: clean }).unref(); const t = performance.now(); home = await pageOf('home.html', DBG); must(await until(() => home.js("/\\d/.test(document.querySelector('#ver').textContent)"), 30000, 20), 'its window stays empty'); return t; };
  const row = () => home.js("document.querySelector('#r-key').className + ' ' + document.querySelector('#r-key span').textContent");
  await test('the program is installed', async () => { execFileSync(setup, ['/S', '/currentuser'], { timeout: 240000 }); must(await until(() => fs.existsSync(EXE), 60000, 300), 'it is not there'); }, 300000);
  const clear = async () => { await stop(); must(await until(() => { try { fs.rmSync(DATA, { recursive: true, force: true }); return !fs.existsSync(DATA); } catch { return false; } }, 20000, 400), 'its folder is still in use'); };
  for (const s of [0, 2]) await test(`the key is still there when the program is ended the hard way ${s ? s + ' s' : 'right'} after it was typed in`, async () => {
    await clear(); const t = await start(); let wrote = 0, watch = true; const eyes = (async () => { while (watch) { if (inFile()) { wrote = performance.now(); return; } await sleep(40); } })();
    await home.js("document.querySelector('#agree').click()"); await sleep(Math.max(0, 11500 - (performance.now() - t))); must(await until(inFile, 15000, 40), 'what it is encrypted with never came into its file'); const k = await home.js(`host.ask('key', '${KEY}')`), t1 = performance.now(); must(k && k.ok, 'it did not take the key: ' + JSON.stringify(k)); await sleep(s * 1000); const then = inFile(); await stop(); watch = false; await eyes;
    await start(); await until(async () => /Connected/.test(await row()), 9000, 60); const r = await row(), how = `typed in ${((t1 - t) / 1000).toFixed(1)} s after the start; what it is encrypted with was ${then ? `in its file ${((wrote - t) / 1000).toFixed(1)} s after the start` : 'not in its file yet'}`; must(/Connected/.test(r), `${how}; then: ${r}`); return `${how}; ${r}`;
  }, 120000);
  await stop(); srv.close(); done('the saved key');
})().catch((e) => { console.error(e); process.exit(1); });
