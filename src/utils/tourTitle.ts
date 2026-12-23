/**
 * «Artista — Gira» para títulos del portal del crew. Misma regla que la vista previa
 * de los enlaces en el backend (`apps/crew/services/link_preview.py::preview_title`):
 * solo la gira si no hay artista o coincide con el nombre.
 */
export function tourDisplayTitle(tour: { name?: string | null; artist_name?: string | null }): string {
  const name = (tour.name ?? '').trim()
  const artist = (tour.artist_name ?? '').trim()
  if (!name) return artist
  if (!artist || artist.toLocaleLowerCase() === name.toLocaleLowerCase()) return name
  return `${artist} — ${name}`
}
