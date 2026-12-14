import { describe, expect, it } from 'vitest'
import { BLOG_AUTHORS, blogAuthorUrl } from './authors'

describe('blogAuthorUrl', () => {
  it('con slug, la url es siempre su página (firma y JSON-LD no divergen)', () => {
    expect(blogAuthorUrl(BLOG_AUTHORS.eddy)).toBe('https://giras.pro/blog/autor/eddy')
    expect(blogAuthorUrl({ name: 'Ana', type: 'Person', slug: 'ana', url: 'https://otra.web' })).toBe(
      'https://giras.pro/blog/autor/ana'
    )
  })

  it('sin slug, la url declarada o null', () => {
    expect(blogAuthorUrl(BLOG_AUTHORS.giras)).toBe('https://giras.pro')
    expect(blogAuthorUrl({ name: 'X', type: 'Person' })).toBeNull()
  })

  it('ningún autor con página declara url a mano', () => {
    for (const a of Object.values(BLOG_AUTHORS)) if (a.slug) expect(a.url).toBeUndefined()
  })
})
