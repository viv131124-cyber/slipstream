// Makes every icon size from logo.png, which is used as it is. Run: npx electron assets/make.js
const { app, nativeImage } = require('electron'); const fs = require('fs'), path = require('path'); if (app.dock) app.dock.hide(); const at = (f) => path.join(__dirname, f);
app.whenReady().then(() => {
  const logo = nativeImage.createFromPath(at('logo.png')), size = (n) => logo.resize({ width: n, height: n, quality: 'best' }); fs.writeFileSync(at('icon.png'), size(512).toPNG()); fs.writeFileSync(at('tray.png'), size(36).toPNG()); fs.writeFileSync(at('../app/ui/logo.png'), size(384).toPNG());
  // icon.ico: a PNG for 256, plain 32-bit pictures for the smaller sizes, which every part of Windows can read
  const parts = [256, 128, 64, 48, 40, 32, 24, 20, 16].map((n) => {
    const i = size(n); if (n === 256) return { n, b: i.toPNG() }; const px = Buffer.from(i.toBitmap()), row = Math.ceil(n / 32) * 4, b = Buffer.alloc(40 + n * n * 4 + row * n); b.writeUInt32LE(40, 0); b.writeInt32LE(n, 4); b.writeInt32LE(n * 2, 8); b.writeUInt16LE(1, 12); b.writeUInt16LE(32, 14); b.writeUInt32LE(n * n * 4 + row * n, 20);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const s = (y * n + x) * 4, d = 40 + ((n - 1 - y) * n + x) * 4, a = px[s + 3]; for (let k = 0; k < 3; k++) b[d + k] = a ? Math.min(255, Math.round(px[s + k] * 255 / a)) : 0; b[d + 3] = a; if (a < 128) b[40 + n * n * 4 + (n - 1 - y) * row + (x >> 3)] |= 0x80 >> (x & 7); } return { n, b };
  });
  const head = Buffer.alloc(6 + parts.length * 16); head.writeUInt16LE(1, 2); head.writeUInt16LE(parts.length, 4); let off = head.length; parts.forEach(({ n, b }, i) => { const o = 6 + i * 16; head[o] = head[o + 1] = n & 255; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(off, o + 12); off += b.length; });
  fs.writeFileSync(at('icon.ico'), Buffer.concat([head, ...parts.map((p) => p.b)])); console.log('made', parts.map((p) => p.n).join(' ')); app.exit(0);
});
