<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useLeadForm } from '@/composables/useLeadForm'
import type { CtaSource } from '@/composables/useCtaSource'

// Formulario de lead de las landings públicas (/tour-managers y las páginas de funcionalidad,
// spec 2026-12-22-contenidos-web §4.4.1): email → POST /api/leads/ con un `cta_source` fijo.
// Estados: cargando, éxito y error de email (useLeadForm). Textos de `tmLanding.cta` (bloque
// public, siempre cargado). `idPrefix` da los ids del error y el testid del éxito
// (`<prefijo>-error`, `<prefijo>-success`): uno distinto por página.
const props = defineProps<{
  ctaSource: CtaSource
  idPrefix: string
}>()

const { t } = useI18n()

const { email, emailError, isLoading, submitted, onEmailInput, handleSubmit } = useLeadForm({
  ctaSource: props.ctaSource,
})
</script>

<template>
  <div
    v-if="submitted"
    class="py-8"
    role="status"
    :data-testid="`${idPrefix}-success`"
  >
    <p class="font-header text-4xl uppercase text-acid-green">
      {{ t('tmLanding.cta.successTitle') }}
    </p>
    <p class="mt-2 text-sm text-white/70">
      {{ t('tmLanding.cta.successSub') }}
    </p>
  </div>

  <form
    v-else
    class="mx-auto mt-10 max-w-lg"
    novalidate
    @submit.prevent="handleSubmit"
  >
    <div class="flex flex-col gap-4 sm:flex-row">
      <input
        :value="email"
        type="email"
        :placeholder="t('tmLanding.cta.emailPlaceholder')"
        :disabled="isLoading"
        autocomplete="email"
        inputmode="email"
        :aria-label="t('tmLanding.cta.emailAriaLabel')"
        :aria-invalid="Boolean(emailError)"
        :aria-describedby="emailError ? `${idPrefix}-error` : undefined"
        class="min-h-[44px] flex-1 border bg-white/5 px-6 py-4 text-sm font-bold uppercase transition-colors focus:border-acid-green focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
        :class="emailError ? 'border-red-500/80' : 'border-white/10'"
        @input="onEmailInput"
      >
      <button
        type="submit"
        :disabled="isLoading"
        class="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center whitespace-nowrap bg-acid-green px-8 py-4 text-sm font-bold uppercase tracking-tighter text-black transition-all duration-200 sm:w-auto"
        :class="isLoading ? 'shadow-hard-loading cursor-wait' : 'shadow-hard hover:scale-105'"
      >
        {{ isLoading ? t('tmLanding.cta.submitLoading') : t('tmLanding.cta.submit') }}
      </button>
    </div>
    <p
      v-if="emailError"
      :id="`${idPrefix}-error`"
      class="mt-4 text-xs font-bold uppercase tracking-[0.12em] text-red-400"
      role="alert"
    >
      {{ emailError }}
    </p>
  </form>
</template>
