# Working notes for AI-assisted development

"Dopamin": a fast one-thumb action game (dodge, close calls → adrenaline → overdrive, level-up powers, meta
upgrades). The owner writes in German (sometimes English): answer in the language of their latest message.
The game UI is German and English; code, comments, commit messages and docs are English.

Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (code map + "how to add …" recipes).

## Commands

```bash
npm test            # rules, texts, saves, syntax — run before every commit
npm run test:e2e    # real browser at 390×800 (needs Playwright); SHOTS=dir saves screenshots
npm start           # local play: http://localhost:3000
```

## Deployment — pushing means going live

GitHub Pages serves the `main` branch root directly (plain ES modules, no build). Every push to `main` is live
within a minute or two. Run `npm test` (and the e2e test for gameplay or UI changes) before pushing.
A server (Hetzner) only becomes necessary for online features (leaderboards, multiplayer) — see docs/IDEAS.md.

## Rules

- The repo is public: no personal data (e-mail, names, server address, domain), no secrets.
- **Saves must keep working.** Progress is in localStorage (`src/save.js`). New fields go into `newSave()`;
  `loadSave()` fills them in for old saves. Change `v`/the key only with a conversion.
- `src/game.js` stays pure (no DOM, no audio): it reports what happened via `run.out` events; `main.js` turns them
  into sound, vibration and banners. This keeps the rules testable in node with a seeded RNG.
- Content is data: perks, meta upgrades, hazards and events are tables in `src/content/`.
- Every text in both languages in `src/i18n.js` (a test checks that both have the same keys).
- Pictures and sounds are made in code (`render.js`, `audio.js`) — no asset files. Original designs only.
- Phone first: test at 390×800 with touch; one-thumb play; nothing important under the thumb at the bottom.
- Feel matters: every reward gets sound + visual + (optional) vibration; keep frame time low on phones
  (glows are cached sprites, no `shadowBlur` in the game world).
