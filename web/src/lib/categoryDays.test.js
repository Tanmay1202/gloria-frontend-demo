import test from 'node:test';
import assert from 'node:assert/strict';
import { todayKey, isCategoryOpen, formatDays } from './categoryDays.js';

test('uses the restaurant timezone, not UTC', () => {
  // Wed 06:30 UTC is still Tuesday night in Abbotsford
  const now = new Date('2026-12-23T06:30:00Z');
  assert.equal(todayKey('America/Vancouver', now), 'tue');
  assert.equal(todayKey('UTC', now), 'wed');
});

test('breakfast is closed Mon-Tue and open Wed-Sun', () => {
  const schedules = [
    { category: 'Omelettes', available_days: ['wed', 'thu', 'fri', 'sat', 'sun'] },
  ];
  assert.equal(isCategoryOpen(schedules, 'Omelettes', 'mon'), false);
  assert.equal(isCategoryOpen(schedules, 'Omelettes', 'tue'), false);
  assert.equal(isCategoryOpen(schedules, 'Omelettes', 'wed'), true);
  assert.equal(isCategoryOpen(schedules, 'Omelettes', 'sun'), true);
});

test('a category without a schedule is open every day', () => {
  assert.equal(isCategoryOpen([], 'Burgers', 'mon'), true);
});

test('a category with no days is never open', () => {
  assert.equal(isCategoryOpen([{ category: 'X', available_days: [] }], 'X', 'fri'), false);
});

test('formats days for people', () => {
  assert.equal(formatDays(['sun', 'wed', 'thu', 'sat', 'fri']), 'Wed – Sun');
  assert.equal(formatDays(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']), 'Every day');
  assert.equal(formatDays(['mon', 'wed']), 'Mon, Wed');
  assert.equal(formatDays(['fri']), 'Fri');
  assert.equal(formatDays([]), 'Hidden all week');
});
