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
