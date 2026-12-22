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

// HTML prerenderizado de la portada y de /tour-managers, como en el build (App.vue + router real),
// para las metas, encabezados y JSON-LD de la spec 2026-12-22-seo-home-tm-analisis §7.

const TEMPLATE =
  '<!DOCTYPE html><html lang="es"><head></head><body><div id="app"><!--app-html--></div></body></html>'

async function prerender(path: string) {
  i18n.global.locale.value = 'es'
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()
  const app = createSSRApp({ render: () => h(App) })
  // vite-ssg registra ClientOnly; en el prerender no pinta nada.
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

/** Todos los objetos con @id declarados (con @type) dentro de un bloque. */
function declaredIds(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach((n) => declaredIds(n, out))
  else if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>
    if (typeof o['@id'] === 'string' && o['@type']) out.push(o['@id'])
    Object.values(o).forEach((v) => declaredIds(v, out))
  }
  return out
}

describe('portada prerenderizada', () => {
  it('title, description, og:image:alt y sin robots', async () => {
    const html = await prerender('/')
    expect(html).toContain(
      '<title>Gestiona la logística de tu gira musical por WhatsApp | Giras</title>'
    )
    expect(meta(html, 'name', 'description')).toBe(
      'Sube tu itinerario en PDF, Excel, foto o calendario: la IA de Giras crea la agenda y avisa por WhatsApp a cada persona del equipo. Day sheet cada día.'
    )
    expect(meta(html, 'property', 'og:image:alt')).toBe(es.landing.meta.ogImageAlt)
    expect(meta(html, 'name', 'twitter:image:alt')).toBe(es.landing.meta.ogImageAlt)
    expect(html).not.toContain('name="robots"')
  })

  it('H1 y H2 en sentence case con las palabras clave', async () => {
    const html = await prerender('/')
    expect(headings(html, 'h1')).toEqual(['La logística de tu gira, en piloto automático.'])
    expect(headings(html, 'h2')).toEqual([
      '01 / El problema: avisar a mano a todo el equipo',
      '02 / Cómo funciona: de tu itinerario al WhatsApp de cada persona',
      'Importa, avisa y envía el day sheet cada día',
      'Precios por gira: Starter, Premium y Custom',
      'Por qué Giras: IA que lee tus documentos y WhatsApp Business oficial',
      'Preguntas frecuentes sobre Giras',
      '¿Listo para el lobby call?',
      // Título del modal del vídeo demo («Ver cómo funciona» del hero): va el último, como en TM.
      'Cómo funciona Giras: demo de 45 segundos',
    ])
  })

  it('el modal del vídeo demo va en la página, cerrado y sin descargar el vídeo', async () => {
    const html = await prerender('/')
    expect(html).toContain('data-testid="home-hero-demo"')
    expect(html).toMatch(/<video[^>]*src="\/video\/giras-demo-45s\.mp4"[^>]*preload="none"/)
  })

  it('enlaza a /tour-managers y al artículo del day sheet; sin testimonio ni «100 %»', async () => {
    const html = await prerender('/')
    expect(html).toContain('href="/tour-managers"')
    expect(html).toContain('href="/blog/que-es-un-day-sheet"')
    const body = text(html)
    expect(body).not.toContain('nunca duerme')
    expect(body).not.toMatch(/100\s?%/)
    expect(body).not.toContain('Sin bloqueos de cuenta')
    expect(body).not.toContain('esclavitud')
    expect(body).toContain('Es trabajo manual que no te toca.')
    expect(body).toContain('Empieza con tu primera gira.')
  })

  it('el panel «Avisos de hoy» no lleva la hora del build', async () => {
    const html = await prerender('/')
    expect(html).not.toMatch(/\d{1,2}:\d{2}:\d{2}/)
    expect(html).toMatch(/data-testid="traffic-clock"[^>]*>--:--:--</)
  })

  it('un solo JSON-LD con @graph: organización, sitio, aplicación y página, @id únicos', async () => {
    const blocks = jsonLd(await prerender('/'))
    expect(blocks).toHaveLength(1)
    const [ld] = blocks
    expect(ld['@context']).toBe('https://schema.org')
    const ids = declaredIds(ld)
    expect(new Set(ids).size).toBe(ids.length)
    const byType = Object.fromEntries(
      (ld['@graph'] as Record<string, unknown>[]).map((n) => [n['@type'], n])
    )
    expect(Object.keys(byType).sort()).toEqual(
      ['FAQPage', 'Organization', 'SoftwareApplication', 'WebPage', 'WebSite'].sort()
    )
    expect(byType.Organization).toMatchObject({
      '@id': 'https://giras.pro/#organization',
      name: 'Giras',
      legalName: 'Nube de Ideas',
      email: 'giras@nubedeideas.com',
      logo: { url: 'https://giras.pro/web-app-manifest-512x512.png' },
    })
    expect(byType.Organization.description).not.toBe(es.landing.meta.description)
    expect(byType.WebSite).toMatchObject({
      '@id': 'https://giras.pro/#website',
      inLanguage: 'es',
      publisher: { '@id': 'https://giras.pro/#organization' },
    })
    const app = byType.SoftwareApplication as Record<string, unknown>
    expect(app).toMatchObject({
      '@id': 'https://giras.pro/#software',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, iOS, Android',
      publisher: { '@id': 'https://giras.pro/#organization' },
    })
    expect(app.aggregateRating).toBeUndefined()
    expect((app.featureList as string[]).length).toBe(5)
    expect(app.offers).toEqual([
      expect.objectContaining({
        name: 'Starter',
        price: '179',
        priceCurrency: 'EUR',
        url: 'https://giras.pro/#precios',
        priceSpecification: expect.objectContaining({ unitText: 'gira', price: '179' }),
      }),
      expect.objectContaining({
        name: 'Premium',
        price: '300',
        priceSpecification: expect.objectContaining({ unitText: 'gira', price: '300' }),
      }),
    ])
    expect(byType.WebPage).toMatchObject({
      '@id': 'https://giras.pro/#webpage',
      isPartOf: { '@id': 'https://giras.pro/#website' },
      about: { '@id': 'https://giras.pro/#software' },
    })
  })
})

/** Preguntas (H3 con botón) y respuestas visibles de la FAQ del HTML. */
const FAQ_ITEM =
  /<h3\b[^>]*>(<button\b[\s\S]*?)<\/h3>\s*<div\b([^>]*data-testid="faq-answer"[^>]*)>\s*<p\b[^>]*>([\s\S]*?)<\/p>/g

function faqDetails(html: string) {
  return [...html.matchAll(FAQ_ITEM)].map((m) => {
    // Sin JS las respuestas se ven: ni display:none ni aria-expanded en el prerender.
    expect(m[2]).not.toContain('display:none')
    expect(m[1]).not.toContain('aria-expanded')
    return { q: text(m[1]), a: text(m[3]) }
  })
}

function faqPage(html: string) {
  const graph = jsonLd(html)[0]['@graph'] as Record<string, unknown>[]
  return graph.find((n) => n['@type'] === 'FAQPage') as Record<string, unknown>
}

const mainEntity = (faq: Record<string, unknown>) =>
  (faq.mainEntity as { name: string; acceptedAnswer: { text: string } }[]).map((e) => ({
    q: e.name,
    a: e.acceptedAnswer.text,
  }))

describe('FAQ prerenderizada (spec 2026-12-22-contenidos-web §4.2 y §4.3.3)', () => {
  it('portada: 8 preguntas en el HTML, sin JS, iguales al FAQPage del @graph', async () => {
    const html = await prerender('/')
    expect(html).toContain('id="preguntas"')
    const visible = faqDetails(html)
    expect(visible).toEqual(es.landingFaq.items)
    const faq = faqPage(html)
    expect(faq).toMatchObject({
      '@id': 'https://giras.pro/#faq',
      isPartOf: { '@id': 'https://giras.pro/#webpage' },
    })
    expect(mainEntity(faq)).toEqual(visible)
    expect(html).toContain('href="/soporte#faq"')
  })

  it('portada: enlaces de los items 2-6', async () => {
    const html = await prerender('/')
    const faqHtml = html.slice(html.indexOf('id="preguntas"'))
    for (const href of [
      '/tour-managers',
      '/funcionalidades/importar-itinerario-con-ia',
      '/funcionalidades/avisos-whatsapp-equipo',
      '/funcionalidades/day-sheet',
      '/#precios',
    ]) {
      expect(faqHtml).toContain(`href="${href}"`)
    }
  })

  it('/tour-managers: 6 preguntas antes del CTA, iguales al FAQPage', async () => {
    const html = await prerender('/tour-managers')
    const visible = faqDetails(html)
    expect(visible).toEqual(es.tmExtra.faq.items)
    expect(html.indexOf('id="preguntas"')).toBeLessThan(html.indexOf('id="prueba"'))
    const faq = faqPage(html)
    expect(faq).toMatchObject({
      '@id': 'https://giras.pro/tour-managers#faq',
      isPartOf: { '@id': 'https://giras.pro/tour-managers#webpage' },
    })
    expect(mainEntity(faq)).toEqual(visible)
    expect(html).toContain('href="/soporte#faq"')
    expect(headings(html, 'h2')).toContain('Preguntas frecuentes de tour managers')
  })
})

describe('/tour-managers prerenderizada', () => {
  it('title, description, eyebrow y H1 sin cambios', async () => {
    const html = await prerender('/tour-managers')
    expect(html).toContain(
      '<title>App para tour managers: avisos por WhatsApp a tu equipo | Giras</title>'
    )
    expect(meta(html, 'name', 'description')).toBe(
      'Deja de reenviar horarios: Giras lee tu hoja de ruta con IA y avisa por WhatsApp a cada persona del equipo, con su day sheet diario. Prueba sin tarjeta.'
    )
    expect(meta(html, 'property', 'og:image:alt')).toBe(es.tmLanding.meta.ogImageAlt)
    expect(text(html)).toContain('App para tour managers')
    expect(headings(html, 'h1')).toEqual(['Deja de ser el call center de tu gira.'])
    expect(html).toContain('href="/blog/que-es-un-day-sheet"')
    expect(html).not.toContain('name="robots"')
  })

  it('reutiliza #software y #organization por @id, sin declarar otra aplicación', async () => {
    const blocks = jsonLd(await prerender('/tour-managers'))
    expect(blocks).toHaveLength(1)
    const graph = blocks[0]['@graph'] as Record<string, unknown>[]
    expect(graph.map((n) => n['@type'])).toEqual(['WebPage', 'FAQPage'])
    const ids = declaredIds(blocks[0])
    expect(new Set(ids).size).toBe(ids.length)
    expect(JSON.stringify(blocks[0])).not.toContain('"SoftwareApplication"')
    expect(graph[0]).toMatchObject({
      '@id': 'https://giras.pro/tour-managers#webpage',
      about: { '@id': 'https://giras.pro/#software' },
      publisher: { '@id': 'https://giras.pro/#organization' },
      isPartOf: { '@id': 'https://giras.pro/#website' },
    })
    expect((graph[0].video as unknown[]).length).toBe(2)
  })
})

/** Palabras del texto de <main>: tokens con alguna letra o cifra (fuera emojis, «·» y flechas). */
function mainWords(html: string) {
  const main = html.match(/<main\b[\s\S]*?<\/main>/)![0]
  return text(main.replace(/<script\b[\s\S]*?<\/script>/g, ' '))
    .split(' ')
    .filter((w) => /[\p{L}\p{N}]/u.test(w))
}

describe('/tour-managers ampliada (spec 2026-12-22-contenidos-web §4.3, F2)', () => {
  it('orden: cómo funciona → qué recibe tu equipo → precios → FAQ → CTA', async () => {
    const html = await prerender('/tour-managers')
    expect(headings(html, 'h2')).toEqual([
      'Menos mensajes sueltos. Más gira.',
      'Tres pasos y tu equipo está avisado.',
      'Qué recibe tu equipo',
      'Precios por gira, sin cuota mensual',
      'Preguntas frecuentes de tour managers',
      'Prueba tu primera gira',
      'Cómo funciona Giras: demo de 45 segundos',
    ])
  })

  it('aviso de WhatsApp (giras_v2_traslado), day sheet y portal en el HTML', async () => {
    const html = await prerender('/tour-managers')
    const body = text(html)
    expect(body).toContain('Traslado programado')
    // text() separa las etiquetas con espacios: la gira va en <b>.
    expect(body).toContain('Hola Ana, tienes un traslado de la gira Gira Europa 2026 .')
    expect(body).toContain('Estate en el punto de recogida unos minutos antes.')
    expect(body).toContain('Giras Pro Confirmar Ver Day Sheet')
    expect(body).toContain(es.tmExtra.team.whatsapp.caption)
    expect(body).toContain(es.landing.showcase.daySheetCard.brand)
    expect(body).toContain(es.tmExtra.team.daySheet.caption)
    expect(body).toContain(es.tmExtra.team.portal)
    expect(html).toContain('href="/funcionalidades/day-sheet"')
    expect(html).toContain('href="/funcionalidades/portal-del-equipo"')
  })

  it('precios con los valores fijos (sin API en el prerender) y enlace a /#precios', async () => {
    const html = await prerender('/tour-managers')
    const body = text(html).replace(/\u00a0/g, ' ')
    expect(body).toContain(
      'Starter 179 € /gira Hasta 10 shows y 500 notificaciones por WhatsApp.'
    )
    expect(body).toContain(
      'Premium 300 € /gira Hasta 20 shows y 1.000 notificaciones por WhatsApp.'
    )
    expect(body).toContain('Custom a medida, anual Para agencias con varias giras a la vez.')
    expect(body).toContain(es.tmExtra.pricing.included)
    expect(html).toContain('href="/#precios"')
  })

  it('entre 700 y 850 palabras en <main>', async () => {
    const words = mainWords(await prerender('/tour-managers')).length
    expect(words).toBeGreaterThanOrEqual(700)
    expect(words).toBeLessThanOrEqual(850)
  })
})

describe('noindex de las rutas no públicas (App.vue)', () => {
  // Rutas con vista vacía: aquí solo cuenta lo que añade App.vue (las vistas reales de la app
  // necesitan pinia y sesión).
  async function prerenderStub(path: string) {
    const Empty = () => h('p', 'vista')
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:pathMatch(.*)*', component: Empty }],
    })
    await router.push(path)
    await router.isReady()
    const app = createSSRApp({ render: () => h(App) })
    app.component('ClientOnly', () => null)
    const head = createHead({ disableDefaults: true })
    app.use(router).use(i18n).use(head)
    const appHtml = await renderToString(app)
    return transformHtmlTemplate(head, TEMPLATE.replace('<!--app-html-->', appHtml))
  }

  it.each(['/login', '/auth/callback', '/home', '/calendar', '/crew/abc', '/w/abc'])(
    '%s lleva noindex, nofollow',
    async (path) => {
      const html = await prerenderStub(path)
      expect(html.match(/<meta name="robots"[^>]*>/g)).toEqual([
        '<meta name="robots" content="noindex, nofollow">',
      ])
    }
  )

  it.each(['/', '/tour-managers', '/tour-managers/', '/soporte', '/terms', '/blog/un-articulo'])(
    '%s no lleva robots desde App.vue',
    async (path) => {
      expect(await prerenderStub(path)).not.toContain('name="robots"')
    }
  )
})
