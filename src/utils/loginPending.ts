// Acceso pendiente del login por email (spec 2026-12-21-pwa-spec §4.3). En iOS la app instalada
// puede reiniciarse al volver de Mail con el código: `LoginView` retoma el paso del código si el
// email se pidió hace menos de 10 minutos (lo que dura el código en el backend). Sin imports: lo
// usa una vista pública.

export const LOGIN_PENDING_KEY = 'gs_login_pending'
/** Vida del código de 6 dígitos (`MAGIC_LINK_CODE_TTL_MINUTES` del backend). */
export const LOGIN_PENDING_TTL_MS = 10 * 60 * 1000

export interface LoginPending {
  email: string
  /** Epoch en ms de la petición. */
  at: number
}

export function saveLoginPending(email: string, now: number = Date.now()) {
  try {
    localStorage.setItem(LOGIN_PENDING_KEY, JSON.stringify({ email, at: now }))
  } catch {
    // Modo privado estricto: sin retomar tras un reinicio, el resto funciona.
  }
}

export function clearLoginPending() {
  try {
    localStorage.removeItem(LOGIN_PENDING_KEY)
  } catch {
    // Modo privado estricto.
  }
}

/** El acceso pendiente vigente, o `null` (y se borra si caducó o está roto). */
export function readLoginPending(now: number = Date.now()): LoginPending | null {
  let raw: string | null
  try {
    raw = localStorage.getItem(LOGIN_PENDING_KEY)
  } catch {
    return null
  }
  if (!raw) return null
  try {
    const data = JSON.parse(raw) as Partial<LoginPending>
    const age = typeof data.at === 'number' ? now - data.at : NaN
    if (typeof data.email === 'string' && data.email && age >= 0 && age < LOGIN_PENDING_TTL_MS) {
      return { email: data.email, at: data.at as number }
    }
  } catch {
    // JSON roto: se trata como caducado.
  }
  clearLoginPending()
  return null
}

/** El código sin espacios si son 6 dígitos ASCII («123 456» vale); si no, `null`. */
export function normalizeLoginCode(value: string): string | null {
  const code = value.replace(/\s+/g, '')
  return /^[0-9]{6}$/.test(code) ? code : null
}
