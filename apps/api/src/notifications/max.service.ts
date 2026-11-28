import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Bot } from '@maxhub/max-bot-api';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

const CHAT_ID_PATTERN = /^\d{1,19}$/;
const BIND_CODE_TTL_MS = 10 * 60 * 1000;
const UPDATE_DEDUP_TTL_MS = 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5_000;

type BindCode = { userId: string; expiresAt: number };
type BotBindCode = { chatId: string; expiresAt: number };

/** Ленивый singleton бота MAX: токен и chat_id никогда не попадают в логи. */
@Injectable()
export class MaxService {
  private readonly logger = new Logger(MaxService.name);
  private bot: Bot | null = null;
  private readonly codes = new Map<string, BindCode>();
  private readonly botCodes = new Map<string, BotBindCode>();
  private readonly seenUpdates = new Map<string, number>();

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  private getBot(): Bot | null {
    const token = this.config.get<string>('MAX_BOT_TOKEN');
    if (!token) return null;
    if (!this.bot) {
      const baseUrl =
        this.config.get<string>('MAX_API_URL') ?? 'https://platform-api2.max.ru';
      this.bot = new Bot(token, { clientOptions: { baseUrl } });
    }
    return this.bot;
  }

  /** Отправка обезличенного текста: детали уведомления пользователь видит только в ЛК. */
  async sendMessage(chatId: string, text: string): Promise<void> {
    if (!CHAT_ID_PATTERN.test(chatId)) return;
    const bot = this.getBot();
    if (!bot) return;

    try {
      const numeric = Number(chatId);
      if (Number.isSafeInteger(numeric) && numeric > 0) {
        await withTimeout(bot.api.sendMessageToChat(numeric, text));
      } else {
        // int64 больше 2^53 нельзя превращать в Number: теряется точность chat_id.
        await this.sendRaw(chatId, text);
      }
    } catch (error: unknown) {
      this.logFailure('MAX delivery', error);
    }
  }

  private async sendRaw(chatId: string, text: string): Promise<void> {
    const token = this.config.get<string>('MAX_BOT_TOKEN');
    if (!token) return;
    const baseUrl =
      this.config.get<string>('MAX_API_URL') ?? 'https://platform-api2.max.ru';
    const url = new URL('/messages', baseUrl);
    // chat_id — int64; подставляем числовым литералом, минуя JS Number (потеря точности).
    const body = `{"chat_id":${chatId},"text":${JSON.stringify(text)}}`;
    const response = await withTimeout(
      fetch(url, {
        method: 'POST',
        headers: { Authorization: token, 'content-type': 'application/json' },
        body,
      }),
    );
    if (!response.ok) throw new Error(`MAX HTTP ${response.status}`);
  }

  /** Сравнение секрета webhook в constant time; без секрета webhook отклоняется. */
  isValidSecret(header: string | string[] | undefined): boolean {
    const expected = this.config.get<string>('MAX_WEBHOOK_SECRET');
    if (!expected || typeof header !== 'string' || !header) return false;
    const actualHash = createHash('sha256').update(header).digest();
    const expectedHash = createHash('sha256').update(expected).digest();
    return timingSafeEqual(actualHash, expectedHash);
  }

  /** Одноразовый код для привязки: пользователь отправляет боту /start <code>. */
  issueCode(userId: string): { code: string; expiresInSeconds: number } {
    this.dropExpiredCodes();
    const code = randomBytes(9).toString('base64url');
    this.codes.set(code, { userId, expiresAt: Date.now() + BIND_CODE_TTL_MS });
    return { code, expiresInSeconds: Math.floor(BIND_CODE_TTL_MS / 1000) };
  }

  /** Повторный запрос кода тем же пользователем не создаёт новый код. */
  peekCode(code: string, userId: string): { expiresInSeconds: number } | null {
    const entry = this.codes.get(code);
    if (!entry || entry.userId !== userId) return null;
    const remaining = entry.expiresAt - Date.now();
    if (remaining <= 0) {
      this.codes.delete(code);
      return null;
    }
    return { expiresInSeconds: Math.ceil(remaining / 1000) };
  }

  /**
   * Иногда код приходит от бота (пользователь вводит его в настройках ЛК).
   * Такой код связывает текущего пользователя с chat_id, известным боту.
   */
  issueBotCode(chatId: string): string {
    this.dropExpiredCodes();
    const code = randomBytes(6).toString('base64url');
    this.botCodes.set(code, { chatId, expiresAt: Date.now() + BIND_CODE_TTL_MS });
    return code;
  }

  async bindWithCode(code: string, userId: string): Promise<boolean> {
    this.dropExpiredCodes();
    const entry = this.botCodes.get(code);
    if (!entry) return false;
    this.botCodes.delete(code);
    try {
      await this.prisma.user.update({
        where: { id: userId },
        data: { maxChatId: entry.chatId },
      });
      return true;
    } catch (error: unknown) {
      this.logFailure('MAX binding by code', error);
      return false;
    }
  }

  async confirmBinding(code: string, chatId: string): Promise<boolean> {
    if (!CHAT_ID_PATTERN.test(chatId)) return false;
    this.dropExpiredCodes();
    const entry = this.codes.get(code);
    if (!entry || entry.expiresAt <= Date.now()) return false;
    this.codes.delete(code); // код одноразовый, даже если запись в БД не удалась

    try {
      await this.prisma.user.update({
        where: { id: entry.userId },
        data: { maxChatId: chatId },
      });
    } catch (error: unknown) {
      this.logFailure('MAX binding', error);
      return false;
    }
    await this.sendMessage(
      chatId,
      'Привязка к ГСК выполнена. Подробности уведомлений — в личном кабинете.',
    );
    return true;
  }

  async isBound(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { maxChatId: true },
    });
    return Boolean(user?.maxChatId);
  }

  async unbindUser(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { maxChatId: null },
    });
  }

  /** bot_removed / bot_stopped: clears a dangling binding for this chat. */
  async unbindChat(chatId: string): Promise<void> {
    if (!CHAT_ID_PATTERN.test(chatId)) return;
    try {
      await this.prisma.user.updateMany({
        where: { maxChatId: chatId },
        data: { maxChatId: null },
      });
    } catch (error: unknown) {
      this.logFailure('MAX unbind', error);
    }
  }

  /**
   * Обработка Update из webhook. MAX может прислать одно событие повторно —
   * дедупликация по update_type + timestamp + chat_id + user.id / message.mid.
   */
  async handleUpdate(payload: unknown): Promise<void> {
    if (!payload || typeof payload !== 'object') return;
    const update = payload as Record<string, unknown>;
    const chatId = toChatIdString(update.chat_id);
    const userId = toIdString((update.user as Record<string, unknown> | undefined)?.id);
    const messageId = toIdString(
      (update.message as Record<string, unknown> | undefined)?.mid,
    );
    const updateType = typeof update.update_type === 'string' ? update.update_type : '';
    if (!updateType) return;

    const key = [updateType, String(update.timestamp ?? ''), chatId ?? '', userId ?? '', messageId ?? ''].join('|');
    if (this.isDuplicate(key)) return;

    try {
      switch (updateType) {
        case 'bot_started':
          if (!chatId) break;
          await this.unbindChat(chatId);
          // Двухсторонняя привязка: код из бота вводится в настройках ЛК.
          await this.sendMessage(
            chatId,
            `Код для привязки ГСК: ${this.issueBotCode(chatId)}. Введите его в настройках уведомлений.`,
          );
          break;
        case 'bot_removed':
        case 'bot_stopped':
          if (chatId) await this.unbindChat(chatId);
          this.dropBotCodesForChat(chatId ?? '');
          break;
        case 'message_created': {
          const text = (update.message as Record<string, unknown> | undefined)?.text;
          if (typeof text !== 'string' || !chatId) break;
          const match = /^\/start\s+([A-Za-z0-9_-]{4,64})\b/.exec(text.trim());
          if (match) await this.confirmBinding(match[1], chatId);
          break;
        }
        default:
          break;
      }
    } catch (error: unknown) {
      this.logFailure('MAX webhook handling', error);
    }
  }

  private isDuplicate(key: string): boolean {
    const now = Date.now();
    for (const [storedKey, storedAt] of this.seenUpdates) {
      if (now - storedAt > UPDATE_DEDUP_TTL_MS) this.seenUpdates.delete(storedKey);
    }
    if (this.seenUpdates.has(key)) return true;
    this.seenUpdates.set(key, now);
    return false;
  }

  private dropExpiredCodes(): void {
    const now = Date.now();
    for (const [code, entry] of this.codes) {
      if (entry.expiresAt <= now) this.codes.delete(code);
    }
    for (const [code, entry] of this.botCodes) {
      if (entry.expiresAt <= now) this.botCodes.delete(code);
    }
  }

  private dropBotCodesForChat(chatId: string): void {
    for (const [code, entry] of this.botCodes) {
      if (entry.chatId === chatId) this.botCodes.delete(code);
    }
  }

  private logFailure(where: string, error: unknown): void {
    const name = error instanceof Error ? error.name : 'UnknownError';
    this.logger.warn(`${where} failed (${name})`);
  }
}

function toChatIdString(value: unknown): string | null {
  if (typeof value === 'string' && CHAT_ID_PATTERN.test(value)) return value;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
    return String(value);
  }
  return null;
}

function toIdString(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  return '';
}

async function withTimeout<T>(promise: Promise<T>, ms = REQUEST_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
