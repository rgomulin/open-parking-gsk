# Личный кабинет пайщика и система управления ГСК / паркингом

Стартовый репозиторий для разработки через ИИ-агента (Cursor / Claude Code / Windsurf).

## Структура
- `CLAUDE.md` / `.cursorrules` — системные инструкции, требования 338-ФЗ, 152-ФЗ, ролевая модель (`USER`, `BOARD_MEMBER`, `ADMIN`, `SECURITY`) и правила работы с окружением (включая Colima на macOS).
- `apps/api/prisma/schema.prisma` — схема базы данных PostgreSQL.
- `prompts/01-init-project.md` — стартовый промпт для развёртывания проекта ИИ-агентом.
- `docs/OPENSOURCE_REFERENCES.md` — справочник полезных open-source проектов и библиотек под РФ.
- `docker-compose.yml` — локальные PostgreSQL 16 и MinIO (S3).

## Быстрый старт (macOS с Colima)
1. Распакуйте архив в корень вашего репозитория.
2. Убедитесь, что Colima установлена и запущена (`brew install colima docker docker-compose && colima start`), либо позвольте ИИ-агенту проверить это автоматически при выполнении первого промпта.
3. Откройте проект в Cursor / Claude Code и отправьте содержимое файла `prompts/01-init-project.md`.
