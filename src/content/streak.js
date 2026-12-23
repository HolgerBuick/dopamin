import { prevDay } from '../util.js';

// The daily reward for coming back: a calendar of seven days that starts again after day 7. Day 7 also fills the
// chest (content/chest.js). One missed day is forgiven – life happens, and a streak that is lost at once makes
// coming back feel like a duty and missing a day like a loss; only two or more missed days start from day 1.
export const STREAK = [
  { c: 10 }, { c: 15 }, { c: 20 }, { c: 30 }, { c: 40 }, { c: 50 }, { c: 80, chest: true },
];
// n: days in a row (1, 2, …) → the reward and its place in the calendar (1..7)
export const streakDay = (n) => ((Math.max(1, n) - 1) % STREAK.length) + 1;
export const giftFor = (n) => STREAK[streakDay(n) - 1];

// The streak after collecting today: { n, kept } – kept: a missed day was forgiven.
export function streakAfter(streak, today) {
  const y = prevDay(today);
  if (streak.last === y) return { n: streak.n + 1, kept: false };
  if (streak.last === prevDay(y) && streak.n > 0) return { n: streak.n + 1, kept: true };
  return { n: 1, kept: false };
}
