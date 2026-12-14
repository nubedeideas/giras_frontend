import { describe, expect, it } from 'vitest'
import { BLOG_AUTHORS } from './authors'
import { makeMeta } from '@/test/blogFixtures'
import { blogPostingSchema, blogSchema, breadcrumbSchema, profilePageSchema } from './structuredData'

describe('blogPostingSchema', () => {
  it('artículo actualizado con tags', () => {
    const s = blogPostingSchema(makeMeta(), BLOG_AUTHORS.giras)
    expect(s).toMatchObject({
      '@type': 'BlogPosting',
      headline: 'Horarios <de> gira & equipo',
      url: 'https://giras.pro/blog/segundo-articulo',
      mainEntityOfPage: { '@type': 'WebPage', '@id': 'https://giras.pro/blog/segundo-articulo' },
      image: 'https://giras.pro/blog/segundo-articulo.jpg',
      datePublished: '2026-12-07T00:00:00+01:00',
      dateModified: '2026-12-10T00:00:00+01:00',
      author: { '@type': 'Organization', name: 'Equipo de Giras', url: 'https://giras.pro' },
      publisher: {
        '@type': 'Organization',
        name: 'Giras',
        logo: { '@type': 'ImageObject', url: 'https://giras.pro/web-app-manifest-512x512.png' },
      },
      inLanguage: 'es',
      keywords: 'day sheet, equipo',
    })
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
