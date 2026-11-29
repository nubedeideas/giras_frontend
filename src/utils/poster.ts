/**
 * Cartel de la gira (cabecera del WhatsApp de bienvenida). Mismo límite de tamaño que
 * `validate_image_file` del backend y que Meta para la cabecera de media; solo JPEG/PNG, que es lo
 * que admite WhatsApp (el backend acepta también GIF/WebP).
 */
export const POSTER_MAX_BYTES = 5 * 1024 * 1024
export const POSTER_ACCEPT = 'image/jpeg,image/png'

const TYPES = ['image/jpeg', 'image/png']
const EXT_RE = /\.(jpe?g|png)$/i

export type PosterProblem = 'tooLarge' | 'invalidType'

/** Problema del archivo elegido, o null si se puede subir. Sin `type`, se mira la extensión. */
export function posterProblem(file: File): PosterProblem | null {
  if (file.size > POSTER_MAX_BYTES) return 'tooLarge'
  const okType = file.type ? TYPES.includes(file.type) : EXT_RE.test(file.name)
  return okType ? null : 'invalidType'
}
