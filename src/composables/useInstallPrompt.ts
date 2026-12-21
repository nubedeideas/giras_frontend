import {
  computed,
  getCurrentInstance,
  onBeforeUnmount,
  onMounted,
  readonly,
  ref,
  shallowRef,
} from 'vue'
import { useAuthStore } from '@/stores/auth'
import { INSTALL_PROMPT_EVENT } from '@/pwa/installCapture'
import { isIos, isStandalone } from '@/pwa/platform'

/**
 * Instalar Giras (spec 2026-12-21-pwa-spec §4.3).
 * - Android/Chrome/Edge: `beforeinstallprompt` lo captura `pwa/installCapture.ts` en el entry
 *   (`window.__gsInstallPrompt`); aquí se lanza desde un clic del TM.
 * - iOS no tiene ese evento: `showIosHint` decide si se enseña la hoja con los pasos de Safari, una
 *   sola vez (`gs_ios_install_hint_seen`).
 * Todo el acceso a `window` va en `onMounted` (o al llamar fuera de un componente).
 */

export const IOS_HINT_SEEN_KEY = 'gs_ios_install_hint_seen'

const promptEvent = shallowRef<BeforeInstallPromptEvent | null>(null)
const installed = ref(false)
const ios = ref(false)
const standalone = ref(false)
const iosHintSeen = ref(false)

function readHintSeen(): boolean {
  try {
    return localStorage.getItem(IOS_HINT_SEEN_KEY) === '1'
  } catch {
    return false
  }
}

function sync() {
  if (typeof window === 'undefined') return
  promptEvent.value = window.__gsInstallPrompt ?? null
  installed.value = window.__gsInstalled === true
  ios.value = isIos()
  standalone.value = isStandalone()
  iosHintSeen.value = readHintSeen()
}

export function useInstallPrompt() {
  const auth = useAuthStore()

  if (getCurrentInstance()) {
    onMounted(() => {
      sync()
      window.addEventListener(INSTALL_PROMPT_EVENT, sync)
    })
    onBeforeUnmount(() => window.removeEventListener(INSTALL_PROMPT_EVENT, sync))
  } else {
    sync()
  }

  const canPrompt = computed(() => !!promptEvent.value && !installed.value && !standalone.value)
  const showIosHint = computed(
    () => ios.value && !standalone.value && auth.isLoggedIn && !iosHintSeen.value
  )

  /** Lanza el diálogo nativo. Solo desde un clic. */
  async function prompt(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    const event = promptEvent.value
    if (!event) return 'unavailable'
    // El evento solo sirve una vez, acepte o no.
    promptEvent.value = null
    window.__gsInstallPrompt = null
    try {
      await event.prompt()
      const { outcome } = await event.userChoice
      if (outcome === 'accepted') installed.value = true
      return outcome
    } catch {
      return 'unavailable'
    }
  }

  function dismissIosHint() {
    iosHintSeen.value = true
    try {
      localStorage.setItem(IOS_HINT_SEEN_KEY, '1')
    } catch {
      // Sin localStorage: no se vuelve a abrir en esta carga.
    }
  }

  return {
    canPrompt,
    prompt,
    installed: readonly(installed),
    ios: readonly(ios),
    standalone: readonly(standalone),
    showIosHint,
    dismissIosHint,
  }
}
