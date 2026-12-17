# Working notes for AI-assisted development

"Dopamin": a fast one-thumb action game (dodge, dash, close calls → adrenaline → overdrive, level-up powers,
meta upgrades) with online parts (leaderboard, daily run, live duels) on a small Node server. The owner writes in German (sometimes English): answer in the language of their latest message.
The game UI is German and English; code, comments, commit messages and docs are English.

Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (code map + "how to add …" recipes), then
[docs/OPERATIONS.md](docs/OPERATIONS.md) (server, install as app).

## Commands

```bash
npm install
npm test            # rules, server, texts, saves, syntax — run before every commit
npm run test:e2e    # real browsers at 390×800 incl. a duel (needs Playwright); SHOTS=dir saves screenshots
npm start           # local play with all online parts: http://localhost:3000
node tools/make-icons.mjs   # redraw the app icons (PNG) after changing their design
```

## Deployment — pushing means going live

GitHub Pages serves the `main` branch root directly (plain ES modules, no build). Every push to `main` is live
within a minute or two. The game server (Docker, `deploy/update.sh`) also follows `main` every 5 minutes once set
up. Run `npm test` (and the e2e test for gameplay or UI changes) before pushing.
Old clients stay open for a while: keep the server's API and duel messages backward compatible.

## Rules

- The repo is public: no personal data (e-mail, names), no secrets, no IP addresses or SSH details. The game
  server's public URL in `ONLINE_URL` is fine (every player's browser sees it anyway). Never ask for or accept
  the server's root password or SSH keys; the owner runs the commands in docs/OPERATIONS.md.
- **The server checks** what it is sent (names, scores' plausibility, rate limits, attack types and timing);
  the client is not trusted. `shared.js` holds what both sides need (name rules, daily seed, attack list).
- **Saves must keep working.** Progress is in localStorage (`src/save.js`). New fields go into `newSave()`;
  `loadSave()` fills them in for old saves. Change `v`/the key only with a conversion.
- Online is optional: every online feature must fail gracefully when the server is unreachable.
- `src/game.js` stays pure (no DOM, no audio): it reports what happened via `run.out` events; `main.js` turns them
  into sound, vibration and banners. This keeps the rules testable in node with a seeded RNG.
- Content is data: perks, meta upgrades, hazards and events are tables in `src/content/`.
- Every text in both languages in `src/i18n.js` (a test checks that both have the same keys).
- Pictures and sounds are made in code (`render.js`, `audio.js`) — no asset files. Original designs only.
- Phone first: test at 390×800 with touch; one-thumb play; nothing important under the thumb at the bottom.
- Feel matters: every reward gets sound + visual + (optional) vibration; keep frame time low on phones
  (glows are cached sprites, no `shadowBlur` in the game world).
