// Firmas de los artículos (`author:` del frontmatter). Puro: lo usan el build y el JSON-LD.

export interface BlogAuthor {
  name: string
  type: 'Person' | 'Organization'
  url?: string
}

export const BLOG_AUTHORS: Record<string, BlogAuthor> = {
  giras: { name: 'Equipo de Giras', type: 'Organization', url: 'https://giras.pro' },
  oscar: { name: 'Oscar Cortés', type: 'Person', url: 'https://giras.pro' },
}

/** Firma por defecto si una clave no existe (el build ya rechaza autores desconocidos). */
export const DEFAULT_BLOG_AUTHOR = 'giras'

export function blogAuthor(key: string): BlogAuthor {
  return BLOG_AUTHORS[key] ?? BLOG_AUTHORS[DEFAULT_BLOG_AUTHOR]
}
