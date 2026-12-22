// Planes que pintan la landing (sección de precios de la portada y resumen de /tour-managers) y
// que declara el JSON-LD de la portada. `public/llms-full.txt` repite nombres, precios y límites
// a mano: `seo/seoFiles.spec.ts` comprueba que coinciden. Puro, sin imports (va en el chunk de
// las páginas públicas).

export interface LandingPlan {
  id: 'starter' | 'premium' | 'custom'
  name: string
  /** Precio fijo por gira en euros; `null` = a medida (Custom). */
  price: number | null
  /** Máximo de shows por gira; `null` = a medida. */
  maxShows: number | null
  /** Notificaciones de WhatsApp incluidas; `null` = a medida. */
  whatsappLimit: number | null
}

export const LANDING_PLANS: readonly LandingPlan[] = [
  { id: 'starter', name: 'Starter', price: 179, maxShows: 10, whatsappLimit: 500 },
  { id: 'premium', name: 'Premium', price: 300, maxShows: 20, whatsappLimit: 1000 },
  { id: 'custom', name: 'Custom', price: null, maxShows: null, whatsappLimit: null },
]

/**
 * Cantidad con separador de miles fijo por idioma («1.000» en español, «1,000» en inglés).
 * Sin `Intl`: en español `Intl.NumberFormat` no agrupa los números de 4 cifras («1000»).
 */
export function formatPlanCount(value: number, locale: string): string {
  const separator = locale.startsWith('en') ? ',' : '.'
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, separator)
}
