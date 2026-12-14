// Fechas con hora y zona de los artículos (JSON-LD `datePublished`/`dateModified` y
// `article:*_time`). Solo build: el cálculo usa `Intl` con `timeZoneName: 'longOffset'`, que
// Safari < 15.4 no soporta (RangeError); el cliente solo lee los strings ya calculados.

/** Zona de las fechas del blog: los artículos se publican desde España. */
export const BLOG_TIME_ZONE = 'Europe/Madrid'

/**
 * Desfase de Europe/Madrid (`+01:00` en invierno, `+02:00` en verano) a las 00:00 de esa fecha.
 * Se mide a las 00:00 UTC: la medianoche de Madrid cae entre las 22:00 y las 23:00 UTC del día
 * anterior y los cambios de hora de la UE son a la 01:00 UTC, así que el desfase es el mismo. No
 * depende de la zona de la máquina: `Intl` con zona explícita y `longOffset` (`GMT+01:00`).
 */
export function madridOffset(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const part = new Intl.DateTimeFormat('en-US', {
    timeZone: BLOG_TIME_ZONE,
    timeZoneName: 'longOffset',
  })
    .formatToParts(Date.UTC(y, m - 1, d))
    .find((p) => p.type === 'timeZoneName')?.value
  const match = part?.match(/^GMT([+-]\d{2}):?(\d{2})?$/)
  // `GMT` a secas es desfase cero (no ocurre en Madrid, pero el formato lo permite).
  return match ? `${match[1]}:${match[2] ?? '00'}` : '+00:00'
}

/** `2026-12-14` → `2026-12-14T00:00:00+01:00`. */
export function madridDateTime(date: string): string {
  return `${date}T00:00:00${madridOffset(date)}`
}
