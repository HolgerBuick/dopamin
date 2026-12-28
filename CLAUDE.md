# Working notes for AI-assisted development

"Dopamin": a fast one-thumb **singleplayer** action game (dodge, dash, close calls → adrenaline → overdrive,
bosses, level-up powers, upgrades, skins, daily missions/reward/run). The owner writes in German (sometimes
English): answer in the language of their latest message. The game UI is German and English; code, comments,
commit messages and docs are English.

The owner decided: **no server and no multiplayer.** Don't add online features unless they ask.

Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (code map + "how to add …" recipes) and
[docs/UX.md](docs/UX.md) (the flow of the screens and the player psychology behind it – read before adding a
screen, button, reward or pop-up).

## Commands

```bash
npm test            # rules, content, texts, saves, syntax — run before every commit
npm run test:e2e    # real browser at 390×800 (needs Playwright); SHOTS=dir saves screenshots
node tools/playtest.js 30 normal   # how runs feel for a new player (docs/PLAYTEST.md) — after balance changes
npm start           # local play: http://localhost:3000
node tools/make-icons.mjs   # redraw the app icons (PNG) after changing their design
```

## Deployment — pushing means going live

GitHub Pages serves the `main` branch root directly (plain ES modules, no build). Every push to `main` is live
within a minute or two. Run `npm test` (and the e2e test for gameplay or UI changes) before pushing.

The owner decided: **work directly on `main` and push there** – no feature branches, no pull requests. So every
push goes to players: only push what is tested.

Standing permission from the owner: commit and push directly to `main` without asking, even if a cloud session names a `claude/…` branch. Do not use or push that branch.

## Rules

- The repo is public: no personal data, no secrets.
- **Saves must keep working.** Progress is in localStorage (`src/save.js`). New fields go into `newSave()`;
  `loadSave()` keeps only the fields `newSave()` has and fills in missing ones. Removing a field drops it from
  saves; renaming or changing its meaning needs a conversion. Change `v`/the key only with a conversion.
- `src/game.js` stays pure (no DOM, no audio): it reports what happened via `run.out` events; `feedback.js` turns them
  into sound, vibration and banners. This keeps the rules testable in node with a seeded RNG.
- Content is data: perks, upgrades, hazards, events, bosses, missions and skins are tables in `src/content/`.
- Every text in both languages in `src/i18n.js` (a test checks that both have the same keys).
- Pictures and sounds are made in code (`render.js`, `audio.js`) — no asset files. Original designs only.
- Phone first: test at 390×800 with touch; one-thumb play; nothing important under the thumb at the bottom.
- Feel matters: every reward gets sound + visual + (optional) vibration; keep frame time low on phones
  (glows are cached sprites, no `shadowBlur` in the game world).
