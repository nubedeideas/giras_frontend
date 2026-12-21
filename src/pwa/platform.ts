// Detección de plataforma para la PWA (spec 2026-12-21-pwa-spec §4.3). Funciones puras: reciben
// `window`/`navigator` para poder probarlas con objetos simulados. Llamarlas solo en el cliente
// (onMounted o eventos): el prerender de vite-ssg no tiene `window`.

/** ¿Abierta como app instalada (pantalla de inicio o ventana propia)? */
export function isStandalone(win: Window = window): boolean {
  try {
    if (win.matchMedia?.('(display-mode: standalone)').matches) return true
  } catch {
    // matchMedia no disponible: se mira solo navigator.standalone.
  }
  return win.navigator?.standalone === true
}

/** iPhone o iPad (el iPad con iPadOS 13+ dice ser «MacIntel» pero tiene pantalla táctil). */
export function isIos(nav: Navigator = navigator): boolean {
  const ua = nav.userAgent ?? ''
  if (/iPhone|iPad|iPod/i.test(ua)) return true
  return nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1
}

/** ¿Puede este navegador recibir Web Push? (En iOS, solo con la app instalada, §4.5.) */
export function pushSupported(win: Window = window): boolean {
  return 'serviceWorker' in win.navigator && 'PushManager' in win && 'Notification' in win
}
