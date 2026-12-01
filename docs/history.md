# История коммитов

Новые записи добавляются в начало файла. Формат: дата коммита, краткое название, подробное описание.

## 2026-12-01 03:51:19 +0300 — fix(deploy): drop unsafe legacy docker build fallback

Legacy `docker build` не умеет multi-platform сборку образа и ломает деплой, поэтому
fallback на него убран. Вместо этого `deploy.sh` повторяет сборку через buildx до 3 раз,
между попытками очищая кэш buildkit (`docker buildx prune`), чтобы сбросить зависший
RPC-контекст. Без buildx скрипт теперь явно останавливается с ошибкой.

## 2026-12-01 03:50:02 +0300 — chore(deploy): add automatic retry and fallback for image/web builds

В `scripts/deploy.sh` сборка API-образа и веб-статики обёрнута в цикл с 3 попытками:
при сбое buildx (например, RPC EOF от buildkit) скрипт автоматически повторяет сборку
и переключается на legacy `docker build`. Health-check и применение seed уже имели
повторные попытки; теперь сборка тоже самовосстанавливается без ручного вмешательства.

## 2026-12-01 03:18:00 +0300 — fix(web): center demo badges and wrap evenly on narrow screens

Плашки в шапке демо-сборок (`DemoBadge`, `FullDemoBadge`) переведены на один flex-контейнер
с `justify-center` и `flex-wrap`: убрано `ml-auto` у индикатора «Полное демо · PostgreSQL + API» /
«Лёгкий демо-интерфейс · без бэкенда», из-за которого он прижимался к правому краю на узких
экранах. Теперь все плашки равномерно центрируются и переносятся на несколько строк симметрично.

## 2026-12-01 03:03:09 +0300 — chore: add MIT license with author attribution and credit UI

Добавлен файл `LICENSE` (MIT с дополнительным условием атрибуции): разрешено использование
с указанием авторства и ссылкой на https://github.com/rgomulin/opengsk. На веб-сайте
атрибуция выводится на каждой странице через глобальный footer (`AuthorCredit`) и в
`LegalLinks`; в мобильном приложении — на главной странице (футер), странице профиля
пользователя и странице настроек (`notifications`). Обновлены `README.md` и `package.json`.

## 2026-11-30 16:25:55 +0300 — fix: copy workspace root files into API runtime

Второй деплой дошёл до подъёма стека, но API ушёл в crash-loop:
`pnpm exec prisma migrate deploy` отвечал `Command "prisma" not found`.

- Причина: в runtime-слое `Dockerfile.api` не было корневых `package.json` и
  `pnpm-workspace.yaml`, поэтому `pnpm exec` не определял workspace и не видел
  бинарники в корневом `node_modules` (при `nodeLinker: hoisted` они только там).
- Добавлены `COPY --from=build` обоих файлов в `/app` перед копированием
  `node_modules`; symlink `@gsk/shared` в `apps/api/node_modules` сохраняется.
- Проверено: `docker build --platform linux/amd64 -f Dockerfile.api`,
  `pnpm exec prisma --version` внутри образа и старт `node dist/main.js`.
  Пуш не делался.

## 2026-11-30 16:16:47 +0300 — fix: build API image with hoisted pnpm layout

Деплой на opengsk.ru падал на сборке API-образа: `Dockerfile.api` копировал
`packages/shared/node_modules` из стадии `deps`, но после включения
`nodeLinker: hoisted` в `pnpm-workspace.yaml` этот каталог больше не создаётся.

- Удалены копии `packages/shared/node_modules` в стадиях `build` и `runtime`:
  все зависимости (включая `zod`) теперь лежат в корневом `node_modules`,
  а symlink `@gsk/shared` остаётся в `apps/api/node_modules`.
- Комментарий в `runtime` обновлён под текущую hoisted-раскладку.
- Проверено: `docker build --platform linux/amd64 -f Dockerfile.api` прошёл
  полностью, включая `prisma:generate` и `nest build`. Пуш не делался.

## 2026-11-30 15:26:59 +0300 — feat: add remaining portal modules to mobile app (sprint 12)

Реализован спринт 12: кабинет пайщика в мобильном приложении покрывает все портальные разделы.

- Новые вкладки: голосования (пакетная подача голосов с мок-подписью и история), доверенности
  (создание со сканом, отзыв, гостевой экран `/proxy-vote/:token`), заявки с фото, объявления,
  авто и «Мешает выехать», нарушения с фотоотчётом, документы ГСК, заседания правления,
  уведомления с настройками (опрос раз в 30 секунд).
- Навигация фильтруется по ролям через `OWNER_PORTAL_ROLES` и `BOARD_MEETING_ROLES`;
  охрана не видит счётчики, квитанции, голосования, доверенности, документы и заседания.
- Добавлены `useApi`, `PhotoPicker`, Base64-хелпер для демо-подписи, форматтеры и локальные
  view-типы `Poll` / `BoardMeeting`.
- Обновлены `README.md`, `README-dev.md`, `CLAUDE.md`, `.cursorrules`: спринт 12 перешёл
  из «что дальше» в «что уже сделано».
- Проверено: `pnpm typecheck`, `pnpm test`, `npx expo export --platform ios`
  (Metro собрал 1129 модулей). Пуш и новый релиз не делались.

## 2026-11-30 14:59:44 +0300 — chore: rename package and Expo ids to opengsk

Остатки старого имени `gsk-parking` переименованы:

- `package.json`: имя корневого pnpm-пакета `gsk-parking` → `opengsk`.
- `apps/mobile/app.config.js`: `slug` → `opengsk-mobile`, deep-link scheme → `opengsk`
  (вместо `gskparking`). Техническое имя Xcode-проекта осталось `mydemoparking`,
  отображаемое — `«мой демо-паркинг»`.
- Проверено: `npx expo config --type prebuild`, `pnpm install --frozen-lockfile`,
  `pnpm --filter @gsk/mobile typecheck`; в отслеживаемых файлах подстрок
  `gsk-parking` и `gskparking` не осталось. Пуш не делался.

## 2026-11-30 14:55:39 +0300 — fix: name Xcode project mydemoparking

Чтобы в CI больше не появлялось транслитерированное имя из русского заголовка, техническое имя Expo-проекта задано явно.

- `apps/mobile/app.config.js`: `name: 'mydemoparking'` — Expo теперь создаёт
  `mydemoparking.xcodeproj` / `mydemoparking.xcworkspace` и такой же scheme.
- Отображаемое имя сохранено через `ios.infoPlist.CFBundleDisplayName` и
  `android.app_name` — оба равны `«мой демо-паркинг»` из `brand.json`.
- Проверено: `npx expo config --type prebuild`, `npx expo prebuild --platform ios
  --clean --no-install` (создан `ios/mydemoparking.xcodeproj`, в Info.plist — нужный
  display name) и `pnpm --filter @gsk/mobile typecheck`. Воркфлоу находят workspace
  динамически, поэтому правки в них не нужны. Пуш не делался.

## 2026-11-30 14:43:55 +0300 — docs: use mydemoparking name in history

В записи об исправлении воркфлоу транслитерированное имя из русского заголовка заменено на
`mydemoparking`. В коде и конфигурации этого имени нет: Expo генерирует Xcode-проект
из названия приложения, а воркфлоу находят workspace и scheme динамически через `find`.
Пуш не делался.

## 2026-11-30 13:09:15 +0300 — fix: repair mobile release workflows

Первый релиз `v1.0.0` запустил три воркфлоу, и все три упали.

- Причина Android: Metro не находил `@gsk/shared/dist/index.cjs` — в CI не собирался
  workspace `packages/shared`. Во все три воркфлоу добавлен шаг
  `pnpm --filter @gsk/shared build` перед `expo prebuild`.
- Причина iOS: после переименования приложения Expo стал генерировать
  `mydemoparking.xcworkspace` и scheme `mydemoparking`, а воркфлоу искали
  hardcoded `GSKParking`. Теперь workspace и scheme находятся через `find`, а путь
  к `.app` — через `find` по `Release-iphonesimulator` / `Release-iphoneos`.
- Новых тегов и релизов не создавалось; исправление пушится в `main`, сборки
  перезапускаются вручную через `workflow_dispatch`.

## 2026-11-30 11:26:19 +0300 — feat: rename mobile app to «мой демо-паркинг»

Мобильное приложение приведено к тому же демо-названию, что и оба демо-сайта, с кавычками.

- Добавлен `apps/mobile/brand.json` с единственным источником имени; `app.config.js`
  использует его для `expo.name`, а экраны — через JSON-импорт.
- Заменено название на экране входа, в тексте согласия 152-ФЗ, в отдельном документе
  согласия и в футере профиля; заодно исправлена грамматика в тексте согласия.
- Перегенерирован `assets/splash.png` с новым названием.
- Проверено: `pnpm --filter @gsk/mobile typecheck` и `npx expo config --type public`
  (имя `«мой демо-паркинг»`). Пуш не делался.

## 2026-11-30 11:20:17 +0300 — feat: rename demo sites to «мой демо-паркинг»

В обоих демо-сайтах (лёгком GitHub Pages и полном с бэкендом) название показывается как
`«мой демо-паркинг»`; боевая сборка сохраняет прежнее название.

- `apps/web/src/api/demo/flag.ts`: добавлены `DEMO_APP_NAME` и `APP_NAME`, зависящий от
  `VITE_DEMO_MODE` / `VITE_DEMO_BADGE`.
- `APP_NAME` используется в шапке, на странице входа, в профиле (ссылка на бота), в модалке
  согласия, в баннере установки PWA, в моке чата MAX и как fallback заголовка push-уведомления.
- `vite.config.ts`: манифест PWA и `<title>` в демо-сборках получают демо-название через
  плагин `transformIndexHtml`; аватар мок-чата в демо — «ДП».
- Проверено: `pnpm --filter @gsk/web typecheck`, сборки `build:demo`, `build:demo-full`
  и `build`. В демо `<title>` и `short_name` содержат `«мой демо-паркинг»`, в боевой —
  прежнее название. Пуш не делался.

## 2026-11-30 11:06:51 +0300 — feat: introduce release numbering scheme

Внедрена схема нумерации релизов без создания нового тега: тег `vMAJOR.MINOR.PATCH`,
монотонно растущий build number в скрытом маркере тела релиза.

- `scripts/release.sh [commit-or-tag] [version]`: создаёт аннотированный тег на указанном
  коммите, спрашивает подтверждение, пушает только тег и публикует GitHub Release.
  По умолчанию версия = следующий minor от последнего `v*` релиза, build = предыдущий + 1;
  явная версия принимается в формате `1.2.0` или `v1.2.0`. Старые теги `sprint-*` игнорируются.
- `apps/mobile/app.json` заменён на `app.config.js`: версия и build number приходят из
  `RELEASE_VERSION` / `RELEASE_BUILD` и записываются в `version`, `ios.buildNumber` и
  `android.versionCode`. Исходники при создании релиза не меняются.
- Три воркфлоу сборки получили шаг `Resolve release metadata`: из тега и маркера тела
  релиза достаются версия и build, затем передаются в `expo prebuild` и сборку.
- Обновлены `docs/MOBILE_BUILD.md`, `README-dev.md`, `CLAUDE.md`, `.cursorrules`.
- Проверено: `bash -n`, YAML-синтаксис воркфлоу, `npx expo config` с env и без,
  `pnpm typecheck`. Новый релизный тег не создавался, пуш не делался.

## 2026-11-30 10:47:24 +0300 — docs: align README with sprint-11.2 and sprint-13 tags

После расстановки тегов `sprint-11`, `sprint-11.1`, `sprint-11.2` и `sprint-13` документация
опять отставала: в «Что уже сделано» был только спринт 11.1.

- `README.md`: добавлены спринты 11.2 (APK и симуляторный `.app` в GitHub Actions по релизу)
  и 13 (неподписанный device-билд + локальная подпись Personal Team); «Что дальше» теперь
  говорит про нереализованный спринт 12 и проверку установки на устройства.
- `README-dev.md`, `CLAUDE.md`, `.cursorrules`: те же уточнения; прямо помечено, что
  спринт 12 не сделан, а установка APK на Android и подписанного билда на iPhone ещё
  не проверялась.
- Старые теги `sprint-1 … sprint-10` не переписывались. Пуш не делался.

## 2026-11-30 10:24:15 +0300 — ci: add unsigned iOS device build and local signing script

Симуляторный `.app` нельзя переподписать для iPhone: он собран под `iphonesimulator`.
Добавлен отдельный путь — CI собирает device-билд без подписи, локальный скрипт его подписывает.

- `.github/workflows/build-ios-device-unsigned.yml`: `macos-15`, `expo prebuild --platform ios`,
  `xcodebuild -sdk iphoneos -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO`.
  Архив `opengsk-ios-device-unsigned.zip` загружается как артефакт и прикрепляется к релизу.
- `scripts/sign-ios-device.sh`: скачивает архив через `gh release download`, находит
  `Apple Development`-identity в keychain и provisioning profile для `ru.opengsk.mobile`,
  извлекает entitlements через `PlistBuddy`, копирует profile в `.app`, подписывает
  `codesign --force --deep` и устанавливает через `xcrun devicectl device install app`.
- Команда `xcodebuild` для device-билда проверена локально: `BUILD SUCCEEDED`,
  `GSKParking.app` содержит `main.jsbundle`. Синтаксис воркфлоу и скрипта проверен.
- `docs/MOBILE_BUILD.md` и `README-dev.md` дополнены инструкцией по одноразовой подготовке
  Personal Team и еженедельному обновлению профиля (7 дней).
- Пуш не делался.

## 2026-11-30 09:56:10 +0300 — ci: build mobile binaries on GitHub release

Добавлены два воркфлоу, которые запускаются при публикации релиза (`release: published`)
и вручную (`workflow_dispatch`):

- `.github/workflows/build-android.yml`: `ubuntu-latest`, JDK 17, `expo prebuild --platform android`
  и `./gradlew assembleRelease`; APK загружается как артефакт и прикрепляется к релизу
  через `gh release upload`.
- `.github/workflows/build-ios-simulator.yml`: `macos-15`, `expo prebuild --platform ios --clean`
  и `xcodebuild` с `CODE_SIGNING_ALLOWED=NO` для generic iOS Simulator; архив `.app`
  прикрепляется к релизу. Подпись и Apple-аккаунт не нужны.
- Команда `xcodebuild` проверена локально: Release-сборка для симулятора прошла,
  `GSKParking.app` содержит `main.jsbundle`.
- `docs/MOBILE_BUILD.md` дополнен описанием воркфлоу и двумя способами создания релиза
  (веб-интерфейс и `gh release create`); `README-dev.md` обновлён.
- Пуш не делался.

## 2026-11-30 08:34:40 +0300 — docs: rename product to opengsk in README

Заголовок и основное описание в `README.md` используют имя продукта `opengsk` вместо
«ГСК Паркинг», чтобы совпадать с названием репозитория и доменом. Пуш не делался.

## 2026-11-30 04:42:58 +0300 — feat: add mobile app core for iOS simulator (sprint 11.1)

Реализован спринт 11.1: приложение на macOS без Android Studio и аккаунтов разработчиков.

- Добавлен `apps/mobile` на Expo SDK 53 / React Native 0.79 с `expo-router` и нижними
  вкладками. SDK 53 выбран из-за Xcode 16.2 на машине: SDK 56+ требует Xcode 26.4.
- `src/lib/api.ts`: JWT в `expo-secure-store`, `EXPO_PUBLIC_API_URL`, обработка
  `PDN_CONSENT_REQUIRED`/`REVOKED` через внутреннюю шину вместо `window.dispatchEvent`.
- Экраны: вход по телефону/email и эмуляция звонка-сброса с демо-учётками
  (`app/login.tsx`), модалка согласия 152-ФЗ (`app/consent.tsx`), краткие версии
  документов с реквизитами из веб-слоя (`app/privacy.tsx`, `app/consent-document.tsx`),
  главная с `/portal/summary`, счётчики с валидацией и фото, квитанции с ГОСТ-QR
  через `qrcode` + `react-native-svg` (`app/(tabs)`).
- `pnpm-workspace.yaml`: `nodeLinker: hoisted` — Metro/`@expo/cli` не работают с
  изолированной раскладкой pnpm; после смены выполнен `pnpm db:generate`.
- Добавлены `apps/mobile/.env.example`, иконки и `.gitignore` (нативные `ios/`/`android/`
  в Git не попадают). `docs/MOBILE_BUILD.md` дополнен командами сборки на macOS,
  требованиями к `LANG=en_US.UTF-8` для CocoaPods и запуском через `simctl` с
  `-EXDevMenuScriptURL`, если нет прав на автоматизацию Xcode.
- Проверено: `pnpm typecheck`, `pnpm test`, `pnpm build`; iOS-симулятор собирается
  и отображает экран входа; `curl` по эндпоинтам входа, `/auth/me`, `/portal/summary`,
  `/portal/meters`, `/portal/meters/settings`, `/portal/billing/invoices` вернул 200
  (для пользователя без согласия — ожидаемый 403 `PDN_CONSENT_REQUIRED`).
- Пуш не делался.

## 2026-11-30 02:42:21 +0300 — docs: split sprint 11 into macOS core and Android APK

Спринт 11 разделён на два: сначала всё, что можно сделать на Mac без Android Studio
и без аккаунтов разработчиков, затем сборка и установка APK.

- Вместо `prompts/11-mobile-android-foundation.md` добавлены два промпта:
  `prompts/11.1-mobile-core-macos.md` (каркас `apps/mobile`, `expo-router`, API-клиент
  с JWT в `expo-secure-store`, вход, главная, счётчики, квитанции с ГОСТ-QR; проверка —
  `npx expo run:ios` на симуляторе, сборка не подписывается и не требует Apple-аккаунта)
  и `prompts/11.2-mobile-android-apk.md` (фиксация `android.package`, профиль EAS `apk`,
  установка через QR/`adb install`, проверка на устройстве, без Google Play).
- `docs/MOBILE_BUILD.md`: добавлен раздел о разработке на macOS без Android Studio
  и уточнено, что симуляторная сборка iOS не требует подписи.
- Обновлены `README.md`, `README-dev.md`, `CLAUDE.md` и `.cursorrules`: дорожная карта
  11.1–13; в 11.1 не входят уведомления и остальные разделы кабинета (спринт 12).
- Исторические записи о предыдущих спринтах не переписывались.
- Пуш не делался.

## 2026-11-30 02:36:33 +0300 — feat: give management read access to security patrol logs

Обходы охраны ведутся для паркинга, а не для самой охраны, поэтому журнал обходов,
чек-листы и созданные по итогам проверки заявки доступны председателю и правлению.

- Добавлена группа прав `MAINTENANCE_LOG_VIEWER_ROLES` (`ADMIN`/`CHAIRMAN`/`BOARD_MEMBER`)
  в `packages/shared/src/roles.ts`; редактирование чек-листов осталось за `ADMIN`/`CHAIRMAN`.
- В API появился read-only `GET /api/admin/maintenance/logs` с фильтрами `status`/`taskId`/
  `from`/`to` (`SecurityAdminController` и `SecurityAdminService`, переиспользованы
  `maintenanceLogView`/`withCheckItemLabels`). Чтение чек-листов расширено до правления,
  `POST`/`PATCH` — по-прежнему только для редакторов. В общий `maintenanceLogQuerySchema`
  добавлен фильтр по статусу; он применяется и в журнале охраны.
- Страница `/admin/maintenance` открыта правлению: показан полный журнал обходов с фото,
  результатами по пунктам и ссылкой на заявку, отдельный блок «Заявки по обходам» берёт
  `/admin/tickets?category=MAINTENANCE`, кнопки редактирования доступны только редакторам.
  Ссылка и карточка в обзоре `/admin`, пункт `AdminSectionNav` и маршрут тоже используют
  новую группу прав. Демо-слой получил тот же эндпоинт и те же проверки ролей.
- Обновлены `README.md`, `README-dev.md`, `CLAUDE.md`, `.cursorrules`; добавлены unit-тесты
  на фильтр статуса и состав групп прав и smoke-тест прав (`maintenance-access.smoke.test.mjs`):
  правление видит журнал, чек-листы и заявку «Обход охраны», охрана — только свой журнал.
  Заявки «Обход охраны» правление уже видело через `/admin/tickets` — теперь это явно
  отражено в интерфейсе и документации.

## 2026-11-30 00:14:19 +0300 — docs: split mobile app roadmap into three sprints

Мобильное приложение решено разбить на три спринта: сначала Android-сборка, затем
остальные разделы кабинета, затем iOS без магазина. Публикация в магазины не планируется —
аккаунтов разработчиков у владельца нет.

- Добавлены промпты: `prompts/11-mobile-android-foundation.md` (каркас Expo, вход,
  счётчики, квитанции, APK), `prompts/12-mobile-portal-modules.md` (остальные разделы
  кабинета и уведомления опросом API), `prompts/13-mobile-ios-device.md` (сборка на
  личном Apple ID на 7 дней, без магазина).
- Создан `docs/MOBILE_BUILD.md`: два способа сборки APK (EAS internal с бесплатным
  аккаунтом Expo или полностью локально без аккаунтов), установка через QR/`adb install`,
  iOS через Xcode Personal Team, ограничения бесплатной подписи и чек-лист еженедельного
  обновления.
- Обновлены `README.md`, `README-dev.md`, `CLAUDE.md`, `.cursorrules`: дорожная карта
  11–13 и границы мобильного функционала — настройки, тарифы, биллинг, реестр, роли
  и создание собраний остаются в веб-панели.
- Зафиксировано, что браузерные API в приложение не переносятся: токен хранится в
  `expo-secure-store`, уведомления приходят опросом API вместо SSE и Web Push.
- По документации Apple и Expo: для сборки и установки APK аккаунт Google Play не нужен;
  бесплатный Personal Team позволяет ставить приложение только на свои устройства
  и только на 7 дней, без remote push и TestFlight.
- Пуш не делался.

## 2026-11-29 23:19:30 +0300 — docs: sync documentation with current sprint status

Синхронизация документации с фактическим состоянием проекта (спринты 1–10): исправлены
утверждения о незавершённых задачах, которые уже реализованы, и добавлены недостающие
сведения о деплое.

- `README.md`: в «Что уже сделано» добавлен спринт 10 (VPS в РФ, HTTPS, бэкапы, демо
  с hourly-reset); «Что дальше» переписано под реальные оставшиеся задачи — перевод
  стенда в боевой режим, УКЭП/ЕСИА, реальные шлюзы и мобильные приложения.
- `README-dev.md`: исправлено «импорт реестра не реализован» (сделан в спринте 9.4);
  добавлен раздел о развёртывании на VPS; обновлены количества тестов (85 unit + 9 smoke),
  описание регистрации service worker (вызов `registerSW` убран из `main.tsx`) и итоговый
  раздел «Спринты 9–11 и что осталось».
- `CLAUDE.md` и `.cursorrules`: статус импорта реестра, PWA-обновления и спринта 10
  приведены к реальному коду; несуществующий `scripts/setup-vps.sh` заменён на фактические
  скрипты подготовки и деплоя.
- `docs/DEPLOY_VPS_RU.md`: убрано вступление «документ заполняется»; раздел 3 описывает
  реализованную инфраструктуру, добавлен раздел 4 с шагами перед боевым выводом
  (`--real`, первый админ, реквизиты оператора, репетиция восстановления, CI/CD).
- Исторические записи и промпты спринтов не переписывались: они описывают состояние
  на момент своих коммитов.
- Проверено: `pnpm typecheck`, `pnpm test`, `pnpm build`. Пуш не делался.

## 2026-11-29 11:26:24 +0300 — feat: add contact email for custom GSK site

- `README.md`: после ссылок на демо добавлен абзац с предложением персонального
  сайта для ГСК и адресом `opengsk@yandex.ru`.
- Страница входа: такой же абзац вверху карточки с mailto-ссылкой.
- `LegalLinks` (футер на всех страницах): рядом со ссылкой на GitHub добавлена
  ссылка `Свой сайт для ГСК: opengsk@yandex.ru`; GitHub теперь показывается
  во всех сборках, а не только в лёгком демо.
- Контакт вынесен в константу `CONTACT_EMAIL`. Пуш не делался.

## 2026-11-29 10:54:35 +0300 — docs: refresh README, screenshots and demo fallback

- `README.md`: ссылка на полное демо с бэкендом в начале, ниже — запасная ссылка
  на лёгкое демо GitHub Pages; скриншоты заменены на экраны текущей версии
  полного демо (пайщик, квитанция, голосования, финансы).
- В полном демо добавлен обработчик ошибок: `FullDemoHealthGate` проверяет
  `/api/health` перед рендером кабинета, `RootErrorBoundary` ловит ошибки
  рендера; обе показывают страницу с ссылкой на лёгкое демо и кнопкой повтора.
- Seed теперь обновляет сроки активных голосований при повторном запуске,
  поэтому hourly-reset сохраняет их активными.
- Пуш не делался.

## 2026-11-29 10:34:29 +0300 — fix: make PWA update button activate new worker

Кнопка «Обновить» в баннере PWA не срабатывала: в `injectManifest` кастомном
service worker не было обработчика `SKIP_WAITING`, поэтому обновление оставалось
в состоянии `waiting`. Добавлен обработчик с `self.skipWaiting()`.

- Исключена двойная регистрация SW: `registerSW` убран из `main.tsx`, остался
  один `useRegisterSW({ immediate: true })` в `UpdateBanner`.
- Обновлены комментарии в `vite.config.ts`. Проверено: в сборке `sw.js` содержит
  `SKIP_WAITING` и `skipWaiting`. Пуш не делался.

## 2026-11-29 10:22:46 +0300 — fix: ship seed imports in API image

Демо-seed падал с `Cannot find module '../src/voting/protocol-pdf'`: в runtime
копировался только `dist`, а `seed.ts` импортирует исходник генератора протокола.
Добавлено копирование `apps/api/src`. Пуш не делался.

## 2026-11-29 10:18:10 +0300 — feat: add demo seed, hourly reset and header timer

- Режимы деплоя: `scripts/deploy.sh --demo` включает `DEMO_MODE=true`,
  собирает фронт с `VITE_DEMO_BADGE=true`, применяет seed через
  `/api/demo/reset` и ставит cron; `--real` (по умолчанию) оставляет чистый
  прод-стенд без seed/cron — админа создаёт `scripts/create-admin.sh`.
- `scripts/setup-demo-cron.sh` идемпотентно добавляет hourly-сброс демо-базы
  в crontab бэкенд-юзера (без root).
- `GET /api/demo/status` теперь возвращает `nextResetAt`, `resetIntervalMinutes`
  и `serverNow`; `FullDemoBadge` показывает обратный отсчёт во всех страницах
  полного демо и перезагружает страницу в момент сброса.
- Обновлены `.env.example` и `docs/DEPLOY_VPS_RU.md`. Пуш не делался.

## 2026-11-29 10:05:16 +0300 — fix: wait for API health after deploy

Стек поднимается успешно, но первая проверка `/api/health` выполнялась сразу
после `up`, пока шли миграции и старт Nest, и падала с `Connection reset`.
`scripts/deploy.sh` теперь повторяет проверку до 60 секунд. Пуш не делался.

## 2026-11-29 10:01:30 +0300 — fix: copy shared workspace node_modules into runtime

API падал с `Cannot find module 'zod'`: pnpm хранит зависимости воркспейса
симлинками в `packages/shared/node_modules`, а runtime-стадия копировала только
корневой `node_modules`. Добавлено копирование `packages/shared/node_modules`.
Пуш не делался.

## 2026-11-29 09:57:54 +0300 — fix: avoid cross-stage FROM in Dockerfile

Стадии Dockerfile теперь наследуются напрямую от `node:22-alpine`, а не друг
от друга: это убирает скрытую зависимость от platform-флага buildx между
стадиями. Пуш не делался.

## 2026-11-29 09:57:32 +0300 — fix: use buildx for cross-platform image build

Legacy-сборщик не смог применить `--platform linux/amd64` к multi-stage
Dockerfile (`No such image` после `FROM`). `scripts/deploy.sh` теперь
использует `docker buildx build --load` с активным builder, если buildx
доступен, и fallback на legacy-сборку иначе. Пуш не делался.

## 2026-11-29 09:50:23 +0300 — fix: build amd64 image and show upload progress

Первый деплой упал: образ собран на arm64, а VPS — amd64, контейнер API
уходил в рестарт с `exec format error`. `scripts/deploy.sh` теперь собирает
`--platform linux/amd64` (переопределяется через `DEPLOY_PLATFORM`).

- При передаче архива через SSH печатаются отправленный/полный размер и ETA.
- Обновлён `docs/DEPLOY_VPS_RU.md`. Пуш не делался.

## 2026-11-29 09:44:25 +0300 — chore: add dockerignore for production image

`.dockerignore` исключает `.git`, node_modules, dist, локальные `.env` и
архивы из build-контекста: секреты не попадают даже в промежуточные слои, а
размер контекста заметно меньше. Повторная сборка образа прошла успешно.

## 2026-11-29 09:40:14 +0300 — fix: normalize Caddy import inside caddy-write

`caddy-write` теперь сам нормализует строку `import` перед валидацией и
откатывает и Caddyfile, и imp-файл при ошибке. Это убирает зависимость от
порядка вызовов `caddy-write`/`caddy-include`. Пуш не делался.

## 2026-11-29 09:39:01 +0300 — fix: replace old Caddy import instead of appending

При переходе на root-овый файл `caddy-include` добавлял новую строку `import`,
не удаляя старую; валидация падала из-за отсутствующего старого файла и
откатывала Caddyfile. Теперь все строки `import ...opengsk.caddy` удаляются и
пишется ровно одна новая. Пуш не делался.

## 2026-11-29 09:38:00 +0300 — feat: make imported Caddy file root-owned

Импортируемый Caddy-блок перенесён из каталога бэкенд-юзера в
`/etc/caddy/opengsk.caddy` с владельцем `root:root` и правами `0644`. Если
`opengsk-backend` будет скомпрометирован, он не сможет дописать в Caddyfile
что-то лишнее.

- Добавлено действие `gsk-deploy caddy-write`: пишет файл только от root,
  делает backup, проверяет `caddy validate` и откатывается при ошибке.
- `caddy-include` теперь указывает на root-овый файл и удаляет старый
  backend-файл; строка `import` в Caddyfile остаётся одна.
- `scripts/init-config.sh` и документация обновлены. Пуш не делался.

## 2026-11-29 09:28:38 +0300 — feat: add first admin bootstrap script

- `apps/api/prisma/create-admin.ts`: создаёт первого `ADMIN` через Prisma,
  пароль читается только из stdin и хешируется bcrypt; если пользователь с
  таким email уже есть — пароль не меняется.
- `scripts/create-admin.sh`: генерирует пароль локально, передаёт его в контейнер
  через sudo-wrapper `gsk-deploy admin-init`, печатает логин/пароль один раз.
- В `gsk-deploy` добавлено действие `admin-init` с `--env-file` и `exec -T`.
- Обновлён `docs/DEPLOY_VPS_RU.md`. Скрипт выполняется **после** деплоя; до этого
  запускать нельзя. Проверено `bash -n`/`shellcheck`. Пуш не делался.

## 2026-11-29 09:15:34 +0300 — feat: move Caddy site block to an imported file

Вместо вставки блока напрямую в root-овый Caddyfile теперь используется
директива `import`: одну строку под root добавляет `gsk-deploy caddy-include`,
а сам файл с сайтом лежит в каталоге бэкенд-юзера и редактируется без root.

- `caddy-include` удаляет ранее вставленный блок по маркерам, добавляет `import`
  один раз, делает backup, проверяет `caddy validate` и откатывается при ошибке.
- `scripts/init-config.sh` пишет блок в каталог приложения с правами `0644`,
  после чего вызывает `caddy-include`. Секреты не перезаписываются без
  `--force-config`.
- Wrapper переведён на `#!/bin/bash`: в действии `caddy-include` используется
  `[[ ]]`, а `/bin/sh` (dash) её не поддерживает.
- Проверено: старые маршруты отвечают корректно, новый маршрут с тестовой
  статикой тоже. Пуш не делался.

## 2026-11-29 09:08:58 +0300 — docs: describe config initialization in deploy guide

`docs/DEPLOY_VPS_RU.md` дополнен описанием `scripts/init-config.sh` и безопасной
установки Caddy-блока с backup/валидацией/откатом. Пуш не делался.

## 2026-11-29 09:08:29 +0300 — feat: initialize prod config and Caddy block safely

- `scripts/init-config.sh`: генерирует случайные пароли/JWT locally и записывает
  `config/deploy.env` и `config/.env` под бэкенд-юзером; существующие файлы не
  перезаписывает без `--force-config` (перед перезаписью делает backup на VPS).
- Caddy-блок устанавливается через root-owned `gsk-deploy caddy-install`: перед
  изменением Caddyfile создаётся backup, блок добавляется только если его ещё
  нет, при ошибке `caddy validate` конфиг откатывается. Существующие сайты не
  переписываются.
- `deploy/Caddyfile.opengsk.example` использует плейсхолдеры портов и корня
  статики, подставляемые скриптом.
- В bootstrap добавлен traverse-доступ для Caddy к каталогу статики (секреты
  остаются в `config` с правами 0700). Проверено, что новые и старые маршруты
  отвечают корректно. Пуш не делался.

## 2026-11-29 09:00:05 +0300 — fix: pass MinIO credentials into API container

`StorageService` читает `MINIO_ROOT_USER`/`MINIO_ROOT_PASSWORD`, но compose
передавал их только в сервис MinIO. Добавлены те же переменные (и `MINIO_BUCKET`)
в `environment` сервиса `api` из `config/deploy.env`, чтобы не дублировать
секреты в двух файлах. Пуш не делался.

## 2026-11-29 08:50:45 +0300 — feat: add deploy script and production compose files

Подготовлены артефакты для деплоя без registry.

- `Dockerfile.api`: multi-stage сборка из корня монорепозитория (shared + API +
  Prisma), образ помечен `gsk.project=opengsk`; миграции применяются при старте.
- `docker-compose.prod.yml`: `api`, `postgres`, `minio`; API и MinIO только на
  loopback, БД во внутренней сети, healthchecks и ограничение логов.
- `scripts/deploy.sh [tag]`: локальная сборка API и статики веба, передача образа
  через `docker save`/SSH/`docker load`, копирование compose и `dist`, выставление
  `API_TAG`, `up`, `prune-project` и `health`. Root не используется.
- `deploy/`: шаблоны `deploy.env.example`, `.env.prod.example` и
  `Caddyfile.opengsk.example` (новый блок без переписывания существующих сайтов).
- В `gsk-deploy` добавлены действия `load` и `prune-project`, compose-команды
  получают `--env-file config/deploy.env`.
- Обновлён `docs/DEPLOY_VPS_RU.md`. Проверено `bash -n` и `shellcheck`. Пуш не
  делался.

## 2026-11-29 02:32:41 +0300 — docs: switch image delivery to docker save over SSH

Вместо registry на VPS выбрана доставка образов через `docker save` и SSH
(`docker load`). Registry не поднимается, tar-архивы на сервере не хранятся.

- `docs/DEPLOY_VPS_RU.md` обновлён: локальная сборка → `docker save` → SSH →
  `docker load` через sudo-wrapper → `opengsk-deploy up` → удаление старых тегов.
- Отмечено, что `docker load` всё равно размещает слои в `/var/lib/docker`;
  хранится только текущий набор образов, для чистки в wrapper будут добавлены
  действия `load` и `prune-project` вместе с Dockerfile/compose.
- Prep-запись от 23:06 про registry оставлена как описание тогдашнего плана.
  Пуш не делался.

## 2026-11-29 02:12:30 +0300 — ops: install Docker on VPS without touching other sites

Под root установлены Docker Engine и compose plugin из официального
репозитория Docker. ufw не устанавливался: фаервол уже настроен. Конкретные
версии, сетевые параметры и результаты проверок вынесены в `history-deploy.md`
вне репозитория.

- Перед установкой снят снимок состояния, после — проверено, что существующие
  сервисы продолжают работать.
- Настроена ротация логов Docker и `live-restore`.
- Отчёт `--check` не требует root для проверки Docker при наличии socket.
- Локальный флаг `USE_ROOT_ACCESS` остался `false`. Пуш не делался.

## 2026-11-29 02:03:09 +0300 — feat: add demo quotas and backup rotation

Защита демо-стенда от случайного раздувания: лимиты пользователей и хранилища,
а также ротация бэкапов.

- `apps/api/src/common/limits.ts`: `DEMO_MAX_USERS` (по умолчанию 40) и
  `DEMO_MAX_STORAGE_BYTES` (1 ГиБ), переопределяются через env.
- `UsersService.create` проверяет лимит внутри транзакции; `RegistryService.import`
  пропускает строки сверх лимита в `skippedRows`, не падая всей импортной транзакцией.
- `apps/api/src/storage/quota.ts`: перед каждой загрузкой суммирует размер всех
  объектов MinIO и отклоняет файл при превышении лимита; подключено и к
  `GovernanceStorageService.put`, и к `MeterStorageService.putMeterPhoto`.
  Пофайловые лимиты (20 МБ документы, 5 МБ фото, 3 фото на заявку) остались.
- `scripts/backup.sh`: ежедневный `pg_dump` + снимок volume MinIO, ротация
  daily 7 дней / weekly 4 копии; права `0755`.
- `.env.example` (-root и apps/api) дополнены новыми переменными;
  `docs/DEPLOY_VPS_RU.md` описывает квоты и ротацию логов/бэкапов.
- Проверено: `pnpm typecheck` и `pnpm test` (85 unit + 9 smoke) прошли. Пуш не
  делался.

## 2026-11-29 01:50:40 +0300 — fix: make VPS report work without root access

После отключения `USE_ROOT_ACCESS` отчёт под `opengsk-backend` показывал
ложные `MISSING` для проверок, требующих root: чтение правил фаервола и
некоторые бинарники недоступны обычному пользователю.

- В отчёте появился флаг `CAN_ROOT`: если root недоступен, наличие фаервола
  констатируется по бинарнику, а чтение правил пропускается с пояснением.
- Добавлены fallback-пути `/usr/sbin/{ufw,nft,iptables,iptables-nft}` и
  проверка файла модуля overlayfs вместо запуска `modprobe`.
- Повторный `--check` под бэкенд-юзером прошёл без ложных `MISSING`.
  Подробности — в `history-deploy.md` вне репозитория. Пуш не делался.

## 2026-11-29 01:49:12 +0300 — fix: pass SSH public key as base64 to remote scripts

Первый реальный apply создал пользователя и каталоги, но проверка входа под
`opengsk-backend` упала: `ssh` склеивает аргументы удалённой команды пробелами,
поэтому публичный ключ с пробелами распадался на несколько аргументов. В
`authorized_keys` попала только строка `ssh-ed25519` без тела, а в wrapper —
неверный порт healthcheck.

- Публичный ключ теперь передаётся одним токеном в base64 и декодируется в
  remote-скриптах (report, provision, verify).
- Добавлена очистка битых строк вида `ssh-ed25519` без тела из `authorized_keys`.
- Повторный apply прошёл успешно: пользователь уже был, ключ записан полностью,
  каталоги `/srv/opengsk/*` созданы с нужными правами, `sudo opengsk-deploy`
  разрешён, healthcheck использует выбранный порт.
- Пуш не делался.

## 2026-11-29 01:33:53 +0300 — feat: check Docker resource capacity in VPS report

В отчёт `--check` добавлен раздел «ресурсы для Docker»: архитектура, версия
ядра, CPU, RAM, свободное место на `/`, systemd, cgroups v1/v2, overlayfs
(с проверкой модуля через `modprobe -n`) и `iptables` для NAT.

- Пороги: RAM >=4096 MiB — OK, >=2048 — WARN, меньше — MISSING; свободное место
  >=20480 MiB — OK, >=10240 — WARN, меньше — MISSING; CPU >=2 — OK.
- Итог выводится отдельной строкой: достаточно / достаточно с оговорками /
  недостаточно. `docs/DEPLOY_VPS_RU.md` обновлён.
- Проверено прогоном отчёта; конкретные значения вынесены в
  `history-deploy.md` вне репозитория. Пуш не делался.

## 2026-11-29 01:29:19 +0300 — feat: detect firewall alternatives in VPS report

Отчёт `--check` больше не требует именно ufw: проверяются ufw, firewalld,
nftables и iptables. Активный фаервол помечается `OK`, установленный, но
неактивный — `WARN`, отсутствие любого из вариантов — `MISSING`.

- `ufw` убран из общего списка пакетов и рекомендация по apt больше не
  предлагает ставить ufw поверх уже настроенного nftables/firewalld/iptables.
- `docs/DEPLOY_VPS_RU.md` обновлён, `ufw` в `MISSING` больше не значится.
  Подробности проверки — в `history-deploy.md` вне репозитория. Пуш не делался.

## 2026-11-29 01:25:56 +0300 — fix: pass empty public key as sentinel in VPS report

Первый реальный запуск `--check` выявил баг: если локальная пара ключей ещё
не создана, `PUB_KEY` пустой, и ssh теряет пустой аргумент при сборке удалённой
команды — в отчёт приходило только 6 аргументов вместо 7, сценарий падал на
`$7: unbound variable`.

- В вызове remote-отчёта пустой ключ теперь передаётся как `__NO_PUB_KEY__`,
  а внутри скрипта преобразуется обратно в пустую строку.
- Проверено на реальном VPS: `--check` выполнился, отчёт выведен целиком.
- Локальный `.env.local` с конфигурацией доступа не попадает в Git.
  Подробности — в `history-deploy.md` вне репозитория. Пуш не делался.

## 2026-11-29 01:21:29 +0300 — docs: update links after repository rename to opengsk

После переименования репозитория в `rgomulin/opengsk` обновлены актуальные
ссылки и примеры конфигурации.

- `README.md` и `README-dev.md`: ссылки на демо GitHub Pages и исходный код
  указывают на `https://rgomulin.github.io/opengsk/` и
  `https://github.com/rgomulin/opengsk`.
- `apps/web/src/components/LegalLinks.tsx`: GitHub-ссылка в футере кабинета.
- `apps/web/.env.example`: комментарий с примером `VITE_BASE_PATH=/opengsk/`.
- Исторические записи в `docs/history.md` и промпты спринтов не переписывались,
  они описывают состояние на момент своих коммитов. Пуш не делался.

## 2026-11-28 23:31:01 +0300 — feat: pick free VPS ports and keep Caddy on host (sprint 10)

Учтено, что на сервере могут работать другие сервисы: бэкенд не должен
конфликтовать с занятыми портами. Caddy остаётся на хосте, второй Caddy в Docker
не поднимается; статика веба тоже раздаётся хостовым Caddy.

- Новые настройки `.env.local.example`: базовые порты API и MinIO,
  `VPS_PORT_STRATEGY=auto|strict`, `VPS_PORT_SCAN_LIMIT=20`. Скрипт через
  `ss`/`netstat` ищет свободный порт, не трогая свой уже поднятый контейнер
  (распознаётся по имени `opengsk`); при `strict` падает, если базовый
  порт занят.
- Выбранные порты сохраняются в `scripts/vps/.env.ports.local` (игнорируется Git)
  и перекрывают базовые значения при повторных запусках; удаление файла
  возвращает авто-выбор. Healthcheck в root-owned `opengsk-deploy` теперь использует
  выбранный API-порт вместо фиксированного значения.
- Отчёт показывает выбранные порты, занятые сторонними сервисами, и то,
  что PostgreSQL проекта не публикуется на хост. Рекомендация
  по HTTPS исправлена: Caddy на хосте с маршрутами `/api` и `files.домен`.
- `docs/DEPLOY_VPS_RU.md` обновлён под новую схему (только api/postgres/minio в
  Docker, статика на хосте). Проверено: `bash -n`, `shellcheck`, syntax всех
  remote-блоков, прогон choose/report и всех трёх режимов с заглушкой SSH.
  Реальный VPS не трогался, пуш не делался.

## 2026-11-28 23:20:45 +0300 — feat: check Caddy and fail2ban in VPS report (sprint 10)

Отчёт `--check`/`--dry-run` теперь явно проверяет HTTPS- и антибрутфорс-слой.

- **Caddy:** проверяется бинарник и версия, активность systemd-сервиса, либо
  наличие контейнера с caddy в `docker ps -a`; если ничего нет — `MISSING` с
  планом поднять контейнер в `docker-compose.prod.yml` (ports 80/443).
- **fail2ban:** проверяется не только наличие `fail2ban-client`, но и версия и
  активность сервиса; неактивный сервис помечается `WARN`.
- В итоговые рекомендации добавлены `fail2ban` в базовый набор пакетов и
  напоминание про Caddy как HTTPS-прокси. `docs/DEPLOY_VPS_RU.md` обновлён.
- Проверено: `bash -n`, `shellcheck`, выполнение remote-блока отчёта. Реальный
  VPS не трогался, пуш не делался.

## 2026-11-28 23:13:59 +0300 — feat: add VPS report and dry-run modes to bootstrap (sprint 10)

В скрипт подготовки VPS добавлены режимы `--check`/`--vps-report` и
`--dry-run`, а также `--help`. Это позволяет перед реальной установкой увидеть,
что уже есть на сервере, а что нужно доустановить, и проверить план действий
без изменений локально и на VPS.

- `--check` / `--vps-report`: подключение только для чтения, отчёт по ОС,
  CPU/RAM/диску, таймзоне и NTP, Docker и compose plugin, sudo/curl/ufw/cron,
  sshd и пользователю, ключу в `authorized_keys`, каталогам и правам,
  wrapper/sudoers, Docker-контейнерам, volume и открытым портам. В конце —
  счётчики `OK / MISSING / WARN`, список недостающего и рекомендации по apt.
- `--dry-run`: тот же отчёт плюс локальный план (генерация или восстановление
  ключа, использование root по флагу, создание пользователя/каталогов,
  установка pub-ключа, wrapper и sudoers, финальная проверка). Ни ключи, ни VPS
  не меняются; подключение идёт под root, если флаг включён и ключ есть.
- `docs/DEPLOY_VPS_RU.md` дополнен командами и описанием режимов.
- Проверено: `bash -n` и `shellcheck` основного скрипта и remote-блоков,
  прогон всех трёх режимов с заглушкой SSH. Реальный VPS не трогался, пуш не
  делался.

## 2026-11-28 23:06:56 +0300 — feat: bootstrap VPS backend user from local env (sprint 10)

Первый шаг Спринта 10: локальная конфигурация доступа к VPS и идемпотентный
скрипт подготовки пользователя бэкенда. Проанализировано, что нужно на сервере
для запуска API: Debian 11, Docker Engine с compose plugin, Caddy/Nginx для
HTTPS, PostgreSQL и MinIO без публикации портов наружу, sudo, cron, tzdata;
Node/pnpm на хосте не нужны, образы поставляются в registry.

- `scripts/vps/.env.local.example` — шаблон с адресом VPS, путём к root-ключу,
  именем пользователя `opengsk-backend`, путями к локальному ключу и
  каталогам. Реальный `.env.local` игнорируется Git.
- `scripts/vps/bootstrap-backend-user.sh` — создаёт локальную пару ed25519,
  если её нет (или восстанавливает `.pub` по приватному ключу); по локальному
  флагу `USE_ROOT_ACCESS` один раз заходит под root, собирает сведения о VPS,
  создаёт пользователя без пароля, добавляет публичный ключ без дублей, готовит
  каталоги `/srv/opengsk/{app,config,backups,logs,data}` с нужными
  владельцами и правами, ставит root-owned wrapper `opengsk-deploy` и sudoers
  только на whitelist команд. sshd на сервере не меняется: root остаётся
  доступным, если вернуть флаг в `true`. Проверка входа идёт под новым
  пользователем без root; повторный запуск ничего не пересоздаёт.
- `docs/DEPLOY_VPS_RU.md` — требования к VPS, порядок запуска bootstrap,
  описание флага root-доступа и список оставшихся задач спринта (Dockerfile,
  prod compose, HTTPS, прод-секреты, бэкапы).
- Проверено локально: `shellcheck`, `bash -n` основного и remote-скриптов,
  прогон с заглушкой ssh для режимов `USE_ROOT_ACCESS=true/false`. Реальный VPS
  не трогался, пуш не делался.

## 2026-11-28 20:20:00 +0300 — feat: polish PWA install and offline experience (sprint 9.5)

Финальная полировка PWA: пользователь видит кнопку установки и предупреждение о потере сети;
манифест дополнен быстрыми действиями. Реальные MAX и Flash Call не подключаются.

- **Установка:** новый `InstallPrompt.tsx` ловит `beforeinstallprompt`, показывает свою кнопку
  и запоминает отказ в `localStorage` (`gsk-pwa-install-dismissed`).
- **Офлайн:** `OfflineBanner.tsx` слушает `online`/`offline` и показывает плашку о возможных
  устаревших данных; в лёгком демо данные остаются в браузере.
- **Манифест и HTML:** добавлены `shortcuts` на «Счётчики» и «Квитанции», `apple-touch-icon`,
  пути иконок переведены на `%BASE_URL%` для корректной работы на GitHub Pages. Иконки 192/512
  по-прежнему генерируются `pnpm --filter @gsk/web icons`; `injectManifest`, push и
  `UpdateBanner` не изменены.
- **Документация:** обновлены `CLAUDE.md`, `README.md`, `README-dev.md` и `.cursorrules`.
- **Проверено:** `pnpm typecheck`, `pnpm test`, `pnpm build`, `build:demo` и `build:demo-full`.

## 2026-11-28 20:10:00 +0300 — feat: import owner registry from Excel (sprint 9.4)

Администратор может загрузить реестр пайщиков и машино-мест из `.xlsx`, проверить предпросмотр
с ошибками по строкам и применить импорт. Реальные MAX и Flash Call не затрагиваются.

- **Общий разбор:** `packages/shared/src/registry.ts` нормализует шапку, телефон, роль, флаги
  и площадь; добавлены `registry.test.ts` (3 теста) и схемы DTO/предпросмотра/результата.
- **Бэкенд:** `RegistryService`/`RegistryController` в `AdminModule`, эндпоинты
  `POST /api/admin/registry/preview` (multipart, только `.xlsx`) и `/import` (только `ADMIN`).
  Импорт идёт в одной транзакции, создаёт/обновляет `User` и `ParkingSpot`, новым пользователям
  задаёт случайный временный пароль и возвращает его один раз в ответе.
- **Лёгкое демо:** те же два эндпоинты в `apps/web/src/api/demo/handler.ts` через `xlsx` и
  `parseRegistryRows`; изменения пишутся в `state.users`/`state.spots` и сбрасываются кнопкой
  «Сбросить демо-данные». Зависимость `xlsx@0.18.5` добавлена в `@gsk/web`.
- **UI:** `RegistryImportPanel.tsx` на странице `/admin` у администратора: выбор файла, таблица
  с ошибками, кнопка импорта и сводка с временными паролями.
- **Документация:** `CLAUDE.md`, `README.md`, `README-dev.md`, `.cursorrules` обновлены.
- **Проверено:** `pnpm typecheck` и тесты shared (85), проверки остальных спринтов не затронуты.

## 2026-11-28 19:55:00 +0300 — docs: number remaining sprint 9 work and add prompts

Остаток Спринта 9 пронумерован: 9.4 — импорт реестра пайщиков и машино-мест из `.xlsx`
с предпросмотром и валидацией, 9.5 — финализация PWA (установка, офлайн-баннер, манифест).
Реальные интеграции MAX и Flash Call в эти спринты не входят и остаются эмуляцией.

- Созданы промпты `prompts/09.4-registry-import.md` и `prompts/09.5-pwa-polish.md` с форматом
  файла, контрактами эндпоинтов, требованиями к UI и критериями проверки.
- Дорожная карта в `CLAUDE.md`, `README.md` и `.cursorrules` дополнена новыми номерами;
  реализация будет идти отдельными коммитами с тегами `sprint-9.4` и `sprint-9.5`.

## 2026-11-28 19:49:00 +0300 — feat: emulate flash call in full-stack demo (sprint 9.2)

Эмуляция звонка-сброса перенесена в полное демо с бэкендом. Реальный российский шлюз не
подключается: использование внешних сервисов пропущено, договор с оператором связи владелец
системы заключает самостоятельно и самостоятельно решает вопросы 152-ФЗ.

- **Бэкенд:** `FlashCallProvider.request/verify` расширены полями `incomingPhone` и `requestId`;
  `MockFlashCallProvider` выдаёт вымышленный номер, код — последние 4 цифры, челлендж одноразовый
  с TTL 5 минут. `AuthService` возвращает `emulated: true`, контроллер и Zod-схема принимают
  `requestId`. Никаких HTTP-запросов к внешним шлюзам.
- **Тест:** в `apps/api/test/login.smoke.test.mjs` добавлена проверка неверного кода, верного
  кода из «входящего» номера и повторного использования кода (должно отклоняться).
- **UI и документация:** `FullDemoBadge` получил плашку «Звонок-сброс: эмуляция», страница входа
  использует ту же карточку из Спринта 9.1; добавлены записи в `CLAUDE.md`, `README.md`,
  `README-dev.md`, `.cursorrules` и промпт `prompts/09.2-flash-call-emulation-full-demo.md`.
- **Проверено:** `pnpm typecheck`, `pnpm test`, `pnpm build`, `build:demo-full` — без внешних
  интеграций; smoke-тест API прошёл, пуш не делался.

## 2026-11-28 19:47:00 +0300 — feat: emulate flash call in lightweight demo (sprint 9.1)

В лёгком демо без бэкенда вход по звонку-сбросу стал эмуляцией входящего вызова: после запроса
появляется карточка с вымышленным номером `+7 (800) XXX-XX-XX`, пользователь вводит последние
4 цифры; неверный код отклоняется, верный одноразовый, срок — 60 секунд. Настоящий звонок не
совершается, номер телефона никуда не передаётся; в UI и в `DemoBadge` есть плашка
«Звонок-сброс: эмуляция» с оговоркой, что договор с оператором владелец системы заключает сам.

- **Контракты:** `FlashCallChallenge` получил `incomingPhone` и `emulated`, `flashCallVerifySchema`
  — необязательный `requestId`, связывающий подтверждение с конкретным вызовом.
- **Мок-слой:** `apps/web/src/api/demo/handler.ts` хранит челлендж в памяти страницы, проверяет
  телефон из демо-набора и удаляет код после успешного входа. `AuthContext.tsx` передаёт
  `requestId` при подтверждении.
- **UI:** `LoginPage.tsx` показывает «эмулируемый входящий вызов» с номером, подсказкой и кнопкой
  «Запросить новый вызов»; старый текст «подойдёт любой 4-значный код» удалён. Плашка добавлена
  также в `DemoBadge`, оговорка — в Политику обработки ПДн.
- **Документация:** уточнены `CLAUDE.md`, `README.md`, `README-dev.md`, `.cursorrules`; создан
  промпт `prompts/09.1-flash-call-emulation-demo.md`.
- **Проверено:** `pnpm typecheck`, `pnpm test`, `pnpm build`, `build:demo`; в браузере неверный
  код показывает ошибку, верный пускает в кабинет, внешних сетевых запросов нет.

## 2026-11-28 19:45:00 +0300 — docs: split sprint 9 into Excel/PWA and flash call sprints

Дорожная карта уточнена: в Спринте 9 остались импорт реестра из Excel и полировка PWA, а
звонок-сброс выделен в два отдельных спринта (9.1 и 9.2). Боевой шлюз Flash Call в план
не входит — реальные шлюзы не подключаются, владелец системы самостоятельно заключается
договор с оператором связи и решает вопросы 152-ФЗ. Изменены `CLAUDE.md` и `README.md`;
реализация эмуляции и промпты добавляются следующими коммитами.

## 2026-11-28 18:59:42 +0300 — feat: emulate MAX and Web Push in full demo (sprint 8.2)

Выполнен промпт `prompts/08.2-max-emulation-full-demo.md`: эмуляция MAX и Web Push перенесена
в полноценное демо с бэкендом. Настоящий бот не регистрируется: токен, webhook, `chat_id` и VAPID
в демо не используются, а `NotificationService` при `DEMO_MODE=true` полностью отключает вызовы
MAX и Web Push (даже если env заполнен), помечая доставку как эмулированную.

- **Бэкенд:** новый `POST /api/demo/notifications/emulate` (только при `DEMO_MODE=true`, под JWT)
  создаёт настоящее уведомление в демо-БД через `NotificationService` и возвращает
  `{ ok, type, delivery: 'EMULATED' }`; уведомление уходит через SSE и открывает мок чата.
  `GET /api/demo/status` уже отдаёт `maxEmulation: true`.
- **Фронтенд:** кнопка «Показать в чате MAX (демо)» работает в обеих сборках — в статической через
  локальный мок-слой, в полной через новый API-эндпоинт; в настройках канал MAX помечен как демо,
  привязка MAX — локальный флаг `localStorage` без запроса к API, Web Push не вызывает
  `pushManager.subscribe`. Реальные коды привязки и VAPID-настройки в демо скрыты.
- **Документация:** обновлены `README.md`, `README-dev.md`, `CLAUDE.md`, `.cursorrules` (спринты
  8/8.1/8.2 завершены, следующий — 9), а также названия кнопки в промптах 08 и 8.2.
- **Проверено:** `pnpm typecheck`, `pnpm test`, `pnpm build`, `build:demo`, `build:demo-full`;
  `POST /api/demo/notifications/emulate` вернул 200 и создал уведомление в БД; в браузере полного
  демо кнопка открыла `MaxChatMock`, счётчик вырос, ошибок консоли и запросов к
  `platform-api2.max.ru`/push-сервисам нет. Пуш не делался.

## 2026-11-28 18:49:03 +0300 — fix(web): make desktop navigation scrollable with edge arrows

Десктопное меню в шапке больше не выходит за правый край страницы. Контейнер вкладок в
`AppLayout` получил `overflow-x-auto`, `whitespace-nowrap` и `shrink-0` на самих ссылках, поэтому
пункты не сжимаются, а прокручиваются. По краям добавлены кнопки со стрелками (`chevronLeft` /
`chevronRight` в `Icon.tsx`): правая появляется только когда есть непросмотренные вкладки, левая —
после прокрутки; нажатие листает меню на 240 px плавно. Состояние обновляется по событию
`scroll`, `resize` и при каждом рендере (состав вкладок зависит от роли и асинхронных данных),
поэтому стрелки одинаково работают у всех ролей, включая администратора с полным набором разделов.
Нижняя мобильная навигация уже была прокручиваемой и не изменилась.

Проверено: `pnpm typecheck`, `pnpm test`, `pnpm build`, `build:demo` и `build:demo-full`; в браузере
полного демо под администратором меню имеет `scrollWidth=1452` при `clientWidth=784`, правая стрелка
прокручивает до конца (`scrollLeft=668`), после чего скрывается и остаётся левая. Ошибок консоли
нет. Пуш не делался.

## 2026-11-28 18:35:00 +0300 — feat: full-stack demo with separate database and reset endpoint (sprint 8.1)

Выполнен промпт `prompts/08.1-full-stack-demo.md`: поднято полноценное демо с настоящим
бэкендом на отдельной вымышленной БД.

- **Инфраструктура:** сервис `postgres_demo` в профиле `demo` Compose (БД `gsk_demo`, порт 5433,
  отдельный volume), корневые скрипты `demo:full:up/down/reset/logs`. `demo:full:up` ждёт готовности
  контейнеров, применяет все миграции и выполняет seed; MinIO переиспользуется, если уже запущен.
  Старая сборка GitHub Pages (`build:demo`) не затронута.
- **Бэкенд:** `DemoModule` с публичным `GET /api/demo/status` (`demoMode`, `dataVersion`,
  `maxEmulation`) и `POST /api/demo/reset` (только при `DEMO_MODE=true`, опциональный заголовок
  `x-demo-token`; сброс перезапускает тот же seed через `prisma db seed`, не импортируя seed.ts).
  Env-плейсхолдеры `DEMO_MODE`, `DEMO_RESET_TOKEN`, `DEMO_DATA_VERSION`.
- **Фронтенд:** `FullDemoBadge` в шапке («Демо с бэкендом (тестовые данные)» и «Сбросить
  демо-данные» с подтверждением и перезагрузкой), `DEMO_FULL_MODE`, скрипты `dev:demo-full` и
  `build:demo-full`; отступ липкой шапки учитывает оба бейджа.
- **Исправления:** в seed цикл заявок использовал `.entries()` без распаковки кортежа — на свежей
  БД создавались записи с `undefined` и невалидной датой (на существующей БД баг маскировался);
  `useNotificationStream` открывал SSE по `/api/notifications/stream` вместо
  `/api/portal/notifications/stream` — в офлайн-демо это не проявлялось, в full-demo давало 404.
- **Проверено:** `pnpm typecheck`, `pnpm test` (82 + 8), `pnpm build`, `build:demo`, `build:demo-full`;
  `pnpm demo:full:up` на чистой демо-БД (18 миграций + seed), `GET /api/demo/status`,
  `POST /api/demo/reset` (200), вход через REST и SSE 200; в браузере full-demo сборки — бейдж,
  вход по демо-аккаунту PostgreSQL и отсутствие ошибок консоли. Пуш не делался.

## 2026-11-28 18:01:33 +0300 — fix(web): clarify demo MAX button label

Кнопка в демо-разделе уведомлений переименована из «Смоделировать напоминание» в «Показать в чате
MAX (демо)», чтобы было явно видно, что демонстрируется мок чата MAX и сообщение никуда не
отправляется. Логика кнопки и поведение `MaxChatMock` не изменились. Проверено:
`pnpm --filter @gsk/web typecheck` и `build:demo`. Пуш не делался.

## 2026-11-28 17:55:24 +0300 — feat: notification system with bell, preferences and cron reminders (sprint 8)

Выполнен промпт `prompts/08-notifications-max-push-cron.md`. Реализована сквозная система
уведомлений на всех слоях.

- **Общий слой:** `packages/shared/src/schemas/notifications.ts` — `NotificationType` (семь типов),
  `NotificationChannel` (`IN_APP`/`MAX`/`WEB_PUSH`), соответствие события флагу, `canNotify` с
  единой семантикой «отсутствующая запись или поле = включено», Zod-схемы и view-типы; 24 новых
  unit-теста (всего 82 в пакете).
- **БД:** миграция `20261128180000_sprint8_notifications` — enum `NotificationType`, перевод
  `Notification.type`, индекс `(userId, createdAt, isRead)`, флаг `notifyProxy`, модель
  `ReminderLog` с уникальным ключом. Миграция применена на локальную PostgreSQL, Prisma Client
  пересоздан, seed воспроизводим и создаёт настройки для всех пользователей.
- **API:** новый `NotificationService` пишет одну строку в БД и доставляет не более одного
  сообщения в каждый канал, гася ошибки MAX и Web Push; все прежние прямые вызовы
  `prisma.notification.create` заменены в биллинге, доверенностях, портале, security,
  security-admin, moderation и violation-status. Добавлены `read-all`, `GET/PATCH preferences`,
  SSE `GET .../stream`, ручки привязки MAX по одноразовому коду и подписки Web Push, публичный
  webhook с проверкой `X-Max-Bot-Api-Secret`. JWT через `?token=` разрешён только на потоке
  уведомлений (EventSource не умеет выставлять заголовок). При создании пользователя сразу
  создаётся `NotificationPreference`.
- **Cron:** `@nestjs/schedule`, таймзона `CRON_TIMEZONE`, три задания (счётчики, неоплаченные
  квитанции, голосования с недостигнутым кворумом) с дедупликацией через `ReminderLog` и тихими
  часами 22:00–08:00; ленивый переход в `BLOCKED` из Спринта 7 не изменён.
- **Фронтенд:** колокольчик с бейджем в `AppLayout`, вкладки «Уведомления»/«Настройки» в
  `ProfilePage`, `useNotificationStream` с откатом на опрос раз в 30 с, `MaxChatMock.tsx`
  (обезличенный HTML/CSS-мок чата без реального бота), VAPID-подписка через `pushManager`.
  PWA переведено на `injectManifest` с `apps/web/src/sw.ts` (precache и обработчики
  `push`/`notificationclick`); баннер обновления `UpdateBanner` сохранён. Демо-слой обновлён до
  версии 3.
- **Проверено:** `pnpm typecheck`, `pnpm test` (82 теста shared + 8 smoke API), `pnpm build`,
  `pnpm --filter @gsk/web build:demo`; HTTP-сценарии на локальном API (логин, настройки, read-all,
  SSE, отказ webhook без секрета, создание пользователя с настройками); в браузере демо-сборки —
  колокольчик, вкладки, мок чата MAX и счётчик без ошибок консоли. Пуш не делался.

## 2026-11-28 17:25:18 +0300 — docs: renumber MAX sprint and drop real bot from demo

Отказались от реального чат-бота MAX в демо: репозиторий открытый, а регистрация бота требует
верифицированного ИП/юрлица и влечёт обязанности оператора персональных данных. Промпт
`prompts/08.1-max-bot-full-demo.md` переименован в `prompts/08.2-max-emulation-full-demo.md` и
переписан: вместо реального токена, webhook, привязки `maxChatId` и уведомления в РКН описана
эмуляция в полном демо с бэкендом — `NotificationService` пишет уведомления в БД, а канал MAX
подменяется пометкой «эмулировано» и HTML/CSS-моком чата `MaxChatMock.tsx` с динамическим текстом.
Ранее запланированный спринт полноценного демо с бэкендом создан как `prompts/08.1-full-stack-demo.md`:
одна команда подъёма NestJS + PostgreSQL + MinIO + Vite, отдельная демо-БД, воспроизводимый seed,
все роли, сброс через API, демо-режим без внешних интеграций и кнопка «Сбросить демо-данные».
Дорожная карта в `CLAUDE.md` и `README-dev.md` дополнена спринтами 8.1 и 8.2, в промпте 08 ссылка
на следующий спринт исправлена с 9 на 8.1. Код не менялся — только промпты и документация.

## 2026-11-28 17:12:13 +0300 — docs: add sprint 8.1 prompt for real MAX bot demo

Добавлен отдельный промпт `prompts/08.1-max-bot-full-demo.md` для полноценного демо с бэкендом и
реальным чат-ботом MAX. В отличие от статического демо Спринта 8, здесь бот и привязка `maxChatId`
настоящие, а данные ГСК остаются вымышленными. В промпте зафиксированы юридические границы:
пользователи бота — реальные люди, поэтому их `chat_id`/`user_id` и история сообщений являются
персональными данными; до начала обработки нужно уведомление в РКН (ч. 1 ст. 22 152-ФЗ, форма по
приказу № 180), опубликованные `/privacy` и `/consent`, отдельное согласие в боте с фиксацией
даты и версии политики, процедура инцидентов 24/72 часа и локализация данных в РФ. Описаны ручные
шаги регистрации бота на business.max.ru, модуль `MaxModule` с webhook и проверкой
`X-Max-Bot-Api-Secret`, дедупликация событий, команды `/start` и привязка по одноразовому коду,
изоляция демо-БД, минимизация данных (без текста сообщений, ФИО и телефонов), переход от мока к
реальному статусу и сценарии проверки. Отдельно отмечены риски регистрации на ИП (публичный
реестр, никнейм `idИНН_bot`) и порядок перевода бота на ГСК. Код не менялся — только промпт и
эта запись.

## 2026-11-28 17:01:54 +0300 — docs: add MAX emulation to sprint 8 demo section

Дополнен раздел про демо в `prompts/08-notifications-max-push-cron.md`: поскольку репозиторий
открытый, а чат-бота MAX нельзя создать без верифицированного профиля юрлица/ИП, статическая
демо-сборка на GitHub Pages должна эмулировать отправку. Вместо реального SDK, токена и webhook
описан HTML/CSS-мок чата (`MaxChatMock.tsx`) с динамическим текстом уведомления: при действиях
пользователя и включённом `channelMax` показывается модальное окно/тост с пометкой «Демо —
сообщение не отправлялось», без ФИО, телефонов, госномеров и сумм. Зафиксированы переключатель
«MAX (демо)», кнопка фиктивной привязки, автоскрытие и защита от стека окон; `DEMO_STATE_VERSION`
поднимается до 3, чтобы сброс очищал настройки и историю мок-сообщений. Соответствующий сценарий
добавлен в проверку. Код не менялся — только промпт и эта запись.

## 2026-11-28 13:29:33 +0300 — docs: clarify MAX bot integration in sprint 8 prompt

Уточнён раздел про MAX в `prompts/08-notifications-max-push-cron.md` после сверки с актуальной
документацией MAX Bot API: метод SDK называется `sendMessageToChat`, а не `sendMessage`; получение
событий в проде — только Webhook (`POST /subscriptions` с `update_types`, `secret` и проверкой
заголовка `X-Max-Bot-Api-Secret`), Long Polling оставлен только для локальной разработки; добавлены
дедупликация событий и очистка `maxChatId` по `bot_removed`/`bot_stopped`. Отдельно зафиксировано,
почему `User.maxChatId` хранится как `String? @unique`: `chat_id` в MAX — int64, который не влезает
в Prisma `Int` (32 бита) и может потерять точность при парсинге в JS `Number` (до 2⁵³); `BigInt`
потребовал бы ручной сериализации в каждом DTO. На границе webhook/bind добавлена проверка строки
регуляркой `^\d{1,19}$`, перед отправкой — `Number.isSafeInteger`, а для значений больше 2⁵³ —
сырой `POST /messages` с числовым литералом из строки. Соответствующий сценарий добавлен в раздел
проверки. Код не менялся — только промпт и эта запись.

## 2026-11-28 02:01:43 +0300 — docs: add sprint 8 prompt for notification system

Добавлен промпт `prompts/08-notifications-max-push-cron.md` для восьмого спринта — системы
уведомлений. Описано текущее состояние задела (поля `NotificationPreference`, `maxChatId` и
`webPushSubs` есть в БД, но флаги `channelMax`, `channelWebPush`, `remindMeters`, `remindInvoices`
и `remindPolls` не используются, проверки разбросаны по сервисам, напоминаний и «колокольчика» нет)
и поставлены задачи: единый `NotificationService` с enum-типами и Zod-схемами в `packages/shared`,
замена прямых `notification.create` во всех сервисах, автосоздание настроек новым пользователям,
ручки Preferences/read-all/SSE, «колокольчик» со счётчиком и экран настроек в ЛК, интеграция с
отечественным мессенджером MAX через `@maxhub/max-bot-api` с привязкой `maxChatId`, Web Push с VAPID
и обработчиками в service worker, Cron-напоминания о счётчиках, квитанциях и завершающихся
голосованиях с защитой от дублей через `ReminderLog`. Отдельно прописаны обновление демо-слоя с
подъёмом `DEMO_STATE_VERSION` до 3, документация и сценарии проверки. Ограничения 152-ФЗ
(без ФИО и телефонов в payload, только отечественные сервисы) и неизменность ленивого `BLOCKED`
из Спринта 7 сохранены. Код не менялся — только промпт и эта запись.

## 2026-11-27 14:32:23 +0300 — feat: prompt users to update cached app version

Чтобы пользователь после нового деплоя не видел старое меню и «не нажимающиеся» кнопки
(браузер продолжает отдавать закэшированную сборку), добавлен видимый баннер обновления.

- `apps/web/vite.config.ts`: `registerType: 'prompt'` вместо автообновления страницы и
  `injectRegister: false`; регистрацию вызывает `registerSW({ immediate: true })` в `main.tsx`.
  Для virtual-модуля добавлен `workbox-window@7.4.1` и тип `vite-plugin-pwa/client` в `tsconfig.json`.
- Новый компонент `UpdateBanner` (`apps/web/src/components/UpdateBanner.tsx`) показывается,
  когда service worker нашёл свежую сборку: текст «Доступна новая версия сайта», пояснение,
  что данные сохранятся, кнопки «Обновить» (`updateServiceWorker(true)`) и «Позже». Баннер
  смонтирован в `App.tsx` рядом с демо-бейджем, виден на всех экранах, включая вход.
- Обновлены `README-dev.md` (раздел GitHub Pages и следующий спринт — 8), `CLAUDE.md` и
  `.cursorrules`: описано поведение при обновлении и уточнено, что PWA регистрируется даже без
  установки сайта на домашний экран.
- **Проверено:** `pnpm typecheck`, `pnpm build`, `pnpm --filter @gsk/web build:demo`; в браузере
  на локальном превью баннер появляется после обнаружения новой сборки, кнопка «Позже» скрывает его,
  обычная загрузка не показывает баннер и не даёт ошибок консоли. Пуш не делался.

## 2026-11-27 14:10:46 +0300 — docs: require explicit confirmation before git push

В правила работы добавлен запрет на пуш без явного подтверждения пользователя: агент никогда
не отправляет изменения в удалённый репозиторий сам (включая `git push --force`, публикацию
веток и тегов), а если публикация требуется — спрашивает разрешение и ждёт ответа. Локальные
коммиты по-прежнему разрешены без подтверждения; молчание и прошлые пуши не считаются
согласием. Правило зафиксировано в `agents.md` и продублировано в `CLAUDE.md` и `.cursorrules`,
чтобы все агенты видели его независимо от используемого конфига. Код не менялся.

## 2026-11-27 14:08:30 +0300 — feat: security workplace, maintenance logs and violations (sprint 7)

Выполнен промпт `prompts/07-security-maintenance-violations.md`. Реализовано рабочее место роли
`SECURITY` и полная цепочка работы с нарушениями — в API, mobile-first UI, демо-слое, БД
и документации.

- **Общий слой (`packages/shared`):** новый модуль `schemas/security.ts` с категориями обходов
  (`GATES`/`DRAINAGE`/`FIRE`/`VENTILATION`/`LIGHTING`/`TEMPERATURE`/`OTHER`), расписанием,
  результатами чек-листа, категориями нарушений и статусами (`PENDING_APPROVAL`, `WARNING_ACTIVE`,
  `RESOLVED`, `BLOCKED`, `REJECTED`); 10 unit-тестов. Добавлены `SECURITY_ROLES`,
  `MAINTENANCE_EDITOR_ROLES`, `VIOLATION_APPROVER_ROLES`, view-типы `MaintenanceTaskView`,
  `MaintenanceLogView`, `ViolationView`, `PortalViolationView`, а также категория заявок
  `MAINTENANCE` («Обход охраны»).
- **БД:** миграция `20261127140000_sprint7_security_maintenance_violations` — расширение
  `MaintenanceTask`/`MaintenanceLog`, новые `MaintenanceCheckItem` и `Violation`, флаг
  `NotificationPreference.notifyViolations`; применена на локальной PostgreSQL. Seed создаёт
  3 чек-листа, 2 лога (один с `ISSUE_FOUND` и заявкой), 3 вымышленных нарушения в ключевых
  статусах и уведомление владельцу; повторный seed воспроизводим.
- **API:** новый `SecurityModule` с `/api/security/{spots,maintenance/*,violations*}` только для
  охраны; админские `/api/admin/maintenance/tasks` (ADMIN/CHAIRMAN) и `/api/admin/violations`
  с действиями `approve`/`reject`/`confirm` (ADMIN/CHAIRMAN/BOARD_MEMBER); портальные
  `/api/portal/violations`, загрузка фото и `POST .../resolve` для владельцев (включая
  бухгалтера-собственника через `AccountantScopeGuard`). Фото до 3 штук в локальный MinIO,
  нарушения привязываются к месту или каноническому госномеру. При `ISSUE_FOUND` создаётся
  ровно одна заявка `MAINTENANCE`. Переход в `BLOCKED` по истёкшему сроку делается лениво при
  чтении, без Cron; BLOCKED — пометка о приостановке проезда, не штраф (реальный СКУД не тронут).
  Уведомления `VIOLATION`: правлению о новом нарушении, владельцу об утверждении и устранении,
  охраннику об отклонении — с учётом `notifyViolations`/`channelInApp`. Портальный DTO обезличен
  (152-ФЗ): только нарушения текущего пользователя, без данных охраны и правления.
- **Frontend:** страницы `/security` (вкладки Обход/Нарушения/Заявки/Авто, чек-лист с кнопками
  «Норма»/«Проблема», фото с `capture="environment"`), `/violations` (баннер, фото, срок,
  фотоотчёт), `/admin/maintenance` (создание чек-листов) и `/admin/violations` (фильтры,
  просмотр фото, утверждение со сроком, отклонение, подтверждение устранения). Обновлены
  маршруты и нижняя навигация по ролям, `AdminSectionNav`, обзор `/admin`, иконки и бейджи
  статусов; добавлен баннер предупреждения на главной.
- **Демо:** мок-слой `apps/web/src/api/demo` реализует все новые эндпоинты, версия состояния
  увеличена до 2, данные и фото вымышлены; «Сбросить демо-данные» очищает и их.
- **Документация:** обновлены `README.md`, `README-dev.md`, `CLAUDE.md` и `.cursorrules`.
- **Проверено:** `pnpm typecheck`, `pnpm test` (58 unit + 4 smoke), `pnpm build`,
  `pnpm --filter @gsk/web build:demo`, миграция и seed; HTTP-сценарии — обход создаёт одну
  заявку, нарушение проходит цепочку до `RESOLVED`, права охраны/правления/бухгалтера
  разделены, срок даёт `BLOCKED`, уведомление правлению создаётся; в браузере — демо-экран
  охраны, фиксация нарушения, баннер пайщика и админ-страницы без ошибок консоли.

## 2026-11-27 13:29:57 +0300 — docs: add sprint 7 prompt for security workplace

Добавлен файл `prompts/07-security-maintenance-violations.md` со спецификацией Спринта 7:
рабочее место роли `SECURITY` (журнал обходов и ППР на базе `MaintenanceTask`/`MaintenanceLog`,
фиксация нарушений `Violation` с фото и цепочка «предложение → утверждение правлением →
устранение → BLOCKED»), обновление офлайн-демо из Спринта 6, миграции, seed, документация
и проверки. Отдельно зафиксированы границы: без реального СКУД, MAX и Cron (Спринт 8),
блокировка не является денежным взысканием, данные владельца не раскрываются другим пайщикам.
Код в этом коммите не меняется — промпт зафиксирован в истории до начала реализации.

## 2026-11-27 12:57:40 +0300 — docs: reshuffle demo screenshots by role

Скриншоты в `README.md` и `README-dev.md` переставлены по смыслу: квитанцию с ГОСТ-QR теперь
показывает личный кабинет пайщика (`docs/screenshots/demo-member-invoices.jpg`), а для бухгалтера
добавлен четвёртый скриншот раздела «Начисления и платежи» (`demo-accountant-finance.jpg`) со
сводными суммами «Начислено / Оплачено / К оплате» по всем квитанциям. Старый файл
`demo-accountant-invoices.jpg` удалён, таблицы в обоих README сведены к сетке 2×2.
Демо-данные и код не менялись — только документация и изображения.

## 2026-11-27 12:51:40 +0300 — docs: rewrite README for users and split dev docs

`README.md` переписан как пользовательский/продающий документ: ссылка на демо, три скриншота,
ценность продукта, возможности по ролям, краткий список сделанных спринтов (только фичи) и
планы будущих спринтов. Технические детали (стек, API, БД, сборка, деплой, проверки, демо-режим)
перенесены в новый `README-dev.md`, на который есть ссылка из основного README.

Скриншоты обновлены: `demo-chairman-polls.jpg` — председатель на вкладке голосований,
`demo-member.jpg` — главная пайщика, `demo-accountant-invoices.jpg` — бухгалтер на вкладке
квитанций. Старый `demo-chairman.jpg` удалён. Чтобы квитанции у бухгалтера не были пустыми,
в демо-данных бухгалтер получил вымышленное место `C-304` (`isOwnerNonMember` + `isStaff`):
счётчик и квитанция за текущий период создаются автоматически, назначение платежа — «Плата за
содержание общего имущества» (338-ФЗ).

Проверено: `typecheck`, демо-сборка с `VITE_BASE_PATH=/open-parking-gsk/`, скриншоты сделаны
в браузере на актуальной сборке (с отключённым service worker, чтобы не сохранить старые данные).

## 2026-11-27 12:31:40 +0300 — ci: upgrade GitHub Actions to Node 24 versions

Оказалось, что предупреждение GitHub о Node.js 20 относится не к `node-version`, а к версиям
самих actions: `checkout@v4`, `configure-pages@v5`, `setup-node@v4`, `deploy-pages@v4` и
`pnpm/action-setup@v4` по-прежнему запускаются на Node 20 (раннер принудительно использует 24).
В workflow обновлены мажорные версии: `actions/checkout@v6`, `pnpm/action-setup@v6`,
`actions/setup-node@v6`, `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5`,
`actions/deploy-pages@v5` — все они используют Node 24. Логика сборки и `VITE_BASE_PATH`
не изменилась; после пуша нужно убедиться, что annotations о deprecated Node больше нет.

## 2026-11-27 12:28:50 +0300 — ci: use Node.js 24 for demo deploy

В `.github/workflows/deploy-demo.yml` `actions/setup-node` обновлён с Node.js 20 на 24 — по
рекомендации GitHub после предупреждения об устаревшем Node 20 на раннерах GitHub Actions. Остальные шаги
(pnpm 10.17, сборка `@gsk/shared` и демо-фронтенда, публикация `apps/web/dist`) не изменились.
После пуша workflow должен пройти без annotations о устаревшей версии Node.

## 2026-11-27 12:15:00 +0300 — docs: publish demo on GitHub Pages

Проект выложен на GitHub: `https://github.com/rgomulin/open-parking-gsk` (публичный репозиторий,
создан через `gh repo create ... --source=. --remote=origin --push`). Через GitHub Pages API
включён источник деплоя `workflow`; workflow `.github/workflows/deploy-demo.yml` при пуше в
`main` собирает `@gsk/shared` и демо-сборку фронтенда с `VITE_BASE_PATH=/open-parking-gsk/`,
загружает `apps/web/dist` и публикует его. Первый запуск (`gh run watch`) завершился успешно,
сайт доступен по адресу `https://rgomulin.github.io/open-parking-gsk/` (HTTP 200).

В начало `README.md` добавлен блок «Живая демо-версия»: два скриншота вымышленного демо, пригодных для отображения на GitHub
(`docs/screenshots/demo-chairman.jpg` и
`demo-member.jpg` — главная страница под председателем и пайщиком), сразу под ними — ссылка на
Pages, пароль быстрого входа и ссылка на репозиторий. Скриншоты сделаны в браузере из локальной
демо-сборки; реальных персональных данных на них нет.

## 2026-11-27 11:56:50 +0300 — fix(web): proxy link copy and open in new tab

На странице «Доверенности» исправлено копирование гостевой ссылки: адрес строился как
`window.location.origin + proxy.link` и терял префикс GitHub Pages `/open-parking-gsk/`, поэтому
скопированная ссылка была нерабочей. Введён helper `proxyUrl`, который учитывает
`import.meta.env.BASE_URL`, и запасной способ копирования через `textarea` + `execCommand`
для случаев, когда Clipboard API недоступен (незащищённый контекст, сторонний браузер).
Рядом с «Скопировать ссылку» добавлена кнопка-ссылка «Открыть в новой вкладке» с `target="_blank"`.

Проверено: `typecheck`, демо-сборка с `VITE_BASE_PATH=/open-parking-gsk/`; в браузере ссылка
имеет вид `/open-parking-gsk/proxy-vote/...`, реальный клик по «Скопировать ссылку» показывает
уведомление об успехе, новая вкладка открывается по тому же адресу, ошибок консоли нет.
Preview-сервер демо оставлен запущенным на `http://localhost:5181/open-parking-gsk/`.

## 2026-11-27 11:35:40 +0300 — feat(web): add login link to proxy vote page

На публичной странице голосования по доверенности `/proxy-vote/:token` в шапке добавлена
кнопка «← На страницу входа» (`Link to="/login"`). Гостевой режим остался без меню личного
кабинета, но представитель может вернуться на страницу входа в один клик; ссылка учитывает
`basename` роутера и работает с префиксом GitHub Pages.
Проверено: `typecheck`, демо-сборка с `VITE_BASE_PATH=/open-parking-gsk/`, переход по кнопке
в браузере приводит на `/open-parking-gsk/login`, ошибок консоли нет.

## 2026-11-27 11:15:30 +0300 — feat(web): polish demo badges and footer links

Улучшена визуальная маркировка демо-сборки по просьбе пользователя:

- `LegalLinks` в демо-режиме показывает ссылку на GitHub проекта
  `https://github.com/rgomulin/open-parking-gsk`; компонент используется в футере кабинета,
  страницы входа, публичных документов и модалки согласия. На гостевой странице
  `/proxy-vote/:token` добавлен отдельный футер с теми же ссылками.
- На странице входа в демо появилось явное уведомление, что все ФИО, телефоны, адреса, номера
  авто и банковские реквизиты вымышлены, реальных персональных данных нет и демо работает
  полностью в браузере без бэкенда.
- Бейдж `DemoBadge` получил компактный индикатор в правом верхнем углу: «Лёгкий демо-интерфейс ·
  без бэкенда». Он виден на всех экранах, включая гостевую ссылку-доверенность.
- Проверено: `pnpm --filter @gsk/web typecheck`, демо-сборка с `VITE_BASE_PATH=/open-parking-gsk/`
  и `404.html`; в браузере на странице входа, кабинете и гостевом голосовании присутствуют
  индикатор, пометка о вымышленных данных и GitHub-ссылка, ошибок консоли нет.

## 2026-11-27 11:08:30 +0300 — chore: rename workspace to open-parking-gsk

Рабочий каталог проекта переименован в `open-parking-gsk`
(`/Users/rgomulin/work/projects/open-parking-gsk`). Прежнее имя содержало слово «starter» —
стартовый шаблон, теперь проект называется по своему назначению. Проверено, что старое имя не встречается ни в
исходных файлах репозитория, ни в сообщениях коммитов, поэтому переписывать историю git
не потребовалось: достаточно было переименовать каталог и зафиксировать это в журнале.
Имя будущего репозитория на GitHub и `VITE_BASE_PATH` для демо должны использовать `open-parking-gsk`.

## 2026-11-27 10:58:33 +0300 — feat(web): offline demo build for GitHub Pages

Выполнен промпт `prompts/06-github-pages-demo.md` (Спринт 6): фронтенд можно открыть и
продемонстрировать без API, PostgreSQL и MinIO.

- **Мок-слой.** `apps/web/src/api/demo` (flag/data/types/store/views/handler/exportBlob) при
  `VITE_DEMO_MODE=true` перехватывает все запросы `api`/`apiBlob`: авторизация (включая
  Flash Call и согласие 152-ФЗ), портал (счётчики, квитанции, фонды, голосования, доверенности,
  документы, заявки, объявления, авто, «Мешает выехать», уведомления), админ-панель (/users,
  настройки, биллинг, ведомость, собрания, журнал обращений) и публичный гостевой маршрут
  `/proxy-vote/:token`. Ответы собраны в `Response`, поэтому обработка ошибок в `client.ts`
  не изменилась; состояние хранится в `localStorage` с версионированием. Мок-данные подгружаются
  динамическим импортом, поэтому обычная production-сборка их не содержит.
- **Демо-данные.** 10 полностью вымышленных учёток (все роли, быстрый вход в 1 клик, пароль
  `Demo12345!`), 8 мест, счётчики с показаниями и историей, квитанции с ГОСТ-QR
  (`buildPaymentQR` из `packages/shared`) и демонстрационными реквизитами, целевые сборы,
  собрания по 338-ФЗ с частичным кворумом (`calculateQuorum`), доверенность с гостевой ссылкой
  `/proxy-vote/demo-proxy-token-2026`, заявки, объявления, документы, журнал обращений и авто
  `А111АА178`/`В222ВВ198`. Телефоны из несуществующего кода `+7 000`, почта на `.invalid`,
  ФИО и реквизиты вымышленные; фото и сканы — встроенные data-URL вместо MinIO. Выгрузки
  `.xlsx`/`.pdf` собираются локально (JSZip и минимальный PDF).
- **UI.** Бейдж «Демо-режим (тестовые данные)» со ссылкой на гостевую доверенность и кнопкой
  «Сбросить демо-данные» (очистка `localStorage` + перезагрузка), список быстрого входа под
  всеми ролями на странице входа, смещение липкой шапки под бейдж. В демо сохранена
  ролевая модель: охранник видит только заявки по въезду, бухгалтер — финансы,
  ответ «Мешает выехать» обезличен.
- **Сборка и деплой.** `VITE_BASE_PATH` задаёт `base` Vite, `start_url`/`scope` PWA и
  `basename` роутера; скрипт `pnpm --filter @gsk/web build:demo` после сборки копирует
  `dist/index.html` в `dist/404.html` для SPA-роутинга. Workflow `.github/workflows/deploy-demo.yml`
  собирает shared и демо-фронтенд с `VITE_BASE_PATH="/${{ github.event.repository.name }}/"`
  и публикует `apps/web/dist` на Pages при пуше в `main`/`workflow_dispatch`.
- **Документация.** README дополнен инструкцией по локальному демо и включению Pages
  (Settings → Pages → Source: GitHub Actions); `CLAUDE.md` и `.cursorrules` синхронизированы.
- **Проверено:** `pnpm typecheck`, `pnpm test` (48 unit + 4 smoke), `pnpm build` и
  `pnpm --filter @gsk/web build:demo`; в браузере — быстрый вход под всеми ролями, кабинеты,
  оплата квитанции, голосование и кворум, гостевое голосование по доверенности, «Мешает выехать»,
  админ-разделы, сброс данных; отдельно проверены обычная сборка и сборка с `VITE_BASE_PATH`
  (деплинк `/proxy-vote/:token` открывается, 404.html совпадает с index.html).

## 2026-11-27 10:34:37 +0300 — docs: add sprint 6 prompt for GitHub Pages demo

Добавлен файл `prompts/06-github-pages-demo.md` со спецификацией Спринта 6: автономная
демо-сборка фронтенда для GitHub Pages с мок-данными в localStorage, быстрым входом под всеми
ролями, бейджем «Демо-режим (тестовые данные)», настройкой `VITE_BASE_PATH`, генерацией `404.html`
для SPA-роутинга, скриптом `build:demo` и workflow `.github/workflows/deploy-demo.yml`.
Код в этом коммите не меняется — промпт зафиксирован в истории до начала реализации.

## 2026-11-27 10:22:00 +0300 — docs: require English commit messages

По просьбе пользователя зафиксировано правило: все сообщения коммитов пишутся только на
английском языке (subject и body), независимо от языка кода и документации. Правило добавлено в
`agents.md`; заголовок записи в `docs/history.md` теперь повторяет английский subject коммита,
а подробное описание остаётся на русском.

Дополнительно переписаны заголовки 12 старых коммитов с русского на английский (фильтр по
сообщениям, без изменения содержимого файлов и дат): Спринт 4, 4.1, 5 и последующие правки UI
и документации. История проверена: кириллицы в сообщениях коммитов нет, дерево файлов не
изменилось, резервный ref `refs/original` удалён перед пушем.

## 2026-11-27 08:58:00 +0300 — docs: финальные правки в промпт и документацию Спринта 5

В `prompts/05-tickets-ads-vehicles.md` добавлен раздел 4 «Навигация панели управления»:
общая кнопка «← Назад» в шапке каждого подраздела (`AdminBackButton`), переход к обращениям по
авто прямо из обзора `/admin` и отсутствие ленты других разделов внутри обращений. Уточнён
пункт о журнале: видимость из обзора и обязательные данные «кто, кому и что отправил».

Аналогичные сведения внесены в `README.md` (раздел UI), `CLAUDE.md` (состав версии) и
`.cursorrules`, чтобы документация соответствовала финальному поведению панели управления.
Код в этом коммите не менялся.

## 2026-11-27 08:49:40 +0300 — feat(web): кнопка «Назад» во всех разделах панели управления

Добавлен общий компонент `AdminBackButton` (ссылка «← Назад» на `/admin`) и размещён в
`PageHeader` всех подразделов панели управления: голосования, доверенности, документы ГСК,
заявки, объявления, обращения по авто, показания счётчиков, начисления и финансы. Там, где уже
было действие в шапке («Новое собрание», «Сводка»), кнопка добавлена рядом без потери
существующей функциональности. Унифицирована также кнопка на странице обращений по авто. Проверено
`pnpm --filter @gsk/web typecheck` и `build`.

## 2026-11-27 08:42:30 +0300 — fix(web): убрать навигацию по разделам из обращений по авто

На странице `/admin/vehicle-alerts` убрана общая лента `AdminSectionNav` (доверенности, счётчики,
голосования и т.д.) — все эти разделы уже доступны в навигации панели управления. Вместо неё в
`PageHeader` добавлена одна кнопка «← Назад», возвращающая на `/admin`. Фильтр по причине и
отображение истории обращений не изменились. Проверено `typecheck` и `build` веб-приложения.

## 2026-11-27 08:36:45 +0300 — fix: видимость и полная история обращений по авто

По отзыву пользователя исправлены два момента в разделе «Мешает выехать»:

- **Видимость раздела.** В обзоре панели управления (`AdminPage`) добавлены ссылка «Обращения по
  авто» в верхней навигации и карточка с пояснением «Кто, кому и что отправил по красной кнопке».
  Раздел открыт для `ADMIN`/`CHAIRMAN`/`BOARD_MEMBER` (`VEHICLE_ALERT_VIEWER_ROLES`); в общей
  навигации `AdminSectionNav` ссылка уже была, но с обзора `/admin` она не была видна.
- **История для администрации.** В `VehicleBlockAlert` добавлено поле `notificationBody` с точным
  текстом уведомления (сохраняется даже если у владельца отключены уведомления), миграция
  `20261127083000_vehicle_alert_history`. `GET /api/admin/vehicle-alerts` теперь возвращает
  `fromUser` (ФИО и телефон аккаунта), добровольные имя/телефон отправителя, `toUser` (ФИО и
  телефон владельца) и `notificationBody`. Страница `/admin/vehicle-alerts` показывает, кто и
  кому отправил, и цитату отправленного сообщения — администрация может восстановить и
  предъявить историю при конфликте. Запрет 152-ФЗ по-прежнему относится только к ответу
  инициатору поиска; привилегированный журнал доступен не бухгалтеру и не охране.
- **Документация:** уточнены `README.md`, `CLAUDE.md`, `.cursorrules` и промпт Спринта 5 — в том
  числе требование отображать отправителя, владельца и текст уведомления в журнале.
- **Проверено:** `pnpm typecheck`, `pnpm test`, `pnpm build`, миграция и seed; HTTP-сценарий —
  текст в журнале побайтово совпадает с уведомлением владельца, журнал содержит ФИО/телефон
  обеих сторон, бухгалтер получает 403.

В `prompts/05-tickets-ads-vehicles.md` внесены уточнения, которые пользователь добавил по итогам
реализации экстренной связи по госномеру:

- кнопка «Мешает выехать / Сработала сигнализация / Сообщение водителю» и новая подпись под ней
  (данные владельца не раскрываются, контакты для обратной связи — по желанию отправителя);
- причина `FREE_TEXT` со свободным текстом до 500 знаков, счётчик в UI и ограничение в Zod;
- добровольные имя и телефон отправителя для обратной связи, попадающие в уведомление владельцу
  и в журнал, но не в обезличенный ответ инициатору поиска;
- журнал обращений `/api/admin/vehicle-alerts` и страница `/admin/vehicle-alerts` для
  администратора, председателя и правления (все обращения, свободные и предустановленные), с
  явным указанием, что это не соцсеть и не тайна переписки; бухгалтер и охрана не допускаются;
- уточнено, что запрет 152-ФЗ касается данных владельца, а не добровольных контактов отправителя.

## 2026-11-27 08:20:40 +0300 — fix(web): уточнён текст кнопки и справки «Мешает выехать»

Небольшая правка копирайтинга в `DashboardPage.tsx` и `VehiclesPage.tsx` для единообразия
главной страницы и раздела «Авто»:

- Кнопка теперь «Мешает выехать / Сработала сигнализация / Сообщение водителю» на главной и в
  карточке экстренной связи.
- Подпись под кнопкой: «Сообщим владельцу по его госномеру, не раскрывая его данные. Ваши данные
  для обратной связи можете указать по желанию». Прежняя формулировка «не раскрывая ваши и его
  данные» вводила в заблуждение: отправитель по желанию оставляет имя и телефон для ответа.
- Проверено `pnpm --filter @gsk/web typecheck` и `pnpm --filter @gsk/web build`.

## 2026-11-27 07:58:30 +0300 — feat: свободные обращения и обратная связь в «Мешает выехать»

Расширен модуль «Мешает выехать» по просьбе пользователя: добавлены произвольный текст обращения,
добровольные контакты отправителя и журнал обращений для руководства паркинга.

- **Общий слой:** причина `FREE_TEXT`, константа `VEHICLE_MESSAGE_MAX_LENGTH = 500`, DTO
  `notifyBlockSchema` принимает текст (обязателен только для `FREE_TEXT`, до 500 знаков), флаг
  `replyRequested` и по желанию имя/телефон отправителя (телефон проверяется общим `phoneSchema`);
  при запросе обратной связи имя и телефон обязательны. Группа прав `VEHICLE_ALERT_VIEWER_ROLES`
  (админ, председатель, правление) и тип `VehicleAlertView` без данных владельца авто. 5 новых
  unit-тестов схемы.
- **БД:** миграция `20261127075500_vehicle_alert_free_text` — в `VehicleBlockAlert` добавлены
  `message`, `replyRequested`, `senderName`, `senderPhone` и индекс по `createdAt`; применена на
  локальной БД. Seed по-прежнему сбрасывает обращения и записи антиспама.
- **API:** `POST /portal/vehicles/notify-block` сохраняет текст и (только при согласии отправителя)
  его контакты; в `Notification` владельца попадают текст и строка «Обратная связь: имя, телефон».
  Ответ отправителю остаётся обезличенным `{ found, notified, message }`. Новый эндпоинт
  `GET /api/admin/vehicle-alerts?reason=...` доступен администратору, председателю и правлению;
  бухгалтер блокируется `AccountantScopeGuard`, охрана — `@Roles`. Журнал намеренно не содержит
  ФИО/телефон владельца (152-ФЗ).
- **Web:** в форме «Мешает выехать» — выбор `FREE_TEXT`, текстовое поле со счётчиком 0/500 и
  чекбокс обратной связи с полями имени и телефона; новая страница `/admin/vehicle-alerts` с
  фильтром по причине и отображением текста/контактов, ссылка в `AdminSectionNav` и маршрут с
  проверкой ролей.
- **Документация:** `README.md`, `CLAUDE.md` и `.cursorrules` уточняют, что запрет 152-ФЗ касается
  данных владельца для инициатора поиска, а обращения руководства — не личная переписка и не
  соцсеть; добавлены описания FREE_TEXT, обратной связи и журнала.
- **Проверено:** `pnpm typecheck`, `pnpm test` (48 unit + 4 smoke), `pnpm build`, миграция и seed;
  HTTP-сценарии — свободное обращение с контактами уходит владельцу с текстом и телефоном, без
  флага контактов уведомление их не содержит, FREE_TEXT без текста и текст >500 знаков отклонены,
  обратная связь без телефона отклонена, админ/председатель/правление видят оба обращения,
  бухгалтер и охрана получают 403, фильтр и антиспам работают.

## 2026-11-27 07:31:00 +0300 — feat: заявки, объявления и «Мешает выехать» (Спринт 5)

Выполнен промпт `prompts/05-tickets-ads-vehicles.md`. Реализованы три модуля на бэкенде и в
mobile-first UI, а также дополнена документация по уже сданным Спринтам 4 и 4.1.

- **Общий слой:** `normalizePlateNumber` в `packages/shared/src/plate.ts` убирает пробелы/дефисы,
  приводит к верхнему регистру и заменяет латинские двойники `A, B, E, K, M, H, O, P, C, T, Y, X`
  на кириллицу (иностранные символы остаются в верхнем регистре); 5 unit-тестов. Добавлены
  категория `PASS`, статусы заявок, причины блокировки, Zod-DTO (`createTicket/photoKeys`,
  `updateTicket`, `ticketQuery`, `adQuery`, `setAdActive`, vehicles/notify-block) и view-типы
  `TicketView`, `AdView`, `VehicleView`, `NotifyBlockResult`. Группы прав `AD_MODERATOR_ROLES`
  и `SECURITY_TICKET_CATEGORIES`.
- **БД:** индексы по заявкам и объявлениям, новая таблица `VehicleBlockAlert` с индексом
  `(plateNumber, fromUserId, createdAt)` — защита от спама 1 уведомление/10 минут. Seed создаёт
  4 авто с каноническими номерами, 4 заявки в разных статусах, 3 объявления и сбрасывает следы
  сценарных проверок (включая антиспам и уведомления TICKET/VEHICLE_BLOCK). Миграция
  `20261127073000_sprint5_tickets_ads_vehicles`, применённая на локальной БД.
- **API:** портал — загрузка до 3 фото multipart в локальный MinIO и создание заявки с ключами,
  список своих заявок с подписанными ссылками, объявления с фильтром и управлением своими
  записями, автомобили и `POST /portal/vehicles/notify-block`. Админ — `/admin/tickets` с
  фильтрами и сменой статуса/комментария (уведомление `TICKET` автору с учётом
  `NotificationPreference`) и `/admin/ads` для скрытия/удаления. Охрана ограничена категориями
  `GATES`/`PASS`, бухгалтер через `AccountantScopeGuard` получает только портал, а не модерацию.
  Ответ «Мешает выехать» содержит только `{ found, notified, message }`: ФИО, телефон, email и
  номер места владельца на frontend не попадают (152-ФЗ), уведомление `VEHICLE_BLOCK` создаётся
  бэкендом с учётом `notifyVehicleBlock`.
- **Web:** форма заявки с загрузкой/превью фото и просмотром через `PhotoModal`; доска с фильтром,
  снятием и удалением своих объявлений; страница «Авто» с нормализацией номера на blur/отправке
  и крупной кнопкой «Мешает выехать / Сработала сигнализация» (также на главной); админ-страницы
  `/admin/tickets` и `/admin/ads`, навигация фильтруется по ролям; вкладки для охраны и для
  бухгалтера-собственника. Добавлена иконка `car`.
- **Документация:** `README.md` и `CLAUDE.md` дополнены разделами по Спринтам 4/4.1 (защищённые
  ссылки доверенностей, телеметрия, документы ГСК, отчётность) и 5, обновлены RBAC, UI, состав
  версии и дорожная карта; `.cursorrules` синхронизирован с текущей моделью прав.
- **Проверено:** `pnpm typecheck`, `pnpm test` (43 unit-теста + 4 smoke), `pnpm build`, миграция
  и seed; HTTP-сценарии — multipart-фото, создание/обработка заявки и уведомление, ограничения
  охраны и бухгалтера, фильтр/модерация объявлений, нормализация `e456mx 777 → Е456МХ777`,
  обезличенный ответ, rate limit (второй вызов `notified: false`) и «не найдено» для чужого номера.

## 2026-11-26 21:20:55 +0300 — feat: кнопка выдачи доверенности в голосованиях

В шапке страницы «Голосования» (`apps/web/src/pages/PollsPage.tsx`) добавлена одна кнопка
«Выдать доверенность» со ссылкой на уже существующую форму `/proxies`. Пользователю больше не
нужно искать раздел в нижней навигации: действие доступно прямо из контекста собрания.
Кнопка использует существующие стили `.btn-secondary` и иконку `proxy`, адаптирована под
mobile-first (компактный размер, не сжимается при переносе заголовка). Логика и маршрут формы
не менялись. Проверено `pnpm --filter @gsk/web typecheck`.

## 2026-11-26 21:07:26 +0300 — feat: доверенности через защищённые ссылки (Спринт 4.1)

Выполнен промпт `prompts/04.1-proxy-voting-links.md` по спецификации `docs/PROXY_VOTING.md`.
Доверенность теперь выдаётся внешнему представителю без аккаунта в системе.

- **БД:** миграция `20261126121500_proxy_voting_links` — в `ProxyDocument` удалён `agentId`,
  добавлены `agentFullName`, уникальный `token` (32 случайных байта через `randomBytes`), `isRevoked`,
  телеметрия (`accessCount`, `firstAccessedAt`, `lastAccessedAt`, `lastAccessIp`); `Vote.voterId`
  стал nullable (голос внешнего представителя). Seed создаёт доверенность со ссылкой и голос
  представителя с `voterId = null`.
- **API:** `POST /portal/proxies` принимает ФИО/срок/скан и возвращает `/proxy-vote/<token>`,
  уведомляя правление; `GET /portal/proxies` отдаёт статусы и телеметрию; отзыв — `PATCH .../revoke`.
  Публичный `@Public()`-контроллер `/api/proxy-vote/:token` проверяет токен, инкрементирует
  телеметрию и отдаёт только безопасный DTO (ФИО доверителя, номера его мест, активные собрания с
  учётом `voterScope`, вопросы и статус уже поданных голосов); `POST .../polls/:pollId/vote`
  сохраняет голоса с `proxyId`, `ownerId`, `voterId = null`, `weightSnapshot`, IP и защитой от дублей
  `(questionId, spotId)` с понятными сообщениями. Правление подтверждает скан или аннулирует
  доверенность (`PATCH /admin/proxies/:id/approve|revoke`), видит визиты и факт голосования.
  Реестр решений при экспорте выводит «Представитель: … по доверенности (скан подтверждён: Да/Нет)».
- **Web:** форма выдачи доверенности с ФИО и копированием/шерингом ссылки, карточки со счётчиком
  переходов и статусами; публичная мобильная страница `/proxy-vote/:token` без меню кабинета;
  панель правления с модальным просмотром скана и действиями «Подтвердить скан» / «Аннулировать».
  Портальное голосование больше не использует привязку к `agentId`.
- **Проверено:** HTTP-сценарии — создание ссылки, два визита (счётчик = 2), голос 201, дубль 409,
  отказ неверного токена 404,-admin видит `hasVoted: true`, Excel содержит новую формулировку.
  `pnpm typecheck`, `pnpm test` (38 + 4 smoke, включая публичный маршрут), `pnpm build`, seed и
  миграция применены; API перезапущен.

## 2026-11-26 12:12:53 +0300 — fix: smoke-тест логина и понятная ошибка недоступности API

«Failed to fetch» на странице входа оказался следствием незапущенного бэкенда: веб-сервер на
`:5173` работал, а API на `:3001` — нет. API поднят заново; вход по `admin@gsk.local` проверен
через HTTP (201 + accessToken, CORS с Origin `http://localhost:5173` в порядке).

- В `apps/api/test/login.smoke.test.mjs` добавлен smoke-тест: поднимает скомпилированное
  приложение (`nest build`) на случайном порту, создаёт временного пользователя и проверяет
  логин по email, логин по телефону, пригодность токена для `/auth/me` и отказ на неверном
  пароле. Тест не зависит от уже запущенного сервера и не оставляет данных в БД.
- Скрипт `test` в `apps/api/package.json` теперь запускает этот тест, поэтому `pnpm test` на
  корне проверяет работоспособность логина при каждом прогоне (38 тестов shared + 3 smoke).
- `apps/web/src/api/client.ts`: сетевой отказ `fetch` теперь превращается в понятное сообщение
  «Не удалось связаться с API (…). Проверьте, что бэкенд запущен и VITE_API_URL указан верно»
  вместо сырого «Failed to fetch». `CLAUDE.md` дополнен диагностикой.
- Проверено: `pnpm test` (41 тест), `pnpm typecheck`, прямой HTTP-логин и health API.

## 2026-11-26 11:38:48 +0300 — feat: голосования 338-ФЗ, доверенности и документы ГСК (Спринт 4)

Реализован Спринт 4 целиком: управление и просмотр собраний, доверенностей и документов ГСК.

- **Общие формулы (`packages/shared`):** новый модуль `quorum.ts` с расчётом допуска мест по
  `voterScope`, веса по `voteWeightMode` (`BY_AREA`/`BY_SPOT`), общего фонда голосов и текущего
  кворума на основе `weightSnapshot`; 8 unit-тестов. Добавлены `GOVERNANCE_MANAGER_ROLES`,
  `OWNER_PORTAL_ROLES`, Zod-DTO в `schemas/governance.ts` (`proxyId` и пакет голосов — в
  `schemas/voting.ts`) и view-типы для новых экранов в `types.ts`.
- **БД:** миграция `20261126120000_governance_docs_proxy` — метаданные `GskDocument`
  (имя файла, MIME, размер) и журнал модерации `ProxyDocument` (причина и время отклонения,
  индекс по агенту/статусу/сроку). Seed дополнен тремя документами с реальными PDF в MinIO,
  подтверждённой доверенностью между тестовыми пайщиками, вторым вопросом повестки и демо-голосами
  (в том числе по доверенности) — кворум виден частично и меняется при новом голосе.
- **API:** новые модули `documents/` и `proxies/` (multipart-загрузка в локальный MinIO через
  general-сервис `storage/`, подписанные ссылки, категории, переименование/удаление, поиск
  представителя, подтверждение/отклонение с причиной), `poll-admin.*` (CRUD собраний, конструктор
  вопросов и вариантов, статусы `DRAFT → ACTIVE → CLOSED`), расширение `voting.service.ts`:
  места свои + по доверенностям, пакетное голосование, фиксация `proxyId`/IP/времени, запрет
  дубля по `(questionId, spotId)`, итоги с кворумом. Экспорт реестра решений в `.xlsx` (SheetJS)
  и проект протокола в `.pdf` (pdfmake, шапка из `SystemSettings`, кириллица) на бэкенде;
  `pdfmake` добавлен в зависимости API.
- **Права:** `AccountantScopeGuard` разрешает бухгалтеру портал голосований/доверенностей/документов
  (если есть место), но блокирует админские маршруты; `OWNER_PORTAL_ROLES` исключают охрану на
  `/portal/polls` и всех новых эндпоинтах.
- **Web (Mobile-First):** страницы «Документы ГСК» и «Мои доверенности» в кабинете, переработанная
  `PollsPage` (голосование своим местом и по доверенности, кнопка «за все места», итоги),
  админ-разделы `/admin/polls`, `/admin/documents`, `/admin/proxies` и общая навигация по панели.
  Обновлены маршруты, нижняя навигация и иконки; прежние read-only блоки в `AdminPage` заменены
  ссылками на новые разделы.
- **Проверено:** `pnpm typecheck`, `pnpm test` (38 тестов), `pnpm build`; миграция и seed применены
  на локальной БД; API-сценарии через HTTP: кворум 107.3 → 43.8 (40.82%, нет) и 60 (55.92%, есть),
  пакетное голосование и дубль (409), выгрузки `.xlsx`/`.pdf` (200), 403 для бухгалтера и охраны
  на админ-маршрутах и портальных маршрутах голосований.

## 2026-11-26 11:05:16 +0300 — docs: sync docs with final flag model and demo accounts

Документация приведена к текущему состоянию после правок пользователя:

- `CLAUDE.md` и `.cursorrules`: вместо `STAFF` как «типа лица» везде `isStaff` как признак,
  который сочетается с членством и владением; добавлены приветствие `greetingName`,
  быстрый вход по клику на демо-телефон и необходимость синхронизации `LoginPage.tsx` с seed.
- `README.md`: демо-таблица дополнена сотрудником-собственником и сотрудником-членом
  (10 учёток, 7 мест), описан быстрый вход и формат приветствия; исправлено устаревшее
  число учёток в разделе текущей версии.

## 2026-11-26 10:46:00 +0300 — feat: proper greeting name in dashboard

Приветствие в личном кабинете теперь использует корректное обращение вместо первой части ФИО.

- Функция `greetingName` в `packages/shared` выбирает в порядке: «Имя Отчество», полное имя,
  сокращённое имя с фамилией, фамилия. Пояснение роли в скобках (`(администратор)`) игнорируется.
- Dashboard использует `greetingName(user.fullName)`; 5 unit-тестов на все варианты.
- Проверено в браузере: «Здравствуйте, Иван Иванович!» и «Здравствуйте, Мария Дмитриевна!».
  `pnpm test` (30 тестов), `typecheck`, `build` проходят; демо-БД сброшена.

## 2026-11-26 10:40:03 +0300 — demo: staff owner and staff member accounts

Добавлены две демо-учётки, показывающие независимость признаков от роли:

- `staff-owner@gsk.local` (+79160000009) — `isStaff + isOwnerNonMember`, владеет местом
  `A-103`; в квитанции «Плата за содержание общего имущества», голосует только в `ALL_OWNERS`.
- `staff-member@gsk.local` (+79160000010) — `isStaff + isMember`, владеет местом
  `C-302`; в квитанции «Членский взнос», голосует в `ALL_OWNERS` и `MEMBERS_ONLY`.
- Оба добавлены в seed и в список быстрого входа на странице `/login` (номера кликабельны),
  демо-таблица README обновлена. Seed теперь создаёт 10 пользователей и 7 машино-мест.
- Проверено через API и браузер; `pnpm test`/`typecheck`/`build` проходят, демо-БД сброшена.

## 2026-11-26 10:28:05 +0300 — refactor: independent member/owner/staff flags

Переделана модель лица: `STAFF` — признак работы в ГСК, а не «тип лица». Член ГСК может
работать в ГСК; собственник без членства тоже может быть сотрудником.

- **Схема и БД.** Вместо `personType` введены `isMember`, `isOwnerNonMember`
  (бывший `OWNER`) и `isStaff`. Миграция `person_flags` переносит данные и заменяет прежние
  проверки новыми: CHECK «нельзя одновременно member и owner_non_member», CHECK
  «BOARD_MEMBER только для member», триггеры «владелец места — member или owner» и
  «пользователь с местами не может потерять оба признака». Убраны надуманные конструкции
  «STAFF без ЕГРН / без мест».
- **Доступ.** Голосования и заседания теперь зависят от `isMember`/`isOwnerNonMember`,
  а не от `isStaff`: `MEMBERS_ONLY` — только члены, `ALL_OWNERS` — члены и собственники.
  Сотрудник-член голосует как член, сотрудник-собственник — как собственник, Staff без
  признаков владельца не голосует. Председатель может быть членом, собственником или
  сторонним сотрудником.
- **Код.** Общий слой (`PersonFlag`, `PersonFlags`, `isOwner`), Zod-схемы, JWT, guards,
  портал, голосования, биллинг, пользователи и UI переведены на флаги; в реестре три
 независимых чекбокса вместо одного селектора «Тип лица».
- **Проверки.** Через Prisma подтверждено: 4 нарушения блокируются, сочетание
  `STAFF + MEMBER` разрешено. Через API: у staff-only 0 голосований, у owner_non_member —
  `ALL_OWNERS`, у member — оба вида, у созданного сотрудника-члена — оба вида (пользователь
  удалён). `pnpm test` (25), `typecheck`, `build` проходят; демо-БД сброшена seed'ом.

## 2026-11-26 09:58:23 +0300 — feat: explicit PersonType with database constraints

Вместо перегруженного `User.isMember` введено явное поле `User.personType`
(`MEMBER` — член ГСК и владелец места, `OWNER` — собственник-нечлен, `STAFF` — сотрудник).
Владение по-прежнему определяется `ParkingSpot.ownerId`, поэтому охранник и бухгалтер
больше не выглядят «собственниками без членства».

- **База.** Миграция `person_type` переносит данные (`isMember=false` + есть место → OWNER,
  без места → STAFF), удаляет `isMember` и добавляет проверки на уровне БД:
  CHECK «BOARD_MEMBER только для MEMBER», CHECK «у STAFF не может быть ЕГРН»,
  триггер «STAFF не может владеть машино-местом» и триггер «нельзя сделать STAFF пользователя
  с местами». Seed переведён на `personType`; у стороннего председателя убран ЕГРН.
- **Общий слой.** Добавлены `PersonType`, `PERSON_TYPES`, `isGskMember`; `canAssignRole`
  проверяет `personType`, Zod-схемы пользователей, `AuthUser` и типы пакетов доказательств
  обновлены. `invoicePurpose`/`buildInvoicePurpose` принимают `personType`.
- **API.** JWT, `RequestUser`, `ConsentGuard`, портал, биллинг, голосования, заседания,
  реестр пользователей переведены на `personType`. `STAFF` исключён из всех голосований
  (в том числе `ALL_OWNERS`) и из `MEMBERS_ONLY`.
- **Frontend.** В реестре и форме нового пользователя — явный выбор «Тип лица»; в главной,
  профиле и политике 152-ФЗ корректные подписи для MEMBER/OWNER/STAFF.
- **Проверки.** Напрямую через Prisma подтверждено, что БД блокирует все 4 нарушения;
  через API — `BOARD_MEMBER` для OWNER отклонён, у OWNER только `ALL_OWNERS`,
  у STAFF голосований 0; в браузере проверены реестр и кабинет охранника.
  `pnpm test` (25 тестов), `typecheck`, `build` проходят; демо-БД сброшена seed'ом.

## 2026-11-26 09:23:46 +0300 — fix(web): include invoice period in payment notice

Уведомление после нажатия «Я оплатил» теперь указывает период квитанции:
«Квитанция за 2026-10 отправлена на проверку. Бухгалтер и председатель уведомлены.».
Проверено typecheck; остальные проверки без изменений.

## 2026-11-26 09:21:33 +0300 — feat(web): clickable demo phone numbers on login

Номера телефонов в блоке демо-учётных данных на странице входа стали кликабельными.

- По клику номер подставляется в поле «Телефон или email», пароль принудительно
  сбрасывается на демо (`Password123!`), режим переключается на вход по паролю и сразу
  выполняется `loginPhone` для выбранного пользователя.
- Кнопки получили `aria-label` с ролью и номером, подчёркивание и состояние `disabled`
  на время запроса; текст подсказки обновлён.
- Проверено в браузере: клик по номеру бухгалтера привёл к модалке согласия 152-ФЗ,
  клик по номеру администратора — сразу в личный кабинет администратора. Ошибок консоли нет.
  `pnpm test`/`typecheck`/`build` проходят.

## 2026-11-26 09:15:38 +0300 — feat: configurable invoice due day in GSK settings

Срок оплаты квитанции теперь берётся из настроек ГСК, а не захардкожен.

- **База:** миграция `invoice_due_day` добавляет `SystemSettings.invoiceDueDay`
  (день месяца, следующего за периодом; по умолчанию 10). Seed сбрасывает демо-значение к 10.
- **Общий слой и API:** `invoiceDueDay` добавлен в `updateSettingsSchema`; `PortalInvoiceView`
  получил поле `dueDate`, которое `BillingService` считает через `invoiceDueDate(period, settings.invoiceDueDay)`.
- **Frontend:** поле «Срок оплаты квитанций» добавлено в настройки ГСК; PDF использует
  `invoice.dueDate`. Удалена дублирующая строка назначения платежа после таблицы начислений —
  она осталась только в блоке банковских реквизитов.
- **Документация:** `CLAUDE.md`, `.cursorrules`, `README.md` обновлены.
- **Проверки:** через API подтверждено, что после смены `invoiceDueDay` на 15 `dueDate`
  становится `2026-12-15` (после seed снова `2026-12-10`); PDF визуально проверен — дубля
  нет, дата из настроек. `pnpm test`/`typecheck`/`build` проходят.

## 2026-11-26 09:08:31 +0300 — refactor(web): receipt PDF header and sections

Перестроена верстка PDF-квитанции по замечаниям к макету.

- **Шапка:** заголовок остался слева сверху, QR того же размера (140 pt) перенесён
  в правый верхний угол с выравниванием верхних кромок; в подзаголовок добавлено ФИО
  владельца; добавлен срок оплаты; строка QR вынесена под подзаголовок и стала более
  слабым шрифтом (`faint`, 7 pt, `#9ca3af`).
- **Тело:** добавлен заголовок «Начисления» в стиле «Банковских реквизитов», под ним —
  таблица начислений, затем банковские реквизиты с прежним заголовком.
- **Формула:** `invoiceDueDate` в `packages/shared` возвращает 10-е число месяца,
  следующего за периодом (сдвиг на последний день короткого месяца); 3 новых unit-теста.
- Проверено визуально: скачанный PDF (33 932 байт) в браузере имеет описанную раскладку;
  `pnpm test`/`typecheck`/`build` проходят.

## 2026-11-26 08:49:56 +0300 — feat(web): render payment QR image in receipt PDF

В PDF-квитанции добавлено изображение платёжного QR-кода по ГОСТ Р 56042-2014 —
раньше в документ попадала только текстовая строка `ST00012|...`.

- Добавлена зависимость `qrcode` (+ `@types/qrcode`) в `apps/web`; генерация PNG
  через `QRCode.toDataURL` выполняется лениво, только при скачивании квитанции.
- `utils/invoicePdf.ts` встраивает QR (320×320, коррекция M) в документ pdfmake
  над блоком реквизитов; строку QR оставил мелким текстом для справки.
- Проверено в браузере: скачанный PDF вырос с 23 971 до 35 200 байт и содержит
  объект `/Subtype /Image` размером 320×320; ошибок консоли нет. `pnpm test`/`typecheck`/`build`
  проходят.

## 2026-11-26 08:45:58 +0300 — fix(web): pdfmake default export in PDF downloads

Исправлено скачивание PDF-квитанции: при нажатии кнопки в консоли появлялось
`Uncaught (in promise)` и файл не создавался.

- Причина: Vite отдаёт CJS-модуль `pdfmake/build/pdfmake` как `{ default }`, а код вызывал
  `createPdf` на namespace-объекте, где такого метода нет. Та же ошибка была в генераторе
  пакетов доказательств голосований.
- Добавлен общий загрузчик `utils/pdfLoader.ts`: он разворачивает `default`, подключает
  `vfs_fonts` с кириллицей и возвращает рабочий экземпляр pdfmake. `invoicePdf.ts` и
  `evidencePdf.ts` переведены на него.
- Проверено в браузере: PDF-квитанция (`KVITANTSIYA_2026-11_C-301.pdf`, 23 939 байт)
  и PDF пакета доказательств скачиваются без ошибок консоли. `pnpm test`/`typecheck`/`build`
  проходят.

## 2026-11-26 01:31:43 +0300 — feat(web): QR receipts, billing panel and target funds

Завершён frontend Спринта 3: квитанции с QR, панель начислений и целевые сборы в Mobile-First стиле.

- **Квитанции.** Вкладка переименована в «Квитанции» и переведена на
  `GET /portal/billing/invoices`: детализация взноса, э/э с расходом кВт·ч и пометкой
  «Нет показаний», итого. Новый `PaymentQrBlock` рисует QR через `qrcode.react` и показывает
  реквизиты полупрозрачным шрифтом, который плавно проявляется при hover/тапе, с кнопкой
  копирования. Добавлены кнопки «Я оплатил» (`VERIFYING` + уведомление) и «Скачать
  PDF-квитанцию» — PDF собирается лениво через `pdfmake` (`utils/invoicePdf.ts`).
- **Панель.** Новая страница `/admin/billing`: выбор периода и «Сформировать начисления
  за месяц», ручная смена статусов, импорт `1c_to_kl.txt` с декодированием Windows-1251/UTF-8
  в браузере и предпросмотром совпадений, создание целевых сборов и обновление `raisedKopecks`.
  В `/admin` добавлены поля банковских реквизитов, ставок Т1/Т2 и ссылки на новые разделы;
  технические настройки скрыты от председателя и бухгалтера.
- **Целевые сборы.** Новая вкладка `/funds`: прогресс-бары «собрано / цель» в рублях и %,
  модалка с QR на произвольную сумму взноса по реквизитам ГСК.
- **Навигация и иконки.** Добавлены маршруты и вкладки, иконки `copy`/`download`/`target`.
  Seed обновлён: э/э в демо-квитанциях теперь считается из реальных показаний.
- **Проверки.** В браузере проверены вход, вкладки, QR и полупрозрачные реквизиты, модалка
  целевого сбора, генерация начислений, страницы `/admin` и `/admin/billing`, отправка
  квитанции на проверку; ошибок консоли нет. `pnpm test`/`typecheck`/`build` проходят.
  Демо-БД сброшена через seed.

## 2026-11-26 01:23:16 +0300 — feat(api): billing, statement import and target funds

Реализован бэкенд Спринта 3: начисления, сверка оплат, квитанции с QR и целевые фонды.

- **База.** Миграция `billing_and_statement`: в `Invoice` добавлены `paymentSource`
  (MANUAL/STATEMENT/SELF) и `statusChangedAt`, новая модель `BankPayment` с уникальным
  `externalId` для идемпотентного импорта выписки. Seed обновлён: полное `purposeText`
  по 338-ФЗ, квитанция A-102 в статусе `VERIFYING`, два целевых сбора, сброс импортированных
  платежей при повторном запуске.
- **Модуль `billing`.** `POST /admin/billing/invoices/generate` считает взнос по формуле
  и площади и э/э по расходу Т1/Т2, не перезаписывает оплаченные квитанции и помечает места
  без показаний. `PATCH /admin/billing/invoices/:id/status` — ручная сверка; превью и
  проведение выписки `1c_to_kl.txt` (`preview`/`apply`) с сопоставлением по месту/ФИО/сумме.
  `POST /portal/billing/invoices/:id/mark-paid` переводит квитанцию в `VERIFYING` и создаёт
  уведомление для бухгалтера, председателя и администратора с учётом `remindInvoices`.
- **Квитанции и фонды.** `GET /portal/billing/invoices` отдаёт детализацию, строку ГОСТ-QR
  и реквизиты; `GET /portal/billing/funds` — активные сборы с прогрессом и QR; CRUD сборов
  доступен `ADMIN`/`CHAIRMAN`/`ACCOUNTANT`. Старый `/portal/invoices` теперь не перезаписывает
  сохранённый `purposeText`.
- **Права.** `FINANCE_ROLES`/`BILLING_EDITOR_ROLES`/`SETTINGS_EDITOR_ROLES` расширены до
  `ADMIN`/`CHAIRMAN`/`ACCOUNTANT` по ТЗ Спринта 3; технические поля настроек
  (`voteWeightMode`, `requireMeterPhoto`) оставлены за `ADMIN`. `AccountantScopeGuard`
  допускает новые пути биллинга и уведомления.
- **Документация и проверки.** `CLAUDE.md`, `.cursorrules`, `README.md` обновлены под
  Спринт 3; в корневой `package.json` добавлен скрипт `pnpm test`. Через API проверены:
  генерация (5 квитанций, 2 с показаниями), QR с `PayeeINN`, фонды, импорт выписки
  (совпадение по месту, повторный импорт пропускается), «Я оплатил» и уведомление,
  доступ бухгалтера (200 на биллинг/фонды, 403 на голосования и технические настройки),
  председателя (200 на тарифы, 403 на технические настройки). `pnpm test`/`typecheck`/`build`
  проходят; демо-БД сброшена через seed.

## 2026-11-26 01:14:39 +0300 — feat(shared): billing formulas, schemas and tests

Подготовлен общий слой для Спринта 3, переиспользуемый API, вебом и будущим мобильным приложением.

- **Формулы** (`calculations.ts`): `calcElectricityKopecks` считает расход по Т1/Т2 и тарифы
  в целых копейках с пометкой «Нет показаний»; `buildInvoicePurpose` формирует полное
  назначение платежа по `isMember` с периодом, номером места и ФИО; `buildPaymentQR`
  переведён на поле `PayeeINN` ГОСТ Р 56042-2014 и экранирует разделители; добавлены
  `rublesToKopecks`/`kopecksToRubles` для ввода сумм в рублях в UI.
- **Парсер выписки** (`bankStatement.ts`): разбор `1c_to_kl.txt` (секции `СекцияДокумент`,
  суммы с пробелами/запятой) и сопоставление платежей с квитанциями по номеру места,
  ФИО и сумме с оценкой кандидатов для предпросмотра.
- **Схемы и типы**: в `updateSettingsSchema` добавлены банковские реквизиты; новые
  `schemas/billing.ts` (генерация, смена статуса, импорт выписки, целевые фонды),
  `ACCOUNTANT` в схемах пользователей; типы квитанции пайщика, реквизитов, фонда и
  предпросмотра выписки. `FINANCE_ROLES`, `BILLING_EDITOR_ROLES` и
  `SETTINGS_EDITOR_ROLES` расширены до `ADMIN`/`CHAIRMAN`/`ACCOUNTANT` по ТЗ Спринта 3.
- **Тесты**: добавлен `vitest`, задача `test` в `turbo.json`, 21 unit-тест формул,
  QR-строки и парсера выписки. `pnpm test`, typecheck и сборка `shared` проходят.
- **Зависимости**: `vitest` в `shared` и `qrcode.react` в `web` (понадобится для
  отрисовки QR на следующем шаге), `pnpm-lock.yaml` обновлён.

## 2026-11-26 01:08:03 +0300 — docs: add sprint 3 brief

Добавлена исходная формулировка задачи Спринта 3 — `prompts/03-billing-and-qr.md`.
Материал не относится к коду, поэтому зафиксирован отдельным коммитом.

- `prompts/03-billing-and-qr.md` — ТЗ по модулю начислений, квитанций с банковскими
  QR-кодами по ГОСТ Р 56042-2014 и целевых фондов: обновление ролевой модели
  (`ACCOUNTANT`), настройки тарифов и реквизитов (`SystemSettings`), генератор
  ежемесячных начислений с динамическим назначением платежа по `isMember`, сверка
  оплат (вручную и импорт `1c_to_kl.txt`), личный кабинет с QR-кодом и полупрозрачным
  блоком реквизитов, кнопкой «Я оплатил» и PDF-квитанцией, а также целевые сборы
  (`TargetFund`). Формулы расчёта и генерации строки ГОСТ-QR выносятся в `packages/shared`.
- В `docs/history.md` добавлена запись этого коммита.

## 2026-11-25 15:47:47 +0300 — feat: публичные документы по 152-ФЗ на странице входа

Добавлены две публичные страницы, доступные без авторизации и без согласия: `/privacy`
(Политика обработки персональных данных по ч. 2 ст. 18.1 — оператор, категории субъектов
и данных, цели, правовые основания и сроки, передача третьим лицам, cookie и локальное
хранилище, права субъектов, сведения о мерах защиты) и `/consent` (отдельный документ
«Согласие на обработку персональных данных» по ч. 1 ст. 9 в ред. 156-ФЗ с 01.09.2025).
Реквизиты оператора вынесены в `apps/web/src/legal/operator.ts` с очевидными `PLACEHOLDER`
и автоматическим предупреждением на страницах до заполнения; демо-реквизиты из seed не
используются, чтобы вымышленные ИНН/адрес не попали в публичный документ.

Ссылки на оба документа добавлены на страницу входа, в модалку первого входа и в подвал
личного кабинета (`LegalLinks`, открываются в новой вкладке). Текст чекбокса переписан:
он фиксирует дачу согласия на условиях отдельного документа и ознакомление с политикой,
а не «согласен с политикой» — политика не является правовым основанием обработки.
Чекбокс остаётся без предзаполнения, кнопка заблокирована до отметки. В политике явно
описаны локализация данных в РФ, отказ от зарубежных метрик/хранилищ, только технически
необходимые cookie и то, что ФИО/телефон владельца не уходят на фронтенд при поиске авто.
README дополнен инструкцией по заполнению реквизитов и SPA-fallback для новых маршрутов.
Учтены типовые претензии РКН: отсутствие политики, шаблонная политика, неверная
формулировка согласия, бессрочная обработка, нераскрытые метрики и передача данных третьим лицам.

## 2026-11-25 15:33:12 +0300 — feat: finalize sprint 2 meters, accountant and deadline

Финальный коммит Спринта 2. Зафиксированы все дополнительные решения по модулю
электросчётчиков, которые появились после базовой реализации, и завершена документация текущей версии.

- **Документация.** В `CLAUDE.md`, `.cursorrules` и `README.md` обновлена ролевая модель
  (добавлен `ACCOUNTANT`, уточнены права председателя и администратора), описаны все фичи
  текущей версии: передача и корректировка показаний, фото, срок сдачи, ведомость, финансы,
  демо-учётки. В `README.md` добавлен отдельный раздел «Текущая версия (конец Спринта 2)»,
  на странице входа в демо показан бухгалтер.
- **Срок сдачи.** Миграция `20261125120000_accountant_deadline` добавляет роль `ACCOUNTANT`
  в enum `UserRole` и `SystemSettings.meterSubmissionDeadlineDay` (по умолчанию 10 — день
  месяца, следующего за отчётным). Общий хелпер `meterSubmissionDeadline`/`isMeterPeriodEditable`
  и эндпоинт `PATCH /api/settings/meter-deadline` (ADMIN/CHAIRMAN/ACCOUNTANT). Полные настройки
  `/api/settings` остались у ADMIN и бухгалтера; председателю в панели доступно только поле срока.
- **Право на исправления.** После срока сдачи данные меняют только `ADMIN`/`CHAIRMAN`/`ACCOUNTANT`
  и только если квитанция за период не оплачена (`Invoice.status !== PAID`). После оплаты показания
  неизменны для всех. Новые эндпоинты `GET /api/portal/meters/:meterId/editability` и
  `GET /api/admin/meters/:meterId/editability` возвращают решение сервера по конкретному периоду
  (срок, оплата, роль, причина отказа); UI показывает заблокированные значения вместо полей ввода.
- **Фото.** В форме передачи/корректировки кнопка «Убрать фото» открепляет файл, не закрывая форму;
  ранее прикреплённое фото теперь подставляется при корректировке сданного показания и не теряется
  молча. Из уже поданных показаний фото удаляется отдельным `DELETE .../readings/:period/photo`
  (для пайщика и для панели), в том числе после срока сдачи и оплаты: цифры и дата сдачи не меняются,
  объект удаляется из локального MinIO.
- **Роль бухгалтера.** `ACCOUNTANT` добавлен в Prisma, общие группы прав (`METER_REPORT_ROLES`,
  `METER_EDITOR_ROLES`, `FINANCE_ROLES`, `SETTINGS_EDITOR_ROLES`, `DEADLINE_EDITOR_ROLES`,
  `ADMIN_PANEL_ROLES`) и seed (`accountant@gsk.local`). Бухгалтер видит счётчики, платежи,
  начисления и настройки; голосования, объявления, заявки, заседания, доверенности, документы ГСК,
  реестр и управление ролями закрыты не только вкладками, но и глобальным `AccountantScopeGuard`
  на API. Добавлены `GET /api/admin/invoices`, `/api/admin/invoices/summary` и страница
  `/admin/finance` с карточками квитанций и сводкой начислений/оплат.
- **UI.** Вкладки бухгалтера ограничены главной, счётчиками, взносами и профилем; на главной
  скрыты карточки голосований и заявок. В панели бухгалтера — финансы, показания и настройки,
  у председателя — только срок сдачи. Добавлен бейдж роли «Бухгалтер». Все новые экраны — mobile-first.
- **Проверки.** `pnpm typecheck` и `pnpm build` проходят. Через API проверены: доступ бухгалтера
  (200 на свои разделы, 403 на чужие), смена срока председателем/бухгалтером и запрет полных
  настроек председателю, редактирование прошлого периода пайщиком (403), администратором до оплаты
  (200), после оплаты (403) и удаление фото после оплаты (200). В браузере проверены вкладки
  бухгалтера, `/admin/finance`, панели бухгалтера и председателя, демо-список на странице входа.
  Демо-БД возвращена к исходному состоянию (срок сдачи 10, 2 сдали / 4 не сдали).

## 2026-11-25 14:11:24 +0300 — feat: electricity meters module (sprint 2)

Реализован модуль электросчётчиков на бэкенде и фронтенде, обновлена ролевая модель в документации.
Импорт реестра из Excel в этом спринте не делался — работа ведётся на демо-данных `seed.ts`.

- **Документация и RBAC.** В `CLAUDE.md`, `.cursorrules` и `README.md` зафиксирована актуальная
  модель: `USER` сдаёт показания по своим местам; `BOARD_MEMBER` (только `isMember = true`)
  помимо прав пайщика видит ведомость; `CHAIRMAN` может быть сторонним (`isMember = false`)
  и дополнительно вносит показания вручную; `ADMIN` — полный доступ; `SECURITY` не имеет
  доступа к показаниям. В `packages/shared/src/roles.ts` добавлены `METER_REPORT_ROLES`
  и `METER_EDITOR_ROLES`; права продублированы бэкендом через `@Roles(...)`.
- **База.** Миграция `20261125100000_meter_readings_ext`: `SystemSettings.requireMeterPhoto`
  (по умолчанию `false`), `MeterReading.isManual`, `submittedById`, `note` и связь с `User`.
  `seed.ts` создаёт 6 счётчиков (одно- и двухтарифные) с историей за прошлый месяц; часть мест
  уже сдала текущий период, часть — нет. Повторный seed воспроизводим и сбрасывает показания.
- **Общий слой.** Новые Zod-схемы и DTO в `packages/shared/src/schemas/meters.ts` и типах
  `MeterReadingView`/`MyMeter`/`MeterReport`/`PublicMeterSettings`. Функция `validateMeterValues`
  проверяет значения на клиенте и сервере: нельзя указать меньше предыдущего или больше
  следующего периода, Т2 обязателен для двухтарифного счётчика, фото — по настройке ГСК.
  Сообщения об ошибке содержат прошлые цифры и период.
- **API.** Новый модуль `apps/api/src/meters`: `GET /portal/meters` и `/portal/meters/settings`,
  `POST /portal/meters/:meterId/photo`, `POST /portal/meters/:meterId/readings`,
  `GET /admin/meters/report`, `PUT /admin/meters/:meterId/readings`,
  `POST /admin/meters/:meterId/photo`, `GET /admin/meters/export`. Фото уходят в локальный MinIO
  через `multer` (до 5 МБ, только изображения), в БД хранится ключ объекта, frontend получает
  подписанную ссылку. Ручные записи помечаются `isManual` и фиксируют инициатора; правление
  может только читать ведомость. `GET /settings/public` и `/portal/meters/settings` открывают
  доступ к настройке фото без финансовых реквизитов. Экспорт формирует `.xlsx` через
  SheetJS с колонками: место, ФИО, № счётчика, предыдущие/текущие/расход Т1 и Т2, дата сдачи.
- **Фронтенд (Mobile-First).** Вкладка «Счётчики» переписана: карточки мест, статус сдачи,
  форма с подсказкой прошлых показаний и предпросмотром расхода, загрузка фото, история
  с полноэкранным просмотром (`PhotoModal`). Новая страница `/admin/meters`: выбор периода,
  фильтры «Все/Сдали/Не сдали», карточки с Т1/Т2 и расходом, фото, ручная корректировка
  для председателя/администратора и кнопка выгрузки Excel. В `api/client.ts` добавлены
  поддержка `FormData` и `apiBlob()`; в панели администратора — переключатель обязательности фото.
- **Проверки.** `pnpm typecheck` и `pnpm build` проходят. Миграция применена, seed выполнен.
  Через API проверены валидация (включая сообщение с прошлыми цифрами), загрузка фото в MinIO
  и выдача подписанной ссылки (200), ручной ввод председателем, отказ правлению в корректировке
  (403), фильтры и содержимое `.xlsx`. UI проверен в браузере: карточки, ведомость, клиентская
  валидация. Демо-БД возвращена к исходному состоянию (2 сдали / 4 не сдали).

## 2026-11-25 14:10:52 +0300 — docs: add sprint 2 brief and open-source references

Подготовлены исходные материалы, которые не относятся к коду Спринта 2, поэтому зафиксированы отдельным коммитом.

- `prompts/02-meters.md` — исходная формулировка задачи Спринта 2 по модулю электросчётчиков
  (ролевая модель, передача показаний, фото в MinIO, ведомость и выгрузка в Excel).
- `docs/gsk-opensource-references.pdf` — приложенный PDF со ссылками на открытые источники по теме проекта.
- В `docs/history.md` добавлена запись этого коммита.

## 2026-11-25 13:00:22 +0300 — feat: consent tracking, action badges and meeting secretary

Доработан сценарий заседания по итогам проверки: председатель может согласиться с предложенной датой,
считаются согласия, появляются бейджи действий, назначается секретарь и загружаются документы.

- **Схема.** Миграция `20261125094959_board_meeting_consensus_secretary`: статус `AGREED`,
  поле `agreedToAt` в ответе (дата, с которой участник согласен), `consensusDate` и `secretaryId`
  в заседании, новая модель `BoardMeetingDocument`.
- **Логика согласия.** Текущая дата — последнее предложение участника или дата инициатора.
  Согласием считается `CONFIRM` с `agreedToAt`, равным текущей дате, либо `PROPOSE_DATE`,
  предложивший именно её. Повторный ответ заменяет предыдущий. Когда все участники согласовали
  одну дату, заседание автоматически переходит в `AGREED` и ждёт фиксации времени и места;
  `schedule` теперь принимает только согласованную дату.
- **Счётчики и бейджи.** В карточке показываются «ответили X/Y» и «согласились X/Y».
  Новый `GET /api/board-meetings/pending-count` считает действия для текущего пользователя:
  подтвердить/предложить дату, зафиксировать дату и место (инициатору), загрузить документы
  (секретарю). На вкладке «Заседания» отображается красный бейдж с количеством.
- **Секретарь и документы.** Председатель или инициатор назначает секретаря
  (`POST /:id/secretary`). После перевода заседания в `HELD` секретарь загружает протокол
  и сканы (`POST /:id/documents`, пока в виде ссылки на файл). Документы попадают в пакет
  доказательств и PDF-шаблон, вместе с ФИО секретаря и согласованной датой.
- **UI.** В карточке заседания добавлены счётчик согласий, кнопка «Согласиться на дату»,
  форма фиксации для статуса `AGREED`, выбор секретаря и форма загрузки документов.
- **Проверки.** `pnpm typecheck` и `pnpm build` проходят. API-сценарий от имени председателя
  и члена правления: создание → предложение другой даты → согласие председателя → `AGREED` →
  фиксация → назначение секретаря → проведение → загрузка документа → пакет доказательств
  с секретарём и документом. В браузере проверен бейдж «1» на вкладке «Заседания».
  Тестовые заседания удалены из БД.

## 2026-11-25 12:26:30 +0300 — feat: board meeting convocation and evidence package

Добавлен сценарий заседания правления: созыв, согласование даты, фиксация места и пакет доказательств.

- **Схема.** Миграция `20261125091430_board_meetings` создаёт `BoardMeeting`,
  `BoardMeetingParticipant` и `BoardMeetingResponse` с enum'ами `BoardMeetingStatus`
  (`SCHEDULING`/`SCHEDULED`/`HELD`/`CANCELLED`) и `BoardMeetingResponseType`
  (`CONFIRM`/`PROPOSE_DATE`). В `User` добавлены связи с созданными заседаниями, участием и ответами.
- **Общие правила.** `BOARD_MEETING_ROLES` (админ, председатель, правление) и
  `BOARD_MEETING_CONVENER_ROLES` (председатель, правление). Zod-схемы создания, ответа
  и фиксации даты; ISO-даты принимаются со смещением часового пояса (`offset: true`).
- **API.** `POST /api/board-meetings` создаёт заседание с повесткой и участниками, инициатор
  сразу подтверждает участие. `GET` — список и карточка; `POST /:id/responses` — подтверждение
  или предложение даты (upsert по `(meetingId, userId)`); `POST /:id/schedule` — после ответов
  всех участников инициатор фиксирует дату/время/место, дата должна быть одной из предложенных;
  `POST /:id/hold` — отметка о проведении. `GET /:id/evidence` возвращает `BoardMeetingEvidencePackage`.
- **Пакет доказательств.** Включает повестку, инициатора, всех участников с ответами,
  предложенную и согласованную даты, место и проект протокола, а также дисклеймер о том,
  что электронное согласование не заменяет подписание протокола.
- **UI.** Вкладка «Заседания» в личном кабинете для соответствующих ролей; форма созыва, список участников
  и ответов, кнопки «Подтвердить участие» / «Предложить дату», форма фиксации даты и места
  и кнопка «Отметить как состоявшееся». Выгрузка пакета доступна в четырёх форматах
  (JSON, PDF, открыть PDF, ZIP) через `MeetingEvidenceActions` и отдельный шаблон `pdfmake`.
- **Проверки.** `pnpm typecheck` и `pnpm build` проходят. Через API проверено: создание
  председателем (`201`), отказ обычному пайщику (`403`), отказ фиксации до ответов (`400`),
  подтверждение членом правления, фиксация даты/места (`SCHEDULED`), пакет доказательств
  и перевод в `HELD`. В браузере проверены вкладка и форма созыва. Тестовое заседание удалено.

## 2026-11-25 12:09:33 +0300 — feat: external chairman support and user creation

Уточнена модель председателя под реальный ГСК: председатель — сторонний по трудовому договору,
не член правления и не обязательно член ГСК, но ведёт собрание правления.

- **Правило роли.** `canAssignRole` теперь ограничивает только `BOARD_MEMBER` (338-ФЗ):
  `CHAIRMAN` может иметь `isMember = false`. Обновлены Zod-схемы `updateRoleSchema` и
  новая `createUserSchema`, а также сообщения об ошибках в `UsersService`.
- **Создание пользователей.** `POST /api/users` (только `ADMIN`) с Zod-валидацией: ФИО,
  телефон или email, пароль (bcrypt), роль, `isMember`, опциональные реквизиты ЕГРН.
  Дубли телефона/email дают `409`. Это позволяет администратору завести стороннего
  председателя и затем редактировать его через существующий `PATCH /api/users/:id/role`.
- **UI.** В панели управления администратора добавлен блок «Новый пользователь». Если выбрана
  роль `CHAIRMAN`, вместо чекбокса «Член ГСК» показывается явный выбор «Сторонний (трудовой
  договор)» / «Член ГСК»; при переключении роли на `CHAIRMAN` значение по умолчанию — сторонний.
  Такой же переключатель добавлен в редактор роли в реестре пайщиков.
- **Seed.** Демо-председатель `chairman@gsk.local` теперь `isMember = false`; он не является
  членом правления, но сохраняет доступ к разделам председателя. Голосования `MEMBERS_ONLY`
  для него по-прежнему недоступны — это проверяется по `isMember`, а не по роли.
- **Проверки.** `pnpm typecheck` и `pnpm build` проходят. Через API проверено: создание
  председателя с `isMember = false` — `201`, создание `BOARD_MEMBER` с `isMember = false` —
  `400`, обновление роли председателя — `200`, список `MEMBERS_ONLY` у стороннего председателя
  пуст. В браузере проверены форма создания и появление селектора типа председателя.
  Тестовые пользователи удалены, БД возвращена к демо-состоянию через `pnpm db:seed`.

## 2026-11-25 11:43:03 +0300 — feat: chairman role and evidence packages for selected owners

Разделены роли администратора и председателя, добавлена подготовка пакетов документов для выбранного пайщика.

- **Новая роль `CHAIRMAN` (председатель).** Миграция `20261125083009_add_chairman_role`
  добавляет значение в enum `UserRole`. Обновлены общие enum'ы: председатель входит в
  `ADMIN_PANEL_ROLES`, `TICKET_MODERATOR_ROLES` и новую константу `EVIDENCE_ISSUER_ROLES`,
  но не в `ROLE_MANAGER_ROLES`. Правило 338-ФЗ расширено: и `BOARD_MEMBER`, и `CHAIRMAN`
  требуют `isMember = true` (проверка в Zod-схеме и в `UsersService.updateRole`).
- **Разделение прав.** Председатель видит реестр, доверенности, документы, сводку счётчиков
  и заявки, но не имеет доступа к `/api/settings`, управлению ролями и финансам — это
  осталось только у `ADMIN`, отдельной роли с полным доступом. В панели управления у
  председателя скрыты настройки и блок управления ролями, изменён подзаголовок страницы.
- **Пакет для выбранного пайщика.** `GET /api/admin/polls/:pollId/member-evidence?userId=...`
  доступен `ADMIN`, `CHAIRMAN` и `BOARD_MEMBER`. Сервис проверяет существование пайщика,
  формирует обезличенный пакет `MemberEvidencePackage` только с его бюллетенями и фиксирует
  в `VoteAuditLog` инициатора выгрузки. В ответе нет чужих ФИО/СНИЛС/подписей, IP и журнала аудита.
- **UI.** В панели управления добавлен раздел «Пакеты документов пайщиков»: выбор пайщика
  и голосования, затем одна строка действий `EvidenceActions` с `targetUserId` (JSON/PDF/
  открыть/ZIP). Переключатель «Мой / Полный пакет» в этом режиме скрыт.
- **Seed и мелочи.** Добавлен демо-пользователь `chairman@gsk.local`; старый `ADMIN`
  переименован в администратора (а не председателя); обновлены список демо-логинов на форме
  входа, `RolePill` и README. Во время проверки исправлен путь эндпоинта: в контроллере
  с префиксом `admin/polls` он был ошибочно `polls/:pollId/member-evidence` (404).
- **Проверки.** `pnpm typecheck` и `pnpm build` проходят. Через API подтверждено: председатель
  получает `403` на настройки, но `200` на реестр/доверенности/пакеты; пакет для пайщика
  доступен трём ролям и содержит только его бюллетени; обычный пайщик получает `403`;
  назначение `CHAIRMAN` не-члену отклоняется. В браузере проверены селекты и одна строка
  кнопок в новом разделе.

## 2026-11-25 11:26:21 +0300 — fix: deduplicate evidence actions with package switch

Исправлено дублирование строк кнопок выгрузки доказательств у правления и администратора.

- Причина: для `ADMIN`/`BOARD_MEMBER` одновременно рендерились `EvidenceActions` для «Моего
  пакета» и для «Полного пакета», поэтому на каждое голосование приходилось по две строки
  `JSON / Скачать PDF / Открыть PDF / Архив`.
- `EvidenceActions` теперь управляет выбранным типом пакета сам и отображает **одну** строку
  действий. Для пользователей с доступом к полному пакету над кнопками появился переключатель
  «Мой пакет / Полный пакет»; для обычного пайщика переключатель скрыт.
- Кэш пакетов хранится по обоим типам, поэтому переключение не вызывает повторную загрузку.
- Обновлён README: описана одна строка действий и переключатель.
- Проверено: `pnpm typecheck` и `pnpm build` проходят; в браузере на два голосования теперь
  ровно две кнопки «Скачать PDF» (по одной на карточку), переключатель «Полный пакет» работает
  и не создаёт вторую строку.

## 2026-11-25 11:20:49 +0300 — feat: PDF/ZIP evidence exports and inline voting history

Добавлены форматы выгрузки пакетов доказательств и история голосования прямо в личном кабинете.

- **PDF-генератор.** `apps/web/src/utils/evidencePdf.ts` строит два шаблона `pdfmake`:
  для пайщика (итоги, кворум, его бюллетени, проект протокола) и полный для правления/
  администратора (все бюллетени, подписи, журнал аудита, протокол). Кириллица обеспечивается
  встроенными шрифтами pdfmake. Библиотека импортируется динамически, поэтому не увеличивает
  стартовый бандл; в `vite.config.ts` поднят `maximumFileSizeToCacheInBytes` для ленивого чанка.
- **Варианты выгрузки.** Компонент `EvidenceActions` даёт четыре действия: скачать JSON,
  скачать PDF, открыть PDF в новой вкладке и скачать ZIP с обоими файлами (`jszip`).
  Пакет загружается один раз и кэшируется в компоненте.
- **История без скачивания.** `GET /api/portal/polls` теперь возвращает `hasVoted` для текущего
  пользователя (без тяжёлого пакета). Компонент `MyVotingHistory` показывает свёрнутый блок
  с бейджем «вы уже проголосовали»; при раскрытии подгружает `my-evidence` и выводит кворум
  и таблицу собственных бюллетеней.
- **Зависимости.** добавлены `pdfmake`, `jszip` и типы `@types/pdfmake`; обновлён `pnpm-lock.yaml`.
- **Проверки.** `pnpm typecheck` и `pnpm build` проходят. Через API проверен флаг `hasVoted`;
  в браузере проверены кнопки, генерация и скачивание PDF, сборка ZIP и раскрытие истории
  с таблицей голосов.

## 2026-11-25 11:05:55 +0300 — feat: add anonymized evidence package for ordinary owners

Добавлен пакет доказательств для обычного пайщика: доступ к результатам без чужих персональных данных.

- **Общий тип.** `MemberEvidencePackage` описывает обезличенные итоги, кворум, собственные
  бюллетени и текст протокола. В отличие от полного пакета, здесь нет массива `audit` и чужих
  бюллетеней с подписями.
- **API.** `GET /api/portal/polls/:pollId/my-evidence` доступен любому аутентифицированному
  пользователю с подтверждённым согласием 152-ФЗ. Возвращает:
  - вопросы и варианты с агрегированными `voteCount` и `weight` по каждому варианту;
  - общий и фактический вес, порог и факт достижения кворума;
  - только те голоса, где `voterId` или `ownerId` равен текущему пользователю, с его хешем,
    каноническим текстом, подписью и статусом проверки.
  Чужие ФИО, СНИЛС, сертификаты, IP и User-Agent в ответ не попадают — это соблюдает тайну
  голосования и требование минимизации ПДн по 152-ФЗ. Выгрузка фиксируется в `VoteAuditLog`
  действием `EVIDENCE_EXPORTED` с `userId`.
- **Рефакторинг.** Расчёт общего веса голосующих вынесен в `eligibleTotalWeight()` и
  используется обоими пакетами; полный пакет по-прежнему доступен только `ADMIN` и
  `BOARD_MEMBER` через `/api/admin/polls/:pollId/evidence`.
- **UI.** В карточке голосования появилась кнопка «Мой пакет (JSON)» для всех ролей; кнопка
  полного пакета осталась только для правления/администратора.
- **Проверки.** `pnpm typecheck` и `pnpm build` проходят. Через API проверено: у пайщика без
  голоса `myBallots` пуст и нет ключей `audit`/`ballots`; у голосовавшего виден только его
  бюллетень; `SECURITY` получает свой пакет, но `403` на полный; в браузере кнопки отображаются
  по ролям.

## 2026-11-25 10:49:34 +0300 — feat: signed ballots, audit trail and voting evidence package

Реализован контур юридически значимого голосования: подпись бюллетеня, аудит и пакет доказательств для протокола.

- **Схема БД.** Миграция `20261125074302_vote_signatures` добавляет enum'ы `SignatureMethod`,
  `SignatureVerificationMode`, `VoteAuditAction`, модели `VoteSignature` (канонический текст
  бюллетеня, SHA-256, подпись, сертификат, метка времени, ФИО/СНИЛС подписавшего, способ и режим
  проверки) и `VoteAuditLog` (принятые и отклонённые голоса, дубли, выгрузка доказательств).
  Связи добавлены к `Vote`, `Poll` и `User`.
- **Общий пакет.** `buildBallotCanonical()` формирует детерминированную строку из id голосования,
  вопроса, варианта, места, владельца, голосующего и веса; хеш считается по этой строке.
  Добавлены `ballotQuerySchema`, `castVoteSchema` (Zod) и тип `EvidencePackage`.
- **Бэкенд.** Новый модуль `VotingModule`: `GET /api/portal/polls/:pollId/ballot` возвращает
  канонический текст и хеш; `POST /api/portal/polls/:pollId/votes` проверяет статус и сроки
  голосования, ограничение `MEMBERS_ONLY`, принадлежность места, вес по
  `voteWeightMode`, совпадение хеша и подпись до записи голоса. Повторный голос даёт 409 и
  попадает в аудит. `BallotSignatureVerifier` — абстракция с мок-реализацией для разработки:
  она проверяет только структуру «конверта» и помечает результат как `verificationMode = MOCK`,
  явно указывая, что это **не** юридически значимая УКЭП. Для продакшена планируется подключение
  проверки через Госключ/ФНС, сертификат на отзыв и квалифицированную метку времени.
- **Пакет доказательств.** `GET /api/admin/polls/:pollId/evidence` (только `ADMIN`/
  `BOARD_MEMBER`) собирает вопросы и варианты, кворум (общий и фактический вес), все бюллетени
  с подписями и метаданными, журнал аудита и проект текста протокола со ссылкой на ч. 7 ст. 19
  338-ФЗ. Если использован мок, в пакет включается дисклеймер об отсутствии юридической силы.
- **Frontend.** Вкладка голосований теперь позволяет выбрать вариант и «подписать» голос
  (демонстрационный конверт с хешем), показывает результат и даёт правлению/администратору
  кнопку выгрузки пакета доказательств в JSON.
- **Ограничения.** Абстракция подписи и аудит готовы, но реальная проверка УКЭП, проголосование
  по доверенности из UI и интеграция с ЕСИА остаются в следующем спринте; телефонный вход
  остаётся удобной аутентификацией, а не подтверждением воли.
- **Проверки.** `pnpm typecheck` и `pnpm build` проходят. Через API проверены выдача бюллетеня,
  приём голоса, отказ дубликату (409) и пакет доказательств; в браузере — голосование с
  мок-подписью и появление сообщения об успехе.

## 2026-11-25 03:53:40 +0300 — refactor(web): combine phone and email login into one field

Упрощена форма входа: вместо трёх вкладок («Телефон», «Email», «Звонок») осталось две.

- Вкладка «Телефон или email» содержит одно поле для учётных данных. Способ входа
  определяется автоматически: при наличии `@` вызывается `loginEmail(...)`, иначе —
  `loginPhone(...)`; бэкенд-эндпоинты `/api/auth/login/email` и `/api/auth/login/phone`
  не изменились.
- Рядом с полем показывается бейдж «Email» или «Телефон», чтобы пользователю был виден
  выбранный способ до нажатия «Войти». Placeholder демонстрирует оба формата,
  `autoComplete` заменён с `tel`/`email` на `username`.
- Для вкладки «Звонок-сброс» введено отдельное состояние `flashPhone`: ввод email в первом
  поле больше не влияет на запрос звонка. Вторая вкладка по-прежнему запрашивает 4-значный
  код у мок-провайдера `FlashCallProvider`.
- В блоке демо-учётных данных теперь указаны и email, и телефон; в `README.md` добавлено
  пояснение, как определяется способ входа.
- Проверено: `pnpm typecheck` и `pnpm build` проходят; в браузере вход по `admin@gsk.local`
  определился как email, вход по `+79160000003` — как телефон (дошёл до модалки согласия).

## 2026-11-25 03:44:40 +03:00 — feat: initial GSK parking member portal implementation

Первая реализация проекта: полноценный каркас личного кабинета пайщика ГСК и подземного паркинга.

- **Окружение и инфраструктура.** Проверен macOS + Colima; Docker Compose CLI установлен через
  Homebrew и подключён как плагин. В `docker-compose.yml` подняты PostgreSQL 16 и MinIO с
  healthcheck'ами (`docker compose up -d --wait`). Оригинальный образ `minio/minio` удалён с
  Docker Hub, поэтому используется последний публичный образ `bitnamilegacy/minio`.
- **Монорепозиторий.** pnpm workspaces + Turborepo: `apps/api` (NestJS), `apps/web`
  (React 19 + Vite + Tailwind + `vite-plugin-pwa`), `packages/shared` (общие enum'ы ролей,
  Zod-схемы, формулы взносов/кворума и QR по ГОСТ Р 56042-2014). Добавлены `.env.example`
  для каждого приложения, конфиги TypeScript, `tsup` и `turbo.json`.
- **База данных.** Применена первая миграция `20261125001759_init` (схема из
  `apps/api/prisma/schema.prisma`). `apps/api/prisma/seed.ts` создаёт настройки
  `PER_SQM` / `BY_AREA`, 6 пользователей всех ролей (включая членов с и без ЕГРН и
  собственника-нечлена), 5 машино-мест с разной площадью, счётчики, показания, квитанции,
  два голосования, заявку, объявления и уведомления. Seed воспроизводим.
- **Авторизация по 152-ФЗ.** Три способа входа: телефон + пароль, email + пароль и
  звонок-сброс через абстрактный `FlashCallProvider` с мок-реализацией, печатающей 4-значный
  код в консоль API. Пока `pdnConsentAt == null`, защищённые эндпоинты возвращают
  `403 PDN_CONSENT_REQUIRED`, а frontend показывает модалку с непредзаполненным чекбоксом.
  Никаких зарубежных OAuth/мессенджеров.
- **RBAC.** Глобальные guards в порядке `JwtAuthGuard → ConsentGuard → RolesGuard`. Роли
  `USER`, `BOARD_MEMBER`, `ADMIN`, `SECURITY`; правление видит реестр, доверенности,
  документы и сводку счётчиков, но не имеет доступа к настройкам, финансам и ролям.
  Правило 338-ФЗ: `BOARD_MEMBER` не может быть назначен пользователю с `isMember = false`
  (проверка в Zod-схеме и в `UsersService.updateRole`).
- **Frontend.** Адаптивный кабинет с вкладками «Главная», «Счётчики», «Взносы»,
  «Голосования», «Заявки», «Объявления», «Профиль/Уведомления»; на мобильных — нижнее меню
  с учётом safe-area, на десктопе — горизонтальные вкладки. Для `ADMIN` и `BOARD_MEMBER`
  добавлена панель управления с разным объёмом прав. PWA-манифест и service worker
  генерируются `vite-plugin-pwa`, иконки — скриптом `pnpm --filter @gsk/web icons`.
- **Проверки.** `pnpm typecheck` и `pnpm build` проходят; API и UI проверены вручную,
  включая вход, согласие, запрет ролей и отображение панели управления.
