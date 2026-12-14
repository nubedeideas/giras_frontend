// Rutas de los artículos del blog (spec 2026-12-14-blog §4.3): una ruta estática por artículo,
// así vite-ssg las prerenderiza (`includedRoutesFor`) y un slug inexistente cae en la 404. Va en
// el chunk de entrada con el router: solo `vue` y los loaders; la vista y el artículo son lazy.
import { defineComponent, h } from 'vue'
import type { RouteRecordRaw } from 'vue-router'
import type { BlogPost } from './types'

export type BlogPostLoader = () => Promise<{ default: BlogPost }>

export function blogPostRoutes(loaders: Record<string, BlogPostLoader>): RouteRecordRaw[] {
  return Object.keys(loaders)
    .sort()
    .map((slug) => ({
      path: `/blog/${slug}`,
      name: `blog-post-${slug}`,
      meta: { public: true, messages: ['pages'] },
      // La vista y el artículo se descargan juntos; al montar, los datos ya están (sin Suspense).
      component: async () => {
        const [{ default: View }, { default: post }] = await Promise.all([
          import('@/views/BlogPostView.vue'),
          loaders[slug](),
        ])
        return defineComponent({ name: 'BlogPostRoute', setup: () => () => h(View, { post }) })
      },
    }))
}

/**
 * Una ruta estática por autor con página (`/blog/autor/<slug>`, prerenderizada como los
 * artículos). Recibe solo clave y slug (`virtual:blog/routes`): nombre, bio y artículos los lee la
 * vista perezosa, fuera del chunk de entrada.
 */
export function blogAuthorRoutes(pages: { key: string; slug: string }[]): RouteRecordRaw[] {
  return [...pages]
    .sort((a, b) => a.slug.localeCompare(b.slug))
    .map(({ key, slug }) => ({
      path: `/blog/autor/${slug}`,
      name: `blog-author-${slug}`,
      meta: { public: true, messages: ['pages'] },
      component: () => import('@/views/BlogAuthorView.vue'),
      props: { authorKey: key },
    }))
}
