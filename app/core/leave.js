'use strict';
// A session that was started by its name ends by itself when nothing more is asked of it: nobody wants to reach for the keyboard to close what they opened from across the room, and what a television says later is not meant for us.
// Only what was done or answered keeps it open, not mere talk. Sessions that were started by hand stay until they are closed.
class Leave {
  // solid(): something is going on that must never be cut off: a task that has begun to act, a question, dictation. busy(): somebody is talking, or the AI is thinking about what was said. end(): close the session.
  constructor({ solid, busy, end, now = Date.now, first = 8000, more = 12000, last = 20000 }) { Object.assign(this, { solid, busy, end, now, first, more, last }); this.on = false; this.timer = null; }
  begin() { this.stop(); this.on = true; this.until = this.now() + this.first; this.quiet = 0; this.timer = setInterval(() => this.check(), 200); if (this.timer.unref) this.timer.unref(); }
  stop() { clearInterval(this.timer); this.timer = null; this.on = false; }
  // Something was done, or said to them: then there is time for the next wish, and time to read what it says.
  did(text = '') { if (this.on) { this.until = Math.max(this.until, this.now() + this.more + Math.min(20000, String(text).length * 50)); this.quiet = 0; } }
  check() {
    if (!this.on) return; const t = this.now(); if (this.solid()) { this.until = Math.max(this.until, t + 3000); this.quiet = 0; return; } if (t < this.until) return;
    if (this.busy() && t < this.until + this.last) { this.quiet = 0; return; } if (!this.quiet) this.quiet = t; if (t - this.quiet < 400) return; this.stop(); this.end();
  }
}
module.exports = { Leave };
