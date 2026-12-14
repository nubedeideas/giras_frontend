// setupFiles de Vitest (vitest.config.ts): carga todos los bloques de textos en los dos idiomas
// en el singleton `@/i18n`, como antes de partirlos (spec 2026-12-14-landing-ligera, §4.2). Así
// los specs que montan componentes y ponen `i18n.global.locale.value` a mano no necesitan saber
// qué bloque usa cada uno. Se carga con `ensureMessages` (y no con mergeLocaleMessage de los
// agregadores es.ts/en.ts) para que la memoria de bloques pedidos del módulo quede al día y la
// guarda del router o `setLocale` no vuelvan a importarlos.
//
// Los tests de la carga perezosa usan una instancia limpia: `vi.resetModules()` y
// `await import('@/i18n')`, que no pasa por aquí.
import { ensureMessages, LOCALES } from '@/i18n'
import { MESSAGE_SCOPES } from '@/i18n/scopes'

await Promise.all(LOCALES.flatMap((l) => MESSAGE_SCOPES.map((s) => ensureMessages(l, s))))
