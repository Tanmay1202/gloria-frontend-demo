export const DAYS_OF_WEEK = [
  { id: 'mon', label: 'Mon' },
  { id: 'tue', label: 'Tue' },
  { id: 'wed', label: 'Wed' },
  { id: 'thu', label: 'Thu' },
  { id: 'fri', label: 'Fri' },
  { id: 'sat', label: 'Sat' },
  { id: 'sun', label: 'Sun' },
];

export const ALL_DAYS = DAYS_OF_WEEK.map((d) => d.id);

export function todayKey(timezone = 'America/Vancouver', now = new Date()) {
  return new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' })
    .format(now)
    .toLowerCase();
}

// Categories without a saved schedule are sold every day.
export function categoryDays(schedules, category) {
  return schedules.find((s) => s.category === category)?.available_days ?? ALL_DAYS;
}

export function isCategoryOpen(schedules, category, day) {
  return categoryDays(schedules, category).includes(day);
}

export function formatDays(days) {
  const picked = DAYS_OF_WEEK.filter((d) => days.includes(d.id));
  if (picked.length === 0) return 'Hidden all week';
  if (picked.length === 7) return 'Every day';
  const first = DAYS_OF_WEEK.indexOf(picked[0]);
  const consecutive = picked.every((d, i) => DAYS_OF_WEEK[first + i] === d);
  if (consecutive && picked.length > 2) {
    return `${picked[0].label} – ${picked[picked.length - 1].label}`;
  }
  return picked.map((d) => d.label).join(', ');
}
