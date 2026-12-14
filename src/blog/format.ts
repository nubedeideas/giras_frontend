// Fechas del blog (cliente). `YYYY-MM-DD` del frontmatter con zona UTC explícita: el resultado no
// depende de la zona del navegador ni del runner de los tests.

export function formatBlogDate(date: string, locale: 'es' | 'en'): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Intl.DateTimeFormat(locale === 'es' ? 'es-ES' : 'en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(Date.UTC(y, m - 1, d))
}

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

/** `2026-12-14` → `2026-12-14T00:00:00+01:00` (JSON-LD y `article:*_time`). */
export function blogDateTime(date: string): string {
  return `${date}T00:00:00${madridOffset(date)}`
}

/**
 * Recorta un texto a `max` caracteres como mucho (meta description), en el último espacio y con
 * `…`. Sin recorte si ya cabe.
 */
export function truncateText(text: string, max = 155): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  const base = space > max / 2 ? cut.slice(0, space) : cut
  return `${base.replace(/[\s,.;:—-]+$/, '')}…`
}
