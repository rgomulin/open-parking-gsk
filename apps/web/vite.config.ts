import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  // GitHub Pages раздаёт приложение из подпапки /<repo-name>/.
  const env = loadEnv(mode, '.', 'VITE_');
  const rawBase = env.VITE_BASE_PATH || '/';
  const base = rawBase === '/' ? '/' : `${rawBase.replace(/\/+$/, '')}/`;

  return {
    base,
    plugins: [
      react(),
      VitePWA({
        // Кастомный service worker: precache + push/notificationclick из src/sw.ts.
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        // Обновления предлагаем пользователю баннером, а не перезагружаем страницу сами.
        registerType: 'prompt',
        // Регистрацию вызываем в main.tsx через useRegisterSW, чтобы показывать баннер.
        injectRegister: false,
        includeAssets: ['favicon.svg', 'icon-192.png', 'icon-512.png'],
        manifest: {
          name: 'Личный кабинет пайщика ГСК',
          short_name: 'ГСК Паркинг',
          description: 'Личный кабинет пайщика и система управления подземным паркингом',
          lang: 'ru',
          start_url: base,
          scope: base,
          display: 'standalone',
          background_color: '#f8fafc',
          theme_color: '#1d4ed8',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
          // Быстрые действия из иконки на домашнем экране (с учётом базы GitHub Pages).
          shortcuts: [
            {
              name: 'Передать показания',
              short_name: 'Счётчики',
              url: `${base}meters`,
            },
            {
              name: 'Мои квитанции',
              short_name: 'Квитанции',
              url: `${base}invoices`,
            },
          ],
        },
        // Свой service worker: precache + обработка push/notificationclick.
        // registerType: 'prompt' и ручной registerSW в main.tsx сохраняем без изменений.
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
          // pdfmake с шрифтами — отдельный ленивый чанк, он больше 2 MiB.
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
      }),
    ],
    server: { host: true, port: 5173 },
  };
});
