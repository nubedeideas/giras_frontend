// Enlaces internos dentro del HTML de un artículo (v-html, sin RouterLink): un clic delegado en el
// contenedor navega con el router, sin recargar. Todo lo demás (externos, pestaña nueva, teclas
// modificadoras, botón central, anclas `#`) se deja al navegador.
import type { Router } from 'vue-router'

/** Devuelve true si ha interceptado el clic y navegado con el router. */
export function handleInternalLinkClick(event: MouseEvent, router: Pick<Router, 'push'>): boolean {
  if (event.defaultPrevented || event.button !== 0) return false
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false
  const target = event.target
  if (!(target instanceof Element)) return false
  const anchor = target.closest('a')
  if (!anchor || anchor.hasAttribute('target') || anchor.hasAttribute('download')) return false
  const href = anchor.getAttribute('href') ?? ''
  if (!href.startsWith('/') || href.startsWith('//')) return false
  event.preventDefault()
  router.push(href)
  return true
}
