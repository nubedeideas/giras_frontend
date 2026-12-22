// Planes que pinta la landing (sección de precios) y que declara el JSON-LD de la portada.
// `public/llms-full.txt` repite nombres y precios a mano: `seo/seoFiles.spec.ts` comprueba que
// coinciden. Puro, sin imports (va en el chunk de la portada).

export interface LandingPlan {
  id: 'starter' | 'premium' | 'custom'
  name: string
  /** Precio fijo por gira en euros; `null` = a medida (Custom). */
  price: number | null
}

export const LANDING_PLANS: readonly LandingPlan[] = [
  { id: 'starter', name: 'Starter', price: 179 },
  { id: 'premium', name: 'Premium', price: 300 },
  { id: 'custom', name: 'Custom', price: null },
]
