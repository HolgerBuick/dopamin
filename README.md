# Dopamin

A tiny, juicy tap game for the browser and phone (PWA). Pop orbs, build combos, catch golden orbs, fill the rush bar,
buy upgrades. Everything (pictures, sounds) is generated in code — no asset files, no build step.

- Play locally: `npm start` → http://localhost:3000
- Tests: `npm test` (game rules in `src/rules.js`, pure and testable)
- Code map: `src/rules.js` rules and numbers · `src/main.js` drawing, input, sound, shop · `sw.js` offline cache
- Deploy: `docker compose up -d --build` with `DOMAIN=…` in `.env` (Caddy gives HTTPS). `deploy/update.sh` pulls and rebuilds on change.
- Progress is saved in the browser (localStorage).
