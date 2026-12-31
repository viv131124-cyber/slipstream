// Which system this is, and what that changes for the shared parts. main.js says so before it loads them; without that it is Windows, as in most of the tests.
const MAC = process.env.SLIP_OS === 'mac';
// The rest of the app names the usual shortcuts the way Windows has them. This gives what a Mac has for the same thing. In most of them Cmd takes the place of Ctrl.
const SAME = { 'ctrl+y': 'shift+cmd+z', 'ctrl+shift+t': 'shift+cmd+t', 'ctrl+tab': 'ctrl+tab', 'ctrl+shift+tab': 'ctrl+shift+tab', 'alt+left': 'cmd+[', 'alt+right': 'cmd+]', f5: 'cmd+r', f11: 'ctrl+cmd+f', 'ctrl+home': 'cmd+up', 'ctrl+end': 'cmd+down', 'win+d': 'showdesktop', 'alt+tab': 'cmd+tab', win: 'cmd+space', 'win+printscreen': 'shift+cmd+3' };
const key = (c) => (!MAC ? c : SAME[c] || c.replace(/^ctrl\+/, 'cmd+'));
module.exports = { MAC, key, PC: MAC ? 'Mac' : 'PC' };
