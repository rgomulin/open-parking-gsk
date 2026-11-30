# Сборка и установка мобильного приложения без магазинов

Приложение находится в `apps/mobile` (React Native / Expo) и использует готовый REST API
и `packages/shared`. Публикация в Google Play и App Store **не планируется**: аккаунты
разработчиков не нужны. Инструкции ниже соответствуют спринтам 11.1–13.

## Общее

- `EXPO_PUBLIC_API_URL` — адрес API (например `https://opengsk.ru/api`). Токен хранится
  в `expo-secure-store`, а не в `localStorage`.
- Bundle/package identifier задаётся до первой установки и больше не меняется: для Android
  это `android.package`, для iOS — `ios.bundleIdentifier`. Смена идентификатора означает
  для системы новое приложение.
- Версию и build number задаёт `apps/mobile/app.config.js` из переменных `RELEASE_VERSION`
  и `RELEASE_BUILD`, которые воркфлоу берут из GitHub-релиза; исходники при релизе не меняются.
- Уведомления приходят опросом API; Web Push и SSE в нативном приложении не работают.
- Приложение использует Expo SDK 53 / React Native 0.79: на машине с Xcode 16.2 SDK 56+
  не собирается (ему нужен Xcode 26.4 и Swift 6.2).
- `pnpm-workspace.yaml` задаёт `nodeLinker: hoisted` — Metro и `@expo/cli` рассчитывают на
  плоский `node_modules`. После смены nodeLinker один раз выполните `pnpm db:generate`,
  иначе Prisma Client окажется без сгенерированных типов.

## macOS: разработка и проверка без Android Studio (спринт 11.1, реализовано)

Весь код приложения пишется и проверяется на Mac. Xcode нужен только для iOS-симулятора;
Android Studio, Gradle, `adb` и аккаунты разработчиков на этом этапе не нужны.

```bash
cp apps/mobile/.env.example apps/mobile/.env   # задать EXPO_PUBLIC_API_URL
pnpm --filter @gsk/mobile typecheck
cd apps/mobile
LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 npx expo run:ios --port 8082
```

`LANG` необходим CocoaPods: без UTF-8 `pod install` падает с `Encoding::CompatibilityError`.
Порт 8082 используется, если 8081 уже занят другим сервером. Симуляторная сборка
**не подписывается**, поэтому Apple-аккаунт не требуется — это отличается от установки
на физический iPhone (спринт 13). Проверяются вход, счётчики, квитанции и ГОСТ-QR;
подключение к готовому API идёт через `EXPO_PUBLIC_API_URL`.

Если `expo run:ios` завершился ошибкой `osascript` при активации окна Симулятора (нет
прав на автоматизацию), приложение уже установлено. Можно поднять Metro отдельно:

```bash
cd apps/mobile
CI=1 npx expo start --port 8082
# в другом терминале, с правильным UDID симулятора:
xcrun simctl launch booted ru.opengsk.mobile \
  -EXDevMenuIsOnboardingFinished 1 -EXDevMenuShowsAtLaunch 0 \
  -EXDevMenuScriptURL 'http://<ip-машины>:8082'
```

Важно: `localhost` внутри симулятора — это сам симулятор, поэтому API и Metro нужно
указывать по сетевому IP машины (или публичному домену), а не `127.0.0.1`.

## Сборка в GitHub Actions при публикации релиза

Два воркфлоу запускаются на событии `release: published` и вручную через `workflow_dispatch`:

- `.github/workflows/build-android.yml` — `ubuntu-latest`, JDK 17, `expo prebuild --platform android`
  и `./gradlew assembleRelease`. Готовый `app-release.apk` загружается как артефакт и
  прикрепляется к релизу через `gh release upload`.
- `.github/workflows/build-ios-simulator.yml` — `macos-15` (Xcode 16.2/16.4 на образе),
  `expo prebuild --platform ios --clean`, затем `xcodebuild` с
  `-destination 'generic/platform=iOS Simulator'` и `CODE_SIGNING_ALLOWED=NO`. Подпись,
  Apple ID и TestFlight не нужны. Архив `.app` (`opengsk-ios-simulator.zip`) тоже
  прикрепляется к релизу.

Для обоих воркфлоу важны `nodeLinker: hoisted` (уже в `pnpm-workspace.yaml`), Node 20.19.5,
`LANG=en_US.UTF-8` на macOS и `EXPO_PUBLIC_API_URL=https://opengsk.ru/api`.

### Установка на свой iPhone без локальной сборки

Третий воркфлоу `.github/workflows/build-ios-device-unsigned.yml` собирает **device**-билд
(`-sdk iphoneos`, `CODE_SIGNING_ALLOWED=NO`, без подписи) и прикрепляет к релизу
`opengsk-ios-device-unsigned.zip`. Симуляторный `.app` для этой цели не подходит: он
скомпилирован под `iphonesimulator`, и подпись не меняет архитектуру и SDK.

Локальная подпись и установка (без сборки на Mac):

```bash
export IOS_DEVICE_UDID='<UDID телефона из xcrun devicectl list devices>'
scripts/sign-ios-device.sh mobile-1.0.0
```

Скрипт скачивает архив через `gh release download`, копирует provisioning profile в
`.app`, извлекает entitlements из профиля, подписывает `codesign --force --deep`
и ставит приложение через `xcrun devicectl device install app`.

Одноразовая подготовка Personal Team (бесплатный Apple ID): войдите в Xcode под своим
Apple ID и один раз запустите любое приложение на телефоне — Xcode создаст сертификат
`Apple Development` и provisioning profile для `ru.opengsk.mobile` с UDID устройства.
Профили Personal Team живут 7 дней, поэтому раз в неделю нужно обновлять профиль
в Xcode и повторять подпись. На телефоне ещё раз нужно доверить сертификат:
**Settings → General → VPN & Device Management**. Remote push с личным аккаунтом
недоступен.

## Нумерация релизов

- Тег: `vMAJOR.MINOR.PATCH` (например `v1.0.0`). Старые теги `sprint-*` остаются как
  историческая разметка спринтов и в нумерации релизов не участвуют.
- Build number — монотонно растущее целое (старт `1`). Он пишется в скрытый маркер
  `<!-- gsk-build: N -->` в теле релиза; воркфлоу читают его и передают в `app.config.js`
  как `ios.buildNumber` и `android.versionCode`.
- По умолчанию при каждом релизе увеличивается **minor** и обнуляется patch:
  `v1.0.0 → v1.1.0 → v1.2.0`. Явно указанный номер (`1.3.0`) используется как есть.
  Для багфикса, который всё равно собирает бинарник, используйте patch (`v1.1.1`).
  MAJOR (`v2.0.0`) — для несовместимых изменений.
- Build number увеличивается **на каждом** релизе, включая patch.

Скрипт `scripts/release.sh [commit-or-tag] [version]`:

```bash
scripts/release.sh                       # HEAD → v1.1.0, build +1
scripts/release.sh HEAD 1.2.0             # явная версия
scripts/release.sh sprint-13 1.3.0        # релиз от существующего тега
```

Скрипт создаёт аннотированный тег на указанном коммите, **спрашивает подтверждение**,
пушает только этот тег и публикует GitHub Release. Флаг `--yes` пропускает вопрос.
Воркфлоу затем прикрепляют к релизу APK и iOS-архивы.

Пока изменения не запушены в `main`, релиз соберёт старую версию кода — перед созданием
релиза нужно запросить пуш. Симуляторный `.app` нельзя установить на физический iPhone
(для этого нужна device-сборка и подпись Personal Team).

## Android: APK без аккаунта разработчика (спринт 11.2)

### Вариант A — EAS Build (нужен только бесплатный аккаунт Expo)

Это не аккаунт разработчика магазина. В `eas.json` используется профиль `apk`:

```json
{
  "build": {
    "apk": {
      "distribution": "internal",
      "android": { "buildType": "apk" }
    }
  }
}
```

```bash
cd apps/mobile
npx eas-cli login          # бесплатный аккаунт expo.dev
npx eas-cli build -p android --profile apk
```

EAS создаёт и хранит keystore. После сборки на странице билда есть QR/ссылка на `.apk`.
`eas submit` и Google Play не используются.

### Вариант B — полностью локально, без аккаунтов

Нужны Android Studio, JDK и устройство/эмулятор:

```bash
cd apps/mobile
npx expo run:android
```

Для установки готового APK:

```bash
adb install path/to/app.apk
```

На телефоне один раз разрешите «Install unknown apps» для браузера или файлового
менеджера, откуда открывается APK. Play Protect может показывать предупреждение —
это нормально для стороннего APK.

## iOS: личный Apple ID без магазина

Нужны Mac с Xcode и личный Apple Account. В Xcode он отображается как **Personal Team**.
Платный Apple Developer Program, TestFlight и App Store не нужны.

1. Xcode → Settings → Apple Accounts: добавить свой Apple ID.
2. В проекте: Signing & Capabilities → автоматическая подпись и Team = Personal Team,
   уникальный Bundle Identifier.
3. Подключить iPhone по кабелю, на телефоне включить Developer Mode и доверить
   сертификат, затем:

```bash
cd apps/mobile
npx expo run:ios --device
```

Ограничения бесплатной подписи (по данным Apple):

- приложение перестаёт запускаться через **7 дней** с момента выпуска provisioning profile;
- до 3 зарегистрированных устройств, до 10 App ID и до 3 приложений на устройство;
- недоступны remote push, In-App Purchase, Sign in with Apple, iCloud, NFC, Apple Pay,
  TestFlight и App Store.

Поэтому раз в неделю приложение нужно пересобрать и переустановить: подключить телефон,
выполнить `npx expo run:ios --device`, открыть приложение и проверить загрузку данных.
EAS-облачная сборка для физического iPhone требует платной подписки и здесь не применяется;
для симулятора Apple-аккаунт не нужен.

## Что проверить после установки

- Вход по телефону/email и эмуляция звонка-сброса.
- Модалка согласия 152-ФЗ и ссылки на документы.
- Список мест, показания счётчиков, квитанции с ГОСТ-QR.
- Дальше по спринтам: голосования, доверенности, заявки с фото, авто, нарушения,
  уведомления.
