import { describe, expect, it } from 'vitest'
import { posts } from 'virtual:blog/posts'
import { postLoaders } from 'virtual:blog/routes'

// Módulos virtuales con la config de Vitest: vite-plugins/blog.ts sobre src/test/blog-fixtures,
// sin borradores.
describe('módulos virtuales del blog', () => {
  it('virtual:blog/posts: los publicados, el más reciente primero, sin cuerpo', () => {
    expect(posts.map((p) => p.slug)).toEqual(['segundo-articulo', 'primer-articulo'])
    expect(posts[0]).toMatchObject({ date: '2026-12-07', updated: '2026-12-10', draft: false })
    expect(posts[0]).not.toHaveProperty('html')
  })

  it('virtual:blog/routes: un loader por publicado que devuelve meta y html', async () => {
    expect(Object.keys(postLoaders).sort()).toEqual(['primer-articulo', 'segundo-articulo'])
    const { default: post } = await postLoaders['primer-articulo']()
    expect(post.meta.slug).toBe('primer-articulo')
    expect(post.html).toContain('<h2 id="como-enviarlo">')
    expect(post.html).toContain('&lt;script&gt;')
  })
})
