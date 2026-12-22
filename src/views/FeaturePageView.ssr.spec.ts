// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createHead, transformHtmlTemplate } from '@unhead/vue/server'
import i18n from '@/i18n'
import es from '@/i18n/es'
import { routes } from '@/router'
import App from '@/App.vue'
import { FEATURES } from '@/features/catalog'

// HTML prerenderizado de /funcionalidades y de las páginas de funcionalidad, como en el build
// (App.vue + router real): metas, H1, breadcrumb, FAQ visible sin JS y JSON-LD (spec
// 2026-12-22-contenidos-web §4.4 y §7).

const TEMPLATE =
  '<!DOCTYPE html><html lang="es"><head></head><body><div id="app"><!--app-html--></div></body></html>'

async function prerender(path: string) {
  i18n.global.locale.value = 'es'
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()
  const app = createSSRApp({ render: () => h(App) })
  app.component('ClientOnly', () => null)
  const head = createHead({ disableDefaults: true })
  app.use(router).use(i18n).use(head)
  const appHtml = await renderToString(app)
  return transformHtmlTemplate(head, TEMPLATE.replace('<!--app-html-->', appHtml))
}

const meta = (html: string, attr: 'name' | 'property', key: string) =>
  html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)">`))?.[1]

const decode = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')

const text = (s: string) =>
  decode(s.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()

const headings = (html: string, tag: 'h1' | 'h2') =>
  [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) =>
    text(m[1])
  )

function jsonLd(html: string) {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => JSON.parse(m[1])
  )
}

type Node = Record<string, unknown>

describe.each([
  ['import', es.featurePages.import],
  ['whatsapp', es.featurePages.whatsapp],
  ['daySheet', es.featurePages.daySheet],
  ['portal', es.featurePages.portal],
] as const)('página de funcionalidad prerenderizada (%s)', (feature, texts) => {
  const { path } = FEATURES[feature]
  const url = `https://giras.pro${path}`

  it('title, description, canonical, og:image:alt y sin robots', async () => {
    const html = await prerender(path)
    expect(html).toContain(`<title>${texts.meta.title.replace("{'|'}", '|')}</title>`)
    expect(decode(meta(html, 'name', 'description') ?? '')).toBe(texts.meta.description)
    expect(html).toContain(`<link rel="canonical" href="${url}">`)
    expect(decode(meta(html, 'property', 'og:image:alt') ?? '')).toBe(texts.meta.ogImageAlt)
    expect(meta(html, 'property', 'og:image')).toBe(FEATURES[feature].ogImage)
    expect(html).not.toContain('name="robots"')
  })

  it('un H1, breadcrumb visible y las respuestas de la FAQ en el HTML', async () => {
    const html = await prerender(path)
    expect(headings(html, 'h1')).toEqual([texts.title])
    expect(html).toContain('data-testid="breadcrumb"')
    expect(html).toContain('aria-current="page"')
    const body = text(html)
    for (const { q, a } of texts.faq) {
      expect(body).toContain(q)
      expect(body).toContain(a)
    }
    // Abiertas sin JS: ninguna respuesta lleva display:none en el prerender.
    expect(html).not.toMatch(/data-testid="faq-answer"[^>]*display:\s*none/)
    expect(headings(html, 'h2')).toContain(es.featurePages.common.cta.heading)
  })

  it('JSON-LD: WebPage + BreadcrumbList + FAQPage, igual a la FAQ visible', async () => {
    const blocks = jsonLd(await prerender(path))
    expect(blocks).toHaveLength(1)
    const nodes = blocks[0]['@graph'] as Node[]
    expect(nodes.map((n) => n['@type'])).toEqual(['WebPage', 'BreadcrumbList', 'FAQPage'])
    expect(nodes[0]).toMatchObject({
      '@id': `${url}#webpage`,
      about: { '@id': 'https://giras.pro/#software' },
      breadcrumb: { '@id': `${url}#breadcrumb` },
    })
    const items = (nodes[1].itemListElement as Node[]).map((i) => i.item)
    expect(items).toEqual(['https://giras.pro/', 'https://giras.pro/funcionalidades', url])
    const faq = (nodes[2].mainEntity as Node[]).map((q) => ({
      q: q.name,
      a: (q.acceptedAnswer as Node).text,
    }))
    expect(faq).toEqual(texts.faq)
    expect(Boolean(nodes[0].video)).toBe(feature === 'import')
  })

  it('sin claves crudas ni términos prohibidos en el texto visible', async () => {
    const html = await prerender(path)
    const body = text(html.replace(/<script[\s\S]*?<\/script>/g, ' '))
    expect(body).not.toMatch(/\b(featurePages|tmExtra|tmLanding|landing)\.\w+/)
    expect(body).not.toMatch(/Google|Gemini|Wallet|USD|móvil|\.docx/)
  })
})

describe('/funcionalidades prerenderizada', () => {
  it('metas, H1, tarjetas y JSON-LD CollectionPage + ItemList + BreadcrumbList', async () => {
    const html = await prerender('/funcionalidades')
    const hub = es.featurePages.hub
    expect(html).toContain(`<title>${hub.meta.title}</title>`)
    expect(decode(meta(html, 'name', 'description') ?? '')).toBe(hub.meta.description)
    expect(html).toContain('<link rel="canonical" href="https://giras.pro/funcionalidades">')
    expect(headings(html, 'h1')).toEqual([hub.title])
    expect(headings(html, 'h2')).toEqual([
      es.featurePages.cards.import.title,
      es.featurePages.cards.whatsapp.title,
      es.featurePages.cards.daySheet.title,
      es.featurePages.cards.portal.title,
      hub.tourManagers.heading,
    ])
    for (const id of ['import', 'whatsapp', 'daySheet', 'portal'] as const)
      expect(html).toContain(`href="${FEATURES[id].path}"`)
    const nodes = jsonLd(html)[0]['@graph'] as Node[]
    expect(nodes.map((n) => n['@type'])).toEqual(['CollectionPage', 'ItemList', 'BreadcrumbList'])
    expect((nodes[1].itemListElement as Node[]).map((i) => i.url)).toEqual([
      `https://giras.pro${FEATURES.import.path}`,
      `https://giras.pro${FEATURES.whatsapp.path}`,
      `https://giras.pro${FEATURES.daySheet.path}`,
      `https://giras.pro${FEATURES.portal.path}`,
    ])
  })
})
