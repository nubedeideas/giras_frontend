import { describe, expect, it } from 'vitest'
import llmsBase from '@/seo/llms.base.txt?raw'
import { SITEMAP_PAGES } from '@/seo/sitemapPages'
import { blogFixtureFiles, makeMeta } from '@/test/blogFixtures'
import { buildCollection } from './collection'
import {
  buildLlmsTxt,
  buildRss,
  buildSitemap,
  escapeXml,
  llmsBlogSection,
  rfc822Date,
} from './feeds'

const posts = buildCollection(blogFixtureFiles, {
  includeDrafts: true,
  today: '2026-12-14',
}).posts.map((p) => p.meta)
const published = posts.filter((p) => !p.draft)

// Antiguo public/sitemap.xml (último commit antes del blog), con el lastmod de / y
// /tour-managers al día de los textos SEO (2026-12-22) y las funcionalidades (contenidos F3).
const OLD_SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://giras.pro/</loc>
    <lastmod>2026-12-22</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>https://giras.pro/tour-managers</loc>
    <lastmod>2026-12-22</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>
  <url>
    <loc>https://giras.pro/funcionalidades</loc>
    <lastmod>2026-12-22</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>
  <url>
    <loc>https://giras.pro/funcionalidades/importar-itinerario-con-ia</loc>
    <lastmod>2026-12-22</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>
  <url>
    <loc>https://giras.pro/funcionalidades/avisos-whatsapp-equipo</loc>
    <lastmod>2026-12-22</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>
  <url>
    <loc>https://giras.pro/funcionalidades/day-sheet</loc>
    <lastmod>2026-12-22</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>
  <url>
    <loc>https://giras.pro/funcionalidades/portal-del-equipo</loc>
    <lastmod>2026-12-22</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>
  <url>
    <loc>https://giras.pro/soporte</loc>
    <lastmod>2026-12-14</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
  <url>
    <loc>https://giras.pro/terms</loc>
    <lastmod>2026-12-14</lastmod>
    <changefreq>yearly</changefreq>
    <priority>0.3</priority>
  </url>
  <url>
    <loc>https://giras.pro/privacy</loc>
    <lastmod>2026-12-14</lastmod>
    <changefreq>yearly</changefreq>
    <priority>0.3</priority>
  </url>
</urlset>
`

// Antiguo public/llms.txt con los cambios de la spec 2026-12-22-seo-home-tm (§7.3.8): inglés
// matizado y legal + redes en `## Optional`; sección «Funcionalidades» (contenidos F3).
const OLD_LLMS = `# Giras

> Giras (giras.pro) es un software de logística para giras musicales pensado para tour managers. Importa el itinerario de la gira desde Excel, PDF, fotos, iCal, hojas de cálculo o un calendario, lo convierte en una agenda revisable y avisa automáticamente a cada persona del equipo por WhatsApp (API oficial de WhatsApp Business) y email: horarios, cambios de última hora y el Day Sheet del día siguiente cada noche.

Giras es un producto de Nube de Ideas (España). Web y producto en español. La app también se puede usar en inglés.

## Para quién

- Tour managers y production managers de giras musicales.
- Artistas, promotores y agencias que gestionan una o varias giras a la vez.

## Páginas principales

- [Inicio](https://giras.pro/): qué hace Giras, cómo funciona, planes y precios.
- [Giras para tour managers](https://giras.pro/tour-managers): avisos por WhatsApp a todo el equipo, demo en vídeo de 45 segundos y prueba de la primera gira sin tarjeta.
- [Centro de soporte y preguntas frecuentes](https://giras.pro/soporte): importación, notificaciones, Day Sheet, integraciones, planes y cupo.
- [Descripción completa para asistentes de IA](https://giras.pro/llms-full.txt)

## Funcionalidades

- [Funcionalidades de Giras](https://giras.pro/funcionalidades): resumen de las cuatro piezas.
- [Importar el itinerario con IA](https://giras.pro/funcionalidades/importar-itinerario-con-ia): PDF, Excel, CSV, fotos, .ics o texto pegado; la IA propone actividades y equipo y el tour manager revisa antes de crear nada.
- [Avisos personalizados por WhatsApp](https://giras.pro/funcionalidades/avisos-whatsapp-equipo): recordatorios por tipo de actividad y grupo, con el nombre de cada persona, botón de confirmar y avisos de cambio solo a los afectados.
- [Day sheet diario](https://giras.pro/funcionalidades/day-sheet): la víspera de cada día, por WhatsApp y email, en todos los planes.
- [Portal del equipo](https://giras.pro/funcionalidades/portal-del-equipo): agenda, day sheet, documentos y contactos en un enlace personal, sin app ni cuenta.

## Optional

- [Términos y condiciones](https://giras.pro/terms)
- [Política de privacidad](https://giras.pro/privacy)
- [Giras en X](https://x.com/giraspro_)
- [Giras en Instagram](https://www.instagram.com/giraspro/)
`

describe('buildSitemap', () => {
  it('sin artículos es el sitemap de siempre, byte a byte', () => {
    expect(buildSitemap(SITEMAP_PAGES, [])).toBe(OLD_SITEMAP)
  })

  it('con artículos añade /blog y cada artículo publicado, en orden', () => {
    const xml = buildSitemap(SITEMAP_PAGES, posts)
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    expect(locs.slice(SITEMAP_PAGES.length)).toEqual([
      'https://giras.pro/blog',
      'https://giras.pro/blog/segundo-articulo',
      'https://giras.pro/blog/primer-articulo',
    ])
    expect(xml).toContain(
      '<loc>https://giras.pro/blog</loc>\n    <lastmod>2026-12-10</lastmod>\n    <changefreq>weekly</changefreq>'
    )
    expect(xml).toContain(
      '<loc>https://giras.pro/blog/primer-articulo</loc>\n    <lastmod>2026-11-30</lastmod>'
    )
    expect(xml).toContain(
      '<loc>https://giras.pro/blog/segundo-articulo</loc>\n    <lastmod>2026-12-10</lastmod>'
    )
    expect(xml).not.toContain('borrador')
    // Los fixtures publicados son de `giras` (sin página) y el de Eddy es borrador: sin autor.
    expect(xml).not.toContain('/blog/autor/')
  })

  it('página de autor tras los artículos si tiene página y algún artículo publicado', () => {
    const byEddy = [
      makeMeta({ slug: 'de-eddy', author: 'eddy', date: '2026-12-01', updated: '2026-12-12' }),
      makeMeta({ slug: 'otro-de-eddy', author: 'eddy', date: '2026-12-05', updated: null }),
      makeMeta({ slug: 'borrador-de-eddy', author: 'eddy', date: '2026-12-20', draft: true }),
    ]
    const xml = buildSitemap(SITEMAP_PAGES, [...published, ...byEddy])
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    expect(locs[locs.length - 1]).toBe('https://giras.pro/blog/autor/eddy')
    expect(xml).toContain(
      '<loc>https://giras.pro/blog/autor/eddy</loc>\n    <lastmod>2026-12-12</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.4</priority>'
    )
    // Solo borradores: sin página de autor.
    expect(buildSitemap(SITEMAP_PAGES, [...published, byEddy[2]])).not.toContain('/blog/autor/')
  })
})

describe('buildRss', () => {
  const xml = buildRss(posts)

  it('canal con atom:link self y lastBuildDate del contenido', () => {
    expect(xml).toContain('<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">')
    expect(xml).toContain(
      '<atom:link href="https://giras.pro/blog/rss.xml" rel="self" type="application/rss+xml"/>'
    )
    expect(xml).toContain('<lastBuildDate>Thu, 10 Dec 2026 00:00:00 GMT</lastBuildDate>')
    expect(xml).toContain('<language>es-ES</language>')
  })

  it('ítems en orden, con guid permalink, pubDate, escape y sin borradores', () => {
    const links = [...xml.matchAll(/<item>\s*<title>[^<]*<\/title>\s*<link>([^<]+)/g)].map(
      (m) => m[1]
    )
    expect(links).toEqual([
      'https://giras.pro/blog/segundo-articulo',
      'https://giras.pro/blog/primer-articulo',
    ])
    expect(xml).toContain('<pubDate>Mon, 07 Dec 2026 00:00:00 GMT</pubDate>')
    expect(xml).toContain('<guid isPermaLink="true">https://giras.pro/blog/segundo-articulo</guid>')
    expect(xml).toContain('<title>Horarios &lt;de&gt; gira &amp; equipo</title>')
    expect(xml).toContain('<category>day sheet</category>')
    expect(xml).not.toContain('borrador')
  })

  it('rfc822Date y escapeXml', () => {
    expect(rfc822Date('2026-12-14')).toBe('Mon, 14 Dec 2026 00:00:00 GMT')
    expect(escapeXml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;'
    )
  })
})

describe('buildLlmsTxt', () => {
  it('la base es el antiguo public/llms.txt, que ya no existe en public/', () => {
    expect(llmsBase).toBe(OLD_LLMS)
    // Con el mismo nombre en public/ chocarían con los assets que emite el build.
    expect(Object.keys(import.meta.glob('/public/{sitemap.xml,llms.txt}'))).toEqual([])
  })

  it('sin artículos devuelve la base intacta', () => {
    expect(buildLlmsTxt(llmsBase, [])).toBe(llmsBase)
    expect(
      buildLlmsTxt(
        llmsBase,
        posts.filter((p) => p.draft)
      )
    ).toBe(llmsBase)
  })

  it('con artículos inserta ## Blog justo antes de ## Optional y el resto queda igual', () => {
    const out = buildLlmsTxt(llmsBase, posts)
    const section = llmsBlogSection(posts)
    expect(out.indexOf('## Blog')).toBe(out.indexOf('## Optional') - section.length)
    expect(out.replace(section, '')).toBe(llmsBase)
    expect(section).toContain('- [Blog de Giras](https://giras.pro/blog): ')
    expect(section.split('\n')[3]).toBe(
      `- [Horarios <de> gira & equipo](https://giras.pro/blog/segundo-articulo): ${published[0].description}`
    )
    expect(section).not.toContain('borrador')
  })

  it('sin ## Optional, la sección va al final', () => {
    const out = buildLlmsTxt('# Giras\n', [makeMeta()])
    expect(out.startsWith('# Giras\n\n## Blog\n')).toBe(true)
  })
})
