import { describe, expect, it } from 'vitest'
import {
  dynamicSpecifiers,
  reachable,
  resolve,
  sources,
  staticSpecifiers,
} from './importGraph'

// Grafo de imports estáticos sin build (spec 2026-12-14-landing-ligera, §6.1, F1 y F2): lo que se
// alcanza desde `main.ts` acaba en el chunk de entrada que descarga cualquier página pública.
// Solo se siguen imports estáticos; `import type` e `import()` no cuentan. El lector está en
// test/importGraph.ts.

/** Rutas de producción alcanzadas que caen en alguno de los prohibidos. */
function forbiddenIn(graph: Set<string>, forbidden: (f: string) => boolean) {
  return [...graph].filter(forbidden).sort()
}

const isStore = (f: string) => f.startsWith('/src/stores/')
const isLuxon = (f: string) => f === 'pkg:luxon'
const isApiClient = (f: string) => f === '/src/utils/apiClient.ts'
const isAppLayout = (f: string) => f === '/src/layouts/AppLayout.vue'
const isAppComposable = (f: string) =>
  f.startsWith('/src/composables/') && f !== '/src/composables/useConsent.ts'

describe('lector del grafo', () => {
  it('distingue imports estáticos de tipos e import() dinámicos', () => {
    const code = [
      "import { a } from './a'",
      "import type { B } from './b'",
      "import { type C, type D } from './c'",
      "import { type E, f } from './e'",
      "export type G = { x: 1 }",
      "import H from '@/h'",
      "export { i } from './i'",
      "import './side.css'",
      "const lazy = () => import('./lazy')",
      '// import { nope } from "./comment"',
      'import {',
      '  multi,',
      '  line,',
      "} from 'pkg'",
    ].join('\n')
    expect(staticSpecifiers(code)).toEqual(['./a', './e', '@/h', './i', './side.css', 'pkg'])
    expect(dynamicSpecifiers(code)).toEqual(['./lazy'])
  })

  it('control positivo: AppLayout sí alcanza la store de sesión, luxon y apiClient', () => {
    const graph = reachable('/src/layouts/AppLayout.vue')
    expect(graph.has('/src/stores/auth.ts')).toBe(true)
    expect(graph.has('pkg:luxon')).toBe(true)
    expect(graph.has('/src/utils/apiClient.ts')).toBe(true)
  })

  it('control positivo: main.ts alcanza App, el router, i18n y la landing no (es perezosa)', () => {
    const graph = reachable('/src/main.ts')
    expect(graph.has('/src/App.vue')).toBe(true)
    expect(graph.has('/src/router/index.ts')).toBe(true)
    expect(graph.has('/src/i18n/index.ts')).toBe(true)
    expect(graph.has('/src/utils/sessionKeys.ts')).toBe(true)
    expect(graph.has('/src/views/LandingView.vue')).toBe(false)
  })
})

describe('chunk de entrada (F1)', () => {
  const graph = reachable('/src/main.ts')

  it('main.ts no alcanza ninguna store', () => {
    expect(forbiddenIn(graph, isStore)).toEqual([])
  })

  it('main.ts no alcanza luxon', () => {
    expect(forbiddenIn(graph, isLuxon)).toEqual([])
  })

  it('main.ts no alcanza apiClient ni AppLayout', () => {
    expect(forbiddenIn(graph, (f) => isApiClient(f) || isAppLayout(f))).toEqual([])
  })

  it('main.ts no alcanza composables de la app (salvo useConsent)', () => {
    expect(forbiddenIn(graph, isAppComposable)).toEqual([])
  })
})

describe('páginas públicas (F1)', () => {
  it.each([
    '/src/views/LandingView.vue',
    '/src/views/TourManagersLandingView.vue',
    '/src/views/NotFoundView.vue',
    '/src/views/SupportView.vue',
    '/src/views/TermsView.vue',
    '/src/views/PrivacyView.vue',
    '/src/views/BlogIndexView.vue',
    '/src/views/BlogPostView.vue',
    '/src/views/BlogAuthorView.vue',
    '/src/views/FeaturesHubView.vue',
    '/src/views/FeaturePageView.vue',
    '/src/layouts/PublicLayout.vue',
  ])('%s no alcanza stores, luxon ni AppLayout', (root) => {
    const graph = reachable(root)
    expect(forbiddenIn(graph, (f) => isStore(f) || isLuxon(f) || isAppLayout(f))).toEqual([])
  })
})

// F2: los textos van por bloques (i18n/index.ts). En el entry solo entra `es.public`.
const isMessagesAggregator = (f: string) => f === '/src/i18n/es.ts' || f === '/src/i18n/en.ts'
const isLazyMessages = (f: string) =>
  /^\/src\/i18n\/(es|en)\.(app|pages|marketing|content)\.ts$/.test(f) ||
  f === '/src/i18n/en.public.ts'
const isProduction = (f: string) => !f.endsWith('.spec.ts') && !f.startsWith('/src/test/')

describe('chunk de entrada (F2)', () => {
  const graph = reachable('/src/main.ts')

  it('control positivo: main.ts alcanza los textos `public` en español', () => {
    expect(graph.has('/src/i18n/es.public.ts')).toBe(true)
  })

  it('main.ts no alcanza los agregadores es.ts/en.ts', () => {
    expect(forbiddenIn(graph, isMessagesAggregator)).toEqual([])
  })

  it('main.ts no alcanza los bloques perezosos (app, pages, marketing, content, en.public)', () => {
    expect(forbiddenIn(graph, isLazyMessages)).toEqual([])
  })

  it('control positivo: el detector reconoce los bloques marketing y content', () => {
    expect(isLazyMessages('/src/i18n/es.marketing.ts')).toBe(true)
    expect(isLazyMessages('/src/i18n/es.content.ts')).toBe(true)
    expect(isLazyMessages('/src/i18n/es.public.ts')).toBe(false)
  })

  it('la portada y /tour-managers no importan el bloque marketing de forma estática', () => {
    for (const root of ['/src/views/LandingView.vue', '/src/views/TourManagersLandingView.vue']) {
      expect(forbiddenIn(reachable(root), isLazyMessages)).toEqual([])
    }
  })

  it('ningún archivo de producción importa los agregadores (ni con import())', () => {
    const offenders = Object.keys(sources)
      .filter(isProduction)
      .filter((file) =>
        [...staticSpecifiers(sources[file]), ...dynamicSpecifiers(sources[file])].some((spec) => {
          const dep = resolve(file, spec)
          return dep !== null && isMessagesAggregator(dep)
        })
      )
    expect(offenders).toEqual([])
  })

  it('control positivo: los specs sí pueden importar los agregadores', () => {
    const file = '/src/i18n/i18n.spec.ts'
    expect(staticSpecifiers(sources[file]).map((s) => resolve(file, s))).toContain(
      '/src/i18n/es.ts'
    )
  })
})

// Blog (spec 2026-12-14-blog-markdown): el router lleva al entry el mapa de loaders de los
// artículos (`virtual:blog/routes`) y `blog/routes.ts`; nada del build (markdown-it, yaml).
describe('chunk de entrada (blog)', () => {
  const graph = reachable('/src/main.ts')
  const isBlogBuild = (f: string) =>
    f.startsWith('/src/blog/build/') || f === 'pkg:markdown-it' || f === 'pkg:yaml'

  it('control positivo: main.ts alcanza las rutas del blog y su módulo virtual', () => {
    expect(graph.has('/src/blog/routes.ts')).toBe(true)
    expect(graph.has('pkg:virtual:blog')).toBe(true)
  })

  it('main.ts no alcanza el build del blog ni sus vistas', () => {
    expect(forbiddenIn(graph, isBlogBuild)).toEqual([])
    expect(graph.has('/src/views/BlogIndexView.vue')).toBe(false)
    expect(graph.has('/src/views/BlogPostView.vue')).toBe(false)
    expect(graph.has('/src/views/BlogAuthorView.vue')).toBe(false)
  })

  it('main.ts no alcanza los datos de los autores (nombre y bio van en la vista perezosa)', () => {
    expect(graph.has('/src/blog/authors.ts')).toBe(false)
  })

  it.each([
    '/src/views/LandingView.vue',
    '/src/views/TourManagersLandingView.vue',
    '/src/views/SupportView.vue',
  ])('%s no alcanza src/blog/ (el JSON-LD del blog vive en blog/structuredData)', (root) => {
    expect(forbiddenIn(reachable(root), (f) => f.startsWith('/src/blog/'))).toEqual([])
  })

  it('control positivo: BlogPostView sí alcanza src/blog/structuredData.ts', () => {
    expect(reachable('/src/views/BlogPostView.vue').has('/src/blog/structuredData.ts')).toBe(true)
  })

  it('ningún archivo del cliente usa `longOffset` (Safari < 15.4 lanza RangeError)', () => {
    const offenders = Object.keys(sources)
      .filter(isProduction)
      .filter((f) => !f.startsWith('/src/blog/build/'))
      .filter((f) => sources[f].includes('longOffset'))
    expect(offenders).toEqual([])
  })

  it('las vistas del blog tampoco alcanzan el build (ni con import())', () => {
    for (const root of [
      '/src/views/BlogIndexView.vue',
      '/src/views/BlogPostView.vue',
      '/src/views/BlogAuthorView.vue',
    ]) {
      expect(forbiddenIn(reachable(root, { dynamic: true }), isBlogBuild)).toEqual([])
    }
  })
})

// Funcionalidades (spec 2026-12-22-contenidos-web §4.4 y §6): el catálogo, su JSON-LD y las vistas
// van en chunks propios; el router repite las rutas a mano para no importar el catálogo.
describe('chunk de entrada (funcionalidades)', () => {
  const graph = reachable('/src/main.ts')

  it('main.ts no alcanza src/features/ ni las vistas de funcionalidades', () => {
    expect(forbiddenIn(graph, (f) => f.startsWith('/src/features/'))).toEqual([])
    expect(graph.has('/src/views/FeaturesHubView.vue')).toBe(false)
    expect(graph.has('/src/views/FeaturePageView.vue')).toBe(false)
  })

  it('control positivo: FeaturePageView alcanza el catálogo y su JSON-LD', () => {
    const view = reachable('/src/views/FeaturePageView.vue')
    expect(view.has('/src/features/catalog.ts')).toBe(true)
    expect(view.has('/src/features/structuredData.ts')).toBe(true)
  })

  it.each(['/src/views/FeaturesHubView.vue', '/src/views/FeaturePageView.vue'])(
    '%s no alcanza src/blog/ ni los bloques de textos de forma estática',
    (root) => {
      const view = reachable(root)
      expect(forbiddenIn(view, (f) => f.startsWith('/src/blog/'))).toEqual([])
      expect(forbiddenIn(view, isLazyMessages)).toEqual([])
    }
  )
})

// PWA (spec 2026-12-21-pwa-spec §4.7): en el entry solo entra `pwa/installCapture.ts`. El registro
// del SW (workbox-window, módulo virtual de vite-plugin-pwa), la sesión y el push van diferidos.
describe('chunk de entrada (PWA)', () => {
  const graph = reachable('/src/main.ts')
  const isDeferredPwa = (f: string) =>
    f === 'pkg:virtual:pwa-register' ||
    f === 'pkg:workbox-window' ||
    f.startsWith('pkg:workbox-') ||
    f === '/src/pwa/register.ts' ||
    f === '/src/pwa/session.ts' ||
    f === '/src/composables/usePushSubscription.ts' ||
    f === '/src/sw.ts'

  it('control positivo: main.ts alcanza installCapture', () => {
    expect(graph.has('/src/pwa/installCapture.ts')).toBe(true)
  })

  it('control positivo: pwa/register.ts sí alcanza el módulo virtual de registro', () => {
    expect(reachable('/src/pwa/register.ts').has('pkg:virtual:pwa-register')).toBe(true)
  })

  it('main.ts no alcanza el registro del SW, workbox, la sesión ni el push', () => {
    expect(forbiddenIn(graph, isDeferredPwa)).toEqual([])
  })

  it('installCapture no importa nada', () => {
    expect(staticSpecifiers(sources['/src/pwa/installCapture.ts'])).toEqual([])
  })

  it('AppLayout carga el push (usePushSubscription) solo con import()', () => {
    const graph = reachable('/src/layouts/AppLayout.vue')
    expect(graph.has('/src/composables/usePushSubscription.ts')).toBe(false)
    expect(dynamicSpecifiers(sources['/src/layouts/AppLayout.vue'])).toContain(
      '@/composables/usePushSubscription'
    )
  })

  it('el SW alcanza swHandlers y no arrastra la app (stores, apiClient, vue)', () => {
    const graph = reachable('/src/sw.ts')
    expect(graph.has('/src/pwa/swHandlers.ts')).toBe(true)
    // Solo la regla de rutas (pura, sin imports) para elegir la ventana del clic en un push.
    expect(staticSpecifiers(sources['/src/pwa/swHandlers.ts'])).toEqual(['./spaRoutes'])
    expect(staticSpecifiers(sources['/src/pwa/spaRoutes.ts'])).toEqual([])
    expect(forbiddenIn(graph, (f) => isStore(f) || isApiClient(f) || f === 'pkg:vue')).toEqual([])
  })

  it('AppLayout carga pwa/register.ts solo con import()', () => {
    expect(reachable('/src/layouts/AppLayout.vue').has('/src/pwa/register.ts')).toBe(false)
    expect(dynamicSpecifiers(sources['/src/layouts/AppLayout.vue'])).toContain('@/pwa/register')
  })

  it.each([
    '/src/views/LandingView.vue',
    '/src/views/TourManagersLandingView.vue',
    '/src/layouts/PublicLayout.vue',
    '/src/App.vue',
  ])('%s no registra el SW (ni con import())', (root) => {
    expect(reachable(root, { dynamic: true }).has('/src/pwa/register.ts')).toBe(false)
  })
})

// Wallet (spec W5 §4.2): `/w/` es pública y perezosa. `src/wallet/` solo lo usan la vista y su
// componente, y el QR (`uqr`) llega con import() solo en escritorio.
describe('chunk de entrada (Wallet)', () => {
  const graph = reachable('/src/main.ts')
  const isWallet = (f: string) => f.startsWith('/src/wallet/') || f === 'pkg:uqr'

  it('main.ts no alcanza src/wallet/ ni uqr', () => {
    expect(forbiddenIn(graph, isWallet)).toEqual([])
  })

  it('CrewWalletView no alcanza uqr de forma estática; CrewWalletPass lo carga con import()', () => {
    expect(reachable('/src/views/CrewWalletView.vue').has('pkg:uqr')).toBe(false)
    expect(dynamicSpecifiers(sources['/src/components/crew/CrewWalletPass.vue'])).toContain('uqr')
  })

  it('src/wallet/ solo se importa desde CrewWalletView y CrewWalletPass', () => {
    const importers = Object.keys(sources)
      .filter(isProduction)
      .filter((file) => !file.startsWith('/src/wallet/'))
      .filter((file) =>
        [...staticSpecifiers(sources[file]), ...dynamicSpecifiers(sources[file])].some((spec) => {
          const dep = resolve(file, spec)
          return dep !== null && dep.startsWith('/src/wallet/')
        })
      )
      .sort()
    expect(importers).toEqual([
      '/src/components/crew/CrewWalletPass.vue',
      '/src/views/CrewWalletView.vue',
    ])
  })
})
