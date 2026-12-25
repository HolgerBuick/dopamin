// Every file the game is made of. The automatic update check (main.js) fetches them all and compares them with
// what was loaded; a test (tests/game.test.js) checks that no file in src/ is missing here.
const src = (dir, names) => names.map((n) => `src/${dir}${n}.js`);
export const APP_FILES = [
  'index.html', 'styles.css',
  ...src('', ['audio', 'banners', 'config', 'feedback', 'files', 'fx', 'game', 'i18n', 'input', 'main', 'qr', 'render', 'rng', 'save', 'share',
    'update', 'util']),
  ...src('rules/', ['boss', 'core', 'damage', 'end', 'hazards', 'powers', 'rewards', 'score']),
  ...src('content/', ['achievements', 'bosses', 'chest', 'deaths', 'events', 'hazards', 'journey', 'lexicon', 'meta', 'missions',
    'modes', 'mutators', 'perks', 'powerups', 'ranks', 'skins', 'streak', 'trails', 'tutorial', 'weekly', 'zones']),
  ...src('ui/', ['banner', 'chest', 'dom', 'home', 'journey', 'levelup', 'meet', 'over', 'pause', 'records', 'sharing', 'shop']),
];
