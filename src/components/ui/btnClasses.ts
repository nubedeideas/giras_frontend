// Clases de los botones compartidas con los enlaces que deben verse como botón (RouterLink).
// `text-night` (#111) en vez de `text-ink`: dentro de `.sidebar-dark` ink pasa a claro y quedaría
// ilegible sobre lima; night es el mismo #111 en ambos contextos.

export const BTN_PRIMARY_BASE =
  'inline-flex items-center gap-1.5 rounded-sm bg-acid text-night font-bold transition-colors duration-200 hover:bg-acid-light cursor-pointer border-none min-h-[44px] lg:min-h-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive'

export const BTN_PRIMARY_SIZE = 'px-4 py-2.5 text-[14px]'
export const BTN_PRIMARY_SIZE_SMALL = 'px-3 py-2 text-[13px]'

/** Clase completa de `BtnPrimary` en tamaño normal, para un `RouterLink` con aspecto de botón. */
export const BTN_PRIMARY_CLASS = `${BTN_PRIMARY_BASE} ${BTN_PRIMARY_SIZE}`

/**
 * Acción destructiva confirmada (eliminar, revocar, reembolsar): par de estado `failed`, sin hex.
 * Tamaño pequeño, como `BtnSecondary small`.
 */
export const BTN_DANGER_CLASS =
  'inline-flex items-center gap-1.5 rounded-sm bg-failed-bg text-failed-fg border border-failed-fg px-3 py-2 text-[13px] font-semibold transition-colors duration-200 cursor-pointer min-h-[44px] lg:min-h-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive disabled:opacity-50 disabled:cursor-not-allowed'

/** Botón secundario que lleva a una acción destructiva (abre la confirmación). */
export const BTN_DANGER_GHOST_CLASS = 'hover:text-failed-fg hover:border-failed-fg'

export const BTN_SECONDARY_BASE =
  'inline-flex items-center gap-1.5 rounded-sm bg-bg-3 text-ink border border-line-2 font-medium transition-colors duration-200 hover:bg-glass-hover cursor-pointer min-h-[44px] lg:min-h-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive'

export const BTN_SECONDARY_SIZE = 'px-4 py-2.5 text-[14px]'
export const BTN_SECONDARY_SIZE_SMALL = 'px-3 py-2 text-[13px]'

/** Enlace con aspecto de `BtnSecondary small` (enlaces externos del bloque enriquecido). */
export const BTN_SECONDARY_SMALL_CLASS = `${BTN_SECONDARY_BASE} ${BTN_SECONDARY_SIZE_SMALL} no-underline`
