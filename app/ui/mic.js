// Microphone: only on while a voice session is on.
(() => {
  // Only the loudness is evened out. Chrome's filters against echo and noise are made for people listening to people: measured in a quiet room, with a fan, with others talking and from far away, 134 of 168 sentences were understood without them and 128 with them, and on a busy computer they tear holes into the words. The echo filter only knows the sound that this app plays, and it plays none.
  const SOUND = { echoCancellation: false, noiseSuppression: false, autoGainControl: true };
  let stream = null, reader = null, gen = 0; const work = () => { if (!reader) { reader = new Worker('mic-reader.js'); reader.onmessage = (e) => { if (e.data.err && stream) host.send('mic', { ok: false, why: 'The microphone stopped: ' + e.data.err }); }; reader.onerror = (e) => host.send('mic', { ok: false, why: 'The microphone did not start: ' + e.message }); } return reader; };
  addEventListener('message', (e) => { if (e.data === 'ear-port' && e.ports[0]) work().postMessage({ line: e.ports[0] }, [e.ports[0]]); });
  async function start(id) {
    const g = ++gen; stop(true); const pick = id ? { deviceId: { ideal: id } } : {}, get = (a) => navigator.mediaDevices.getUserMedia({ audio: { ...pick, ...a } }); try {
      try { stream = await get({ channelCount: 1, ...SOUND, ...(window.micTest || {}) }); } catch (e) { if (/^Not(?:Allowed|Found)Error$/.test(e.name)) throw e; await new Promise((r) => setTimeout(r, 300)); stream = await get({}); }  // some drivers refuse special wishes, or need a moment after another app let go of them
      if (g !== gen) return stream.getTracks().forEach((t) => t.stop()); stream.getTracks()[0].onended = () => { if (g === gen) host.send('mic', { ok: false, why: 'The microphone was disconnected.' }); };
      /* read straight from the microphone: an AudioContext would stand still whenever the speakers are blocked, and leave out pieces whenever the computer is busy */
      const track = stream.getAudioTracks()[0], sound = new MediaStreamTrackProcessor({ track, maxBufferSize: 300 }).readable; work().postMessage({ stream: sound }, [sound]); host.send('mic', { ok: true, name: track.label }); host.send('want-line');
    } catch (e) { if (g === gen) host.send('mic', { ok: false, why: e.name === 'NotAllowedError' ? /Mac/.test(navigator.userAgent) ? 'macOS is blocking the microphone. Allow it in the System Settings, under Privacy & Security > Microphone.' : 'Windows is blocking the microphone. Allow it in Settings > Privacy & security > Microphone.' : e.name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone did not start: ' + e.message }); }
  }
  function stop(keep) { if (!keep) gen++; if (reader) reader.postMessage({ stop: true }); if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } }
  window.mic = { start, stop }; if (window.host && host.on) host.on((t, d) => { if (t === 'mic') (d.on ? start(d.id) : stop()); });
})();
