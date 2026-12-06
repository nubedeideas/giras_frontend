/**
 * Fin de gira en las vistas del crew (spec day sheet ajustes, AJ13-AJ15). Puras: comparan fechas
 * YYYY-MM-DD como texto (el orden lexicográfico es el cronológico), sin reloj del navegador.
 * Una fecha vacía (backend viejo) nunca marca el fin.
 */

/** El día cae después del último día de la gira. */
export function isAfterTourEnd(date: string, endDate: string | null | undefined): boolean {
  return !!date && !!endDate && date > endDate
}

/** El día es el último de la gira. */
export function isTourEndDay(date: string, endDate: string | null | undefined): boolean {
  return !!date && !!endDate && date === endDate
}

/** La card de despedida sale desde el último día de la gira (`today ≥ end_date`), nunca antes. */
export function showFarewell(
  today: string | null | undefined,
  endDate: string | null | undefined
): boolean {
  return !!today && !!endDate && today >= endDate
}
