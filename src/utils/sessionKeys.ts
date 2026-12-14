// Clave de la sesión en localStorage, sin imports: la guarda del router la lee sin cargar la store
// de sesión (y con ella luxon y las stores de la app) en las páginas públicas. `stores/auth` la
// importa de aquí para que no pueda divergir.

export const TOKEN_KEY = 'gs_access_token'

/** Hay sesión guardada (aunque esté caducada): la guarda necesita la store para validarla. */
export function hasStoredSession(): boolean {
  try {
    return typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(TOKEN_KEY))
  } catch {
    // Modo privado estricto: localStorage existe pero lanza al leer.
    return false
  }
}
