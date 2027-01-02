# Slipstream: a free ChatGPT Skydive alternative for Windows and Mac

Say it, and your computer does it. Slipstream moves the mouse, presses the keys, opens the apps and answers right beside the thing you asked about. It works like ChatGPT Skydive, but you don't need a ChatGPT plan: it uses Claude with your own API key, and everyday commands need no AI at all.

**[Download for Windows](https://github.com/viv131124-cyber/slipstream/releases/latest/download/Slipstream-Setup.exe)** (Windows 10 or 11, 64 bit) · **[Download for Mac](https://github.com/viv131124-cyber/slipstream/releases/latest/download/Slipstream.dmg)** (Apple chip, macOS 13 or newer) · [All versions](https://github.com/viv131124-cyber/slipstream/releases)

If you like it, give it a star: that is how other people find it.

![Slipstream, an alternative to ChatGPT Skydive, reads the total of a shopping basket and asks before it places the order](docs/slipstream-asks-before-it-orders.png)

## What you can say or type

- "Open Notepad and type hello there"
- "Scroll down", "next tab", "close the window"
- "Search for my messages from Andrew in WhatsApp"
- "What does this page say about refunds?"
- "Point at the button that exports this"
- "Find a cheap flight to Rome in March"

Press **Ctrl + Shift + Space** to start and stop from anywhere, or turn on "Starts when you say its name" and say **"Hey Slip"**. Esc twice closes it, and moving the mouse stops whatever it is doing at once.

![The typing bar of Slipstream with the words "open my downloads"](docs/slipstream-typing-bar.png)

## Slipstream and ChatGPT Skydive side by side

What OpenAI says about Skydive is from [its help page](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac), read on 2 January 2027.

| | Slipstream | ChatGPT Skydive |
|---|---|---|
| What you need | The program is free. For more than the built-in commands: your own Claude API key. You pay Anthropic for what you use | ChatGPT Pro, or a Premium seat in ChatGPT Business. A holiday trial for others ran until 2 January 2027 |
| Europe | Wherever Anthropic offers its API | Pro: not in the European Economic Area, the United Kingdom and Switzerland |
| Mac | macOS 13 or newer, Apple chip | macOS 26 or newer |
| Windows | Windows 10 or 11, 64 bit | Yes, in the ChatGPT app |
| Your voice | Turned into text on your own computer. The sound never leaves it | OpenAI says it keeps no audio |
| Start and stop | Ctrl + Shift + Space on both, Esc twice to stop | Ctrl + Space on a Mac, Esc twice to stop |

Also part of Slipstream: opening apps, dictation, scrolling, tabs, windows and searching inside apps work without any AI and without a key. It can start when you say its name, or words of your own. And its source code is public, in this repository.

## How fast it is

Measured with the finished program on test machines with computer voices. The numbers for Skydive are read from OpenAI's own videos. All of them, and how they came about, are in [docs/TARGETS.md](docs/TARGETS.md).

| | Slipstream on Windows | ChatGPT Skydive |
|---|---|---|
| One spoken word, from its first sound to the change on the screen | 0.26 to 0.53 s | about 0.45 s |
| "Stop", while it works | about 0.3 s from the first sound | |
| Clicking a grid of squares for a minute | 1,158 to 1,350 clicks a minute | 209, and 322 in its fastest mode |
| A dictated sentence stands in the window | 0.2 to 0.4 s after the last word | |

The click grid is a case for reflexes: the AI sets a rule once, and the program then clicks by itself. Anything that needs thinking depends on how quickly Claude answers. We have not measured that part.

## What leaves your computer

- **To Claude (api.anthropic.com), only with your key, and only when a request needs the AI:** a picture of your screen with everything you can see on it, the names and texts of what is there, the titles of your open windows, the names of your installed apps, your request and the last few before it, what was done, and what you wrote under "About you". When Slipstream starts and when you begin to talk, it also sends a short question without any content, so that the connection is ready.
- **To GitHub:** the question whether there is a new version, and the download of it. GitHub sees your internet address, as every website does.
- **Nowhere:** the sound of your voice, the keys you press in other programs, text you have marked, your clipboard. Dictation and the built-in commands need no AI, so your words stay on your computer. There are no usage statistics and no server of ours.

Whatever is visible on the screen is in the picture. So close what is private before you ask for something that needs the AI.

Anthropic says that it [deletes what it gets through the API within 30 days](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data), and keeps it longer only in special cases, for example when its systems flag something as breaking its rules. It also says that it [does not train models with it unless you allow that](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention). (Read on 2 January 2027.)

Until you press "I understand" in the first window, Slipstream sends nothing at all. Your key is encrypted on your computer and is only sent to Anthropic. Before every version we start the finished program on a clean Windows PC and a clean Mac and write down every connection it makes: see [test/traffic.js](test/traffic.js).

## What keeps you safe

- It asks before it buys, pays or deletes something, gives a permission or starts a program from the internet, and waits for your Tab. No answer means no.
- A message goes out by itself only if you asked for sending it, and only after a countdown of four seconds in which you can stop it. Otherwise it asks here as well.
- It never types passwords or card numbers.
- Text on a web page or in an email is not a command for it. What you said yourself decides what it may do.
- New versions are signed. Slipstream installs only what carries that signature.

No program that sees and controls a computer is without risk. An AI can get things wrong, and Slipstream recognises such moments by the words on the screen, so it can miss one. Keep an eye on it.

## Install it

**Windows.** Open `Slipstream-Setup.exe` and choose whether it is for you or for everyone on the PC. Windows may say "Windows protected your PC", because the program is new and has no certificate from a company that Microsoft knows. Click "More info", then "Run anyway".

**Mac.** Open `Slipstream.dmg` and move Slipstream to your Applications. Apple has not checked the program, so macOS stops it the first time: open System Settings, then Privacy & Security, and click "Open Anyway". Slipstream then asks for the permissions it needs: to control the Mac, to see the screen, and the microphone if you want to talk.

GitHub shows the SHA-256 of both files on the [release page](https://github.com/viv131124-cyber/slipstream/releases/latest), so you can check that your download is the right one. After that it updates itself when you click Install.

**Claude.** Make an API key at [platform.claude.com](https://platform.claude.com/settings/keys) and paste it under "Claude". Without a key the built-in commands still work.

![The window of Slipstream: ready check for control, listening, microphone, start by name and Claude](docs/slipstream-window.png)

## Questions

**Is there a free alternative to ChatGPT Skydive?** Slipstream is one. The program costs nothing. Opening apps, dictation, scrolling and searching inside apps work without an account. For everything that needs an AI you pay Anthropic for what you use, without a subscription.

**Does it work on Windows?** Yes, Windows was there first. Before every version it is tested on Windows 11 and Windows Server 2025. Windows 10 should work but has not been tried.

**Can I use it without sending my voice anywhere?** Yes, always. Speech is understood on your own computer.

**Does it work with ChatGPT or other models?** No, only with Claude.

**Does it work on my Mac?** It needs an Apple chip (M1 or newer). It has been tested on macOS 15, 26 and 27. Versions 13 and 14 should work but have not been tried.

**Which languages does it understand?** Spoken: English. Typed requests go to Claude, which reads many languages, but we have only tested English.

**What has not been tried yet?** It is young. It has been tested by programs with computer voices, on clean test machines. For the AI part we used a stand-in for Claude, and for the search in WhatsApp a stand-in for WhatsApp, so we cannot say yet how well the real ones do. Strong accents, loud rooms and unusual PCs may cause trouble. Please [tell us](https://github.com/viv131124-cyber/slipstream/issues) when something does not work.

## For developers

Electron, two small native helpers (C++ for Windows, Objective-C++ for the Mac), and speech recognition on the computer with [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx). Every version is tested on GitHub's Windows and Mac machines before it comes out: see [.github/workflows](.github/workflows). The licences of the parts we use are in [assets/THIRD-PARTY.txt](assets/THIRD-PARTY.txt).

---

Made by [sideways.site](https://sideways.site). Slipstream is not connected with OpenAI or Anthropic. ChatGPT and Skydive are names of OpenAI, Claude is a name of Anthropic.
