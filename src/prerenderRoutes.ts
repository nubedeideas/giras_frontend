// Rutas que vite-ssg prerenderiza (`vite.config.ts` → `ssgOptions.includedRoutes` →
// `includedRoutesFor`).
// /terms y /privacy son las URLs legales principales (registradas en Google OAuth); sus alias
// en español también se prerenderizan para que cada URL legal pública responda 200 directa.
//
// `index.html` repite esta lista y la de prefijos a mano en el script inline del arranque
// (spa-boot): en las rutas que NO están aquí, nginx sirve la landing prerenderizada como fallback
// SPA y el script la oculta hasta que Vue monta la vista real. `prerenderRoutes.spec.ts` comprueba
// que las listas coinciden.
export const PRERENDERED_ROUTES = [
  '/',
  '/terms',
  '/terminos-y-condiciones',
  '/privacy',
  '/politica-de-privacidad',
  '/privacidad',
  '/soporte',
  '/tour-managers',
  '/blog',
  // Funcionalidades (spec 2026-12-22-contenidos-web §4.4): hub y una ruta por página.
  '/funcionalidades',
  '/funcionalidades/importar-itinerario-con-ia',
  '/funcionalidades/avisos-whatsapp-equipo',
  '/funcionalidades/day-sheet',
  '/funcionalidades/portal-del-equipo',
  // Página 404 (ruta comodín `not-found`): nginx la sirve con `error_page 404`.
  '/404',
] as const

// Prefijos cuyas rutas concretas (sin parámetros) prerenderiza vite-ssg: un artículo del blog es
// una ruta estática `/blog/<slug>` generada desde `virtual:blog/routes`. Debajo de un prefijo no
// puede haber rutas de la SPA: lo que no existe responde 404 real en nginx (spec 2026-12-14-blog
// §4.3), así que su segmento nunca va en la lista de la SPA del vhost (lo comprueba vhost.spec).
export const PRERENDERED_PREFIXES = ['/blog/'] as const

const isConcrete = (path: string) => !path.includes(':') && !path.includes('*')

/** La ruta se sirve prerenderizada: exacta o bajo un prefijo (y sin parámetros). */
export function isPrerendered(path: string): boolean {
  if ((PRERENDERED_ROUTES as readonly string[]).includes(path)) return true
  return isConcrete(path) && PRERENDERED_PREFIXES.some((prefix) => path.startsWith(prefix))
}

/**
 * Rutas que prerenderiza vite-ssg a partir de los `paths` del router: `PRERENDERED_ROUTES` y,
 * después y en orden alfabético, las rutas concretas bajo un prefijo. Sin duplicados.
 */
export function includedRoutesFor(paths: readonly string[]): string[] {
  const fixed: string[] = [...PRERENDERED_ROUTES]
  const extra = paths.filter(
    (p) => !fixed.includes(p) && isConcrete(p) && PRERENDERED_PREFIXES.some((x) => p.startsWith(x))
  )
  return [...fixed, ...[...new Set(extra)].sort()]
}
