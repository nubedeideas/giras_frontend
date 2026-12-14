// Módulos virtuales del blog (vite-plugins/blog.ts, código en src/blog/build/virtualModules.ts).

declare module 'virtual:blog/routes' {
  /** Un loader perezoso por artículo publicado (en dev, también los borradores). */
  export const postLoaders: Record<
    string,
    () => Promise<{ default: import('@/blog/types').BlogPost }>
  >
  /** Autores con página `/blog/autor/<slug>` (clave de BLOG_AUTHORS y slug). */
  export const authorPages: { key: string; slug: string }[]
}

declare module 'virtual:blog/posts' {
  /** Metadatos de los artículos, ordenados por fecha descendente. Sin cuerpo. */
  export const posts: import('@/blog/types').BlogPostMeta[]
}

declare module 'virtual:blog/post/*' {
  const post: import('@/blog/types').BlogPost
  export default post
}
