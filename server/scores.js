// Leaderboards, kept in one JSON file. Boards: 'all' (all time) and 'day:YYYY-MM-DD' (the daily run).
// Each player (by id) has one entry per board: their best.
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const KEEP = 200;        // entries per board
const KEEP_DAYS = 14;    // daily boards are deleted after this

export async function createScores(dir) {
  const file = join(dir, 'scores.json');
  await mkdir(dir, { recursive: true });
  let data = { boards: {} };
  try { data = JSON.parse(await readFile(file, 'utf8')); } catch {}
  data.boards ||= {};
  let timer = null, writing = Promise.resolve();

  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(flush, 1500);
  };
  async function flush() {
    clearTimeout(timer);
    timer = null;
    // write to a temporary file first, so a crash never leaves a half-written file
    writing = writing.then(async () => {
      await writeFile(file + '.tmp', JSON.stringify(data));
      await rename(file + '.tmp', file);
    }).catch((e) => console.error('saving scores failed', e));
    return writing;
  }

  function prune(today) {
    const oldest = new Date(Date.parse(today) - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
    for (const b of Object.keys(data.boards)) if (b.startsWith('day:') && b.slice(4) < oldest) delete data.boards[b];
  }

  // Returns the player's rank on that board afterwards (1 = best).
  function submit(board, entry) {
    const list = (data.boards[board] ||= []);
    const old = list.find((e) => e.id === entry.id);
    if (!old) list.push({ ...entry });
    else if (entry.score > old.score) Object.assign(old, entry);
    else old.name = entry.name;
    list.sort((a, b) => b.score - a.score || a.at - b.at);
    if (list.length > KEEP) list.length = KEEP;
    save();
    return rank(board, entry.id);
  }

  function rank(board, id) {
    const i = (data.boards[board] || []).findIndex((e) => e.id === id);
    return i < 0 ? null : i + 1;
  }

  function top(board, n = 50) {
    return (data.boards[board] || []).slice(0, n).map(({ name, score, level, time, id }) => ({ name, score, level, time, id }));
  }

  function entryOf(board, id) {
    return (data.boards[board] || []).find((e) => e.id === id) || null;
  }

  return { submit, rank, top, entryOf, prune, flush };
}
