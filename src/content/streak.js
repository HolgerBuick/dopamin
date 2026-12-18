// The daily reward for coming back: a calendar of seven days that starts again after day 7. Missing a day starts it
// from day 1. Day 7 also fills the chest (content/chest.js).
export const STREAK = [
  { c: 10 }, { c: 15 }, { c: 20 }, { c: 30 }, { c: 40 }, { c: 50 }, { c: 80, chest: true },
];
// n: days in a row (1, 2, …) → the reward and its place in the calendar (1..7)
export const streakDay = (n) => ((Math.max(1, n) - 1) % STREAK.length) + 1;
export const giftFor = (n) => STREAK[streakDay(n) - 1];
