// `virtual:pwa-register` solo existe en el build (vite-plugin-pwa). En Vitest el alias de
// vitest.config.ts apunta aquí; los tests que lo necesiten lo simulan con `vi.mock`.
import type { RegisterSWOptions } from 'vite-plugin-pwa/types'

export function registerSW(_options?: RegisterSWOptions): (reloadPage?: boolean) => Promise<void> {
  return async () => {}
}
