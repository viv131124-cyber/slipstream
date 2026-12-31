// The logo at the top. The picture itself is never changed: it swells and glows with the voice, and a light runs around it while something is being done.
const LOGO = new Image(); LOGO.src = 'logo.png';
class Orb {
  constructor(c, size, floor) { this.floor = floor || size;  /* what is below this line is behind the label */ this.c = c; this.g = c.getContext('2d'); this.size = size; this.level = 0; this.want = 0; this.spin = 0; this.pulse = 0; this.busy = 0; }
  draw(t, dt, busy) {
    const o = this, g = this.g, S = this.size, d = window.devicePixelRatio || 1, u = S / 96; if (o.c.width !== Math.round(S * d)) o.c.width = o.c.height = Math.round(S * d);
    o.level += (o.want - o.level) * (o.want > o.level ? 0.42 : 0.13); o.want *= 0.9; o.busy += ((busy ? 1 : 0) - o.busy) * 0.08; o.pulse *= 0.92; o.spin += dt * (1.2 + o.busy * 4.2);
    const L = o.level, B = o.busy, A = 53 * u * (1 + L * 0.12 + o.pulse * 0.12 + Math.sin(t * 1.6) * 0.009), h = A / 2, around = (m) => { const p = new Path2D(); p.roundRect(-h - m, -h - m, A + 2 * m, A + 2 * m, A * 0.2135 + m); return p; };
    g.setTransform(d, 0, 0, d, S / 2 * d, S / 2 * d); g.clearRect(-S / 2, -S / 2, S, S); g.imageSmoothingQuality = 'high';
    /* the voice: two soft waves that spread from the tile */
    g.save(); g.beginPath(); g.rect(-S / 2, -S / 2, S, S / 2 + o.floor); g.clip(); if (L > 0.02) for (const [m, a] of [[12, 0.16], [6, 0.3]]) { g.fillStyle = `rgba(255,177,59,${(a * Math.min(1, L * 1.6)).toFixed(3)})`; g.fill(around(m * u * Math.min(1, L * 1.3) * (1 + 0.12 * Math.sin(t * 9 + m)))); }
    /* at work: a light on its way around the tile, with a tail */
    if (B > 0.02) { const c = g.createConicGradient(o.spin, 0, 0); c.addColorStop(0, 'rgba(255,177,59,0)'); c.addColorStop(0.5, 'rgba(255,177,59,.12)'); c.addColorStop(0.9, 'rgba(255,177,59,1)'); c.addColorStop(0.975, 'rgba(255,226,170,1)'); c.addColorStop(1, 'rgba(255,177,59,0)'); g.save(); g.globalAlpha = B; g.shadowColor = 'rgba(11,14,36,.4)'; g.shadowBlur = 2.5 * d * u; g.strokeStyle = c; g.lineWidth = 2.8 * u; g.stroke(around(4.6 * u)); g.restore(); }
    g.restore();
    g.save(); g.shadowColor = 'rgba(11,14,36,.34)'; g.shadowBlur = 7 * d * u; g.shadowOffsetY = 1.5 * d * u; if (LOGO.complete && LOGO.naturalWidth) g.drawImage(LOGO, -h, -h, A, A); g.restore();
    /* the pointer in front, at the corner, so that the letter behind it can be read */
    g.save(); g.translate(h * 0.5, h * 0.44); g.rotate(0.05 * Math.sin(t * 0.9)); const z = 0.78 * u * (1 - o.pulse * 0.2) * (1 + L * 0.06); g.scale(z, z); g.beginPath(); g.moveTo(0, 0); g.lineTo(18.6, 6.2); g.lineTo(10.4, 10.4); g.lineTo(6.2, 18.6); g.closePath(); g.lineJoin = 'round'; g.shadowColor = 'rgba(11,14,36,.45)'; g.shadowBlur = 3 * d * u; g.lineWidth = 10; g.strokeStyle = '#fff'; g.stroke(); g.shadowColor = 'transparent'; g.lineWidth = 5; g.strokeStyle = g.fillStyle = '#0b0e24'; g.stroke(); g.fill(); g.restore();
  }
}
