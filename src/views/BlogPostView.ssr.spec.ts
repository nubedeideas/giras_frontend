// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { createHead, transformHtmlTemplate } from '@unhead/vue/server'
import { postLoaders } from 'virtual:blog/routes'
import i18n from '@/i18n'
import { routes } from '@/router'
import { buildCollection } from '@/blog/build/collection'
import type { BlogPost } from '@/blog/types'
import BlogPostView from './BlogPostView.vue'

// HTML prerenderizado de un artículo, como en el build (main.ts + onPageRendered de vite.config).
const TEMPLATE =
  '<!DOCTYPE html><html lang="es"><head></head><body><div id="app"><!--app-html--></div></body></html>'

// Artículos reales de content/blog (el resto de tests usan los fixtures de src/test/blog-fixtures).
const realArticles = import.meta.glob('/content/blog/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

// Metas de index.html que la vista debe sustituir, no duplicar.
const INDEX_HEAD = '<meta name="author" content="Giras">'

async function prerender(path: string, root?: () => ReturnType<typeof h>, headHtml = '') {
  i18n.global.locale.value = 'es'
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()
  const app = createSSRApp({ render: root ?? (() => h(RouterView)) })
  const head = createHead({ disableDefaults: true })
  app.use(router).use(i18n).use(head)
  const appHtml = await renderToString(app)
  const template = TEMPLATE.replace('<head></head>', `<head>${headHtml}</head>`)
  return transformHtmlTemplate(head, template.replace('<!--app-html-->', appHtml))
}

/** Sin los comentarios de fragmento de la SSR (`<!--[-->`), para comparar el HTML visible. */
const stripMarkers = (html: string) => html.replace(/<!--[[\]]-->/g, '')

function jsonLd(html: string) {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => JSON.parse(m[1])
  )
}

describe('BlogPostView prerenderizado', () => {
  it('head completo, JSON-LD y cuerpo del artículo', async () => {
    const html = await prerender('/blog/segundo-articulo')
    expect(html).toContain('<title>Horarios &lt;de&gt; gira &amp; equipo | Giras</title>')
    expect(html).toContain('<link rel="canonical" href="https://giras.pro/blog/segundo-articulo">')
    expect(html).toContain('<meta property="og:type" content="article">')
    expect(html).toContain(
      '<meta property="og:image" content="https://giras.pro/blog/segundo-articulo.jpg">'
    )
    expect(html).toContain(
      '<meta property="og:image:alt" content="Portada del segundo artículo de prueba">'
    )
    expect(html).toContain(
      '<meta property="article:published_time" content="2026-12-07T00:00:00+01:00">'
    )
    expect(html).toContain(
      '<meta property="article:modified_time" content="2026-12-10T00:00:00+01:00">'
    )
    // Un article:tag por tag (unhead deduplicaría por property sin key propia).
    expect(html).toContain('<meta property="article:tag" content="day sheet">')
    expect(html).toContain('<meta property="article:tag" content="equipo">')
    expect(html).toContain(
      '<link rel="alternate" type="application/rss+xml" title="Blog de Giras" href="https://giras.pro/blog/rss.xml">'
    )
    expect(html).not.toContain('noindex')
    expect(html).toContain(
      '<meta name="robots" content="index, follow, max-image-preview:large">'
    )
    expect(html).toContain('<meta name="author" content="Equipo de Giras">')

    const types = jsonLd(html).map((s) => s['@type'])
    expect(types).toEqual(expect.arrayContaining(['BlogPosting', 'BreadcrumbList']))
    // Sin sección de preguntas frecuentes no hay FAQPage.
    expect(types).not.toContain('FAQPage')
    const posting = jsonLd(html).find((s) => s['@type'] === 'BlogPosting')
    expect(posting.headline).toBe('Horarios <de> gira & equipo')
    expect(posting['@id']).toBe('https://giras.pro/blog/segundo-articulo#article')
    expect(posting.publisher['@id']).toBe('https://giras.pro/#organization')
    expect(posting.datePublished).toBe('2026-12-07T00:00:00+01:00')
    // Autor sin página: el nombre va sin enlace.
    expect(stripMarkers(html)).toMatch(/data-testid="blog-byline"[^>]*>Por Equipo de Giras<\/span>/)

    expect(html).toMatch(/<h1[^>]*>\s*Horarios &lt;de&gt; gira &amp; equipo\s*<\/h1>/)
    expect(html).toMatch(/<article lang="es"/)
    expect(html).toMatch(/<div class="blog-prose">[\s\S]*<h2 id="que-lleva">Qué lleva<\/h2>/)
    expect(html).toContain('7 de diciembre de 2026')
    expect(html).toContain('Actualizado el 10 de diciembre de 2026')
  })

  it('autor con página: byline enlazado, meta author y url del JSON-LD a /blog/autor/eddy', async () => {
    const { default: post } = await postLoaders['segundo-articulo']()
    const byEddy: BlogPost = { ...post, meta: { ...post.meta, author: 'eddy' } }
    const html = await prerender('/blog', () => h(BlogPostView, { post: byEddy }), INDEX_HEAD)
    expect(stripMarkers(html)).toMatch(
      /data-testid="blog-byline"[^>]*>Por <a href="\/blog\/autor\/eddy"[^>]*rel="author"[^>]*>\s*Eddy\s*<\/a><\/span>/
    )
    const posting = jsonLd(html).find((s) => s['@type'] === 'BlogPosting')
    expect(posting.author).toEqual({
      '@type': 'Person',
      name: 'Eddy',
      url: 'https://giras.pro/blog/autor/eddy',
    })
    // La meta author de index.html («Giras») queda sustituida, no duplicada; robots, una sola.
    expect(html.match(/<meta name="author"[^>]*>/g)).toEqual([
      '<meta name="author" content="Eddy">',
    ])
    expect(html.match(/<meta name="robots"[^>]*>/g)).toEqual([
      '<meta name="robots" content="index, follow, max-image-preview:large">',
    ])
  })

  it('borrador (solo dev): noindex e insignia', async () => {
    const { default: post } = await postLoaders['segundo-articulo']()
    const draft: BlogPost = { ...post, meta: { ...post.meta, draft: true } }
    const html = await prerender('/blog', () => h(BlogPostView, { post: draft }))
    expect(html.match(/<meta name="robots"[^>]*>/g)).toEqual([
      '<meta name="robots" content="noindex, nofollow">',
    ])
    expect(html).toContain('data-testid="blog-draft-badge"')
  })

  it('artículo real que-es-un-day-sheet: FAQPage desde su sección de preguntas frecuentes', async () => {
    const file = 'que-es-un-day-sheet.md'
    const raw = realArticles[`/content/blog/${file}`]
    const [post] = buildCollection([{ name: file, raw }], {
      includeDrafts: true,
      today: '2999-12-31',
    }).posts
    const html = await prerender('/blog', () => h(BlogPostView, { post }))

    const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? ''
    expect(title.length).toBeLessThanOrEqual(60)
    expect(html).toContain(`<meta property="og:title" content="${title}">`)

    const faq = jsonLd(html).find((s) => s['@type'] === 'FAQPage')
    expect(faq['@id']).toBe('https://giras.pro/blog/que-es-un-day-sheet#faq')
    expect(faq.mainEntity.length).toBeGreaterThanOrEqual(2)
    expect(faq.mainEntity[0]).toEqual({
      '@type': 'Question',
      name: '¿Quién prepara el day sheet de una gira?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: expect.stringMatching(/^Normalmente el tour manager/),
      },
    })
    for (const q of faq.mainEntity) {
      expect(q.name).toMatch(/^¿.+\?$/)
      // Texto plano: ni sintaxis Markdown ni HTML.
      expect(q.acceptedAnswer.text).not.toMatch(/[*_[\]<>]|\]\(/)
    }

    const posting = jsonLd(html).find((s) => s['@type'] === 'BlogPosting')
    expect(posting.wordCount).toBe(post.meta.wordCount)
    expect(posting.wordCount).toBeGreaterThan(300)
    expect(posting.image).toMatchObject({ '@type': 'ImageObject', width: 1200, height: 630 })
  })
})
