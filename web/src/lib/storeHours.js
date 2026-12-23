// Opening hours in the restaurant's own time zone. Mirrors is_store_open() in the database.

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_NAMES = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm || '').split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
};

const clock = (minutes) => {
  const h = Math.floor(minutes / 60) % 24;
  return `${h % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

function localNow(timezone, now) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return {
    dayIndex: DAY_KEYS.indexOf(get('weekday').toLowerCase()),
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

function shift(hours, dayIndex) {
  const day = hours?.[DAY_KEYS[(dayIndex + 7) % 7]];
  if (!day) return { open: 0, close: 1440 };
  if (day.closed) return null;
  const open = toMinutes(day.open);
  let close = toMinutes(day.close);
  if (open == null || close == null || open === close) return { open: 0, close: 1440 };
  if (close < open) close += 1440;
  return { open, close };
}

export function storeStatus(hours, timezone = 'America/Vancouver', now = new Date()) {
  const { dayIndex, minutes } = localNow(timezone, now);
  const yesterday = hours?.[DAY_KEYS[(dayIndex + 6) % 7]] ? shift(hours, dayIndex - 1) : null;
  if (yesterday && yesterday.close > 1440 && minutes < yesterday.close - 1440) {
    return { open: true, closesAt: yesterday.close - 1440, opensLabel: null };
  }
  const today = shift(hours, dayIndex);
  if (today && minutes >= today.open && minutes < today.close) {
    return { open: true, closesAt: today.close, opensLabel: null };
  }
  for (let ahead = 0; ahead <= 7; ahead += 1) {
    const s = shift(hours, dayIndex + ahead);
    if (!s || (ahead === 0 && minutes >= s.open)) continue;
    const when =
      ahead === 0 ? 'today' : ahead === 1 ? 'tomorrow' : DAY_NAMES[DAY_KEYS[(dayIndex + ahead) % 7]];
    return { open: false, closesAt: null, opensLabel: `${when} at ${clock(s.open)}` };
  }
  return { open: false, closesAt: null, opensLabel: null };
}

// Same rule the server uses for the time shown on the order
export function prepMinutes(settings, orderType) {
  const prep = settings?.estimated_prep_minutes ?? 20;
  return orderType === 'delivery' ? Math.max(35, prep + 15) : prep;
}

export function buildTimeSlots({ hours, timezone = 'America/Vancouver', prep = 20, now = new Date() }) {
  const slots = [`ASAP (~${prep} min)`];
  const { closesAt } = storeStatus(hours, timezone, now);
  const { minutes } = localNow(timezone, now);
  const last = Math.min(closesAt ?? 0, 1439);
  for (let t = Math.ceil((minutes + prep) / 15) * 15; t <= last; t += 15) {
    const h = Math.floor(t / 60);
    const pad = (n) => String(n).padStart(2, '0');
    slots.push(`Today - ${pad(h % 12 || 12)}:${pad(t % 60)}${h >= 12 ? 'PM' : 'AM'}`);
  }
  return slots;
}

export function formatHoursList(hours) {
  const rows = [];
  for (const key of DAY_KEYS) {
    const day = hours?.[key];
    if (!day) continue;
    const text = day.closed ? 'Closed' : `${clock(toMinutes(day.open))} – ${clock(toMinutes(day.close))}`;
    const prev = rows[rows.length - 1];
    if (prev && prev.hours === text) prev.last = key;
    else rows.push({ first: key, last: key, hours: text });
  }
  return rows.map(({ first, last, hours: text }) => ({
    days: first === last ? DAY_NAMES[first] : `${DAY_NAMES[first]} – ${DAY_NAMES[last]}`,
    hours: text,
  }));
}
