import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  NotificationChannel,
  NotificationType,
  canNotify,
} from '@gsk/shared';
import {
  invoiceReminderKey,
  isQuietHours,
  meterReminderKey,
  periodInTimeZone,
  pollReminderKey,
} from '../dist/notifications/notification-scheduler.service.js';

test('canNotify: missing preference row and missing fields mean enabled', () => {
  for (const type of Object.values(NotificationType)) {
    for (const channel of Object.values(NotificationChannel)) {
      assert.equal(canNotify(null, type, channel), true);
      assert.equal(canNotify({}, type, channel), true);
    }
  }
  const pref = { notifyTickets: false, channelMax: false };
  assert.equal(canNotify(pref, NotificationType.TICKET, NotificationChannel.IN_APP), false);
  assert.equal(canNotify(pref, NotificationType.VIOLATION, NotificationChannel.IN_APP), true);
  assert.equal(canNotify(pref, NotificationType.INVOICE, NotificationChannel.MAX), false);
  assert.equal(canNotify(pref, NotificationType.INVOICE, NotificationChannel.WEB_PUSH), true);
});

test('Cron dedup keys are stable and include user/poll identity', () => {
  assert.equal(meterReminderKey('user-1', '2026-11'), 'METER:user-1:2026-11');
  assert.equal(invoiceReminderKey('invoice-7'), 'INVOICE:invoice-7');
  assert.equal(pollReminderKey('poll-3', 'user-1', 24), 'POLL:poll-3:user-1:24h');
  assert.notEqual(meterReminderKey('user-1', '2026-11'), meterReminderKey('user-2', '2026-11'));
});

test('quiet hours are 22:00–08:00 Moscow time', () => {
  assert.equal(isQuietHours(new Date('2026-11-28T18:59:00Z'), 'Europe/Moscow'), false);
  assert.equal(isQuietHours(new Date('2026-11-28T19:00:00Z'), 'Europe/Moscow'), true);
  assert.equal(isQuietHours(new Date('2026-11-28T04:59:00Z'), 'Europe/Moscow'), true);
  assert.equal(isQuietHours(new Date('2026-11-28T05:00:00Z'), 'Europe/Moscow'), false);
});

test('reporting period follows the cron timezone', () => {
  const date = new Date('2026-01-01T00:30:00Z'); // 03:30 в Москве
  assert.equal(periodInTimeZone(date, 'Europe/Moscow'), '2026-01');
  assert.equal(periodInTimeZone(date, 'Europe/Moscow', -1), '2025-12');
});
