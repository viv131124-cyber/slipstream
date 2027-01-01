// Microphone: on while a voice session is on, and in between when Slipstream waits for its name.
(() => {
  // Only the loudness is evened out. Chrome's filters against echo and noise are made for people listening to people: measured in a quiet room, with a fan, with others talking and from far away, 134 of 168 sentences were understood without them and 128 with them, and on a busy computer they tear holes into the words. The echo filter only knows the sound that this app plays, and it plays none.
  const SOUND = { echoCancellation: false, noiseSuppression: false, autoGainControl: true };
  let stream = null, reader = null, gen = 0, num; const say = (d) => host.send('mic', { ...d, n: num }), work = () => { if (!reader) { reader = new Worker('mic-reader.js'); reader.onmessage = (e) => { if (e.data.err && stream) say({ ok: false, why: 'The microphone stopped: ' + e.data.err }); }; reader.onerror = (e) => say({ ok: false, why: 'The microphone did not start: ' + e.message }); } return reader; };
  addEventListener('message', (e) => { if (e.data === 'ear-port' && e.ports[0]) work().postMessage({ line: e.ports[0] }, [e.ports[0]]); });
  // While Slipstream only waits for its name, the microphone is open for hours. A headset without a cable would play music in telephone quality all that time, so then another microphone is taken, if there is one.
  const wireless = (l) => /bluetooth|hands-?free|airpods/i.test(l) || (/^headset \(/i.test(l) && !/\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i.test(l)), other = (l) => /virtual|aggregate|stereo mix|loopback|cable output|iphone|ipad/i.test(l);
  function best(id, all) { const real = all.filter((d) => d.kind === 'audioinput' && !/^(?:default|communications)$/.test(d.deviceId)), now = all.find((d) => d.kind === 'audioinput' && d.deviceId === (id || 'default')) || real[0]; if (!now) return id; const it = real.find((d) => d.deviceId === now.deviceId || (d.groupId && d.groupId === now.groupId)) || now; if (!wireless(it.label)) return id; const rest = real.filter((d) => !wireless(d.label) && !other(d.label)), b = rest.find((d) => /built-?in|array|internal/i.test(d.label)) || rest[0]; return b ? b.deviceId : id; }
  const live = () => !!stream && stream.getAudioTracks().some((t) => t.readyState === 'live'), told = () => say({ ok: true, name: stream.getAudioTracks()[0].label });
  // wish: { n: its number, which goes along with every answer, id, wait: only for the name, keep: whatever is open is right, again: open it anew even if it seems to be open, own: the helper can open it (ear/own.js) }
  let at = null, last = null, mine = false;  /* mine: it is the helper that has it open, for us */
  async function start(wish) {
    const g = ++gen, id = wish.id || ''; last = wish; num = wish.n; if (wish.keep && mine) return; if (wish.keep && live()) return told(); let want = id, all = []; if (wish.wait) try { all = await navigator.mediaDevices.enumerateDevices(); want = best(id, all) || ''; } catch {} if (g !== gen) return;
    if (wish.own && wish.wait) { close(); at = want; mine = true; const d = want && all.find((x) => x.kind === 'audioinput' && x.deviceId === want); return host.send('mic-own', d ? d.label : ''); } if (mine && wish.own && !wish.again && want === at) return;  /* a session by hand with the same one: it stays */
    if (live() && !wish.again && want === at) return told();
    close(); at = want; mine = false; const pick = want ? { deviceId: { [want === id ? 'ideal' : 'exact']: want } } : {}, get = (a) => navigator.mediaDevices.getUserMedia({ audio: { ...pick, ...a } }); try {
      let s; try { s = await get({ channelCount: 1, ...SOUND, ...(window.micTest || {}) }); } catch (e) { if (/^Not(?:Allowed|Found)Error$/.test(e.name)) throw e; await new Promise((r) => setTimeout(r, 300)); s = await get({}); }  // some drivers refuse special wishes, or need a moment after another app let go of them
      if (g !== gen) return s.getTracks().forEach((t) => t.stop()); stream = s; s.getTracks()[0].onended = () => { if (stream === s) say({ ok: false, why: 'The microphone was disconnected.' }); };
      /* read straight from the microphone: an AudioContext would stand still whenever the speakers are blocked, and leave out pieces whenever the computer is busy */
      const track = s.getAudioTracks()[0], sound = new MediaStreamTrackProcessor({ track, maxBufferSize: 300 }).readable; work().postMessage({ stream: sound }, [sound]); told(); host.send('want-line');
    } catch (e) { if (g === gen) say({ ok: false, why: e.name === 'NotAllowedError' ? /Mac/.test(navigator.userAgent) ? 'macOS is blocking the microphone. Allow it in the System Settings, under Privacy & Security > Microphone.' : 'Windows is blocking the microphone. Allow it in Settings > Privacy & security > Microphone.' : e.name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone did not start: ' + e.message }); }
  }
  function close() { if (reader) reader.postMessage({ stop: true }); if (stream) { const s = stream; stream = null; s.getTracks().forEach((t) => t.stop()); } at = null; }
  function stop() { gen++; last = null; mine = false; close(); }
  // Something was plugged in or taken away while it waits: the choice may be another one now.
  let moved = null; if (navigator.mediaDevices) navigator.mediaDevices.addEventListener('devicechange', () => { clearTimeout(moved); moved = setTimeout(() => { if (last && last.wait) start(last); }, 600); });
  window.mic = { start, stop, best }; if (window.host && host.on) host.on((t, d) => { if (t === 'mic') (d.on ? start(d) : (stop(), num = d.n)); });
})();
