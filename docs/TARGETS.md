# What we have to match (measured from OpenAI's own Skydive page and livestream, 2026-12-31)

Sources: openai.com/index/meet-skydive (page + 3 clips), livestream youtube suIHOhNhgao (frame-by-frame, caption word times).

## Speed
| Test | Skydive | How measured |
|---|---|---|
| Click grid 16x16, 60 s, Default | 209 clicks/min, 277 ms avg reaction | OpenAI clip, last frames |
| Click grid 16x16, 60 s, Fastest | 322 clicks/min, 178 ms avg reaction | OpenAI clip, last frames |
| Old ChatGPT computer use, same grid | 12.6 clicks/min, 4656 ms | OpenAI clip |
| One spoken word -> screen changes ("left", "down") | ~0.45 s from START of the word (0.27-0.61, n=10) | livestream 160-176 s |
| Short spoken phrase -> screen changes ("close the window", "go to Gmail") | ~0.7 s from start of the LAST word | livestream 191, 208 s |
| Playing 2048 by itself, "as fast as you can" | ~0.55 s per move (27 moves / 14.7 s) | livestream 177-192 s |
| OSWorld 2.1 task | ~2 min (old: 11 min) | OpenAI claim |
Network floor here: a rejected request to api.anthropic.com takes 0.25-0.29 s on a warm connection.

## Interface
- Voice mode: glassy blue lobed orb (~34 px on a 1456-wide desktop, about 44 css px) with a dark rounded arrow in it, top centre;
  pill tucked under it: label + black round stop button with white square. Label shimmers: "Listening", "Working", or a short task title ("Show the full map").
- Text mode: glass capsule "Control computer" placeholder, mic icon at right; while working mic + black stop button. Capsule tints to what is behind it.
- Agent cursor: its own black rounded arrow, thick white outline, rotates to its direction of travel, soft light tail; user's pointer is separate.
- Replies: text bubble on the screen (white, or black with white text; colour changeable on request), text streams in, a round dot is the pen/caret and
  detaches like a droplet at the end. Bubble radius large, text ~20-24 px. Hover shows a small round x to dismiss.
- Drawings: arrows drawn progressively by the dot, circles, check marks, plain notes next to things.
- Confirm: small black pill beside the agent cursor: countdown ring + "Tab to send email now".
- Start: icon in main window, tray/taskbar icon, shortcut (Windows: Ctrl+Shift+Space). Stop: button, Esc twice within 1 s, same shortcut.
- User moves mouse / types -> agent pauses, user always wins.
- Starts the first step while the user is still talking; can be redirected mid-task; voice and text can be switched mid-session.
- Settings: Action speed Deliberate / Balanced / Fast; Model speed Default / Fastest; custom instructions; keep focus; mic; shortcut.

## Known Skydive weaknesses to beat (reviews)
- typed "stop" lost because it steals keyboard focus; not clear when it is done; silent wrong numbers; stop does not undo; weekly hour limits; meter keeps running while listening.

# Where we are (2026-12-31)
Measured on this Mac (Apple M4) with the practice desktop and computer voices. Nothing below has been measured on Windows or with the real Claude yet.

| What | Slipstream | Skydive |
|---|---|---|
| One word in a game, from the first sound | 202-631 ms, average 345 ms (6 words, 2 voices) | about 450 ms |
| 18 spoken commands, from the first sound to the action | all worked, middle 644 ms, best 202, worst 1231 | (short phrases: about 700 ms from the start of the last word) |
| Click grid | 3612 clicks/min, 17 ms: the AI sets the rule once, then the helper's own loop clicks | 209-322 clicks/min |
| Email draft by voice, with a stand-in that answers in 420 ms | done 1.8 s after the last word | unknown for the same task |

Still to be measured: everything on real Windows (`test/win`), and speed and quality with the real Claude (`test/live/run.js`).
Checks that pass here: 52 unit, 29 engine, 7 first start, 10 whole app.
