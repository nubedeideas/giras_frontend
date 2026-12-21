<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { consumePostLoginRedirect } from '@/utils/postLoginRedirect'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const auth = useAuthStore()

type Status = 'loading' | 'success' | 'error'
const status = ref<Status>('loading')
const errorMsg = ref('')

onMounted(async () => {
  const token = route.query.token as string | undefined
  if (!token) {
    status.value = 'error'
    errorMsg.value = t('auth.magicLink.noToken')
    return
  }
  try {
    await auth.verifyMagicLink(token)
    status.value = 'success'
    // Vuelta a un enlace de acción del TM (`/tours/acciones/…`) si se guardó antes del login.
    const target = consumePostLoginRedirect() ?? '/home'
    setTimeout(() => router.replace(target), 1500)
  } catch {
    status.value = 'error'
    errorMsg.value = auth.error ?? t('auth.magicLink.invalidOrExpired')
  }
})
</script>

<template>
  <div class="fixed inset-0 bg-bg flex items-center justify-center px-5">
    <div class="text-center">
      <!-- Icon -->
      <div
        class="w-12 h-12 rounded-[16px] flex items-center justify-center mx-auto mb-5"
        :class="{
          'bg-acid': status === 'loading' || status === 'success',
          'bg-failed-bg': status === 'error',
        }"
      >
        <!-- Loading spinner -->
        <svg
          v-if="status === 'loading'"
          class="animate-spin"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
        >
          <circle
            cx="12"
            cy="12"
            r="10"
            stroke="#000"
            stroke-width="3"
            stroke-dasharray="40 22"
            stroke-linecap="round"
          />
        </svg>
        <!-- Success check -->
        <svg
          v-else-if="status === 'success'"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#000"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
        <!-- Error X -->
        <svg
          v-else
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--failed-fg)"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <line
            x1="18"
            y1="6"
            x2="6"
            y2="18"
          /><line
            x1="6"
            y1="6"
            x2="18"
            y2="18"
          />
        </svg>
      </div>

      <!-- Loading -->
      <template v-if="status === 'loading'">
        <p class="text-[15px] font-semibold text-ink mb-1">
          {{ t('auth.magicLink.verifying') }}
        </p>
        <p class="text-[14px] text-ink-3">
          {{ t('auth.magicLink.wait') }}
        </p>
      </template>

      <!-- Success -->
      <template v-else-if="status === 'success'">
        <p class="text-[15px] font-semibold text-ink mb-1">
          {{ t('auth.magicLink.successTitle') }}
        </p>
        <p class="text-[14px] text-ink-3">
          {{ t('auth.magicLink.entering') }}
        </p>
      </template>

      <!-- Error -->
      <template v-else>
        <p class="text-[15px] font-semibold text-failed-fg mb-1">
          {{ t('auth.magicLink.invalidTitle') }}
        </p>
        <p class="text-[14px] text-ink-2 max-w-[280px] mx-auto">
          {{ errorMsg }}
        </p>
        <p
          class="mt-3 text-[14px] text-ink-2 max-w-[280px] mx-auto"
          data-test="use-code-hint"
        >
          {{ t('auth.magicLink.useCodeHint') }}
        </p>
        <RouterLink
          to="/login"
          replace
          class="mt-3 inline-flex min-h-[44px] items-center text-[14px] font-semibold text-olive hover:text-olive-strong underline underline-offset-4 transition-colors"
          data-test="back-to-login"
        >
          {{ t('auth.magicLink.backToLogin') }}
        </RouterLink>
      </template>
    </div>
  </div>
</template>
