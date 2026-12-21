// Recuperación tras un deploy: una pestaña abierta antes del deploy pide chunks con hash viejo
// que ya no existen (404) y el `import()` de la vista, de la store de sesión o de un bloque de
// textos falla. Sin esto el clic no hace nada, o en la carga inicial se queda la landing sin
// hidratar. Se recarga la URL de destino una sola vez (flag en sessionStorage, así un 404 real o
// un fallo de red persistente no entra en bucle); la recarga trae el index.html nuevo.

const FLAG = 'gs_chunk_reload'

// Mensajes de Chrome/Edge, Firefox y Safari, más el de vite al fallar el preload de CSS.
const CHUNK_ERROR =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i

export function isChunkLoadError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '')
  return CHUNK_ERROR.test(message)
}

export type ChunkReloadNavigator = (url: string) => void | Promise<void>

// Con la PWA (spec 2026-12-21-pwa-spec §4.3), `pwa/register.ts` registra un navegador que antes
// activa el service worker nuevo: recargar sin activarlo volvería a servir el index.html viejo del
// precache y se gastaría el único reintento. Sin SW, `location.assign` de siempre. El registro
// vive aquí (sin imports) para que este módulo siga en el entry sin arrastrar el SW.
let registeredNavigator: ChunkReloadNavigator | null = null

/** Navegador para la recarga tras un chunk viejo (`null` vuelve a `location.assign`). */
export function setChunkReloadNavigator(fn: ChunkReloadNavigator | null) {
  registeredNavigator = fn
}

/** Recarga `target` si no se ha intentado ya para ese destino. Devuelve si recarga. */
export function reloadOnceForChunkError(target: string, navigate?: ChunkReloadNavigator): boolean {
  try {
    if (sessionStorage.getItem(FLAG) === target) return false
    sessionStorage.setItem(FLAG, target)
  } catch {
    return false
  }
  const go = navigate ?? registeredNavigator ?? ((url: string) => window.location.assign(url))
  void go(target)
  return true
}

/** Tras una navegación completada, el siguiente fallo vuelve a tener su recarga. */
export function clearChunkReloadFlag() {
  try {
    sessionStorage.removeItem(FLAG)
  } catch {
    // sessionStorage bloqueado: no hay flag que borrar.
  }
}
