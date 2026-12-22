import { describe, expect, it } from 'vitest'
import { routes } from '@/router'
import { reachable, sources, stripComments } from '@/test/importGraph'
import es from './es'
import en from './en'
import esPublic from './es.public'
import esPages from './es.pages'
import esApp from './es.app'
import enPublic from './en.public'
import enPages from './en.pages'
import enApp from './en.app'
import esMarketing from './es.marketing'
import enMarketing from './en.marketing'
import esContent from './es.content'
import enContent from './en.content'
import {
  CONTENT_NAMESPACES,
  MARKETING_NAMESPACES,
  MESSAGE_SCOPES,
  PAGES_NAMESPACES,
  PUBLIC_NAMESPACES,
} from './scopes'

// Reparto de los textos por bloques (spec 2026-12-14-landing-ligera, §4.2 y §6.2).

function leafKeys(obj: unknown, prefix = ''): string[] {
  if (Array.isArray(obj)) return [prefix]
  if (obj && typeof obj === 'object') {
    return Object.entries(obj).flatMap(([k, v]) => leafKeys(v, prefix ? `${prefix}.${k}` : k))
  }
  return [prefix]
}

const sorted = (keys: Iterable<string>) => [...keys].sort()

const blocks = {
  es: {
    public: esPublic,
    pages: esPages,
    app: esApp,
    marketing: esMarketing,
    content: esContent,
    all: es,
  },
  en: {
    public: enPublic,
    pages: enPages,
    app: enApp,
    marketing: enMarketing,
    content: enContent,
    all: en,
  },
}

describe('bloques de textos', () => {
  it.each(['es', 'en'] as const)(
    '%s: claves de primer nivel disjuntas y su unión es el total',
    (l) => {
      const b = blocks[l]
      const parts = [b.public, b.pages, b.app, b.marketing, b.content].map((m) => Object.keys(m))
      const flat = parts.flat()
      expect(new Set(flat).size).toBe(flat.length)
      expect(sorted(flat)).toEqual(sorted(Object.keys(b.all)))
    }
  )

  const SCOPES = ['public', 'pages', 'app', 'marketing', 'content'] as const

  it('MESSAGE_SCOPES son los bloques de la tabla', () => {
    expect(sorted(MESSAGE_SCOPES)).toEqual(sorted(SCOPES))
  })

  it.each(SCOPES)('%s: mismas claves en es y en', (scope) => {
    const esKeys = new Set(leafKeys(blocks.es[scope]))
    const enKeys = new Set(leafKeys(blocks.en[scope]))
    expect([...esKeys].filter((k) => !enKeys.has(k))).toEqual([])
    expect([...enKeys].filter((k) => !esKeys.has(k))).toEqual([])
  })

  it.each(['es', 'en'] as const)('%s: las listas de namespaces son las reales', (l) => {
    expect(sorted(Object.keys(blocks[l].public))).toEqual(sorted(PUBLIC_NAMESPACES))
    expect(sorted(Object.keys(blocks[l].pages))).toEqual(sorted(PAGES_NAMESPACES))
    expect(sorted(Object.keys(blocks[l].marketing))).toEqual(sorted(MARKETING_NAMESPACES))
    expect(sorted(Object.keys(blocks[l].content))).toEqual(sorted(CONTENT_NAMESPACES))
  })
})

// ─── Uso correcto por ruta ──────────────────────────────────────────────────────────────────────
// Las páginas que solo cargan `public` (o `public` + `pages`) no pueden pintar textos de otro
// bloque: en producción saldrían como clave cruda. Se buscan en el código alcanzable desde cada
// vista (imports estáticos y dinámicos) los literales que son claves existentes y los prefijos de
// template literal (`tmLanding.pains.items.${i}`).

/** Vista de cada ruta que declara `meta.messages` (el resto carga `app`). */
const ROUTE_VIEWS: Record<string, string> = {
  landing: '/src/views/LandingView.vue',
  'tour-managers': '/src/views/TourManagersLandingView.vue',
  'not-found': '/src/views/NotFoundView.vue',
  support: '/src/views/SupportView.vue',
  terms: '/src/views/TermsView.vue',
  privacy: '/src/views/PrivacyView.vue',
  login: '/src/views/LoginView.vue',
  blog: '/src/views/BlogIndexView.vue',
  // Una ruta por artículo (`blog-post-<slug>`, src/blog/routes.ts), todas con la misma vista.
  'blog-post-*': '/src/views/BlogPostView.vue',
  // Una ruta por autor con página (`blog-author-<slug>`), todas con la misma vista.
  'blog-author-*': '/src/views/BlogAuthorView.vue',
  // Funcionalidades (spec 2026-12-22-contenidos-web §4.4): el hub y una ruta por página, todas
  // con FeaturePageView.
  features: '/src/views/FeaturesHubView.vue',
  'feature-import': '/src/views/FeaturePageView.vue',
  'feature-whatsapp': '/src/views/FeaturePageView.vue',
  'feature-daySheet': '/src/views/FeaturePageView.vue',
  'feature-portal': '/src/views/FeaturePageView.vue',
}

/** Nombre de la tabla para una ruta: los artículos y los autores del blog comparten entrada. */
const tableName = (name: string) =>
  name.startsWith('blog-post-')
    ? 'blog-post-*'
    : name.startsWith('blog-author-')
      ? 'blog-author-*'
      : name

/** Lo que pinta cualquier ruta, además de su vista. */
const SHELL = ['/src/App.vue', '/src/components/ConsentBanner.vue', '/src/layouts/PublicLayout.vue']

/**
 * La store de sesión que importa el login arrastra las stores de la app; esas solo traducen con
 * la app ya cargada. De `src/stores/` se revisa solo la de sesión.
 */
const skipAppStores = (f: string) => f.startsWith('/src/stores/') && f !== '/src/stores/auth.ts'

/**
 * Claves de otro bloque que el grafo alcanza pero que nunca se pintan en estas rutas. Cada una con
 * su motivo.
 */
const KNOWN_ELSEWHERE = new Set([
  // stores/auth.ts › loginWithGoogle: solo lo llama AuthCallbackView (/auth/callback, carga `app`).
  '/src/stores/auth.ts: googleAuth.callback.loginError',
  '/src/stores/auth.ts: googleAuth.callback.emailNotVerified',
  '/src/stores/auth.ts: googleAuth.callback.accountConflict',
])

function existsIn(messages: unknown, path: string): boolean {
  let node = messages
  for (const part of path.split('.')) {
    if (!node || typeof node !== 'object' || !(part in node)) return false
    node = (node as Record<string, unknown>)[part]
  }
  return true
}

/** Claves de textos (existentes en `es`) que aparecen en el código de un archivo. */
function keysIn(code: string): string[] {
  const text = stripComments(code)
  const literals = [...text.matchAll(/['"`]([a-zA-Z]+(?:\.\w+)+)['"`]/g)].map((m) => m[1])
  const prefixes = [...text.matchAll(/`([a-zA-Z]+(?:\.\w+)*)\.\$\{/g)].map((m) => m[1])
  return [...literals, ...prefixes].filter((k) => existsIn(es, k))
}

function keysUsedFrom(roots: string[]) {
  const files = new Set<string>()
  for (const root of roots) {
    for (const f of reachable(root, { dynamic: true, skip: skipAppStores })) files.add(f)
  }
  const out: { file: string; key: string }[] = []
  for (const file of files) {
    if (file.startsWith('pkg:') || file.startsWith('/src/i18n/')) continue
    for (const key of keysIn(sources[file])) out.push({ file, key })
  }
  return out
}

function outside(roots: string[], allowed: readonly string[]) {
  return keysUsedFrom(roots)
    .filter(({ key }) => !allowed.includes(key.split('.')[0]))
    .map(({ file, key }) => `${file}: ${key}`)
    .filter((entry) => !KNOWN_ELSEWHERE.has(entry))
    .sort()
}

describe('textos por ruta', () => {
  it('el lector encuentra las claves, también las de template literal y por variable', () => {
    const keys = keysUsedFrom([
      '/src/views/TourManagersLandingView.vue',
      '/src/views/LandingView.vue',
    ])
    const all = keys.map((k) => k.key)
    expect(all).toContain('tmLanding.meta.title')
    // showcase.vue lee un array con una clave pasada por variable.
    expect(all).toContain('landing.showcase.calendarCard.sources')
    expect(keysIn('t(`tmLanding.pains.items.${i}.title`)')).toEqual(['tmLanding.pains.items'])
    // Control negativo: las claves que no existen no cuentan.
    expect(keysIn("t('no.existe') + 'vue-router' + './x.vue'")).toEqual([])
  })

  it('cada ruta que declara meta.messages está en la tabla del test (y al revés)', () => {
    const declared = routes
      .filter((r) => r.meta?.messages !== undefined)
      .map((r) => [tableName(String(r.name)), r.meta!.messages] as const)
    expect(Object.fromEntries(declared)).toEqual({
      landing: ['marketing'],
      'tour-managers': ['marketing'],
      'not-found': [],
      support: ['pages'],
      terms: ['pages'],
      privacy: ['pages'],
      login: ['pages'],
      blog: ['pages'],
      'blog-post-*': ['pages'],
      'blog-author-*': ['pages'],
      features: ['content'],
      'feature-import': ['content'],
      'feature-whatsapp': ['content', 'marketing'],
      'feature-daySheet': ['content'],
      'feature-portal': ['content'],
    })
    expect(sorted(new Set(declared.map(([name]) => name)))).toEqual(
      sorted(Object.keys(ROUTE_VIEWS))
    )
    // Con los artículos de prueba hay dos rutas de artículo.
    expect(declared.filter(([name]) => name === 'blog-post-*')).toHaveLength(2)
  })

  it('las rutas con meta.messages [] solo usan textos de public', () => {
    expect(outside([...SHELL, ROUTE_VIEWS['not-found']], PUBLIC_NAMESPACES)).toEqual([])
  })

  it.each(['landing', 'tour-managers'])('%s solo usa textos de public y marketing', (name) => {
    const allowed = [...PUBLIC_NAMESPACES, ...MARKETING_NAMESPACES]
    expect(outside([...SHELL, ROUTE_VIEWS[name]], allowed)).toEqual([])
  })

  it('control positivo: la portada y /tour-managers sí usan textos de marketing', () => {
    const roots = [ROUTE_VIEWS.landing, ROUTE_VIEWS['tour-managers']]
    const keys = keysUsedFrom(roots).map((k) => k.key)
    expect(keys).toContain('landingFaq.heading')
    expect(keys).toContain('tmExtra.faq.items')
  })

  it('el hub de funcionalidades solo usa textos de public y content', () => {
    const allowed = [...PUBLIC_NAMESPACES, ...CONTENT_NAMESPACES]
    expect(outside([...SHELL, ROUTE_VIEWS.features], allowed)).toEqual([])
  })

  // FeaturePageView es la misma vista para todas las páginas: alcanza el aviso de WhatsApp
  // (`tmExtra.team.whatsapp`, bloque marketing) aunque solo lo pinta la de avisos, que carga
  // `marketing` (features/catalog.spec.ts comprueba que el visual y los bloques casan).
  it('las páginas de funcionalidad usan public y content, y de marketing solo el aviso', () => {
    const allowed = [...PUBLIC_NAMESPACES, ...CONTENT_NAMESPACES]
    const rest = outside([...SHELL, ROUTE_VIEWS['feature-import']], allowed)
    expect(rest.length).toBeGreaterThan(0)
    expect(
      rest.filter(
        (entry) =>
          !entry.startsWith('/src/components/landing/whatsapp-reminder-card.vue: tmExtra.team.')
      )
    ).toEqual([])
  })

  it('control positivo: las páginas de funcionalidad sí usan textos de content', () => {
    const keys = keysUsedFrom([ROUTE_VIEWS.features, ROUTE_VIEWS['feature-import']]).map(
      (k) => k.key
    )
    expect(keys).toContain('featurePages.common.cta.heading')
    expect(keys).toContain('featurePages.hub.title')
  })

  it.each(['support', 'terms', 'privacy', 'login', 'blog', 'blog-post-*', 'blog-author-*'])(
    '%s solo usa textos de public y pages',
    (name) => {
      const allowed = [...PUBLIC_NAMESPACES, ...PAGES_NAMESPACES]
      expect(outside([...SHELL, ROUTE_VIEWS[name]], allowed)).toEqual([])
    }
  )

  it('control positivo: AppLayout sí usa textos de app', () => {
    expect(outside(['/src/layouts/AppLayout.vue'], PUBLIC_NAMESPACES).length).toBeGreaterThan(0)
  })
})

// ─── El idioma solo se cambia con setLocale ─────────────────────────────────────────────────────

describe('cambio de idioma', () => {
  const isProduction = (f: string) => !f.endsWith('.spec.ts') && !f.startsWith('/src/test/')
  const assignsLocale = (code: string) =>
    /\blocale\.value\s*=(?!=)/.test(code) || /(?:@|v-on:)[\w.:-]+="[^"]*\blocale\s*=(?!=)/.test(code)

  it('ningún archivo de producción asigna el idioma a mano (salvo i18n/index.ts)', () => {
    const offenders = Object.keys(sources)
      .filter(isProduction)
      .filter((f) => f !== '/src/i18n/index.ts')
      .filter((f) => assignsLocale(stripComments(sources[f])))
    expect(offenders).toEqual([])
  })

  it('control: el detector reconoce las asignaciones', () => {
    expect(assignsLocale('locale.value = code')).toBe(true)
    expect(assignsLocale('i18n.global.locale.value = l')).toBe(true)
    expect(assignsLocale('<button @click="locale = l">')).toBe(true)
    expect(assignsLocale("const locale = i18n.global.locale.value === 'es'")).toBe(false)
    expect(assignsLocale("locale.value === 'es'")).toBe(false)
    expect(assignsLocale('assignsLocale(sources[f])')).toBe(false)
    expect(assignsLocale(sources['/src/i18n/index.ts'])).toBe(true)
  })
})
