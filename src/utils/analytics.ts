/**
 * Único punto de entrada a `window.dataLayer` (GTM-P7NTLSLC → GA4). GA4 se carga solo desde GTM
 * y su etiqueta tiene send_page_view=false: la app es la única que envía `page_view`.
 * Nunca datos personales (email, nombre, teléfono, tokens): solo códigos y el id interno opaco.
 * El Consent Mode de index.html decide qué llega a Analytics; aquí solo se empujan eventos.
 */

export type DemoPlacement = 'hero' | 'steps' | 'home_hero' | 'feature_import'
export type LoginMethod = 'google' | 'magic_link' | 'magic_code' | 'demo'

// Parámetros de query que sí llegan a GA4: campañas y click ids de Google Ads (no son datos
// personales). Todo lo demás (token, code, state, email, session_id, gtm_debug...) se quita.
const KEPT_QUERY_PARAM = /^(utm_[a-z_]+|gclid|gbraid|wbraid)$/i

function push(payload: Record<string, unknown>) {
  if (typeof window === 'undefined') return
  window.dataLayer = window.dataLayer || []
  window.dataLayer.push(payload)
}

/** `path` + solo la query permitida, sin hash. */
export function sanitizePagePath(path: string, query: string = ''): string {
  const params = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query)
  const kept = new URLSearchParams()
  params.forEach((value, key) => {
    if (KEPT_QUERY_PARAM.test(key)) kept.append(key, value)
  })
  const qs = kept.toString()
  return qs ? `${path}?${qs}` : path
}

export function trackPageView(pagePath: string) {
  push({ event: 'page_view', page_path: pagePath, page_title: document.title })
}

export function trackDemoOpen(placement: DemoPlacement) {
  push({ event: 'demo_open', demo_placement: placement })
}

/** Solo tras la respuesta OK del backend. `source` es el código de origen (`cta_source`). */
export function trackLead(source: string) {
  push({ event: 'generate_lead', lead_source: source })
}

/** `userId` es el uuid interno (o `demo-user`), nunca el email. */
export function trackLogin(method: LoginMethod, userId: string) {
  push({ event: 'login', method, user_id: userId })
}

/** Al cerrar sesión: GTM conserva las claves del dataLayer, así que se borra `user_id` para
 *  que los eventos siguientes no lo hereden. */
export function clearAnalyticsUser() {
  push({ user_id: undefined })
}

let displayModeTracked = false

/** PWA (spec 2026-12-21-pwa-spec §4.3): una vez por carga, si la app va instalada o en pestaña. */
export function trackDisplayMode(mode: 'standalone' | 'browser') {
  if (displayModeTracked) return
  displayModeTracked = true
  push({ event: 'app_display_mode', display_mode: mode })
}
