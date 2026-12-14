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
