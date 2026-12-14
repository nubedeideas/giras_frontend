import { describe, expect, it } from 'vitest'
import { makeMeta } from '@/test/blogFixtures'
import { postModuleCode, postsModuleCode, routesModuleCode } from './virtualModules'

/** Evalúa el código de un módulo generado (sin imports dinámicos reales). */
function evaluate(code: string): Record<string, unknown> {
  const exports: Record<string, unknown> = {}
  const body = code
    .replace(/export const (\w+) =/g, 'exports.$1 =')
    .replace(/export default /, 'exports.default = ')
  new Function('exports', 'imp', body.replace(/\bimport\(/g, 'imp('))(exports, (id: string) => id)
  return exports
}

describe('módulos virtuales', () => {
  it('routes: un import() por artículo y ningún metadato', () => {
    const code = routesModuleCode(['primer-articulo', 'segundo-articulo'])
    expect(code).toContain('import("virtual:blog/post/primer-articulo")')
    expect(code).toContain('import("virtual:blog/post/segundo-articulo")')
    expect(code).not.toMatch(/title|description|html/)
    const loaders = evaluate(code).postLoaders as Record<string, () => string>
    expect(Object.keys(loaders)).toEqual(['primer-articulo', 'segundo-articulo'])
    expect(loaders['primer-articulo']()).toBe('virtual:blog/post/primer-articulo')
  })

  it('routes sin artículos: objeto vacío', () => {
    expect(evaluate(routesModuleCode([])).postLoaders).toEqual({})
  })

  it('posts: metadatos sin html', () => {
    const meta = makeMeta()
    const code = postsModuleCode([meta])
    expect(code).not.toContain('html')
    expect(evaluate(code).posts).toEqual([meta])
  })

  it('post: el HTML va embebido como JSON; un </script> no rompe el JS', () => {
    const post = { meta: makeMeta(), html: '<p>a</p><script>alert(1)</script>\u2028"`${x}`' }
    const code = postModuleCode(post)
    expect(code).not.toContain('</script>')
    expect(evaluate(code).default).toEqual(post)
  })
})
