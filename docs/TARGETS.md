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

# Where we are (version 1.1.2, 2027-01-02)
Measured with the finished packages on GitHub's machines (`.github/workflows/windows.yml` and `mac.yml`), with computer voices.
Windows: Windows Server on an ordinary processor with 4 cores, at 100 % and at 150 % screen size. Mac: macOS 26.7 on a virtual M1 with 3 cores, so a real Mac is faster.

| What | Windows | Mac | Skydive |
|---|---|---|---|
| One word in a game, from the first sound to the change on the screen | right 257-374 ms, up 277-511, down 351-432, left 379-534 | right 1521, up 459, down 452, left 702 | about 450 ms |
| "Open Notepad" (TextEdit on a Mac), from the first sound | open after 914-968 ms (saying it takes 884) | decided after 955, open after 1787 | short phrases: about 700 ms from the start of the last word |
| "Click compose", from the first sound | 765-870 ms (saying it takes 847) | decided after 1515, the page shows it after 4134 | the same |
| "Stop", while it works | 314-319 ms from the first sound | 215 | - |
| A dictated sentence is in the window | 240-377 ms after the last word | 235 | - |
| 20 seconds of talk without a break, 81 words | 0 wrong, the last one after 462-2319 ms | 0 wrong, 1298 | - |
| Search in an app that is open | 329-476 ms from Enter to the words in its search box | 1066 | - |
| Search in a messenger that is closed (a stand-in that needs 1200 ms to load) | 2.7-3.2 s after the last word | 5.9 s | - |
| "Hey Slip, open Notepad" in one breath | open between 108 ms before and 49 ms after the last word ends | 53 ms after it | - |
| A click right after scrolling a web page | 0.8-1.0 s on average, always the right thing | 0.7 s | - |
| Click grid, asked for in words | 1158-1350 clicks a minute, 37-45 ms, 0 misses | 1623, 24 ms, 0 misses | 209 clicks and 277 ms; Fastest 322 and 178 ms |
| Memory | 722-785 MB, mostly the speech model | 826-832 MB | - |

These are single runs on rented machines that share their processor with others, so a value can be twice as high or half as high the next time.

Windows 11 runs there on an ARM processor that has to translate the program. It shows what works and not how fast it is: one word in a game 0.9-1.3 s, the click grid 1089-1215 clicks a minute and 43-49 ms with 1 miss, memory 1.2 GB. All of its checks pass.

How the click grid number comes about: the AI looks once and sets a rule ("click the blue square"), then the helper's own loop finds and clicks. Skydive looks at every square with its model.

Why a click right after scrolling takes that long: browsers (and apps made of web pages) tell other programs where things are at the first movement and then only once every half second. Clicking sooner would hit the wrong thing.

**Not measured: anything with the real Claude.** `test/live/run.js` is ready for it, but needs a key and costs money. With a stand-in that answers after 420 ms, an email draft by voice is done 1.3-2.1 s after the last word on Windows and 2.0-5.2 s on the small virtual Mac. The longest times there are right after the browser was started: it takes seconds until it tells other programs what is on its page.
How quickly and how well the real model answers decides everything beyond the built-in commands, so nothing here says that those parts match Skydive. That is also true for how well it says what its words are about: they are shown beside that thing.

**Not tried by us: a real microphone with a real person, the real WhatsApp, an ordinary Windows PC.** All voices are made by computers. One fast Indian-English one is often not understood when it says the name or "type ...".

Closing it (Esc twice, the shortcut, the mouse; while it listens, types, works or asks) is tried 90 times on each Windows system: it closes every time.

What goes over the network is written down from outside, on both Windows systems and on a Mac, with the finished program (`test/traffic.js`): nothing before "I understand", nothing while it listens, and otherwise only api.anthropic.com and github.com.

Starting by its name: in 1.5 hours of other talk, full of sentences that sound like it, it started once by mistake ("Hey, slice the bread, please."). While it waits it needs under 1 % of one core (Apple M4). (Measured with version 1.1.0; the part that listens is the same.)

Checks that pass: 543 of 543 on 41 Windows machines and 280 of 280 on 14 Macs with the finished packages (installing, updating by itself, the saved key, all ways of typing and clicking, voice, closing, the network); on a real Mac 280 small ones, 60 from sentence to action, 44 with the whole program. Of 618 spoken commands 607 do the right thing; two of the others searched for a word it had misheard. Of 948 spoken app names 833 open the right app, the others open nothing; that is counted without the AI, which gets what is left. (The last two counts are from version 1.1.0.)
