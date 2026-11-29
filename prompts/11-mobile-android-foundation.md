# Спринт 11: Мобильное приложение — каркас, ядро и APK для Android

Переходим к Спринту 11. Изучи `CLAUDE.md` (разделы 1–3 и дорожную карту),
`apps/web/src/api/client.ts`, `auth/AuthContext.tsx`, `pages/LoginPage.tsx`,
`pages/MetersPage.tsx`, `pages/InvoicesPage.tsx`, `packages/shared/src/index.ts`
и REST API в `apps/api/src`. Веб-интерфейс НЕ переносится как есть: переписываются только
экраны на React Native primitives, бизнес-логика берётся из `@gsk/shared`.

## Цель

Создать `apps/mobile` на Expo/React Native в том же pnpm-монорепозитории, реализовать
каркас приложения, вход, главную, счётчики и квитанции и собрать устанавливаемый APK
для Android. **В магазин не публикуем**, аккаунт Google Play разработчика не нужен.

## Ограничения

- Никаких браузерных API: `localStorage`, `window`, `document`, `EventSource`,
  `beforeinstallprompt`, service worker. Токен — `expo-secure-store`.
- Реальные MAX, Web Push и шлюз звонков-сбросов не подключаются: flash call остаётся
  эмуляцией, уведомления — пока только через API-запросы.
- Настройки, тарифы, биллинг, реестр, роли и создание собраний остаются в веб-панели.
- Deep-ссылки и PDF/Excel/ZIP-выгрузки в этом спринте не нужны.

## Требования

1. **Каркас.** `apps/mobile`: Expo (актуальный SDK), TypeScript, `expo-router`, нижние
   вкладки. Настроить Metro для pnpm-воркспейса (`watchFolders`, `nodeModulesPaths`),
   импортировать `@gsk/shared` из воркспейса без копирования кода (при необходимости
   добавить условие `react-native` в `exports` пакета). Скрипты `dev`, `typecheck`,
   `build:android` добавить в `turbo.json`/корневой `package.json`.
2. **API-клиент.** Обёртка над `fetch`: `EXPO_PUBLIC_API_URL`, JWT из `expo-secure-store`,
   типы и Zod-схемы из `@gsk/shared`, обработка ошибок API включая
   `PDN_CONSENT_REQUIRED` / `PDN_CONSENT_REVOKED` (модалка согласия без перезапуска).
   Полинг уведомлений — в спринте 12.
3. **Вход.** Телефон или email + пароль; эмуляция звонка-сброса с показом вымышленного
   номера и вводом последних 4 цифр (`requestId`, TTL как на бэкенде); модалка явного
   согласия 152-ФЗ и ссылки на `/privacy`, `/consent` (текст переиспользовать из
   `apps/web/src/legal`). Список вкладок фильтруется по ролям из `packages/shared/src/roles.ts`.
4. **Ядро.** Главная (`greetingName`, места, сводка), «Счётчики» (список, форма показаний
   с валидацией из `@gsk/shared`, фото через `expo-image-picker`), «Квитанции» (список,
   детализация, строка ГОСТ-QR из `@gsk/shared`, отрисовка QR через `react-native-svg`,
   копирование реквизитов). Нижняя навигация с учётом safe-area.
5. **Сборка Android.** В `eas.json` профиль `apk`: `distribution: internal` и
   `android.buildType: apk`; стабильный `android.package` (например `ru.opengsk.mobile`).
   keystore создаётся EAS (бесплатный аккаунт Expo — это не аккаунт разработчика Store)
   либо сборка полностью локально через `npx expo run:android` (Android Studio + JDK,
   вообще без аккаунтов). `eas submit` и Google Play **не использовать**.
6. **Документация.** Новый `docs/MOBILE_BUILD.md` с двумя способами сборки, установкой
   APK через QR/`adb install` и разрешением «Install unknown apps»; обновить `CLAUDE.md`,
   `README.md`, `README-dev.md`, `.cursorrules`, `docs/history.md` по правилам репозитория.

## Проверка

`pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm --filter @gsk/mobile typecheck`.
Собрать `eas build --platform android --profile apk` (или `npx expo run:android`),
установить APK на телефон, войти демо-учёткой, открыть счётчики и квитанции,
проверить отображение QR и отсутствие ошибок. Публикации в магазин нет.
