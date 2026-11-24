# Личный кабинет пайщика и система управления ГСК / подземным паркингом

Стартовый репозиторий для разработки через ИИ-агента (Cursor / Claude Code / Windsurf).

## Структура проекта
- `CLAUDE.md` и `.cursorrules` — системные инструкции, архитектура, ролевая модель (`USER`, `BOARD_MEMBER`, `ADMIN`, `SECURITY`) и требования 338-ФЗ / 152-ФЗ.
- `apps/api/prisma/schema.prisma` — схема базы данных PostgreSQL.
- `prompts/01-init-project.md` — промпт для первого спринта.
- `docs/OPENSOURCE_REFERENCES.md` — полезные open-source проекты и библиотеки под РФ.
- `docker-compose.yml` — локальные PostgreSQL 16 и MinIO (S3).

## Быстрый старт
1. Скопируйте `.env.example` в `.env`:
   ```bash
   cp .env.example .env
   ```
2. Поднимите PostgreSQL и MinIO:
   ```bash
   docker-compose up -d
   ```
3. Откройте проект в вашей IDE с ИИ-агентом и отправьте ему содержимое файла `prompts/01-init-project.md`.
