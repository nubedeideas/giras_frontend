<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { LOCALES, setLocale } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { useCtaSource } from '@/composables/useCtaSource'
import { PLAN_INTENT_NAMES, peekPlanIntent, type PlanIntentCode } from '@/utils/planIntent'
import { consumePostLoginRedirect } from '@/utils/postLoginRedirect'
import {
  clearLoginPending,
  normalizeLoginCode,
  readLoginPending,
  saveLoginPending,
} from '@/utils/loginPending'
import { isStandalone } from '@/pwa/platform'
import { isAsciiEmail } from '@/utils/asciiEmail'
import logoIcon from '@/assets/logo-icon.svg'
import '@/assets/landing.css'

const { t, locale } = useI18n()
const auth = useAuthStore()
const router = useRouter()
const { setCtaSource } = useCtaSource()

// ─── Intención de plan (F7) ───────────────────────────────────────────────────

// Se lee al montar (localStorage solo existe en cliente; el prerender no lo toca).
const intent = ref<PlanIntentCode | null>(null)
onMounted(() => {
  intent.value = peekPlanIntent()
})

/** Gate de acceso con intención: se ofrece el formulario de la landing con la fuente del plan. */
const showRequestAccess = computed(
  () => intent.value !== null && auth.errorCode === 'access_pending' && !auth.loading
)

function goToLeadForm() {
  if (intent.value) setCtaSource(`pricing_${intent.value}`)
}

// ─── Magic Link y código ──────────────────────────────────────────────────────

const magicEmail = ref('')
const magicSent = ref(false)
const magicError = ref('')
/** App instalada (spec PWA §4.3): el email trae solo el código y el campo va primero. */
const standalone = ref(false)
const codeValue = ref('')
const codeError = ref('')
const resent = ref(false)
const codeInput = ref<HTMLInputElement | null>(null)

onMounted(() => {
  standalone.value = isStandalone()
  // En iOS la app puede reiniciarse al volver de Mail: se retoma el paso del código.
  const pending = readLoginPending()
  // Un email guardado antes de la validación ASCII no se retoma: el backend lo rechazaría.
  if (pending && !isAsciiEmail(pending.email)) clearLoginPending()
  else if (pending) {
    magicEmail.value = pending.email
    magicSent.value = true
  }
})

async function requestAccess(): Promise<void> {
  const email = magicEmail.value.trim()
  await auth.requestMagicLink(email, {
    language: locale.value,
    delivery: standalone.value ? 'code' : 'link',
  })
  saveLoginPending(email)
}

async function sendMagicLink() {
  magicError.value = ''
  if (!magicEmail.value.trim()) { magicError.value = t('auth.login.emailRequired'); return }
  if (!isAsciiEmail(magicEmail.value)) { magicError.value = t('auth.login.emailNotAscii'); return }
  try {
    await requestAccess()
    magicSent.value = true
    codeValue.value = ''
    codeError.value = ''
    resent.value = false
    if (standalone.value) {
      await nextTick()
      codeInput.value?.focus()
    }
  } catch {
    magicError.value = auth.error ?? t('auth.errors.magicLinkSend')
  }
}

async function resendCode() {
  codeError.value = ''
  resent.value = false
  try {
    await requestAccess()
    codeValue.value = ''
    resent.value = true
  } catch {
    codeError.value = auth.error ?? t('auth.errors.magicLinkSend')
  }
}

async function submitCode() {
  codeError.value = ''
  resent.value = false
  const code = normalizeLoginCode(codeValue.value)
  if (!code) { codeError.value = t('auth.code.format'); return }
  if (!isAsciiEmail(magicEmail.value)) { codeError.value = t('auth.login.emailNotAscii'); return }
  try {
    await auth.verifyMagicCode(magicEmail.value.trim(), code)
    clearLoginPending()
    // Vuelta a un enlace de acción del TM si se guardó antes del login, como en MagicLinkView.
    await router.replace(consumePostLoginRedirect() ?? '/home')
  } catch {
    codeError.value = auth.error ?? t('auth.code.invalid')
  }
}

function resetMagicLink() {
  magicSent.value = false
  magicError.value = ''
  codeValue.value = ''
  codeError.value = ''
  resent.value = false
  clearLoginPending()
}

// ─── Google ───────────────────────────────────────────────────────────────────

function doGoogleLogin() {
  auth.error = null
  auth.errorCode = null
  auth.startGoogleLogin()
}
</script>

<template>
  <div class="landing-body fixed inset-0 flex items-center justify-center pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] grid-bg overflow-auto">
    <!-- Background glow -->
    <div class="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-[rgba(192,255,0,0.04)] blur-[120px] rounded-full pointer-events-none" />

    <!-- Card -->
    <div class="relative glass w-full max-w-[420px] px-8 py-10 text-center flex-shrink-0">
      <!-- Acid-green top accent line -->
      <div class="absolute top-0 left-0 right-0 h-[2px] bg-acid-green" />

      <!-- Back to landing -->
      <a
        href="/"
        class="absolute top-4 left-5 flex items-center gap-1.5 text-[9px] uppercase font-bold tracking-[0.3em] text-white/30 hover:text-acid-green transition-colors no-underline"
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="15 18 9 12 15 6" />
        </svg>
        {{ t('auth.login.back') }}
      </a>

      <!-- Logo + heading -->
      <div class="mb-8 mt-2">
        <RouterLink
          to="/"
          class="inline-block no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acid-green"
          :aria-label="t('auth.login.logoHome')"
          data-test="logo-home"
        >
          <img
            :src="logoIcon"
            class="w-12 h-12 mx-auto mb-5"
            alt=""
          >
          <h1 class="font-header text-5xl uppercase leading-none tracking-tight mb-2">
            Giras Pro
          </h1>
        </RouterLink>
        <p class="text-[10px] uppercase tracking-[0.35em] text-white/40 leading-relaxed">
          {{ t('loginTagline') }}
        </p>
      </div>

      <!-- Plan elegido en la landing -->
      <p
        v-if="intent"
        class="mb-4 border border-acid-green/30 bg-acid-green/5 px-4 py-3 text-left text-[12px] leading-relaxed text-white/80"
        data-test="plan-intent-notice"
      >
        {{ t('auth.login.planIntent', { plan: PLAN_INTENT_NAMES[intent] }) }}
      </p>

      <!-- Google OAuth -->
      <button
        class="w-full flex items-center justify-center gap-3 px-4 py-3.5 border border-white/10 bg-white/5 text-[11px] font-bold uppercase tracking-widest text-white hover:border-acid-green hover:bg-acid-green/5 transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
        :disabled="auth.loading"
        @click="doGoogleLogin"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
        >
          <path
            fill="#4285F4"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          />
          <path
            fill="#FBBC05"
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
          />
          <path
            fill="#EA4335"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
          />
        </svg>
        {{ t('continueGoogle') }}
      </button>

      <p
        v-if="auth.error && !auth.loading && !magicError && !codeError"
        class="text-[10px] text-red-400 mt-2 uppercase tracking-wider"
      >
        {{ auth.error }}
      </p>

      <!-- Divider -->
      <div class="flex items-center gap-3 my-6">
        <div class="flex-1 h-px bg-white/[0.08]" />
        <span class="text-[9px] uppercase tracking-[0.4em] text-white/30">{{ t('or') }}</span>
        <div class="flex-1 h-px bg-white/[0.08]" />
      </div>

      <!-- Magic link — sent confirmation (+ código de 6 dígitos) -->
      <div
        v-if="magicSent"
        class="border border-acid-green/30 bg-acid-green/5 px-4 py-4 mb-4 text-left flex flex-col gap-4"
        data-test="magic-sent"
      >
        <div class="flex items-start gap-3">
          <div class="w-7 h-7 border border-acid-green/40 flex items-center justify-center flex-shrink-0 mt-0.5">
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              class="text-acid-green"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
              <polyline points="22,6 12,13 2,6" />
            </svg>
          </div>
          <div class="flex-1 min-w-0">
            <p
              class="text-[11px] font-bold uppercase tracking-widest text-acid-green mb-1"
              data-test="sent-title"
            >
              {{ standalone ? t('auth.code.sentTitleApp') : t('auth.login.sentTitle') }}
            </p>
            <p
              v-if="!standalone"
              class="text-[12px] text-white/60 leading-relaxed break-words"
            >
              {{ t('auth.login.sentTo') }} <span class="text-white font-bold">{{ magicEmail }}</span>
            </p>
          </div>
        </div>

        <!-- Código (primero en la app instalada) -->
        <form
          class="flex flex-col gap-2"
          novalidate
          data-test="code-form"
          @submit.prevent="submitCode"
        >
          <p
            v-if="!standalone"
            class="text-[12px] text-white/60 leading-relaxed"
          >
            {{ t('auth.code.hint') }}
          </p>
          <label
            for="login-code"
            class="text-[11px] font-bold uppercase tracking-[0.3em] text-white/60"
          >
            {{ t('auth.code.label') }}
          </label>
          <div class="flex gap-2">
            <input
              id="login-code"
              ref="codeInput"
              v-model="codeValue"
              type="text"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="7"
              pattern="\d{3} ?\d{3}"
              class="flex-1 min-w-0 min-h-[44px] bg-white/5 border border-white/10 px-3 py-3 text-white text-[18px] tracking-[0.3em] font-mono outline-none focus:border-acid-green transition-colors placeholder:text-white/20 disabled:opacity-40"
              placeholder="000 000"
              :disabled="auth.loading"
              :aria-invalid="codeError ? 'true' : 'false'"
              :aria-describedby="codeError ? 'login-code-error' : undefined"
              data-test="code-input"
            >
            <button
              type="submit"
              class="flex-shrink-0 min-h-[44px] px-4 py-3 bg-acid-green text-black text-[11px] font-bold uppercase tracking-widest shadow-hard hover:translate-x-px hover:translate-y-px hover:!shadow-none transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-hard"
              :disabled="auth.loading || !codeValue.trim()"
              data-test="code-submit"
            >
              {{ t('auth.code.submit') }}
            </button>
          </div>
          <p
            v-if="codeError"
            id="login-code-error"
            class="text-[12px] text-red-400"
            role="alert"
            data-test="code-error"
          >
            {{ codeError }}
          </p>
        </form>

        <p
          v-if="standalone"
          class="text-[12px] text-white/60 leading-relaxed break-words"
        >
          {{ t('auth.code.sentToApp') }} <span class="text-white font-bold">{{ magicEmail }}</span>
        </p>

        <p
          v-if="resent"
          class="text-[12px] text-acid-green"
          role="status"
          data-test="code-resent"
        >
          {{ t('auth.code.resent') }}
        </p>

        <div class="flex flex-wrap items-center gap-x-5">
          <button
            class="min-h-[44px] text-[11px] uppercase tracking-[0.3em] text-white/60 hover:text-acid-green transition-colors cursor-pointer border-none bg-transparent font-bold disabled:opacity-40"
            :disabled="auth.loading"
            data-test="code-resend"
            @click="resendCode"
          >
            {{ t('auth.code.resend') }}
          </button>
          <button
            class="min-h-[44px] text-[11px] uppercase tracking-[0.3em] text-white/60 hover:text-acid-green transition-colors cursor-pointer border-none bg-transparent font-bold"
            @click="resetMagicLink"
          >
            {{ t('auth.login.useAnotherEmail') }}
          </button>
        </div>
      </div>

      <!-- Magic link — email input -->
      <div
        v-else
        class="text-left"
      >
        <label
          for="login-email"
          class="text-[9px] font-bold uppercase tracking-[0.35em] text-white/40 block mb-2"
        >
          {{ t('auth.login.emailLabel') }}
        </label>
        <div class="flex gap-2">
          <input
            id="login-email"
            v-model="magicEmail"
            type="email"
            autocomplete="email"
            :aria-invalid="magicError ? 'true' : 'false'"
            :aria-describedby="magicError ? 'login-email-error' : undefined"
            data-test="email-input"
            :placeholder="t('auth.login.emailPlaceholder')"
            class="flex-1 bg-white/5 border border-white/10 px-3 py-3 text-white text-[12px] outline-none focus:border-acid-green transition-colors placeholder:text-white/20 uppercase font-mono disabled:opacity-40"
            :disabled="auth.loading"
            @keydown.enter="sendMagicLink"
          >
          <button
            class="flex-shrink-0 px-4 py-3 bg-acid-green text-black text-[11px] font-bold uppercase tracking-widest shadow-hard hover:translate-x-px hover:translate-y-px hover:!shadow-none transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-hard"
            :disabled="auth.loading || !magicEmail.trim()"
            @click="sendMagicLink"
          >
            <svg
              v-if="auth.loading"
              class="animate-spin"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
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
            <span v-else>{{ t('auth.login.send') }}</span>
          </button>
        </div>
        <p
          v-if="magicError"
          id="login-email-error"
          class="text-[12px] text-red-400 mt-2"
          role="alert"
          data-test="email-error"
        >
          {{ magicError }}
        </p>
      </div>

      <RouterLink
        v-if="showRequestAccess"
        :to="{ path: '/', hash: '#cta' }"
        class="mt-4 inline-flex min-h-[44px] items-center text-[12px] font-bold text-acid-green underline underline-offset-4 hover:text-white transition-colors"
        data-test="request-access"
        @click="goToLeadForm"
      >
        {{ t('auth.login.requestAccess') }}
      </RouterLink>

      <!-- Lang toggle -->
      <div class="flex justify-center mt-6">
        <div
          class="flex gap-px border border-white/10 p-px"
          role="group"
          :aria-label="t('auth.login.languageLabel')"
        >
          <button
            v-for="l in LOCALES"
            :key="l"
            class="px-3 py-1.5 border-none text-[9px] font-bold cursor-pointer transition-all duration-150 tracking-[0.3em] uppercase"
            :class="locale === l ? 'bg-acid-green text-black' : 'bg-transparent text-white/30 hover:text-white/60'"
            @click="setLocale(l)"
          >
            {{ l.toUpperCase() }}
          </button>
        </div>
      </div>

      <!-- Legal -->
      <p class="text-[9px] text-white/25 mt-5 leading-relaxed uppercase tracking-wider">
        {{ t('loginNote') }}
        <a
          href="/terms"
          class="text-acid-green/60 hover:text-acid-green no-underline transition-colors"
        >{{ t('terms') }}</a>
        {{ t('privacy.loginAnd') }}
        <a
          href="/privacy"
          class="text-acid-green/60 hover:text-acid-green no-underline transition-colors"
        >{{ t('privacy.linkLabel') }}</a>
      </p>
    </div>
  </div>
</template>
