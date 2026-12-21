// Regla de navegación del service worker (spec 2026-12-21-pwa-spec §4.2), compartida con
// `src/sw.ts` y comprobada contra el vhost en `src/test/vhost.spec.ts`.
//
// El SW solo responde con el index.html del precache en las rutas de la SPA del TM: la lista del
// vhost menos `crew` y `w`. La landing, el blog y las páginas legales van siempre a nginx (HTML
// prerenderizado fresco), y el portal del crew, los enlaces de Wallet y las acciones firmadas
// del TM (`/tours/acciones/*`) nunca pasan por el SW.

export const SW_SPA_SEGMENTS = [
  'login',
  'auth',
  'crew-access',
  'admin',
  'home',
  'events',
  'calendar',
  'contacts',
  'tour',
  'tours',
  'reports',
  'settings',
  'billing',
]

export const SW_NAV_ALLOW = new RegExp('^/(' + SW_SPA_SEGMENTS.join('|') + ')(/|$)')

export const SW_NAV_DENY = [/^\/crew(\/|$)/, /^\/w(\/|$)/, /^\/tours\/acciones(\/|$)/]

/** ¿Atiende el SW esta navegación con el index.html del precache? */
export function swHandlesNavigation(pathname: string): boolean {
  return SW_NAV_ALLOW.test(pathname) && !SW_NAV_DENY.some((re) => re.test(pathname))
}
