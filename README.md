# Стартовый комплект проекта: ЛК пайщика и управление ГСК / паркингом

## Состав архива
- `CLAUDE.md` и `.cursorrules` — системные инструкции, архитектура и юридические ограничения (338-ФЗ, 152-ФЗ) для ИИ-агента.
- `apps/api/prisma/schema.prisma` — полная схема базы данных PostgreSQL.
- `docker-compose.yml` — локальная инфраструктура (PostgreSQL + S3-хранилище MinIO).
- `prompts/01-init-project.md` — первый промпт для запуска ИИ-агента.
- `apps/web`, `apps/api`, `packages/shared` — подготовленная структура директорий монорепозитория.

## Как начать работу
1. Распакуйте архив:
   ```bash
   tar -xzf gsk-parking-starter.tar.gz
   cd gsk-parking-starter
   ```
2. Откройте папку `gsk-parking-starter` в вашей IDE с ИИ-агентом (Cursor, Windsurf, VS Code + Claude Code).
3. Скопируйте текст из файла `prompts/01-init-project.md` и отправьте его агенту.
