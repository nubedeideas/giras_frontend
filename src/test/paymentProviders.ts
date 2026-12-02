import type {
  PaymentProviderCode,
  ProviderList,
  ProviderView,
} from '@/composables/useAdminPaymentProviders'

/** Secretos de ejemplo: los tests comprueban que ninguno aparece en el DOM. */
export const SECRET_VALUES = ['sk_test_SUPERSECRET1234', 'whsec_SUPERSECRET5678', 'vivaSecretXYZ']

const BASE: Record<PaymentProviderCode, Partial<ProviderView>> = {
  cobry: {
    label: 'Cobry',
    mode: 'live',
    settings: { base_url: 'https://api.cobry.test' },
    settings_source: { base_url: 'env' },
    secrets: {
      api_key: { is_set: true, last4: null, source: 'env' },
      webhook_secret: { is_set: true, last4: 'ab12', source: 'env' },
    },
    supported_currencies: null,
    supports_connection_test: false,
    webhook_url: 'https://app.giras.pro/api/subscriptions/webhooks/cobry/',
    webhook_events: [],
  },
  stripe: {
    label: 'Stripe',
    mode: 'test',
    settings: { publishable_key: 'pk_test_xxx' },
    settings_source: { publishable_key: 'db' },
    secrets: {
      secret_key: { is_set: true, last4: 'AbCd', source: 'db' },
      webhook_secret: { is_set: false, last4: null, source: 'none' },
    },
    configured: false,
    missing: ['webhook_secret'],
    supported_currencies: ['EUR', 'USD'],
    supports_connection_test: true,
    webhook_url: 'https://app.giras.pro/api/subscriptions/webhooks/stripe/',
    webhook_events: [
      'checkout.session.completed',
      'checkout.session.async_payment_succeeded',
      'checkout.session.async_payment_failed',
      'checkout.session.expired',
      'charge.refunded',
    ],
  },
  viva_wallet: {
    label: 'Viva Wallet',
    mode: 'test',
    settings: { client_id: 'cid', merchant_id: 'mid', source_code: '1234' },
    settings_source: { client_id: 'db', merchant_id: 'db', source_code: 'db' },
    secrets: {
      client_secret: { is_set: true, last4: null, source: 'db' },
      api_key: { is_set: true, last4: 'wxyz', source: 'db' },
    },
    supported_currencies: ['EUR'],
    supports_connection_test: true,
    webhook_url: 'https://app.giras.pro/api/subscriptions/webhooks/viva-wallet/',
    webhook_events: ['Transaction Payment Created', 'Transaction Failed', 'Transaction Reversal Created'],
    return_urls: {
      success: 'https://giras.pro/billing/return/viva-wallet/success',
      failure: 'https://giras.pro/billing/return/viva-wallet/cancel',
    },
  },
}

export function providerView(
  code: PaymentProviderCode,
  overrides: Partial<ProviderView> = {}
): ProviderView {
  return {
    provider: code,
    label: code,
    is_active: false,
    mode: 'test',
    settings: {},
    settings_source: {},
    secrets: {},
    configured: true,
    missing: [],
    secrets_unreadable: false,
    supported_currencies: null,
    supports_connection_test: true,
    last_tested_at: null,
    last_test_ok: null,
    last_test_message: '',
    webhook_url: '',
    webhook_events: [],
    return_urls: null,
    updated_at: null,
    ...BASE[code],
    ...overrides,
  }
}

export function providerList(overrides: Partial<ProviderList> = {}): ProviderList {
  return {
    active_provider: 'cobry',
    active_source: 'default',
    providers: [
      providerView('cobry', { is_active: true }),
      providerView('stripe'),
      providerView('viva_wallet'),
    ],
    ...overrides,
  }
}

/** Error 400 envuelto con `details.code` (forma de `apps.core.exceptions`). */
export function codedError(code: string, extra: Record<string, string[]> = {}, status = 400) {
  return {
    success: false,
    error: {
      message: 'Error en la solicitud',
      status_code: status,
      details: { code: [code], message: ['Texto del backend'], ...extra },
    },
  }
}
