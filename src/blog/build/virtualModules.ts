// Código de los módulos virtuales del blog (spec 2026-12-14-blog §4.4). Los genera
// vite-plugins/blog.ts con estas funciones puras; los tipos están en src/blog/virtual.d.ts.
import type { BlogPost, BlogPostMeta } from '../types'

export const ROUTES_ID = 'virtual:blog/routes'
export const POSTS_ID = 'virtual:blog/posts'
export const POST_ID_PREFIX = 'virtual:blog/post/'

/**
 * JSON embebido en JS. `<` como `<` (solo puede aparecer dentro de cadenas): ningún
 * `</script>` del contenido llega literal al chunk.
 */
export function embed(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

/** Solo los slugs con su import() perezoso: va en el chunk de entrada (lo importa el router). */
export function routesModuleCode(slugs: string[]): string {
  const entries = slugs.map(
    (slug) => `  ${embed(slug)}: () => import(${embed(POST_ID_PREFIX + slug)}),`
  )
  return `export const postLoaders = {\n${entries.join('\n')}\n}\n`
}

/** Metadatos de todos los artículos, sin cuerpo (chunk de BlogIndexView). */
export function postsModuleCode(metas: BlogPostMeta[]): string {
  return `export const posts = ${embed(metas)}\n`
}

/** Un artículo: metadatos y HTML (un chunk por artículo). */
export function postModuleCode(post: BlogPost): string {
  return `export default ${embed({ meta: post.meta, html: post.html })}\n`
}
