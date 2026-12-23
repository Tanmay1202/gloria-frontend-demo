import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeSlots, formatHoursList, prepMinutes, storeStatus } from './storeHours.js';

const TZ = 'America/Vancouver';
const day = { open: '08:00', close: '21:00', closed: false };
const late = { open: '11:00', close: '21:00', closed: false };
const HOURS = { mon: late, tue: late, wed: day, thu: day, fri: day, sat: day, sun: day };
const at = (s) => new Date(`${s}-08:00`); // 2026-12-23 is a Wednesday

test('open during hours, closed outside them, in restaurant time', () => {
  assert.equal(storeStatus(HOURS, TZ, at('2026-12-23T08:00:00')).open, true);
  assert.equal(storeStatus(HOURS, TZ, at('2026-12-23T20:59:00')).open, true);
  assert.equal(storeStatus(HOURS, TZ, at('2026-12-23T21:00:00')).open, false);
});

test('says when it opens next', () => {
  assert.equal(storeStatus(HOURS, TZ, at('2026-12-23T06:00:00')).opensLabel, 'today at 8:00 AM');
  assert.equal(storeStatus(HOURS, TZ, at('2026-12-23T22:00:00')).opensLabel, 'tomorrow at 8:00 AM');
  const closedThu = { ...HOURS, thu: { ...day, closed: true } };
  assert.equal(storeStatus(closedThu, TZ, at('2026-12-23T22:00:00')).opensLabel, 'Friday at 8:00 AM');
});

test('never blocks ordering when hours were not set up', () => {
  assert.equal(storeStatus({}, TZ, at('2026-12-23T03:00:00')).open, true);
  assert.equal(storeStatus(undefined, TZ, at('2026-12-23T03:00:00')).open, true);
});

test('closing after midnight belongs to the previous day', () => {
  const h = { ...HOURS, fri: { open: '17:00', close: '02:00', closed: false } };
  assert.equal(storeStatus(h, TZ, at('2026-12-26T01:30:00')).open, true);
  assert.equal(storeStatus(h, TZ, at('2026-12-26T02:00:00')).open, false);
});

test('times start after prep time and stop at closing', () => {
  const slots = buildTimeSlots({ hours: HOURS, timezone: TZ, prep: 20, now: at('2026-12-23T20:05:00') });
  assert.deepEqual(slots, ['ASAP (~20 min)', 'Today - 08:30PM', 'Today - 08:45PM', 'Today - 09:00PM']);
});

test('only ASAP is offered right before closing, and noon is PM', () => {
  assert.deepEqual(buildTimeSlots({ hours: HOURS, timezone: TZ, prep: 20, now: at('2026-12-23T20:50:00') }), [
    'ASAP (~20 min)',
  ]);
  const noon = buildTimeSlots({ hours: HOURS, timezone: TZ, prep: 20, now: at('2026-12-23T11:35:00') });
  assert.equal(noon[1], 'Today - 12:00PM');
  assert.equal(noon.at(-1), 'Today - 09:00PM');
});

test('delivery allows for the drive, matching the server', () => {
  assert.equal(prepMinutes({ estimated_prep_minutes: 20 }, 'takeaway'), 20);
  assert.equal(prepMinutes({ estimated_prep_minutes: 20 }, 'delivery'), 35);
  assert.equal(prepMinutes({ estimated_prep_minutes: 30 }, 'delivery'), 45);
  assert.equal(prepMinutes(null, 'takeaway'), 20);
});

test('hours list groups equal days', () => {
  assert.deepEqual(formatHoursList(HOURS), [
    { days: 'Monday – Tuesday', hours: '11:00 AM – 9:00 PM' },
    { days: 'Wednesday – Sunday', hours: '8:00 AM – 9:00 PM' },
  ]);
  assert.equal(formatHoursList({ ...HOURS, mon: { ...late, closed: true } })[0].hours, 'Closed');
});
