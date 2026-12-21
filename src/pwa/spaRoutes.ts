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

/**
 * Rutas hijas de `AppLayout`: las únicas donde la app escucha `{type: 'NAVIGATE'}` del SW
 * (`pwa/register.ts` se carga desde `AppLayout`). `/login`, `/auth/*`, `/crew-access` y `/admin`
 * son de la SPA pero están fuera de `AppLayout`; ahí nadie escucha el mensaje.
 */
export const APP_LAYOUT_SEGMENTS = [
  'home',
  'events',
  'calendar',
  'contacts',
  'tour',
  'reports',
  'settings',
  'billing',
]

const APP_LAYOUT_RE = new RegExp('^/(' + APP_LAYOUT_SEGMENTS.join('|') + ')(/|$)')

/** ¿Una ventana en esta ruta atiende `NAVIGATE` (clic en un push)? */
export function appListensForNavigate(pathname: string): boolean {
  return APP_LAYOUT_RE.test(pathname) && swHandlesNavigation(pathname)
}

/**
 * Opciones de la ruta del precache (`precacheAndRoute` en `src/sw.ts`). Por defecto workbox
 * resuelve `/` → `/index.html` (`directoryIndex`), quita `utm_*`/`fbclid` y prueba `<ruta>.html`
 * (`cleanURLs`): así `/` y `/?utm_…` salían del precache con la landing de la versión instalada.
 * Sin ninguna de las tres, solo coincide la URL exacta de un archivo precacheado (los bundles con
 * hash y `/index.html` literal); el shell de la SPA lo da únicamente la NavigationRoute con
 * `SW_NAV_ALLOW`, y `/`, `/tour-managers`, `/blog/*`, `/privacy`… van siempre a nginx.
 *
 * `directoryIndex: ''` en vez de `null`: el tipo de workbox es `string` y la comprobación es
 * por valor falso (`if (directoryIndex && …)`), igual que con `null`.
 */
export const PRECACHE_ROUTE_OPTIONS = {
  directoryIndex: '',
  ignoreURLParametersMatching: [] as RegExp[],
  cleanURLs: false,
}
