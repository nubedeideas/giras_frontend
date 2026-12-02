import type { PaymentProviderCode } from '@/composables/useAdminPaymentProviders'
import type { Translate } from '@/utils/reminders'

/**
 * Parámetros editables por procesador, calcados de `PROVIDER_SPECS`
 * (`backend/apps/subscriptions/services/payments/base.py`). Cualquier otro nombre da
 * 400 `unknown_field`. Etiqueta en `admin.providers.fields.<proveedor>.<campo>` y ayuda en
 * `admin.providers.help.<proveedor>.<campo>`.
 */
export const PROVIDER_FIELDS: Record<
  PaymentProviderCode,
  { settings: readonly string[]; secrets: readonly string[] }
> = {
  cobry: { settings: ['base_url'], secrets: ['api_key', 'webhook_secret'] },
  stripe: { settings: ['publishable_key'], secrets: ['secret_key', 'webhook_secret'] },
  viva_wallet: {
    settings: ['client_id', 'merchant_id', 'source_code'],
    secrets: ['client_secret', 'api_key'],
  },
}

function isProviderCode(v: unknown): v is PaymentProviderCode {
  return v === 'cobry' || v === 'stripe' || v === 'viva_wallet'
}

/**
 * Etiqueta legible de un campo. Sin procesador se busca en los tres (los nombres repetidos,
 * `api_key` y `webhook_secret`, tienen la misma etiqueta en todos). `mode` es el selector de modo.
 */
export function providerFieldLabel(
  name: string,
  t: Translate,
  provider?: PaymentProviderCode | null
): string {
  if (name === 'mode') return t('admin.providers.mode.label')
  const order: PaymentProviderCode[] = isProviderCode(provider)
    ? [provider, 'cobry', 'stripe', 'viva_wallet']
    : ['cobry', 'stripe', 'viva_wallet']
  for (const code of order) {
    const { settings, secrets } = PROVIDER_FIELDS[code]
    if (settings.includes(name) || secrets.includes(name)) {
      return t(`admin.providers.fields.${code}.${name}`)
    }
  }
  return name
}

/** Nombre visible de un procesador (`admin.payments.providers.*`). */
export function providerLabel(code: string, t: Translate): string {
  return isProviderCode(code) ? t(`admin.payments.providers.${code}`) : code
}

/**
 * Mensajes de la prueba de conexión que devuelve el backend (`last_test_message`), traducidos.
 * Textos de `views_payments.py::_TEST_ERROR_MESSAGES`, `stripe.py::test_connection`,
 * `viva_wallet.py::test_connection` y `cobry.py`. Un texto desconocido (p. ej. el que manda la
 * pasarela) devuelve `null` y la vista muestra el genérico.
 */
const TEST_MESSAGES: { re: RegExp; key: string; mode?: number }[] = [
  { re: /^No se ha podido conectar con la pasarela$/, key: 'network' },
  { re: /^Credenciales no válidas$/, key: 'auth' },
  { re: /^La pasarela ha rechazado la prueba$/, key: 'rejected' },
  { re: /^Error de conexión con la pasarela$/, key: 'generic' },
  { re: /^Conexión correcta con Stripe \((modo prueba|modo real)\)$/, key: 'stripeOk', mode: 1 },
  {
    re: /^La clave de Stripe es de modo real y el procesador está en modo prueba$/,
    key: 'stripeLiveKey',
  },
  {
    re: /^La clave de Stripe es de modo prueba y el procesador está en modo real$/,
    key: 'stripeTestKey',
  },
  {
    re: /^Conexión correcta con Viva Wallet \((modo demo|modo real)\)$/,
    key: 'vivaOk',
    mode: 1,
  },
  {
    re: /^Viva Wallet \((modo demo|modo real)\) rechaza el Client ID o el Client Secret$/,
    key: 'vivaOauth',
    mode: 1,
  },
  {
    re: /^Viva Wallet \((modo demo|modo real)\) rechaza el Merchant ID o la API Key$/,
    key: 'vivaBasic',
    mode: 1,
  },
  { re: /^Cobry no tiene prueba de conexión$/, key: 'cobryNoTest' },
]

const MODE_KEYS: Record<string, string> = {
  'modo prueba': 'test',
  'modo demo': 'demo',
  'modo real': 'live',
}

export function providerTestMessage(message: string, t: Translate): string | null {
  const text = message.trim()
  for (const { re, key, mode } of TEST_MESSAGES) {
    const m = re.exec(text)
    if (!m) continue
    const named = mode
      ? { mode: t(`admin.providers.testMessages.modes.${MODE_KEYS[m[mode]]}`) }
      : undefined
    return t(`admin.providers.testMessages.${key}`, named)
  }
  return null
}
