'use strict';
// Being deaf without a word is the worst that can happen to a voice session. While one is on, the listener reports a level about 30 times a second.
// If nothing has come for a while, the microphone is started afresh; if that does not help twice, the person is told.
class Hearing {
  constructor({ restart, tell, ready = () => true, now = Date.now, wait = 2500 }) { Object.assign(this, { restart, tell, ready, now, wait }); this.on = this.mic = false; this.tries = 0; this.last = 0; this.timer = null; }
  begin() { this.end(); this.on = true; this.last = this.now(); this.timer = setInterval(() => this.check(), 500); if (this.timer.unref) this.timer.unref(); }
  end() { clearInterval(this.timer); this.timer = null; this.on = this.mic = false; this.tries = 0; }
  // The microphone is open now, or the listener has just got ready: the time counts from here.
  opened() { this.mic = true; this.last = this.now(); }
  closed() { this.mic = false; }
  sound() { this.last = this.now(); this.tries = 0; }
  check() {
    if (!this.on || !this.mic) return; if (!this.ready()) { this.last = this.now(); return; } if (this.now() - this.last < this.wait) return;
    this.mic = false; if (++this.tries > 2) this.tell(); else this.restart();
  }
}
module.exports = { Hearing };
