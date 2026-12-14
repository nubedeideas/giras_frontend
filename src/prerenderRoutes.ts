// Rutas que vite-ssg prerenderiza (`vite.config.ts` → `ssgOptions.includedRoutes`).
// /terms y /privacy son las URLs legales principales (registradas en Google OAuth); sus alias
// en español también se prerenderizan para que cada URL legal pública responda 200 directa.
//
// `index.html` repite esta lista a mano en el script inline del arranque (spa-boot): en las
// rutas que NO están aquí, nginx sirve la landing prerenderizada como fallback SPA y el script
// la oculta hasta que Vue monta la vista real. `prerenderRoutes.spec.ts` comprueba que las dos
// listas coinciden.
export const PRERENDERED_ROUTES = [
  '/',
  '/terms',
  '/terminos-y-condiciones',
  '/privacy',
  '/politica-de-privacidad',
  '/privacidad',
  '/soporte',
  '/tour-managers',
  // Página 404 (ruta comodín `not-found`): nginx la sirve con `error_page 404`.
  '/404',
] as const
