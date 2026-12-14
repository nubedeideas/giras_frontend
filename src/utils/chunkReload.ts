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

/** Recarga `target` si no se ha intentado ya para ese destino. Devuelve si recarga. */
export function reloadOnceForChunkError(
  target: string,
  navigate: (url: string) => void = (url) => window.location.assign(url)
): boolean {
  try {
    if (sessionStorage.getItem(FLAG) === target) return false
    sessionStorage.setItem(FLAG, target)
  } catch {
    return false
  }
  navigate(target)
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
