/**
 * Evento personalizado para GTM (`window.dataLayer`). Nunca datos personales (email, nombre,
 * tokens): solo códigos de origen o ubicación. El Consent Mode de index.html decide qué llega
 * a Analytics; aquí solo se empuja el evento.
 */
export function trackEvent(event: string, params: Record<string, string | number> = {}) {
  if (typeof window === 'undefined') return
  window.dataLayer = window.dataLayer || []
  window.dataLayer.push({ event, ...params })
}
