/**
 * Vuelta tras el login (spec 2026-12-19-conector-acciones-tm-whatsapp §7.4). El enlace «Revisar en
 * Giras» de un mensaje al TM (`/tours/acciones/<token>`) guarda aquí su ruta antes de mandar a
 * `/login`; `AuthCallbackView` y `MagicLinkView` la consumen antes de su destino por defecto
 * (`/home`). Vive en `localStorage` (no en `sessionStorage`) porque el enlace mágico se abre desde
 * el correo en otra pestaña. Caduca a los 30 min.
 *
 * Solo vale para los enlaces de acción del TM: `consume()` exige la lista blanca, así que nada
 * guardado aquí puede convertirse en una redirección abierta (`//evil.com`) ni en un salto a otra
 * ruta de la app. El resto de rutas sigue yendo a `/home` tras el login.
 */

export const POST_LOGIN_REDIRECT_KEY = 'giras.postLoginRedirect'
export const POST_LOGIN_REDIRECT_MAX_AGE_MS = 30 * 60 * 1000

const ALLOWED = /^\/tours\/acciones\/[A-Za-z0-9_-]{20,64}$/

/** La ruta casa con la lista blanca (solo enlaces de acción del TM, sin query ni fragmento). */
export function isAllowedPostLoginPath(path: unknown): path is string {
  return typeof path === 'string' && ALLOWED.test(path)
}

/** `localStorage` o `null` (prerender de vite-ssg, almacenamiento bloqueado). */
function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function clear(): void {
  try {
    storage()?.removeItem(POST_LOGIN_REDIRECT_KEY)
  } catch {
    // nada que limpiar
  }
}

/** Guarda la ruta de vuelta. Una ruta fuera de la lista blanca no se guarda. */
export function savePostLoginRedirect(path: string, now = Date.now()): void {
  if (!isAllowedPostLoginPath(path)) return
  try {
    storage()?.setItem(
      POST_LOGIN_REDIRECT_KEY,
      JSON.stringify({ path, exp: now + POST_LOGIN_REDIRECT_MAX_AGE_MS })
    )
  } catch {
    // Almacenamiento lleno o bloqueado: tras el login se va a /home.
  }
}

/**
 * Devuelve la ruta guardada si no ha caducado y casa con la lista blanca, y la borra siempre (un
 * solo uso, también si estaba caducada o corrupta). `null` si no hay ninguna válida.
 */
export function consumePostLoginRedirect(now = Date.now()): string | null {
  let raw: string | null = null
  try {
    raw = storage()?.getItem(POST_LOGIN_REDIRECT_KEY) ?? null
  } catch {
    return null
  }
  if (raw === null) return null
  clear()
  try {
    const data = JSON.parse(raw) as { path?: unknown; exp?: unknown } | null
    const exp = typeof data?.exp === 'number' ? data.exp : NaN
    if (isAllowedPostLoginPath(data?.path) && Number.isFinite(exp) && now <= exp) return data.path
  } catch {
    // JSON corrupto: sin vuelta.
  }
  return null
}
