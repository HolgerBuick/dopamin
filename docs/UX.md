# The flow of the game, and why

How a player moves through Dopamin, and the reasons from player psychology behind it. Read this before adding a
screen, a button, a reward or a pop-up: most ideas fit one of the places below, and the reasons say where.

## Principles

- **Play is one tap away.** Every screen of the hub has the play button or the tab bar; "again" stays in reach at
  the bottom of the over screen; the first launch has nothing but the play button. Time from wanting to play to
  playing is what keeps a short-session game alive.
- **One big thing per screen, the rest small** (Hick's law: every extra choice slows the decision and tires). The
  play screen has the play button; what is waiting is a chip (at most three), never a card that pushes "play" down.
  Settings are behind ⚙️, the day's things on their own tab.
- **Progressive disclosure.** A new player meets one thing at a time: the training, the first run, then the hub
  opens (journey, today, shop, trophies), after two runs the daily run and the blitz, after three the mutators and
  the weekly challenge, at player level 3 the boss rush. Each step is announced once, with a glow on what is new.
- **Flow is not interrupted unasked.** A run never stops for a menu the player did not open: powers wait on the ⚡
  button, which only lights up in a quiet moment; the cards open by themselves only at natural breaks (a new zone,
  a beaten boss) – and in the first five runs in a quiet moment, before the player knows the button. Cards that
  may wait have "later". After every return to the run the world starts in slow motion, so the finger finds its
  place before anything is close.
- **The end is what is remembered** (peak-end rule). The over screen leads with the best thing about the run.
- **Competence, not only luck.** Every loss says what got you and how to deal with it; several very short runs in
  a row bring a general tip. Personal bests and "you are getting better" make progress visible.
- **Autonomy, no guilt.** Dots on tabs mean "something to collect or new to look at", never "you have not played
  today". One missed day keeps the daily streak, and someone coming back is welcomed. When the day's things are
  done, the today tab says so: a clear place to stop. Stopping never costs anything: "end run" on the pause screen
  ends the run like any other, with everything it earned (a run of under five seconds – a mode tapped by mistake –
  is dropped instead), and "menu" after a run goes back to where it was started (journey, today, play).
- **Choices with a future.** A power card that completes a pair says which legendary it opens, and taking it
  announces "legendary ready" – the next level-up becomes something to look forward to.
- **Progress is safe.** It lives only in the browser, so the settings make a backup code (share sheet or clipboard)
  and restore one, asking before anything is replaced; after a few runs the game asks the browser to keep its data.
- **Ready to buy stands out.** In the shop, a price that can be paid now has a gold frame; the rest wait quietly.
- **Fair surprises.** Rewards have variety (the chest), but bad luck is capped (a look at the latest in the fifth
  chest) and every reward gets sound, light and vibration.

## The places

| Place | What it is for | Where in the code |
|---|---|---|
| Play (title) | the play button; rank and record; chips: the gift, a full chest, the next thing to save for; a friend's challenge; modes (journey, blitz, boss rush); mutators (folded) | `src/ui/home.js` `renderPlay` |
| Today | the gift calendar, three missions (one swap a day), the daily run, the weekly challenge, "all done for today" | `home.js` `renderToday` |
| Shop | upgrades, looks with try-on, the ascent | `src/ui/shop.js` |
| Trophies | trophies, codex, encounters, last runs, statistics | `src/ui/records.js` |
| Settings (⚙️) | sound, music, vibration, calm effects, control speed, language, training, back up / restore progress, install, share | `home.js` `renderSettings` |
| The run | HUD, ⚡ button, banners (queued, so none is cut off; away from a run only a small note at the top), first-meeting cards | `src/ui/levelup.js`, `src/ui/banner.js`, `src/render.js` |
| Pause | the stage goal, today's open missions with this run's progress, the powers taken (tap for what they do), sound / music / vibration switches, resume, end run | `ui/pause.js` |
| Over screen | headline, score, story, rewards, one thing to learn, details, again | `src/ui/over.js` |

The tab bar shows on the four hub screens once the first run is done; the phone's back button goes from a tab to
play, and from play it may close the app.

## The over screen in order

1. **Headline**: "Game over", "Time's up", "Run ended" or a stage result. When the score has counted up it turns
   into "New record!" or "Strong run!" (a personal best) – the surprise comes at the peak, not before the number.
2. **Score**, counting up with ticks.
3. **Story**: at most two lines, the heaviest first – weekly target reached, a friend's challenge, so close to the
   record, missed the weekly target by, a personal best, getting better, a mission nearly done – and, when nothing
   heavier is there, what opens next ("after the next run: daily run & blitz") or a trophy nearly reached.
4. **What it earned**: crystals counting up, missions and trophies done in the run, the XP bar filling level by
   level (each level-up with its reward), the chest bar (with "open" when full).
5. **One thing to learn**: what got you and its tip – or, when stuck, a general tip.
6. **Details** (folded): the run's numbers, the score curve against the record, where the crystals came from.
7. **Again** (or **next stage** in the journey), menu, share.

## The first minutes

First launch: logo and play button only → the training (five steps, skippable) → straight into the first real
run, with the calm first half minute, the shield and the power cards opening in quiet moments → the over screen
(the first run is always a record) → the hub opens with a banner, the gift chip and dots on the tabs.

## Look

- Depth without cost: behind the grid two soft clouds in the zone's colour and drifting stars (`sky` in
  `render.js`), a light rim on every enemy, a breathing ring around the figure. Sprites and plain shapes only.
- Panels are lit from above and cast a soft shadow; screens fade in; a sweep of light runs over the big button.
  `prefers-reduced-motion` stops the fade and the sweep.
- A banner longer than a few words is set smaller, so it does not hide half the field.
