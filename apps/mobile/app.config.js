/**
 * Expo config instead of a static app.json: version and build number come from
 * the GitHub release, so creating a release never changes source files.
 * scripts/release.sh writes the tag `vMAJOR.MINOR.PATCH` and a build marker
 * into the release body; the workflows pass both as environment variables.
 */
const { appName } = require('./brand.json');

const rawVersion = process.env.RELEASE_VERSION ?? '1.0.0';
const version = rawVersion.replace(/^v/, '');
const buildRaw = Number.parseInt(process.env.RELEASE_BUILD ?? '1', 10);
const build = Number.isInteger(buildRaw) && buildRaw > 0 ? buildRaw : 1;

module.exports = {
  expo: {
    // Expo derives the Xcode project and scheme from `name`; keep it ASCII
    // so CI always gets `mydemoparking.xcworkspace`. Display name is set below.
    name: 'mydemoparking',
    slug: 'gsk-parking-mobile',
    version,
    orientation: 'portrait',
    userInterfaceStyle: 'light',
    scheme: 'gskparking',
    plugins: ['expo-router', 'expo-secure-store', 'expo-image-picker', 'expo-web-browser'],
    experiments: { typedRoutes: false },
    ios: {
      bundleIdentifier: 'ru.opengsk.mobile',
      buildNumber: String(build),
      supportsTablet: false,
      infoPlist: { CFBundleDisplayName: appName },
    },
    android: {
      package: 'ru.opengsk.mobile',
      versionCode: build,
      app_name: appName,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#2563EB',
      },
    },
    splash: {
      image: './assets/splash.png',
      resizeMode: 'contain',
      backgroundColor: '#2563EB',
    },
    icon: './assets/icon.png',
    favicon: './assets/favicon.png',
    web: { bundler: 'metro' },
  },
};
