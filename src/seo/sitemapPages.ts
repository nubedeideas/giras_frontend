// Páginas fijas del sitemap (antes `public/sitemap.xml`, spec 2026-12-14-blog §4.7). El sitemap
// se genera en build (src/blog/build/feeds.ts) con estas páginas y los artículos publicados.
// Una ruta prerenderizada nueva que deba indexarse se añade aquí. Puro, sin imports.

export interface SitemapPage {
  /** Ruta que empieza por `/`. */
  path: string
  /** YYYY-MM-DD */
  lastmod: string
  changefreq: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never'
  /** Como texto, para conservar `1.0` tal cual. */
  priority: string
}

export const SITEMAP_PAGES: SitemapPage[] = [
  { path: '/', lastmod: '2026-12-22', changefreq: 'weekly', priority: '1.0' },
  { path: '/tour-managers', lastmod: '2026-12-22', changefreq: 'monthly', priority: '0.8' },
  { path: '/funcionalidades', lastmod: '2026-12-22', changefreq: 'monthly', priority: '0.7' },
  {
    path: '/funcionalidades/importar-itinerario-con-ia',
    lastmod: '2026-12-22',
    changefreq: 'monthly',
    priority: '0.7',
  },
  {
    path: '/funcionalidades/avisos-whatsapp-equipo',
    lastmod: '2026-12-22',
    changefreq: 'monthly',
    priority: '0.7',
  },
  {
    path: '/funcionalidades/day-sheet',
    lastmod: '2026-12-22',
    changefreq: 'monthly',
    priority: '0.7',
  },
  {
    path: '/funcionalidades/portal-del-equipo',
    lastmod: '2026-12-22',
    changefreq: 'monthly',
    priority: '0.7',
  },
  { path: '/soporte', lastmod: '2026-12-14', changefreq: 'monthly', priority: '0.5' },
  { path: '/terms', lastmod: '2026-12-14', changefreq: 'yearly', priority: '0.3' },
  { path: '/privacy', lastmod: '2026-12-14', changefreq: 'yearly', priority: '0.3' },
]
