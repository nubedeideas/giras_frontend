import { nextTick, onBeforeUnmount, watch, type Ref } from 'vue'

/**
 * Accesibilidad de un modal u hoja: al abrir, guarda el disparador y lleva el foco a `focusTarget`;
 * mientras está abierto, Escape (escuchado en `document`) llama a `onEscape`; al cerrar o
 * desmontar, quita el listener y devuelve el foco al disparador (mismo patrón que
 * `WhatsAppPreviewModal`).
 */
export function useModalA11y(
  show: () => boolean,
  focusTarget: Ref<HTMLElement | null | undefined>,
  onEscape: () => void
) {
  let returnFocus: HTMLElement | null = null
  let listening = false

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') onEscape()
  }

  function teardown() {
    if (listening) document.removeEventListener('keydown', onKeydown)
    listening = false
    const target = returnFocus
    returnFocus = null
    if (target && document.contains(target)) target.focus()
  }

  watch(
    show,
    (open, wasOpen) => {
      if (typeof document === 'undefined') return
      if (open) {
        const active = document.activeElement
        returnFocus = active instanceof HTMLElement ? active : null
        if (!listening) document.addEventListener('keydown', onKeydown)
        listening = true
        void nextTick(() => focusTarget.value?.focus())
      } else if (wasOpen) {
        teardown()
      }
    },
    { immediate: true }
  )

  onBeforeUnmount(() => {
    if (typeof document !== 'undefined') teardown()
  })
}
