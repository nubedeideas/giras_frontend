import { ref } from 'vue'

/** Every landing button that scrolls to the #cta lead form — extend here if a new one is added.
 *  `tm_landing` is the lead form of `/tour-managers` and `feature_*` the one of each feature page
 *  (src/features/catalog.ts), passed explicitly to `useLeadForm`. */
export type CtaSource =
  | 'hero'
  | 'pricing_starter'
  | 'pricing_premium'
  | 'pricing_custom'
  | 'tm_landing'
  | 'feature_import'
  | 'feature_whatsapp'
  | 'feature_day_sheet'
  | 'feature_portal'

// Singleton, module-level — same pattern as useConsent.ts. Keeps only the most
// recent click: if someone clicks two different plan buttons before submitting,
// the latest one is the strongest signal of what they're actually interested in.
const lastSource = ref<CtaSource | null>(null)

function setCtaSource(source: CtaSource) {
  lastSource.value = source
}

export function useCtaSource() {
  return { lastSource, setCtaSource }
}
