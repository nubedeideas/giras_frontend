import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import { transformHtmlTemplate } from '@unhead/vue/server'
import { includedRoutesFor } from './src/prerenderRoutes'
import { blogPlugin } from './vite-plugins/blog'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  // Blog (spec 2026-12-14-blog-markdown): los borradores solo existen en `pnpm dev`.
  plugins: [
    vue(),
    blogPlugin({ includeDrafts: mode === 'development' }),
    // PWA del TM (spec 2026-12-21-pwa-spec §4.2): SW propio (src/sw.ts) con la lista de precache
    // inyectada. Sin <script> de registro ni manifest generado: el HTML prerenderizado no cambia
    // (golden) y el manifest es public/site.webmanifest. El registro lo hace src/pwa/register.ts
    // desde AppLayout. vite-ssg vuelve a generar el SW tras prerenderizar, así que la revisión
    // de index.html del precache es la del HTML final (lo comprueba scripts/check-dist.mjs).
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      manifest: false,
      devOptions: { enabled: false },
      injectManifest: {
        globPatterns: [
          'index.html',
          'assets/app-*.{js,css}',
          'assets/AppLayout-*.{js,css}',
          'assets/DashboardView-*.js',
          'assets/LoginView-*.js',
          'assets/MagicLinkView-*.js',
          'assets/auth-*.js',
          'assets/apiClient-*.js',
          'assets/luxon-*.js',
          'assets/es.app-*.js',
          'assets/en.app-*.js',
          // `es.public` va dentro del entry (app-*.js); solo `en.public` tiene chunk propio.
          'assets/en.public-*.js',
          'web-app-manifest-*.png',
          'pwa/*.png',
          'favicon.svg',
        ],
        globIgnores: ['**/blog/**', '**/crew/**', '**/404/**', '**/video/**', '**/bimi/**'],
        maximumFileSizeToCacheInBytes: 600 * 1024,
      },
    }),
  ],
  // vue-i18n solo con la Composition API (createI18n usa legacy: false): fuera el código de la
  // API legacy y de devtools del bundle (≈ 2,9 KB br en el entry, spec 2026-12-14-landing-ligera
  // §4.2). FULL_INSTALL sigue en true por el componente <i18n-t>.
  define: {
    __VUE_I18N_FULL_INSTALL__: true,
    __VUE_I18N_LEGACY_API__: false,
    __INTLIFY_PROD_DEVTOOLS__: false,
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  preview: {
    allowedHosts: ['giras.pro', 'www.giras.pro'],
    port: 4173,
    host: true,
  },
  ssgOptions: {
    // Only prerender the public marketing/content routes — everything else needs a live
    // session (dashboard) or is a transient redirect target (auth callbacks), neither of
    // which makes sense as a static snapshot.
    // `paths` son las rutas del router: de ahí salen los artículos del blog (/blog/<slug>).
    includedRoutes(paths) {
      // Lista compartida con el script de arranque de index.html (src/prerenderRoutes.ts).
      return includedRoutesFor(paths)
    },
    // "nested" writes e.g. dist/soporte/index.html instead of dist/soporte.html — required
    // for a standard SPA-fallback static host (nginx `try_files $uri $uri/ /index.html`) to
    // actually serve the prerendered file instead of falling through to the SPA shell.
    dirStyle: 'nested',
    // vite-ssg does not inject @unhead/vue's collected tags into the rendered HTML on its
    // own — main.ts exposes the per-request head client on the shared context (ctx.head) so
    // this hook can merge it into the output (title, meta, canonical, OG, JSON-LD, etc).
    async onPageRendered(_route, renderedHTML, appCtx) {
      if (!appCtx.head) return renderedHTML
      return transformHtmlTemplate(appCtx.head, renderedHTML)
    },
  },
}))
