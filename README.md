# presence

a small tray app that writes what your discord profile says you're doing.

![the presence panel: a kind is picked, two lines are typed, apply is pressed, and the card next to it changes](assets/loop.webp)

*the app's real window with made-up activities. the card on the right is drawn for the film. nothing is connected to discord in it. [a still](assets/still.webp)*

click the dot in the tray, type, press apply. the dot is grey when nothing is shown and blue when something is.

- playing, listening, watching or competing, with two lines of text
- a large and a small picture, each with a text that shows when you point at it
- a timer that counts up or down, a party size, two link buttons
- presets, also in the right click menu of the dot
- a preview, before anybody else sees it
- what [lucid](https://github.com/fvtr/lucid), a small spotify player, is playing right now, with lyrics if you want them. it reads the local connection of spotify soloist, the part of lucid that plays the music.

## get it

[download the installer](https://github.com/fvtr/presence/releases/latest) for windows 10 or 11, 64 bit.

it isn't signed, so windows may say "windows protected your pc". press **more info**, then **run anyway**. `SHA256SUMS` next to the installer has its checksum. or build it yourself, see below.

## the application id

discord shows an activity only in the name of an application. you make one yourself. it's free and doesn't need to be a bot.

1. start presence. the first time it opens by itself and asks for the id. the button there opens [discord's application page](https://discord.com/developers/applications).
2. press **new application**. its name is what your profile will say after "playing".
3. copy the **application id** from the page and paste it into presence. it's a number with 17 to 20 digits.

the dot next to "connected" turns green. discord has to run on the same computer, the desktop app, not the website.

## pictures

either an address that starts with `https://`, or the name of a picture you uploaded to your application, under **rich presence**, **art assets**. the preview can only show addresses. uploaded pictures show up in discord all the same.

## what goes where

- your activity goes to the discord app on your computer, through its local connection. discord shows it to others, as it does with games.
- the application id and everything you type stay in `%APPDATA%\Presence\presence-data.json`. on a mac that's `~/Library/Application Support/Presence`.
- the preview loads the pictures you give it from their addresses. with lucid on, that's the album cover, from spotify.
- lyrics are off until you switch them on. then the title, artist, album and length of each song go to [lrclib.net](https://lrclib.net), which has the lyrics. nothing else goes there.
- no account, no statistics, no updates by itself.

## what it can't do

- show anything while discord is closed, or while activity sharing is off in discord's settings.
- promise that you see your own link buttons. discord may hide them from you, others get them.
- follow every line of a song. discord drops updates that come too quickly, so lyrics come in groups, about every ten seconds.
- replace the application's name for sure. there is a field for it, but discord may ignore it. then rename the application.
- run on linux, as far as anybody knows. nobody has tried. on a mac it runs from source.

## build it

you need [node](https://nodejs.org) 22.12 or newer.

```
git clone https://github.com/fvtr/presence
cd presence
npm ci
npm start
```

`npm start` runs it. it uses the same settings as the installed one, and only one of them runs at a time.

`npm run dist:win` writes the installer to `release/`, also from a mac. `npm test` checks the parts against a stand-in for discord. `npm run smoke` starts the real thing without a window and tries what the page must not be able to do.

## licence

MIT. what's inside from others: [THIRD-PARTY.txt](THIRD-PARTY.txt). written with claude, which is named in every commit.

presence isn't made by discord and has nothing to do with them. the same goes for spotify and lrclib.
