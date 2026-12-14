import type { useAuthStore } from '@/stores/auth'

// Referencia a la store de sesión una vez evaluada su chunk. `stores/auth` se registra aquí al
// cargarse, y `apiClient` la usa de forma síncrona si ya está: así, con la app arrancada (la
// guarda del router ya cargó la store), una petición con `auth: true` llama a `fetch` en el mismo
// tick que antes de F1, sin esperar un import(). Sin la store cargada, `apiClient` la importa.
// Solo un `import type`: este módulo no arrastra la store al chunk de quien lo importa.

type UseAuthStore = typeof useAuthStore

let loaded: UseAuthStore | null = null

export function registerAuthStore(fn: UseAuthStore) {
  loaded = fn
}

export function loadedAuthStore(): UseAuthStore | null {
  return loaded
}
