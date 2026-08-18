// Local calendar date, not UTC — toISOString() would show yesterday's date
// for part of the day in timezones ahead of UTC (see the dashboard.ts
// "Timezone gotcha" note in CLAUDE.md for the bug this already caused once).
function formatLocalDate(d: Date) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayInputValue() {
  return formatLocalDate(new Date());
}

export function firstOfMonthInputValue() {
  const d = new Date();
  d.setDate(1);
  return formatLocalDate(d);
}
