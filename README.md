# Dopamin

**Ein Finger. Pures Adrenalin.** A fast one-thumb action game for the browser and phone – installable as an app.

Drag anywhere to move your glowing core. Grab the sparks, dodge everything red, double-tap to dash straight
through danger. Close calls slow time and fill your adrenaline; when it is full you go **OVERDRIVE**: double points,
and you smash whatever you touch. Level up during the run and pick one of three powers; spend crystals between
runs on permanent upgrades.

Online (with the game server): a **daily run** (the same world for everybody) with its own ranking, an all-time
**leaderboard**, and live **duels** – same world, same time, your close calls and overdrive send attacks to your
opponent, and whoever dies first loses.

- Play: GitHub Pages serves the `main` branch as it is – no build step.
- Locally with all online parts: `npm install && npm start` → http://localhost:3000
- Tests: `npm test` · `npm run test:e2e` (phone-sized browsers, needs Playwright)
- Code map and recipes: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · server: [docs/OPERATIONS.md](docs/OPERATIONS.md) · ideas: [docs/IDEAS.md](docs/IDEAS.md)

Pictures and sounds are made in code; there are no asset files.
