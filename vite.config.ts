import { defineConfig, type HtmlTagDescriptor } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { privateCamera } from './scripts/camera/private.ts';
import { splashTags } from './scripts/splash.mjs';

// GitHub Pages отдаёт сайт из /<имя репозитория>/
const base = process.env.BASE_PATH ?? '/podhod/';

export default defineConfig({
  base,
  // 3D-движок (three.js) — отдельный файл ~560 КБ, грузится только когда нужен атлет.
  build: { chunkSizeWarningLimit: 700 },
  // Библиотеку камеры не собираем заранее: из неё вырезается отправка статистики.
  optimizeDeps: { exclude: ['@mediapipe/tasks-vision'] },
  plugins: [
    react(),
    privateCamera(),
    { name: 'splash', transformIndexHtml: () => splashTags(base) as HtmlTagDescriptor[] },
    VitePWA({
      // Новая версия скачивается и ждёт, а включает её src/update.ts: не посреди тренировки.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Подход',
        short_name: 'Подход',
        description: 'Личный тренер: одно действие на сегодня',
        lang: 'ru',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F4F3EF',
        theme_color: '#F4F3EF',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,bin}'],
        // Файлы камеры (19 МБ) скачиваются отдельно и только когда её включают.
        // Заставки iPhone берёт сам, когда ставят на экран «Домой».
        globIgnores: ['**/vision_wasm*', '**/*.task', '**/splash/*', '**/licenses/*'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { host: true, port: 5173 },
  preview: { port: 4173 },
});
