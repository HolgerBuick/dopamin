# Dopamin

**Ein Finger. Pures Adrenalin.** A fast one-thumb action game for the browser and phone – installable as an app,
playable offline. Singleplayer.

Drag anywhere to move your glowing core. Grab the sparks, dodge everything red, double-tap to dash straight
through danger. Every run starts with a shield that recharges, and the first half minute is calmer, so a
new player has time to learn. Close calls slow time and fill your adrenaline; when it is full you go **OVERDRIVE**: double points,
and you smash whatever you touch (after it the bar rests for a moment). Every few minutes a **boss** arrives – dash or overdrive into it before it
escapes. Level up during the run and pick one of three powers – the run does not stop for it: a ⚡ button waits until
you tap it, and the choice opens by itself at a natural break (a new zone, a boss beaten); the button lights up when nothing
dangerous is near, and in the first few runs the choice opens there by itself.

Between runs a tab bar leads to **play**, **today** (gift calendar, missions, daily run, weekly challenge), the
**shop** and the **trophies**; settings are behind ⚙️. A new player sees only the play button: the training leads
straight into the first run, then the rest opens step by step (docs/UX.md).

Between runs: crystals buy permanent upgrades and skins (with every upgrade at the top, the **ascent** starts
them again for +10 % crystals and XP for ever); three **daily missions** (one can be swapped each day) and a **daily reward** calendar
(day 7: a chest; one missed day does not break the streak) bring you back; late upgrades give a free **start power** or a **phoenix** revival; the **daily run** is the same world for everybody each day. Take two matching powers
and a **legendary** one appears (twelve of them; a card that completes a pair says which one it opens). The daily run and the blitz open after two runs; after three, **mutators** (folded away under the play
button) make runs harder for more crystals, and 38
**trophies** with a statistics screen track everything you have done. During a run you see whether you are ahead
of your record (▲/▼); in the daily run your best try of the day races along as a ghost. Earned crystals fill a
**chest** with crystals, skins or trails inside. Every 45 seconds the run enters a new **zone** (new colours, a new
mix of hazards, the screen swept into points); after four minutes **overtime** makes every minute harder, so
every run ends some time. **Power-ups** (mega magnet, slow motion, double points, extra
shield, bomb, ghost, golden rain) appear on the field. Later in a run **mines** blink and burst into shock waves, **splitters** burst into six shards, **snakes**
wiggle across the screen, **meteor showers** mark where they will hit and **walls** slide in with one gap to slip through; new powers bring a **satellite** that smashes what it touches, a **time field** that
slows hazards near you and luckier power-ups – each with a legendary upgrade. Every run earns XP for your **player level**: each level pays crystals, every
fifth a chest, and levels 5, 10, 20 and 30 give looks you cannot buy; ranks go from Rookie to Legend. The **power
codex** on the trophy screen shows every power you have discovered – new ones are marked on the level-up cards.
The **journey** has 60 stages in six chapters (Neon, Inferno, Abyss, Toxic, Void, Storm): each stage has one goal –
survive, score, collect gold, close calls, combos, smash, dash, overdrive, power-ups, bounties, bosses – with three
targets; some stages hand you powers from the start, some have a time limit or start with a boss.
A **bounty** sometimes shows up: a golden target that runs away from you – catch it for a shower of gold (the Hunter
power brings one every 22 s, the legendary Heist makes them pay triple); a big one marked ×3 bursts into three quick
little ones when caught.
Every target is a star, the third wins the stage; stars pay crystals, open the next chapters and a finished chapter fills the chest.
The **blitz** is a 60-second score attack with its own record: it starts hot, sparks and power-ups come much
more often, the zone changes every 20 seconds and bounties keep coming. From player level 3 the **boss rush** opens: one boss after another, up to the Prism with its sweeping
beams, the Queen with her mines and snakes, the Tempest that rams the spot you stand on and the Eclipse that vanishes and
appears somewhere else, a free power after each
win – and an escaped boss costs a life. Eleven **mutators** (giants, no magnet, boss hunt, mirror, fleeting, gold rush …) make normal runs harder for more crystals. Every week a **weekly challenge** – two set mutators,
the same world for everybody and a score to reach – pays a full chest. Besides skins and trails (with a live preview
in the shop – tap a look to try it on before buying) you can choose
how your core bursts at the end (**final burst**: shatter, confetti, black hole …), and after each run a **score
curve** shows where you were ahead of or behind your record. A run that ends just short of the record says how little
was missing; the over screen leads with the best of a run (a personal best, getting better, a mission nearly
done), and a few very short runs in a row bring a tip. Ending a run from the pause screen keeps what it earned; the pause
screen also shows how far this run has come on today's missions. Big moments (a boss beaten, a hit, a second life) play out in a short slow motion.

The trophy screen shows **your last runs** as a chart with the average of the last ten.
New players start with a short **training** (move, sparks, close calls, dash, overdrive) that can be replayed or
skipped; the language (German/English) can be switched in the game.

**Share** it from the settings or after a run: QR code, the phone's share sheet, WhatsApp, Telegram, e-mail, SMS or a
picture of your result. A shared result is a **challenge link** – your friend sees your score and tries to beat it
(for the daily run in the very same world).

- Play: GitHub Pages serves the `main` branch as it is – no build step, no server.
- Install: Android/Chrome shows "📲 App installieren" in the settings; iPhone: Share → Add to Home Screen.
- Your progress lives in the browser: settings → "💾 Sichern" makes a backup code, "📥 Laden" restores it (also on another phone).
  The phone's back button pauses a run and closes screens; in the background the app is silent.
- Locally: `npm start` → http://localhost:3000 (`HOST=0.0.0.0 npm start` to try it from a phone in the same network)
- Tests: `npm test` · `npm run test:e2e` (phone-sized browser, needs Playwright)
- Code map and recipes: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · ideas: [docs/IDEAS.md](docs/IDEAS.md) ·
  economy: [docs/ECONOMY.md](docs/ECONOMY.md)

The title shows what to save for next (the cheapest upgrade, then looks); a tap opens the shop.

Pictures and sounds are made in code; the app icons are drawn by `tools/make-icons.mjs`.
`node tools/bot.js` lets a simple computer player try every journey stage (for checking the targets).
