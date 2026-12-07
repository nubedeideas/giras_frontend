/**
 * Ruta de una actividad con origen y destino (spec 2026-12-07 §4, bloque R). Misma tabla que
 * `apps/events/services/activity_links.route_text` en el backend:
 *
 * | origen | destino | hasDestination | Resultado      |
 * |--------|---------|----------------|----------------|
 * | A      | B       | cualquiera     | «A → B»        |
 * | A      | —       | true           | «Desde A»      |
 * | —      | B       | true           | «Hasta B»      |
 * | A      | —       | false          | «A»            |
 * | —      | B       | false          | «B»            |
 * | —      | —       | cualquiera     | ''             |
 *
 * No filtra placeholders (`TBC`): pinta lo que trae la API.
 */
export type RouteTranslate = (key: string, named?: Record<string, unknown>) => string

export function routeLabel(
  t: RouteTranslate,
  origin: string | null | undefined,
  destination: string | null | undefined,
  hasDestination: boolean
): string {
  const from = (origin ?? '').trim()
  const to = (destination ?? '').trim()
  if (from && to) return t('activity.route.both', { origin: from, destination: to })
  if (!from && !to) return ''
  if (!hasDestination) return from || to
  return from ? t('activity.route.from', { place: from }) : t('activity.route.to', { place: to })
}

/**
 * `has_destination` del tipo de actividad; si el backend aún no lo manda (antes del deploy de R2),
 * se deduce de que haya destino.
 */
export function hasDestinationOr(
  flag: boolean | null | undefined,
  destination: string | null | undefined
): boolean {
  return flag ?? !!(destination ?? '').trim()
}
