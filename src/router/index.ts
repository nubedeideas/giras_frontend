import { nextTick } from 'vue'
import { getActivePinia } from 'pinia'
import type { RouteLocationNormalized, RouteRecordRaw, Router } from 'vue-router'
import { hasStoredSession } from '@/utils/sessionKeys'
import { parsePlanIntent, savePlanIntent } from '@/utils/planIntent'
import { sanitizePagePath, trackPageView } from '@/utils/analytics'
import { clearChunkReloadFlag, isChunkLoadError, reloadOnceForChunkError } from '@/utils/chunkReload'
import { ensureRouteMessages, type MessageScope } from '@/i18n'
import { authorPages, postLoaders } from 'virtual:blog/routes'
import { blogAuthorRoutes, blogPostRoutes } from '@/blog/routes'

declare module 'vue-router' {
  interface RouteMeta {
    /**
     * Bloques de textos que necesita la ruta, además de `public` (que se carga siempre). Sin
     * declarar ⇒ `['app']`: una ruta nueva que lo olvide funciona igual, solo que más pesada.
     * Una ruta pública nueva lo declara (spec 2026-12-14-landing-ligera, §4.2).
     */
    messages?: MessageScope[]
  }
}

export const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'landing',
    component: () => import('@/views/LandingView.vue'),
    // `marketing`: la FAQ (spec 2026-12-22-contenidos-web §4.1), fuera del entry.
    meta: { public: true, messages: ['marketing'] },
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { public: true, messages: ['pages'] },
  },
  {
    path: '/auth/callback',
    name: 'auth-callback',
    component: () => import('@/views/AuthCallbackView.vue'),
    meta: { public: true },
  },
  {
    path: '/auth/magic-link',
    // `/auth/verify` es el enlace que mandaba el email del backend: sin alias se quedaba en blanco
    alias: '/auth/verify',
    name: 'auth-magic-link',
    component: () => import('@/views/MagicLinkView.vue'),
    meta: { public: true },
  },
  {
    // Landing comercial para tour managers (campañas). Prerenderizada.
    path: '/tour-managers',
    name: 'tour-managers',
    component: () => import('@/views/TourManagersLandingView.vue'),
    meta: { public: true, messages: ['marketing'] },
  },
  {
    // URL antigua de la landing de campañas: se mantiene como redirect.
    path: '/landing',
    redirect: '/tour-managers',
  },
  {
    // /terms and /privacy are the URLs registered in the Google OAuth consent screen: they
    // must answer 200 with the full page (prerendered), so the Spanish paths are aliases that
    // render the same view instead of redirects. Canonical points at the primary path.
    path: '/terms',
    alias: ['/terminos-y-condiciones'],
    name: 'terms',
    component: () => import('@/views/TermsView.vue'),
    meta: { public: true, messages: ['pages'] },
  },
  {
    path: '/privacy',
    alias: ['/politica-de-privacidad', '/privacidad'],
    name: 'privacy',
    component: () => import('@/views/PrivacyView.vue'),
    meta: { public: true, messages: ['pages'] },
  },
  {
    path: '/soporte',
    name: 'support',
    component: () => import('@/views/SupportView.vue'),
    meta: { public: true, messages: ['pages'] },
  },
  {
    // Portal del crew: enlace personal firmado, sin cuenta. Fuera de AppLayout, sin sesión,
    // sin page_view a GTM (el token va en la URL) y sin prerender (no está en includedRoutes).
    path: '/crew/:token',
    name: 'crew-portal',
    component: () => import('@/views/CrewPortalView.vue'),
    meta: { public: true, crew: true },
  },
  {
    // Day sheet del crew (vista móvil de un día). Mismo meta que el portal: sin sesión, sin
    // page_view y sin prerender. Antes del catch-all de `/crew/`; una fecha que no casa con
    // YYYY-MM-DD cae en `crew-portal-invalid`.
    path: '/crew/:token/dia/:date(\\d{4}-\\d{2}-\\d{2})',
    name: 'crew-day',
    component: () => import('@/views/DaySheetView.vue'),
    meta: { public: true, crew: true },
  },
  {
    // `/crew/` sin token o con sufijos: misma vista, que muestra "enlace no válido" sin llamar
    // a la API. Mismo meta: sin sesión ni page_view.
    path: '/crew/:pathMatch(.*)*',
    name: 'crew-portal-invalid',
    component: () => import('@/views/CrewPortalView.vue'),
    meta: { public: true, crew: true },
  },
  {
    // Enlace de Wallet del crew (plantillas v2, §4.1): mismo meta que el portal (sin sesión, sin
    // page_view y sin prerender). Según el modo del backend abre la agenda o «Muy pronto».
    path: '/w/:token',
    name: 'crew-wallet',
    component: () => import('@/views/CrewWalletView.vue'),
    meta: { public: true, crew: true },
  },
  {
    // `/w/` sin token o con sufijos: misma vista, que muestra «enlace no válido» sin llamar a la API.
    path: '/w/:pathMatch(.*)*',
    name: 'crew-wallet-invalid',
    component: () => import('@/views/CrewWalletView.vue'),
    meta: { public: true, crew: true },
  },
  {
    // Day sheet con sesión (enlace del email y del WhatsApp del TM y los admins): la misma
    // vista que el crew, fuera de AppLayout. Va antes del catch-all de `/tours/`.
    path: '/tours/:tourUuid/day-sheet/:date(\\d{4}-\\d{2}-\\d{2})',
    name: 'tour-day-sheet',
    component: () => import('@/views/DaySheetView.vue'),
    meta: { requiresAuth: true },
  },
  {
    // Enlace firmado de una acción del TM (conector de WhatsApp, spec 2026-12-19 §7.4). Fuera de
    // AppLayout y sin exigir sesión (la guarda carga la store solo si hay sesión guardada), sin
    // page_view (el token va en la URL), sin ConsentBanner y sin prerender. Antes del catch-all de
    // `/tours/`, que cubre el regex SPA del vhost. Textos: bloque `app` (sin `meta.messages`, que
    // es lo mismo que `['app']`; la tabla de i18n/scopes.spec solo lista las rutas sin `app`).
    path: '/tours/acciones/:token',
    name: 'tm-action-link',
    component: () => import('@/views/TmActionLinkView.vue'),
    meta: { public: true, tokenLink: true },
  },
  {
    // Enlaces antiguos de WhatsApp/email (`tours/{uuid}/...`) que no tienen ruta propia: en vez
    // de una página en blanco, al dashboard (o a /login sin sesión, por el guard de /home).
    path: '/tours/:pathMatch(.*)*',
    redirect: '/home',
  },
  {
    // Cuentas solo de crew (`app_access: 'crew_only'`): en Giras solo el TM entra en la app; el
    // resto del equipo consulta la gira con su enlace personal `/crew/:token`. Fuera de AppLayout
    // y sin prerender (no está en includedRoutes). La guarda manda aquí cualquier otra ruta con
    // sesión de una cuenta crew-only, y a /home a quien no lo es.
    path: '/crew-access',
    name: 'crew-access',
    component: () => import('@/views/CrewAccessView.vue'),
    meta: { requiresAuth: true, crewOnly: true },
  },
  {
    path: '/admin',
    name: 'admin',
    component: () => import('@/views/AdminView.vue'),
    meta: { requiresAuth: true, requiresSuperuser: true },
  },
  {
    path: '/',
    component: () => import('@/layouts/AppLayout.vue'),
    meta: { requiresAuth: true },
    children: [
      { path: 'home', name: 'home', component: () => import('@/views/DashboardView.vue') },
      { path: 'events', name: 'events', component: () => import('@/views/EventsView.vue') },
      { path: 'calendar', name: 'calendar', component: () => import('@/views/CalendarView.vue') },
      { path: 'contacts', name: 'contacts', component: () => import('@/views/ContactsView.vue') },
      { path: 'tour', name: 'tour', component: () => import('@/views/TourView.vue') },
      {
        // Revisión de una importación (F1). La vista la completa el lote 2.
        path: 'tour/import/:jobUuid',
        name: 'tour-import',
        component: () => import('@/views/ImportReviewView.vue'),
      },
      { path: 'reports', name: 'reports', component: () => import('@/views/ReportsView.vue') },
      { path: 'settings', name: 'settings', component: () => import('@/views/SettingsView.vue') },
      {
        // Vuelta del checkout de la pasarela (URLs de `build_return_urls` y de la Payment Source
        // de Viva). Con sesión: sin ella el guard manda a /login y la query se pierde (el webhook
        // activa el plan igualmente). Sin prerender (no está en includedRoutes).
        path: 'billing/return/:provider(cobry|stripe|viva-wallet)/:outcome(success|cancel)',
        name: 'billing-return',
        component: () => import('@/views/BillingReturnView.vue'),
      },
    ],
  },
  {
    // Blog (spec 2026-12-14-blog-markdown): índice y una ruta estática por artículo publicado,
    // todas prerenderizadas. Sin guarda de sesión: con sesión, /blog tampoco redirige.
    path: '/blog',
    name: 'blog',
    component: () => import('@/views/BlogIndexView.vue'),
    meta: { public: true, messages: ['pages'] },
  },
  ...blogPostRoutes(postLoaders),
  // Páginas de autor (/blog/autor/<slug>): `autor` es un slug reservado para los artículos.
  ...blogAuthorRoutes(authorPages),
  {
    // Funcionalidades (spec 2026-12-22-contenidos-web §4.4): hub y una ruta por página, todas
    // prerenderizadas y públicas. Rutas y `messages` repetidos a mano de src/features/catalog.ts
    // (importarlo metería el catálogo en el chunk de entrada); features/catalog.spec.ts lo vigila.
    path: '/funcionalidades',
    name: 'features',
    component: () => import('@/views/FeaturesHubView.vue'),
    meta: { public: true, messages: ['content'] },
  },
  {
    path: '/funcionalidades/importar-itinerario-con-ia',
    name: 'feature-import',
    component: () => import('@/views/FeaturePageView.vue'),
    props: { feature: 'import' },
    meta: { public: true, messages: ['content'] },
  },
  {
    // `marketing`: el aviso de ejemplo (whatsapp-reminder-card.vue) lee `tmExtra.team.whatsapp`.
    path: '/funcionalidades/avisos-whatsapp-equipo',
    name: 'feature-whatsapp',
    component: () => import('@/views/FeaturePageView.vue'),
    props: { feature: 'whatsapp' },
    meta: { public: true, messages: ['content', 'marketing'] },
  },
  {
    path: '/funcionalidades/day-sheet',
    name: 'feature-daySheet',
    component: () => import('@/views/FeaturePageView.vue'),
    props: { feature: 'daySheet' },
    meta: { public: true, messages: ['content'] },
  },
  {
    path: '/funcionalidades/portal-del-equipo',
    name: 'feature-portal',
    component: () => import('@/views/FeaturePageView.vue'),
    props: { feature: 'portal' },
    meta: { public: true, messages: ['content'] },
  },
  {
    // Comodín: cualquier URL que no exista. Se prerenderiza como /404 (prerenderRoutes.ts) y
    // nginx la sirve con código 404; aquí la SPA la pinta igual en navegación interna.
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { public: true, messages: [] },
  },
]

/**
 * La store de sesión se carga bajo demanda: con ella vienen las stores de la app y luxon, que no
 * pueden entrar en el JS inicial de las páginas públicas (spec 2026-12-14-landing-ligera, F1).
 */
async function loadAuthStore() {
  const { useAuthStore } = await import('@/stores/auth')
  return useAuthStore()
}

/** La store ya existe en esta sesión de la SPA (p. ej. modo demo, que no deja token). */
function authStoreActive(): boolean {
  return getActivePinia()?.state.value.auth !== undefined
}

/**
 * Adelanta la descarga de los textos de la ruta para que vaya en paralelo con el chunk de la
 * vista. Solo cuando la guarda deja pasar: una navegación redirigida (p. ej. /home sin sesión →
 * /login) no descarga el bloque `app`. Un fallo aquí no importa: `beforeResolve` lo reintenta y
 * es quien hace fallar la navegación.
 */
function prefetchRouteMessages(to: RouteLocationNormalized) {
  ensureRouteMessages(to).catch(() => {})
}

/** Registered from main.ts's ViteSSG setup callback, against the router instance it creates. */
export function setupRouterGuards(router: Router) {
  router.beforeEach(async (to) => {
    // Static prerender pass (vite-ssg) — auth state doesn't exist/matter for a static build,
    // the client re-runs this guard for real once it hydrates in the browser.
    if (import.meta.env.SSR) return
    // El portal del crew no toca la sesión: ni fetchMe ni redirecciones por login.
    if (to.meta.crew) {
      prefetchRouteMessages(to)
      return
    }

    // Visitante anónimo (sin token guardado ni store instanciada) en una ruta sin sesión: una
    // store nueva tendría isLoggedIn=false, user=null e isDemoMode=false, y con eso ninguna rama
    // de abajo redirige. Se ahorra la carga de la store. /login sí la carga (rama `?plan=`).
    const needsAuth =
      Boolean(to.meta.requiresAuth) ||
      to.name === 'login' ||
      hasStoredSession() ||
      authStoreActive()
    if (!needsAuth) {
      prefetchRouteMessages(to)
      return
    }

    const auth = await loadAuthStore()

    // If we have a token but no user yet, validate with the API before routing
    if (auth.accessToken && !auth.user && !auth.isDemoMode) {
      await auth.fetchMe()
    }

    // F7: intención de plan desde la landing (`/login?plan=premium`). Se guarda (si el código es
    // válido) y la URL queda siempre sin query, para que «atrás» o recargar no la vuelvan a guardar.
    if (to.name === 'login' && 'plan' in to.query) {
      const code = auth.isDemoMode ? null : parsePlanIntent(to.query.plan)
      if (code) savePlanIntent(code)
      return auth.isLoggedIn ? '/home' : { path: '/login', replace: true }
    }

    // Sin sesión se va a /login sin query: el enlace del aviso de pago al Super Admin
    // (`/admin?tab=payments&search=…`) pierde la búsqueda. Comportamiento previo a F7 (no hay
    // `redirect` tras login); se deja para una fase posterior.
    if (to.meta.requiresAuth && !auth.isLoggedIn) return '/login'
    // Solo el TM entra en la app (spec 2026-12-06-acceso-solo-tm). Sin `app_access` en la
    // respuesta (backend anterior) la cuenta cuenta como `full`.
    if (to.meta.crewOnly && !auth.isCrewOnly) return '/home'
    if (to.meta.requiresAuth && !to.meta.crewOnly && auth.isCrewOnly) return '/crew-access'
    if (to.meta.requiresSuperuser && !auth.user?.is_superuser) return '/home'
    if ((to.name === 'login' || to.name === 'landing') && auth.isLoggedIn) return '/home'
    prefetchRouteMessages(to)
  })

  // Textos de la ruta antes de pintarla. SIN el corte de SSR: también tiene que correr al
  // prerenderizar, o el HTML sale con claves crudas (`<title>privacy.metaTitle</title>`).
  // `beforeResolve` y no `beforeEach`: no descarga textos de una navegación que acaba redirigida.
  router.beforeResolve(async (to) => {
    await ensureRouteMessages(to)
  })

  // page_view virtual para GTM: la SPA no recarga la página y la etiqueta de GA4 tiene
  // send_page_view=false, así que este es el único page_view (carga inicial incluida).
  router.afterEach(async (to, from, failure) => {
    if (import.meta.env.SSR) return
    // Navegación fallida o duplicada (pulsar el enlace de la ruta actual): no hay página nueva.
    if (failure) return
    // El token del portal del crew, del enlace de Wallet y de las acciones del TM va en la ruta:
    // no puede llegar a GTM.
    if (to.meta.crew || to.meta.tokenLink) return
    // Solo cambia el #ancla (botones de la landing que bajan al formulario): misma página.
    const withoutHash = (fullPath: string) => fullPath.split('#')[0]
    if (from.matched.length && withoutHash(to.fullPath) === withoutHash(from.fullPath)) return

    // Query filtrada en utils/analytics (fuera tokens, code/state de OAuth, ids de sesión...).
    const [, query = ''] = withoutHash(to.fullPath).split('?')
    const pagePath = sanitizePagePath(to.path, query)
    // El título lo pone unhead al montar la vista nueva, en un setTimeout(0) posterior al
    // afterEach: se espera al render y a ese timer para no enviar el título de la página anterior.
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    trackPageView(pagePath)
  })

  // Chunk con hash viejo tras un deploy (vista, store de sesión o bloque de textos): recarga el
  // destino una vez para traer el index.html nuevo (utils/chunkReload). Sin esto el clic no hace
  // nada y una recarga dura se queda en la landing sin hidratar.
  router.afterEach((_to, _from, failure) => {
    if (!import.meta.env.SSR && !failure) clearChunkReloadFlag()
  })
  router.onError((error, to) => {
    if (import.meta.env.SSR || !isChunkLoadError(error)) return
    reloadOnceForChunkError(to.fullPath)
  })
}
