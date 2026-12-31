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
Measured on GitHub's machines with the finished packages (`.github/workflows/windows.yml` and `mac.yml`), with computer voices.
Windows: Windows Server on an ordinary processor with 4 cores. Windows 11 runs there on an ARM processor that has to translate the program, so it shows what works and not how fast it is. Mac: macOS 26.7 on a virtual M1 with 3 cores, so a real Mac is faster.

| What | Windows | Mac | Skydive |
|---|---|---|---|
| One word in a game, from the first sound to the change on the screen | right 195-217 ms, up 344-395, down 365-386, left 463-473 | right 867, up 691, left 518-564 | about 450 ms |
| "Click compose", from the first sound | 729 ms (saying it takes 847) | - | short phrases: about 700 ms from the start of the last word |
| "Stop", while it works | 262-428 ms from the first sound | 260 (on a virtual M2 Pro) | - |
| Dictated text in the window | 269-399 ms after the last word | 359 | - |
| Search in an app that is open | 330-373 ms from Enter to the words in its search box | 1848 | - |
| A click right after scrolling a web page | about 1.0-1.2 s after the scroll, always the right thing | 0.7 s on average | - |
| Click grid, 60 s, asked for in words | 1224-1251 clicks a minute, 41-43 ms, 0 misses | 1626 and 24 ms (virtual M2 Pro) | 209 clicks and 277 ms; Fastest 322 and 178 ms |
| Memory | 712-762 MB, mostly the speech model | 762-767 MB | - |

How the click grid number comes about: the AI looks once and sets a rule ("click the blue square"), then the helper's own loop finds and clicks. Skydive looks at every square with its model.

Why a click right after scrolling takes that long: browsers (and apps made of web pages) tell other programs where things are at the first movement and then only once every half second. Clicking sooner would hit the wrong thing.

**Not measured: anything with the real Claude.** `test/live/run.js` is ready for it, but needs a key and costs money. With a stand-in that answers after 420 ms, an email draft by voice is done 1.3-1.5 s after the last word on Windows and 3.1-4.4 s on the small virtual Mac.
How quickly and how well the real model answers decides everything beyond the built-in commands, so nothing here says that those parts match Skydive.

Checks that pass, on both Windows versions: helper 32, whole app 36, installer 10, installed for everyone 5.
