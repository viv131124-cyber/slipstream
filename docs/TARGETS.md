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

# Where we are (version 1.1.0, 2027-01-01)
Measured with the finished packages on GitHub's machines (`.github/workflows/windows.yml` and `mac.yml`), with computer voices.
Windows: Windows Server on an ordinary processor with 4 cores, at 100 % and at 150 % screen size. Mac: macOS 26.7 on a virtual M1 with 3 cores, so a real Mac is faster.

| What | Windows | Mac | Skydive |
|---|---|---|---|
| One word in a game, from the first sound to the change on the screen | right 317-327 ms, up 273-449, down 301-320, left 352-536 | right 682, up 368, down 591, left 694 | about 450 ms |
| "Open Notepad" (TextEdit on a Mac), from the first sound | open after 859-1123 ms (saying it takes 884) | decided after 1003, open after 4029 | short phrases: about 700 ms from the start of the last word |
| "Click compose", from the first sound | 716-872 ms (saying it takes 847) | decided after 1721, the page shows it after 3988 | the same |
| "Stop", while it works | 306-327 ms from the first sound | 307 | - |
| A dictated sentence is in the window | 255-304 ms after the last word | 463 | - |
| 20 seconds of talk without a break, 81 words | 0 wrong, the last one after 580-1149 ms | 0 wrong, 600 | - |
| Search in an app that is open | 313-361 ms from Enter to the words in its search box | 1919 | - |
| Search in a messenger that is closed (a stand-in that needs 1200 ms to load) | 3.1-3.7 s after the last word | 4.7 s | - |
| "Hey Slip, open Notepad" in one breath | open between 108 ms before and 25 ms after the last word ends | 1319 ms after it | - |
| A click right after scrolling a web page | 0.8-1.2 s on average, always the right thing | 0.8 s | - |
| Click grid, asked for in words | 1020-1416 clicks a minute, 35-52 ms, 0 misses | 1260, 39 ms, 0 misses | 209 clicks and 277 ms; Fastest 322 and 178 ms |
| Memory | 757-808 MB, mostly the speech model | 837-846 MB | - |

Windows 11 runs there on an ARM processor that has to translate the program. It shows what works and not how fast it is: one word in a game 0.9-1.2 s, the click grid 1092-1197 clicks a minute and 45-48 ms with 0-5 misses, memory 853-881 MB. All of its checks pass.

How the click grid number comes about: the AI looks once and sets a rule ("click the blue square"), then the helper's own loop finds and clicks. Skydive looks at every square with its model.

Why a click right after scrolling takes that long: browsers (and apps made of web pages) tell other programs where things are at the first movement and then only once every half second. Clicking sooner would hit the wrong thing.

**Not measured: anything with the real Claude.** `test/live/run.js` is ready for it, but needs a key and costs money. With a stand-in that answers after 420 ms, an email draft by voice is done 1.3-2.2 s after the last word on Windows and 2.7-3.7 s on the small virtual Mac.
How quickly and how well the real model answers decides everything beyond the built-in commands, so nothing here says that those parts match Skydive. That is also true for how well it says what its words are about: they are shown beside that thing.

**Not tried: a real microphone with a real person, the real WhatsApp, an ordinary Windows PC.** All voices are made by computers. One fast Indian-English one is often not understood when it says the name or "type ...".

Starting by its name: in 1.5 hours of other talk, full of sentences that sound like it, it started once by mistake ("Hey, slice the bread, please."). While it waits it needs under 1 % of one core (Apple M4).

Checks that pass: 396 of 396 on 33 Windows machines and 162 of 162 on 9 Macs with the finished packages (installing, updating by itself, the saved key, all ways of typing and clicking, voice); on a real Mac 247 small ones, 56 from sentence to action, 50 with the whole program. Of 618 spoken commands 607 do the right thing; two of the others searched for a word it had misheard. Of 948 spoken app names 833 open the right app, the others open nothing; that is counted without the AI, which gets what is left.
