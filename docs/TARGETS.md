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
Measured on GitHub's Windows machines with the finished installer (`.github/workflows/windows.yml`), with computer voices.
Times are from Windows Server on an ordinary processor with 4 cores. Windows 11 runs there on an ARM processor that has to translate the program, so it shows what works and not how fast it is.

| What | Slipstream | Skydive |
|---|---|---|
| One word in a game, from the first sound to the change on the screen | right 217 ms, up 344, down 365, left 463 | about 450 ms |
| "Click compose", from the first sound | 729 ms (saying it takes 847) | short phrases: about 700 ms from the start of the last word |
| "Stop", while it works | 428 ms from the first sound | - |
| Dictated text in the window | 269 ms after the last word | - |
| Search in an app that is open | 373 ms from Enter to the words in its search box | - |
| Click grid, 60 s | 1413-1479 clicks a minute, 33-34 ms, 0 misses | 209 clicks and 277 ms; Fastest 322 and 178 ms |
| Memory | 762 MB, mostly the speech model | - |

How the click grid number comes about: the AI looks once and sets a rule ("click the blue square"), then the helper's own loop finds and clicks. Skydive looks at every square with its model.

**Not measured: anything with the real Claude.** `test/live/run.js` is ready for it, but needs a key and costs money. With a stand-in that answers after 420 ms, an email draft by voice is done 1.1 s after the last word when it comes in one answer and 1.7-1.9 s when it takes two or three.
How quickly and how well the real model answers decides everything beyond the built-in commands, so nothing here says that those parts match Skydive.

Checks that pass, on both Windows versions: helper 32, whole app 34, installer 10, installed for everyone 5. On a Mac: 123 unit, 51 end to end.
