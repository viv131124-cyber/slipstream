// Microphone: only on while a voice session is on.
(() => {
  let ctx = null, stream = null, node = null, line = null, gen = 0; addEventListener('message', (e) => { if (e.data === 'ear-port' && e.ports[0]) { line = e.ports[0]; hand(); } }); const hand = () => { if (node && line) { node.port.postMessage('line', [line]); line = null; } };
  async function start(id) {
    const g = ++gen; stop(true); const pick = id ? { deviceId: { ideal: id } } : {}, get = (a) => navigator.mediaDevices.getUserMedia({ audio: { ...pick, ...a } }); try {
      try { stream = await get({ channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(window.micTest || {}) }); } catch (e) { if (/^Not(?:Allowed|Found)Error$/.test(e.name)) throw e; await new Promise((r) => setTimeout(r, 300)); stream = await get({}); }  // some drivers refuse special wishes, or need a moment after another app let go of them
      if (g !== gen) return stream.getTracks().forEach((t) => t.stop()); stream.getTracks()[0].onended = () => { if (g === gen) host.send('mic', { ok: false, why: 'The microphone was disconnected.' }); };
      /* nothing is ever played, so no output device either: with one, hearing stands still whenever the speakers are blocked, taken by another program or gone */
      ctx = new AudioContext({ sampleRate: 16000, latencyHint: 'interactive', sinkId: { type: 'none' } }); await ctx.audioWorklet.addModule('mic-worklet.js'); if (g !== gen) return; node = new AudioWorkletNode(ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' }); ctx.createMediaStreamSource(stream).connect(node); host.send('mic', { ok: true, name: stream.getTracks()[0].label }); host.send('want-line');
    } catch (e) { if (g === gen) host.send('mic', { ok: false, why: e.name === 'NotAllowedError' ? /Mac/.test(navigator.userAgent) ? 'macOS is blocking the microphone. Allow it in the System Settings, under Privacy & Security > Microphone.' : 'Windows is blocking the microphone. Allow it in Settings > Privacy & security > Microphone.' : e.name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone did not start: ' + e.message }); }
  }
  function stop(keep) { if (!keep) gen++; if (node) { node.port.postMessage('stop'); node.disconnect(); node = null; } if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } if (ctx) { ctx.close(); ctx = null; } }
  window.mic = { start, stop }; if (window.host && host.on) host.on((t, d) => { if (t === 'mic') (d.on ? start(d.id) : stop()); });
})();
