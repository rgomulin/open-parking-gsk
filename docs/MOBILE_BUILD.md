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
- При каждом новой сборке для установки увеличивайте `version` и `buildNumber` в `app.json`.
- Уведомления приходят опросом API; Web Push и SSE в нативном приложении не работают.

## macOS: разработка и проверка без Android Studio (спринт 11.1)

Весь код приложения пишется и проверяется на Mac. Xcode нужен только для iOS-симулятора;
Android Studio, Gradle, `adb` и аккаунты разработчиков на этом этапе не нужны.

```bash
cd apps/mobile
npx expo run:ios          # собрать и запустить на iOS-симуляторе
```

Симуляторная сборка **не подписывается**, поэтому Apple-аккаунт не требуется — это
отличается от установки на физический iPhone (спринт 13). Проверяются вход, счётчики,
квитанции и ГОСТ-QR; подключение к готовому API идёт через `EXPO_PUBLIC_API_URL`.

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
