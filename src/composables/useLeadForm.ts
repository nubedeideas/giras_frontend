import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLeadEnrichment } from '@/composables/useLeadEnrichment'
import type { CtaSource } from '@/composables/useCtaSource'
import { trackEvent } from '@/utils/analytics'
import { ApiError, apiClient } from '@/utils/apiClient'

const EMAIL_REGEX =
  /^(?=.{6,254}$)(?=.{1,64}@)[A-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i

export interface LeadFormOptions {
  /** Fixed origin of the lead. Without it, the last landing button clicked (`useCtaSource`). */
  ctaSource?: CtaSource
}

/**
 * Lead form of the public landings: POST /api/leads/ (public, no persistence; the backend
 * emails Oscar). Body = `{ email, ...LeadEnrichment }`; a 400 may carry `details.email`.
 */
export function useLeadForm(options: LeadFormOptions = {}) {
  const { t } = useI18n()
  const { build: buildEnrichment } = useLeadEnrichment()

  const email = ref('')
  const emailError = ref('')
  const isLoading = ref(false)
  const submitted = ref(false)

  // El campo se muestra siempre en mayúsculas: además de la clase `uppercase` (que algunos
  // navegadores móviles ignoran en inputs), guardamos el valor en mayúsculas. Al enviar se
  // normaliza a minúsculas.
  const onEmailInput = (event: Event) => {
    email.value = (event.target as HTMLInputElement).value.toUpperCase()
  }

  const validateEmail = (value: string) => {
    const v = value.trim().toLowerCase()
    if (!v) return t('landing.cta.errors.required')
    if (v.includes('..')) return t('landing.cta.errors.consecutiveDots')
    if (!EMAIL_REGEX.test(v)) return t('landing.cta.errors.invalid')
    return ''
  }

  const handleSubmit = async () => {
    if (isLoading.value) return
    const normalized = email.value.trim().toLowerCase()
    const error = validateEmail(normalized)
    email.value = normalized.toUpperCase()
    emailError.value = error
    if (error) return

    isLoading.value = true
    try {
      const enrichment = buildEnrichment()
      if (options.ctaSource) enrichment.cta_source = options.ctaSource
      await apiClient.post('/leads/', { email: normalized, ...enrichment }, { auth: false })
      submitted.value = true
      email.value = ''
      // Conversión para GTM/GA4: solo el origen del botón y la ruta, nunca el email.
      trackEvent('generate_lead', {
        lead_source: enrichment.cta_source ?? 'unknown',
        page_path: window.location.pathname,
      })
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) {
        emailError.value = t('landing.cta.errors.rateLimit')
      } else {
        const emailErrors = e instanceof ApiError ? e.fieldErrors?.email : undefined
        emailError.value =
          (Array.isArray(emailErrors) && typeof emailErrors[0] === 'string'
            ? emailErrors[0]
            : null) ?? t('landing.cta.errors.generic')
        if (!(e instanceof ApiError) || e.status >= 500 || e.status === 0) console.error(e)
      }
    } finally {
      isLoading.value = false
    }
  }

  return { email, emailError, isLoading, submitted, onEmailInput, handleSubmit }
}
