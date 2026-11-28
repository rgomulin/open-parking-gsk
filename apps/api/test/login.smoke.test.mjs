import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { hashSync } from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { NestFactory } from '@nestjs/core';

/**
 * Smoke-тест логина: поднимает скомпилированное приложение в том же процессе
 * и проверяет вход по email и по телефону + использование выданного токена.
 * Не зависит от уже запущенного сервера (порт выбирается случайным), но требует
 * доступной БД — её отсутствие во фронте выглядит как "Failed to fetch".
 */
const DIST_APP_MODULE = new URL('../dist/app.module.js', import.meta.url);

const prisma = new PrismaClient();
const password = 'SmokeTest123!';
const unique = randomUUID().slice(0, 8);
const digits = String(Math.floor(Math.random() * 1e9)).padStart(9, '0');
const email = `login-smoke-${unique}@gsk.local`;
// +7 и ровно 10 цифр (например, +79xxxxxxxxx) — требует phoneSchema.
const phone = `+79${digits}`;
let app;
let baseUrl;
let userId;

before(async () => {
  const user = await prisma.user.create({
    data: {
      email,
      phone,
      fullName: 'Smoke Тест Пайщик',
      passwordHash: hashSync(password, 10),
      role: 'USER',
      isMember: true,
      isOwnerNonMember: false,
      isStaff: false,
      pdnConsentAt: new Date(),
    },
  });
  userId = user.id;

  const module = await import(DIST_APP_MODULE.href);
  const AppModule = module.AppModule ?? module.default?.AppModule;
  assert.ok(AppModule, 'не найден скомпилированный AppModule — сначала выполните nest build');
  app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api');
  await app.listen(0);
  baseUrl = await app.getUrl();
});

after(async () => {
  await app?.close();
  if (userId) await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.$disconnect();
});

async function post(path, body) {
  return fetch(`${baseUrl}/api/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('логин по email возвращает токен, который принимается /auth/me', async () => {
  const response = await post('login/email', { email, password });
  const text = await response.text();
  assert.ok(
    response.status === 200 || response.status === 201,
    `логин по email вернул ${response.status}: ${text}`,
  );
  const payload = JSON.parse(text);
  assert.ok(payload.accessToken, 'в ответе нет accessToken');
  assert.equal(payload.user?.email, email);

  const me = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${payload.accessToken}` },
  });
  assert.equal(me.status, 200, `/auth/me вернул ${me.status}`);
  assert.equal((await me.json()).email, email);
});

test('логин по телефону возвращает токен для того же пользователя', async () => {
  const response = await post('login/phone', { phone, password });
  const text = await response.text();
  assert.ok(
    response.status === 200 || response.status === 201,
    `логин по телефону вернул ${response.status}: ${text}`,
  );
  assert.equal(JSON.parse(text).user?.id, userId);
});

test('неверный пароль отклоняется', async () => {
  const response = await post('login/email', { email, password: 'WrongPassword123!' });
  assert.equal(response.status, 401, 'неверный пароль должен отклоняться');
});

test('эмуляция звонка-сброса: код из «входящего» номера одноразовый', async () => {
  const request = await post('flash-call/request', { phone });
  assert.ok(
    request.status === 200 || request.status === 201,
    `запрос вызова вернул ${request.status}`,
  );
  const challenge = await request.json();
  assert.equal(challenge.emulated, true, 'реальный шлюз не должен использоваться');
  assert.match(challenge.incomingPhone ?? '', /^\+7800\d{7}$/);
  const code = challenge.incomingPhone.slice(-4);

  const wrongCode = code === '0000' ? '1111' : '0000';
  const wrong = await post('flash-call/verify', {
    phone,
    code: wrongCode,
    requestId: challenge.requestId,
  });
  assert.equal(wrong.status, 401, 'неверный код должен отклоняться');

  const good = await post('flash-call/verify', { phone, code, requestId: challenge.requestId });
  assert.ok(good.status === 200 || good.status === 201, 'верный код должен пускать в кабинет');
  assert.equal((await good.json()).user?.id, userId);

  const reused = await post('flash-call/verify', { phone, code, requestId: challenge.requestId });
  assert.equal(reused.status, 401, 'один и тот же код нельзя использовать дважды');
});

test('гостевой маршрут доверенности доступен без JWT', async () => {
  const response = await fetch(`${baseUrl}/api/proxy-vote/not-a-real-token`);
  assert.equal(response.status, 404, 'неизвестный токен должен отклоняться без требования входа');
});
