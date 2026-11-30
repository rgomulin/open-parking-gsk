// Expo SDK 52+ поддерживает pnpm-монорепозиторий автоматически:
// watchFolders и resolver.nodeModulesPaths задавать не нужно.
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
