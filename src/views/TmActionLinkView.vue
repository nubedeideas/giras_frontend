<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Translation as I18nT, useI18n } from 'vue-i18n'
import { useHead } from '@unhead/vue'
import { useNoIndex } from '@/composables/usePageMeta'
import {
  LINK_EXPIRED,
  LINK_INVALID,
  LINK_USED,
  tmActionErrorCodes,
  useTmActions,
  type TmLinkView,
} from '@/composables/useTmActions'
import { useTmActionPresence } from '@/composables/useTmActionPresence'
import { useAuthStore } from '@/stores/auth'
import { useToursStore } from '@/stores/tours'
import { ApiError } from '@/utils/apiClient'
import { savePostLoginRedirect } from '@/utils/postLoginRedirect'
import { tmActionBadge } from '@/utils/statusBadge'
import {
  actionClock,
  actionZone,
  linkCopy,
  linkResultMessage,
  reviewPath,
  type LinkMessage,
} from '@/utils/tmActionLink'
import { actionHeadline } from '@/utils/tmActions'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'

/**
 * Enlace firmado de una acción del TM (`/tours/acciones/:token`, spec 2026-12-19 §7.4). Llega por
 * el WhatsApp («Revisar en Giras») o por el email («OK, adelante» y «Revisar en Giras»).
 *
 * - Al montar, `POST links/{token}/open/` (público): abre la pausa de la cuenta atrás. Un GET del
 *   HTML no cuenta, así que los escáneres de enlaces del correo no pausan ni aprueban nada.
 * - `review`: con sesión, fija la gira activa y va a `review_path` (validada como ruta interna; si
 *   falta, Mi Gira → Avisos con la acción); sin sesión, guarda la vuelta a este enlace
 *   (`utils/postLoginRedirect`) y manda a `/login`: al volver se repite este camino.
 * - `approve`: tarjeta con el titular y la hora límite; «OK, adelante» hace el POST explícito de un
 *   solo uso. Con sesión, mantiene la presencia (latido) mientras la tarjeta está abierta.
 *
 * La respuesta pública no trae nombres, teléfonos ni importes; esta vista tampoco los pinta.
 */

type Phase = 'loading' | 'redirecting' | 'approve' | 'invalid' | 'otherAccount' | 'error'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const { openLink, approveLink } = useTmActions()
const presence = useTmActionPresence()

const token = computed(() => {
  const raw = route.params.token
  return typeof raw === 'string' ? raw : ''
})

const phase = ref<Phase>('loading')
const view = ref<TmLinkView | null>(null)
const errorText = ref('')
const approving = ref(false)
const approveErrorText = ref('')
const used = ref(false)

useNoIndex()
useHead({
  title: computed(() => t('tmActions.link.pageTitle')),
  // El token va en la URL: ninguna petición a terceros debe llevarlo de Referer.
  meta: [{ name: 'referrer', content: 'no-referrer' }],
})

/** Hora límite: la del latido (se alarga con la pausa) o la de la apertura. */
const deadlineTime = computed(() => {
  const v = view.value
  if (!v) return ''
  const deadline = presence.state.value?.deadline_at ?? v.deadline_at
  return actionClock(deadline, actionZone(v))
})

/** El latido dice que la acción ya no está pendiente (se ejecutó sola mientras miraba). */
const effectiveView = computed<TmLinkView | null>(() => {
  const v = view.value
  const live = presence.state.value
  if (!v || !live || v.status !== 'pending' || live.status === 'pending') return v
  return { ...v, status: live.status }
})

const result = computed<LinkMessage | null>(() =>
  effectiveView.value ? linkResultMessage(effectiveView.value) : null
)

const isPending = computed(() => !used.value && result.value === null)

/** Claves de la tarjeta según el tipo (lote de cambios o «faltan por confirmar»). */
const copy = computed(() => linkCopy(view.value ?? {}))
/** Titular en el idioma de la app (C4); el `headline` del backend solo va en español. */
const headline = computed(() => (view.value ? actionHeadline(view.value, t) : ''))

function isInvalidLink(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false
  const codes = tmActionErrorCodes(e)
  return (
    codes.includes(LINK_INVALID) ||
    codes.includes(LINK_EXPIRED) ||
    e.status === 404 ||
    e.status === 410
  )
}

/** Mensaje genérico propio: nunca el texto crudo del backend (puede venir en inglés de DRF). */
function genericError(e: unknown, fallbackKey: string): string {
  if (e instanceof ApiError && e.status === 429) return t('common.tooManyRequests')
  return t(fallbackKey)
}

async function load() {
  if (!token.value) {
    phase.value = 'invalid'
    return
  }
  phase.value = 'loading'
  errorText.value = ''
  try {
    view.value = await openLink(token.value)
  } catch (e) {
    if (isInvalidLink(e)) {
      phase.value = 'invalid'
    } else {
      errorText.value = genericError(e, 'tmActions.link.error')
      phase.value = 'error'
    }
    return
  }
  if (view.value.purpose === 'review') {
    await goReview(view.value)
    return
  }
  phase.value = 'approve'
  const auth = useAuthStore()
  if (auth.isLoggedIn && !auth.isDemoMode && view.value.status === 'pending') {
    presence.start(view.value.action_uuid)
  }
}

/** A `review_path` con la gira activa fijada (o a `/login`, con la vuelta guardada). */
async function goReview(v: TmLinkView) {
  const auth = useAuthStore()
  if (!auth.isLoggedIn) {
    savePostLoginRedirect(route.path)
    phase.value = 'redirecting'
    presence.stop()
    await router.replace('/login')
    return
  }
  if (auth.isCrewOnly || auth.isDemoMode) {
    phase.value = 'otherAccount'
    return
  }
  phase.value = 'redirecting'
  const tours = useToursStore()
  await tours.loadTours()
  if (tours.error) {
    errorText.value = t('tmActions.link.error')
    phase.value = 'error'
    return
  }
  if (!tours.setActiveTourByUuid(v.tour_uuid)) {
    phase.value = 'otherAccount'
    return
  }
  presence.stop()
  await router.replace(reviewPath(v))
}

async function approve() {
  if (approving.value || !view.value) return
  approving.value = true
  approveErrorText.value = ''
  try {
    view.value = await approveLink(token.value)
    presence.stop()
  } catch (e) {
    if (e instanceof ApiError && tmActionErrorCodes(e).includes(LINK_USED)) {
      used.value = true
      presence.stop()
    } else if (isInvalidLink(e)) {
      presence.stop()
      phase.value = 'invalid'
    } else {
      approveErrorText.value = genericError(e, 'tmActions.link.approveError')
    }
  } finally {
    approving.value = false
  }
}

function review() {
  if (view.value) void goReview(view.value)
}

function goHome() {
  void router.replace('/home')
}

onMounted(load)
</script>

<template>
  <div class="min-h-screen bg-bg flex items-center justify-center px-4 py-10">
    <main
      class="w-full max-w-[440px]"
      data-testid="tm-action-link"
    >
      <p class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase text-center mb-4">
        Giras
      </p>

      <!-- Cargando (open/) o de camino a la app / al login -->
      <div
        v-if="phase === 'loading' || phase === 'redirecting'"
        class="flex flex-col items-center text-center"
        role="status"
        aria-live="polite"
        data-testid="tm-action-link-loading"
      >
        <div class="w-12 h-12 rounded-[16px] bg-acid flex items-center justify-center mb-4">
          <svg
            class="animate-spin text-night"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              stroke-width="3"
              stroke-dasharray="40 22"
              stroke-linecap="round"
            />
          </svg>
        </div>
        <p class="text-[15px] text-ink-2">
          {{ t(phase === 'loading' ? 'tmActions.link.loading' : 'tmActions.link.redirecting') }}
        </p>
      </div>

      <!-- Enlace no válido o caducado -->
      <section
        v-else-if="phase === 'invalid'"
        class="bg-bg-3 border border-line rounded-lg p-5 text-center"
        data-testid="tm-action-link-invalid"
      >
        <p class="text-[17px] font-semibold text-ink mb-4">
          {{ t('tmActions.link.invalid') }}
        </p>
        <BtnPrimary
          type="button"
          full
          @click="goHome"
        >
          {{ t('tmActions.link.goHome') }}
        </BtnPrimary>
      </section>

      <!-- Otra cuenta -->
      <section
        v-else-if="phase === 'otherAccount'"
        class="bg-bg-3 border border-line rounded-lg p-5 text-center"
        data-testid="tm-action-link-other-account"
      >
        <p class="text-[15px] text-ink mb-4">
          {{ t('tmActions.link.otherAccount') }}
        </p>
        <BtnSecondary
          type="button"
          full
          @click="goHome"
        >
          {{ t('tmActions.link.goHome') }}
        </BtnSecondary>
      </section>

      <!-- Error de red o del servidor -->
      <section
        v-else-if="phase === 'error'"
        class="bg-bg-3 border border-line rounded-lg p-5 text-center"
        data-testid="tm-action-link-error"
      >
        <p
          class="text-[15px] text-failed-fg mb-4"
          role="alert"
        >
          {{ errorText }}
        </p>
        <BtnSecondary
          type="button"
          full
          @click="load"
        >
          {{ t('tmActions.link.retry') }}
        </BtnSecondary>
      </section>

      <!-- Aprobar desde el email -->
      <section
        v-else-if="phase === 'approve' && view"
        class="bg-bg-3 border border-line rounded-lg p-5"
        data-testid="tm-action-link-approve"
      >
        <template v-if="isPending">
          <StatusBadge
            :status="tmActionBadge('pending')"
            :label="t('tmActions.pending')"
            size="sm"
          />
          <h1 class="mt-3 text-[18px] font-semibold text-ink leading-snug">
            {{ t(copy.approveTitle, { tour: view.tour_name }) }}
          </h1>
          <p
            v-if="headline"
            class="mt-2 text-[15px] text-ink-2"
            data-testid="tm-action-link-headline"
          >
            {{ headline }}
          </p>
          <p
            v-if="deadlineTime"
            class="mt-2 text-[14px] text-ink-2"
            data-testid="tm-action-link-deadline"
          >
            <I18nT
              :keypath="copy.deadline"
              tag="span"
            >
              <template #time>
                <span class="font-time tnum text-ink">{{ deadlineTime }}</span>
              </template>
            </I18nT>
          </p>
          <p
            v-if="approveErrorText"
            class="mt-3 text-[14px] text-failed-fg"
            role="alert"
            data-testid="tm-action-link-approve-error"
          >
            {{ approveErrorText }}
          </p>
          <div class="mt-5 flex flex-col gap-2">
            <BtnPrimary
              type="button"
              full
              :disabled="approving"
              data-testid="tm-action-link-approve-btn"
              @click="approve"
            >
              {{ t(approving ? copy.approving : 'tmActions.link.approve') }}
            </BtnPrimary>
            <BtnSecondary
              type="button"
              full
              data-testid="tm-action-link-review-btn"
              @click="review"
            >
              {{ t('tmActions.link.review') }}
            </BtnSecondary>
          </div>
        </template>

        <template v-else>
          <p
            class="text-[17px] font-semibold text-ink"
            role="status"
            data-testid="tm-action-link-result"
          >
            <template v-if="used">
              {{ t('tmActions.link.used') }}
            </template>
            <I18nT
              v-else-if="result"
              :keypath="result.key"
              tag="span"
            >
              <template #time>
                <span class="font-time tnum">{{ result.params?.time ?? '' }}</span>
              </template>
            </I18nT>
          </p>
          <p
            v-if="headline"
            class="mt-2 text-[15px] text-ink-2"
            data-testid="tm-action-link-result-headline"
          >
            {{ view.tour_name }} · {{ headline }}
          </p>
          <div class="mt-5">
            <BtnSecondary
              type="button"
              full
              data-testid="tm-action-link-review-btn"
              @click="review"
            >
              {{ t('tmActions.link.review') }}
            </BtnSecondary>
          </div>
        </template>
      </section>
    </main>
  </div>
</template>
