import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import { blogPlugin } from './vite-plugins/blog'

// Config separada de vite.config.ts para no arrastrar las opciones de vite-ssg (ssgOptions,
// onPageRendered) al runner de tests.
export default defineConfig({
  // Módulos virtuales del blog con los artículos de prueba (src/test/blog-fixtures), no con lo que
  // haya en content/blog esa semana: el router los importa en muchos tests.
  plugins: [
    vue(),
    blogPlugin({
      contentDir: 'src/test/blog-fixtures',
      includeDrafts: false,
      checkCovers: false,
      emitFeeds: false,
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Módulo virtual de vite-plugin-pwa: solo existe en el build (spec PWA §4.7).
      'virtual:pwa-register': fileURLToPath(
        new URL('./src/test/stubs/pwa-register.ts', import.meta.url)
      ),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.spec.ts'],
    restoreMocks: true,
    unstubGlobals: true,
    // Precarga todos los textos en el singleton de i18n (la app los carga por bloques).
    setupFiles: ['src/test/setupI18n.ts'],
    env: {
      VITE_API_URL: 'http://api.test/api',
    },
  },
})
