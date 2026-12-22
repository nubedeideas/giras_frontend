import { describe, expect, it } from 'vitest'
import { BLOG_AUTHORS } from './authors'
import { makeMeta } from '@/test/blogFixtures'
import {
  ORGANIZATION_ID as SITE_ORGANIZATION_ID,
  SOFTWARE_ID as SITE_SOFTWARE_ID,
  WEBSITE_ID as SITE_WEBSITE_ID,
} from '@/utils/structuredData'
import {
  ORGANIZATION_ID,
  SOFTWARE_ID,
  WEBSITE_ID,
  blogFaqSchema,
  blogPostingSchema,
  blogSchema,
  breadcrumbSchema,
  profilePageSchema,
} from './structuredData'

describe('blogPostingSchema', () => {
  it('artículo actualizado con tags', () => {
    const s = blogPostingSchema(makeMeta(), BLOG_AUTHORS.giras)
    expect(s).toMatchObject({
      '@type': 'BlogPosting',
      headline: 'Horarios <de> gira & equipo',
      url: 'https://giras.pro/blog/segundo-articulo',
      mainEntityOfPage: { '@type': 'WebPage', '@id': 'https://giras.pro/blog/segundo-articulo' },
      image: {
        '@type': 'ImageObject',
        url: 'https://giras.pro/blog/segundo-articulo.jpg',
        width: 1200,
        height: 630,
        caption: 'Portada del segundo artículo de prueba',
      },
      datePublished: '2026-12-07T00:00:00+01:00',
      dateModified: '2026-12-10T00:00:00+01:00',
      author: { '@type': 'Organization', name: 'Equipo de Giras', url: 'https://giras.pro' },
      publisher: {
        '@type': 'Organization',
        '@id': 'https://giras.pro/#organization',
        name: 'Giras',
        url: 'https://giras.pro',
        logo: { '@type': 'ImageObject', url: 'https://giras.pro/web-app-manifest-512x512.png' },
      },
      inLanguage: 'es',
      keywords: 'day sheet, equipo',
    })
  })

  it('enlazado al grafo del sitio: @id, isPartOf, about, articleSection y wordCount', () => {
    const s = blogPostingSchema(makeMeta({ wordCount: 987 }), BLOG_AUTHORS.giras)
    expect(s['@id']).toBe('https://giras.pro/blog/segundo-articulo#article')
    expect(s.isPartOf).toEqual({ '@id': 'https://giras.pro/#website' })
    expect(s.about).toEqual({ '@id': 'https://giras.pro/#software' })
    expect(s.articleSection).toBe('Logística de giras')
    expect(s.wordCount).toBe(987)
  })

  it('las @id coinciden con las que declara la portada', () => {
    expect(ORGANIZATION_ID).toBe(SITE_ORGANIZATION_ID)
    expect(WEBSITE_ID).toBe(SITE_WEBSITE_ID)
    expect(SOFTWARE_ID).toBe(SITE_SOFTWARE_ID)
  })

  it('sin portada → sin image; sin coverAlt → ImageObject sin caption', () => {
    expect(blogPostingSchema(makeMeta({ cover: null, coverAlt: null }), BLOG_AUTHORS.giras)).not
      .toHaveProperty('image')
    const s = blogPostingSchema(makeMeta({ coverAlt: null }), BLOG_AUTHORS.giras)
    expect(s.image).not.toHaveProperty('caption')
  })

  it('sin updated → dateModified = date; sin tags → sin keywords; autor persona', () => {
    const s = blogPostingSchema(makeMeta({ updated: null, tags: [] }), BLOG_AUTHORS.eddy)
    expect(s.dateModified).toBe('2026-12-07T00:00:00+01:00')
    expect(s).not.toHaveProperty('keywords')
    // La url del autor es su página del blog.
    expect(s.author).toEqual({
      '@type': 'Person',
      name: 'Eddy',
      url: 'https://giras.pro/blog/autor/eddy',
    })
  })

  it('fechas de los metadatos del build, tal cual', () => {
    // El schema solo lee las fechas que calcula el build (publishedTime/modifiedTime).
    const meta = makeMeta({
      date: '2026-07-01',
      updated: null,
      publishedTime: '2026-07-01T00:00:00+02:00',
      modifiedTime: '2026-07-01T00:00:00+02:00',
    })
    const s = blogPostingSchema(meta, BLOG_AUTHORS.giras)
    expect(s.datePublished).toBe('2026-07-01T00:00:00+02:00')
    expect(s.dateModified).toBe('2026-07-01T00:00:00+02:00')
  })
})

describe('breadcrumbSchema y blogSchema', () => {
  it('posiciones 1..n con URLs absolutas', () => {
    const s = breadcrumbSchema([
      { name: 'Inicio', path: '/' },
      { name: 'Blog', path: '/blog' },
      { name: 'Artículo', path: '/blog/a' },
    ])
    expect(s.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: 'https://giras.pro/' },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: 'https://giras.pro/blog' },
      { '@type': 'ListItem', position: 3, name: 'Artículo', item: 'https://giras.pro/blog/a' },
    ])
  })

  it('blogSchema: como mucho 20 artículos', () => {
    const posts = Array.from({ length: 25 }, (_, i) => makeMeta({ slug: `a-${i}` }))
    const s = blogSchema(posts, 'desc')
    expect(s).toMatchObject({ '@type': 'Blog', url: 'https://giras.pro/blog', inLanguage: 'es' })
    expect(s.blogPost).toHaveLength(20)
    expect(s.publisher).toMatchObject({ '@id': 'https://giras.pro/#organization' })
    expect(s.blogPost[0]).toEqual({
      '@type': 'BlogPosting',
      headline: 'Horarios <de> gira & equipo',
      url: 'https://giras.pro/blog/a-0',
      datePublished: '2026-12-07T00:00:00+01:00',
    })
  })
})

describe('profilePageSchema', () => {
  it('ProfilePage con el autor como mainEntity (nombre, url de su página y bio)', () => {
    expect(profilePageSchema(BLOG_AUTHORS.eddy)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      url: 'https://giras.pro/blog/autor/eddy',
      inLanguage: 'es',
      mainEntity: {
        '@type': 'Person',
        name: 'Eddy',
        url: 'https://giras.pro/blog/autor/eddy',
        description: BLOG_AUTHORS.eddy.bio,
      },
    })
  })

  it('autor sin página (sin slug) → null', () => {
    expect(profilePageSchema(BLOG_AUTHORS.giras)).toBeNull()
  })
})

describe('blogFaqSchema', () => {
  it('FAQPage con @id #faq y Question/acceptedAnswer; sin preguntas → null', () => {
    expect(blogFaqSchema('a', [])).toBeNull()
    expect(blogFaqSchema('a', [{ q: '¿Uno?', a: 'Sí.' }, { q: '¿Dos?', a: 'No.' }])).toEqual({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      '@id': 'https://giras.pro/blog/a#faq',
      isPartOf: { '@id': 'https://giras.pro/blog/a' },
      mainEntity: [
        { '@type': 'Question', name: '¿Uno?', acceptedAnswer: { '@type': 'Answer', text: 'Sí.' } },
        { '@type': 'Question', name: '¿Dos?', acceptedAnswer: { '@type': 'Answer', text: 'No.' } },
      ],
    })
  })
})
