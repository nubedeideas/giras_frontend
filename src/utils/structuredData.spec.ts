import { describe, expect, it } from 'vitest'
import { createApp, defineComponent, h } from 'vue'
import { createHead, renderSSRHead } from '@unhead/vue/server'
import { BLOG_AUTHORS } from '@/blog/authors'
import { makeMeta } from '@/test/blogFixtures'
import { useJsonLd } from '@/composables/usePageMeta'
import { blogPostingSchema, blogSchema, breadcrumbSchema } from './structuredData'

describe('blogPostingSchema', () => {
  it('artículo actualizado con tags', () => {
    const s = blogPostingSchema(makeMeta(), BLOG_AUTHORS.giras)
    expect(s).toMatchObject({
      '@type': 'BlogPosting',
      headline: 'Horarios <de> gira & equipo',
      url: 'https://giras.pro/blog/segundo-articulo',
      mainEntityOfPage: { '@type': 'WebPage', '@id': 'https://giras.pro/blog/segundo-articulo' },
      image: 'https://giras.pro/blog/segundo-articulo.jpg',
      datePublished: '2026-12-07',
      dateModified: '2026-12-10',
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
    const s = blogPostingSchema(makeMeta({ updated: null, tags: [] }), BLOG_AUTHORS.oscar)
    expect(s.dateModified).toBe('2026-12-07')
    expect(s).not.toHaveProperty('keywords')
    expect(s.author).toEqual({ '@type': 'Person', name: 'Oscar Cortés', url: 'https://giras.pro' })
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
      datePublished: '2026-12-07',
    })
  })
})

describe('useJsonLd', () => {
  it('escapa < para que un </script> del contenido no cierre el bloque', async () => {
    const head = createHead({ disableDefaults: true })
    const app = createApp(
      defineComponent({
        setup() {
          useJsonLd({ headline: 'Hola </script><script>alert(1)</script>' })
          return () => h('div')
        },
      })
    )
    app.use(head)
    app.mount(document.createElement('div'))
    const { headTags } = await renderSSRHead(head)
    expect(headTags).not.toContain('</script><script>alert(1)')
    const json = headTags.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]
    expect(json).toContain('\\u003c/script>')
    expect(JSON.parse(json).headline).toBe('Hola </script><script>alert(1)</script>')
  })
})
