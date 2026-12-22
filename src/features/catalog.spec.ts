import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { routes } from '@/router'
import { PRERENDERED_ROUTES } from '@/prerenderRoutes'
import { SITEMAP_PAGES } from '@/seo/sitemapPages'
import llmsBase from '@/seo/llms.base.txt?raw'
import llmsFull from '../../public/llms-full.txt?raw'
import es from '@/i18n/es'
import en from '@/i18n/en'
import { FEATURES, FEATURES_HUB_PATH, FEATURE_ORDER, type FeatureId } from './catalog'

// Catálogo de funcionalidades contra el router, el prerender, el sitemap, llms.txt y los textos
// (spec 2026-12-22-contenidos-web §4.4 y §4.8).

const ids = Object.keys(FEATURES) as FeatureId[]

function lookup(messages: unknown, path: string): unknown {
  let node = messages
  for (const part of path.split('.')) {
    if (!node || typeof node !== 'object' || !(part in node)) return undefined
    node = (node as Record<string, unknown>)[part]
  }
  return node
}

describe('catálogo de funcionalidades', () => {
  it('FEATURE_ORDER tiene cada funcionalidad una vez', () => {
    expect([...FEATURE_ORDER].sort()).toEqual([...ids].sort())
  })

  it('cada entrada usa su id, rutas bajo /funcionalidades/ y relacionadas existentes', () => {
    for (const id of ids) {
      const entry = FEATURES[id]
      expect(entry.id).toBe(id)
      expect(entry.path).toMatch(/^\/funcionalidades\/[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(entry.ctaSource).toMatch(/^feature_/)
      expect(entry.related).not.toContain(id)
      for (const r of entry.related) expect(ids).toContain(r)
    }
    const paths = ids.map((id) => FEATURES[id].path)
    expect(new Set(paths).size).toBe(paths.length)
  })

  it('el router tiene una ruta pública por funcionalidad, con su prop y sus bloques', () => {
    for (const id of ids) {
      const entry = FEATURES[id]
      const route = routes.find((r) => r.path === entry.path)
      expect(route, entry.path).toBeDefined()
      expect(route!.name).toBe(`feature-${id}`)
      expect(route!.props).toEqual({ feature: id })
      expect(route!.meta).toEqual({ public: true, messages: entry.messages })
    }
    const hub = routes.find((r) => r.path === FEATURES_HUB_PATH)
    expect(hub?.meta).toEqual({ public: true, messages: ['content'] })
  })

  it('el aviso de WhatsApp (textos de tmExtra) solo va en rutas que cargan marketing', () => {
    for (const id of ids) {
      const entry = FEATURES[id]
      expect(entry.messages).toContain('content')
      expect(entry.messages.includes('marketing')).toBe(entry.visual === 'whatsappCard')
    }
  })

  it('las rutas son públicas: sin sesión no redirigen a /login', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes })
    for (const path of [FEATURES_HUB_PATH, ...ids.map((id) => FEATURES[id].path)]) {
      await router.push(path)
      expect(router.currentRoute.value.path).toBe(path)
      expect(router.currentRoute.value.meta.requiresAuth).toBeUndefined()
    }
  })

  it('se prerenderizan, van al sitemap, a llms.txt y a llms-full.txt', () => {
    const sitemap = SITEMAP_PAGES.map((p) => p.path)
    for (const path of [FEATURES_HUB_PATH, ...ids.map((id) => FEATURES[id].path)]) {
      expect(PRERENDERED_ROUTES as readonly string[]).toContain(path)
      expect(sitemap).toContain(path)
      expect(llmsBase).toContain(`(https://giras.pro${path})`)
      expect(llmsFull.split('## Páginas por funcionalidad')[1]).toContain(
        `(https://giras.pro${path})`
      )
    }
    expect(llmsFull.split('## Enlaces')[1]).toContain('https://giras.pro/funcionalidades\n')
  })

  it.each([
    ['es', es],
    ['en', en],
  ] as const)('%s: existen los textos de cada sección, punto y FAQ (4)', (_l, messages) => {
    for (const id of ids) {
      const { i18nKey, sections } = FEATURES[id]
      const missing: string[] = []
      const need = (key: string) => {
        if (typeof lookup(messages, key) !== 'string') missing.push(key)
      }
      for (const key of ['meta.title', 'meta.description', 'meta.ogImageAlt', 'name', 'title'])
        need(`${i18nKey}.${key}`)
      need(`${i18nKey}.subtitle`)
      need(`${i18nKey}.ctaSecondary`)
      need(`${i18nKey}.faqHeading`)
      need(`featurePages.cards.${id}.title`)
      need(`featurePages.cards.${id}.body`)
      for (const s of sections) {
        const base = `${i18nKey}.sections.${s.id}`
        need(`${base}.heading`)
        if (s.kind === 'text') need(`${base}.body`)
        if (s.link) need(`${base}.link`)
        for (const item of s.items ?? []) {
          need(`${base}.items.${item}.title`)
          need(`${base}.items.${item}.body`)
        }
      }
      expect(missing).toEqual([])
      expect(lookup(messages, `${i18nKey}.faq`)).toHaveLength(4)
    }
  })
})
