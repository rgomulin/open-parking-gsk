import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { hashSync } from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { NestFactory } from '@nestjs/core';

/**
 * Smoke-тест прав на журнал обходов: правление читает все обходы и заявки охраны,
 * а охрана по-прежнему не имеет доступа к админскому журналу обходов.
 * Поднимает скомпилированное приложение в том же процессе; требует доступной БД.
 */
const DIST_APP_MODULE = new URL('../dist/app.module.js', import.meta.url);
const prisma = new PrismaClient();
const password = 'SmokeTest123!';
const unique = randomUUID().slice(0, 8);
const digits = String(Math.floor(Math.random() * 1e9)).padStart(9, '0');

let app;
let baseUrl;
let boardToken;
let securityToken;
let taskId;
let ticketId;
let logId;
let createdUserIds = [];

async function createUser(role, suffix, extra = {}) {
  const user = await prisma.user.create({
    data: {
      email: `patrol-${suffix}-${unique}@gsk.local`,
      phone: `+79${String((BigInt(digits) + BigInt(extra.phoneOffset ?? 0)) % BigInt(1e9)).padStart(9, '0')}`,
      fullName: `Smoke ${suffix}`,
      passwordHash: hashSync(password, 10),
      role,
      isMember: extra.isMember ?? false,
      isOwnerNonMember: false,
      isStaff: extra.isStaff ?? false,
      pdnConsentAt: new Date(),
    },
  });
  createdUserIds.push(user.id);
  return user;
}

async function login(email) {
  const response = await fetch(`${baseUrl}/api/auth/login/email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const text = await response.text();
  assert.ok(
    response.status === 200 || response.status === 201,
    `логин ${email} вернул ${response.status}: ${text}`,
  );
  return JSON.parse(text).accessToken;
}

async function get(path, token) {
  return fetch(`${baseUrl}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

before(async () => {
  const board = await createUser('BOARD_MEMBER', 'board', { isMember: true });
  const security = await createUser('SECURITY', 'security', { isStaff: true, phoneOffset: 1 });

  const task = await prisma.maintenanceTask.create({
    data: { title: 'Smoke обход ворот', category: 'GATES', schedule: 'DAILY' },
  });
  taskId = task.id;
  const ticket = await prisma.ticket.create({
    data: { userId: security.id, category: 'MAINTENANCE', description: 'Обход охраны: Smoke' },
  });
  ticketId = ticket.id;
  const log = await prisma.maintenanceLog.create({
    data: { taskId, performerId: security.id, status: 'ISSUE_FOUND', createdTicketId: ticketId },
  });
  logId = log.id;

  const module = await import(DIST_APP_MODULE.href);
  const AppModule = module.AppModule ?? module.default?.AppModule;
  assert.ok(AppModule, 'не найден скомпилированный AppModule — сначала выполните nest build');
  app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api');
  await app.listen(0);
  baseUrl = await app.getUrl();
  boardToken = await login(board.email);
  securityToken = await login(security.email);
});

after(async () => {
  await app?.close();
  if (logId) await prisma.maintenanceLog.deleteMany({ where: { id: logId } });
  if (ticketId) await prisma.ticket.deleteMany({ where: { id: ticketId } });
  if (taskId) await prisma.maintenanceTask.deleteMany({ where: { id: taskId } });
  if (createdUserIds.length) await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
});

test('правление видит полный журнал обходов, чек-листы и заявки охраны', async () => {
  const logs = await get('/api/admin/maintenance/logs', boardToken);
  const logsText = await logs.text();
  assert.equal(logs.status, 200, `журнал обходов вернул ${logs.status}: ${logsText}`);
  assert.ok(JSON.parse(logsText).some((item) => item.id === logId));

  const tasks = await get('/api/admin/maintenance/tasks', boardToken);
  assert.equal(tasks.status, 200);
  assert.ok((await tasks.json()).some((item) => item.id === taskId));

  const tickets = await get('/api/admin/tickets?category=MAINTENANCE', boardToken);
  assert.equal(tickets.status, 200);
  assert.ok((await tickets.json()).some((item) => item.id === ticketId));
});

test('охранник не читает админский журнал обходов и не видит заявки обхода в модерации', async () => {
  const logs = await get('/api/admin/maintenance/logs', securityToken);
  assert.equal(logs.status, 403, 'журнал правления должен быть закрыт для охраны');

  const tickets = await get('/api/admin/tickets?category=MAINTENANCE', securityToken);
  assert.equal(tickets.status, 200);
  assert.ok(!(await tickets.json()).some((item) => item.id === ticketId));

  const ownLogs = await get('/api/security/maintenance/logs', securityToken);
  assert.equal(ownLogs.status, 200);
  assert.ok((await ownLogs.json()).some((item) => item.id === logId));
});

test('правление не пишет в журнал охраны', async () => {
  const response = await get('/api/security/maintenance/logs', boardToken);
  assert.equal(response.status, 403);
});
