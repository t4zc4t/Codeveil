# Codeveil

Codeveil puts what I'm doing in VS Code on my Discord profile, but I decide how much of it people actually see. Most presence extensions share the file name, the project and sometimes the repo link by default. That's fine for open source work, but not for client work, school stuff or anything I haven't announced yet. So here the card can say I'm working without saying on what.

It talks to the Discord desktop app directly over its local socket, no extra helper app and no third party RPC library.

## Privacy modes

There are three, and I switch between them from the status bar or with `Ctrl+Alt+P`.

Open shows the file, the project and the language, like a normal presence extension. Focus shows that I'm working and in which language, but never the file or the project name. Ghost only says I'm coding, nothing else.

On top of that, a few things are always handled no matter the mode:

- The git branch and a repo button are off unless I turn them on. When the button is on, any username or token inside the remote URL is stripped first.
- Files like `.env`, keys, certificates and anything named secret, password or credential are never named on the card. They show as "a private file" instead. The list is editable.
- Anything that looks like a token, an API key, a long hash or an email address gets scrubbed from the card text before it leaves VS Code.
- Workspaces can be hidden by name or path (globs work, like `client-*`), which forces them into focus or ghost mode. There's a menu entry to hide the one I have open.
- Workspaces can get an alias, so `acme-internal` can show up as "Side project".
- Setting `codeveil.enabled` to false in a workspace's own settings means that workspace is never shared at all.

The "Preview what Discord sees" command opens the exact card that's being sent, so I don't have to check my profile from another account.

## Turning it off

`Ctrl+Alt+D` turns it on and off, and the status bar item does the same with a click. There's also a pause for 15 minutes up to 4 hours, it comes back on by itself after that. When it's off the card is cleared right away, it doesn't wait for Discord to time out.

## Idle

After 5 minutes without typing, moving the cursor or coming back to the window I count as idle (the time can be changed, or set to 0 to never go idle). What happens then is up to me: show an idle card, remove the card completely, or hide idling, where the card just stays as if I'm still working. The timer can also restart when I'm back.

## Decoy files

With decoy files on, the card shows a fake file instead of the real one and swaps it at random times, about every 6 minutes by default with some randomness so it doesn't look like a timer. The cursor line moves a little between swaps too.

The fake names can come from three places. Generated ones look like real files in the language I'm writing (`userService.ts`, `data_loader.py`, `Navbar.tsx` and so on), a custom list I write myself, or random real files from the open workspace with sensitive files skipped. Pair it with idle set to "hide idling" and the card keeps looking busy while I'm away.

## Everything else

- Language icons for 35+ languages, plus idle, debug and editor badges
- Debugging gets its own card
- Elapsed timer from the session, the workspace or the current file, or no timer
- Every card line is a template, with variables like `{file}`, `{folder}`, `{workspace}`, `{language}`, `{line}`, `{col}`, `{lines}`, `{errors}`, `{warnings}`, `{problems}` and `{branch}`
- Up to two custom buttons, like a portfolio link
- Choose what the Discord member list shows next to my name: the app name, the top line or the second line
- Reconnects on its own when Discord restarts, and stays within Discord's update limits
- Works with Remote SSH, WSL and dev containers since it always runs on the local side where Discord is

## Install

1. Download `codeveil.vsix` from the latest release.
2. In VS Code open the Extensions view, click the `...` menu and pick Install from VSIX.
3. The first time it asks for a Discord application ID. Make an app at [discord.com/developers/applications](https://discord.com/developers/applications), the app's name is what shows after "Playing", and paste its Application ID. You can change it later with "Codeveil: Set Discord application ID".

The Discord desktop app has to be running, the browser version can't receive presence.

## Building it

```
npm ci
npm test
npm run package
```

That makes the `.vsix` in the project folder. The card icons are drawn by `scripts/make_icons.py` and loaded from this repo, so if you fork it you can point `codeveil.images.baseUrl` at your own copy.

## License

MIT
