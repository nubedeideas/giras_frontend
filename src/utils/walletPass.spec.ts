import { describe, expect, it } from 'vitest'
import type { CrewWallet, CrewWalletPass } from '@/composables/useCrewLinks'
import { ApiError } from '@/utils/apiClient'
import { walletPassBadge } from './statusBadge'
import { formatWalletWhen, walletLinkErrorKey, walletSummary } from './walletPass'

function wallet(passes: Partial<CrewWalletPass>[] = [], over: Partial<CrewWallet> = {}): CrewWallet {
  return {
    passes: passes.map((p) => ({ platform: 'ios', status: 'generated', installed_at: null, ...p })),
    link_sent_at: null,
    last_notice_at: null,
    ...over,
  } as CrewWallet
}

describe('walletSummary', () => {
  it('sin pases ni envío → none', () => {
    expect(walletSummary(wallet())).toEqual({ state: 'none', installedOn: [] })
  })

  it('con link_sent_at → sent', () => {
    expect(walletSummary(wallet([], { link_sent_at: '2026-12-20T10:00:00Z' })).state).toBe('sent')
  })

  it('pase generated → sent', () => {
    expect(walletSummary(wallet([{ status: 'generated' }])).state).toBe('sent')
  })

  it('iOS installed → installed en iPhone', () => {
    expect(walletSummary(wallet([{ platform: 'ios', status: 'installed' }]))).toEqual({
      state: 'installed',
      installedOn: ['ios'],
    })
  })

  it('iOS active y Android installed → los dos, en orden ios, android', () => {
    const w = wallet([
      { platform: 'android', status: 'installed' },
      { platform: 'ios', status: 'active' },
    ])
    expect(walletSummary(w)).toEqual({ state: 'installed', installedOn: ['ios', 'android'] })
  })

  it('solo revoked → inactive', () => {
    const w = wallet([{ status: 'revoked', installed_at: '2026-12-10T10:00:00Z' }])
    expect(walletSummary(w).state).toBe('inactive')
  })

  it('revoked + link_sent_at posterior → sent; anterior → inactive', () => {
    const dead = { status: 'revoked' as const, installed_at: '2026-12-10T10:00:00Z' }
    expect(walletSummary(wallet([dead], { link_sent_at: '2026-12-20T10:00:00Z' })).state).toBe(
      'sent'
    )
    expect(walletSummary(wallet([dead], { link_sent_at: '2026-12-01T10:00:00Z' })).state).toBe(
      'inactive'
    )
  })

  it('un estado desconocido cuenta como no instalado', () => {
    const w = wallet([{ status: 'foo' as CrewWalletPass['status'] }])
    expect(walletSummary(w)).toEqual({ state: 'none', installedOn: [] })
  })
})

describe('walletPassBadge', () => {
  it.each([
    ['installed', 'sent'],
    ['sent', 'scheduled'],
    ['none', 'off'],
    ['inactive', 'off'],
    ['otro', 'off'],
  ])('%s → %s', (state, tone) => {
    expect(walletPassBadge(state)).toBe(tone)
  })
})

describe('formatWalletWhen', () => {
  // 22:30Z es 23:30 del 21 en Madrid (UTC+1) y 16:30 del 21 en Ciudad de México (UTC-6). La spec
  // ponía «22 dic, 23:30» para Madrid: el día no cambia hasta las 23:00Z.
  it('en la zona de la gira, no en la del navegador', () => {
    expect(formatWalletWhen('2026-12-21T22:30:00Z', 'Europe/Madrid', 'es')).toBe('21 dic, 23:30')
    expect(formatWalletWhen('2026-12-21T23:30:00Z', 'Europe/Madrid', 'es')).toBe('22 dic, 00:30')
    expect(formatWalletWhen('2026-12-21T22:30:00Z', 'America/Mexico_City', 'es')).toBe(
      '21 dic, 16:30'
    )
  })

  it('en inglés', () => {
    expect(formatWalletWhen('2026-12-21T22:30:00Z', 'Europe/Madrid', 'en')).toBe('21 Dec, 23:30')
  })

  it('una zona no válida cae en UTC', () => {
    expect(formatWalletWhen('2026-12-21T22:30:00Z', 'Nada/Nada', 'es')).toBe('21 dic, 22:30')
  })
})

describe('walletLinkErrorKey', () => {
  const plain = (code: string, status = 400) => new ApiError(status, { code, detail: 'Texto crudo' })
  const wrapped = (code: string, status = 403) =>
    new ApiError(status, {
      success: false,
      error: { message: 'x', status_code: status, details: { code: [code] } },
    })

  const TABLE: [string, string][] = [
    ['plan_limit_reached', 'notif.planLimitReached'],
    ['plan_limit_unavailable', 'notif.quotaUnavailable'],
    ['wallet_link_cooldown', 'tourHub.crew.wallet.errors.cooldown'],
    ['no_phone', 'tourHub.crew.wallet.errors.noPhone'],
    ['wallet_passes_disabled', 'tourHub.crew.wallet.errors.disabled'],
    ['portal_disabled', 'tourHub.crew.wallet.errors.link'],
    ['portal_unavailable', 'tourHub.crew.wallet.errors.link'],
    ['link_revoked', 'tourHub.crew.wallet.errors.link'],
    ['contact_not_in_crew', 'tourHub.crew.wallet.errors.link'],
    ['wallet_link_template_unavailable', 'tourHub.crew.wallet.errors.template'],
    ['wallet_link_send_failed', 'tourHub.crew.wallet.errors.send'],
  ]

  it.each(TABLE)('plano {code: %s} → %s', (code, key) => {
    expect(walletLinkErrorKey(plain(code))).toBe(key)
  })

  it.each(TABLE)('envuelto details.code=[%s] → %s', (code, key) => {
    expect(walletLinkErrorKey(wrapped(code))).toBe(key)
  })

  it('un código desconocido, un error sin código o uno que no es ApiError → errors.send', () => {
    expect(walletLinkErrorKey(plain('otro_codigo'))).toBe('tourHub.crew.wallet.errors.send')
    expect(walletLinkErrorKey(new ApiError(500, 'Server Error'))).toBe(
      'tourHub.crew.wallet.errors.send'
    )
    expect(walletLinkErrorKey(new Error('red'))).toBe('tourHub.crew.wallet.errors.send')
  })

  it('nunca devuelve el código crudo', () => {
    for (const [code] of TABLE) {
      expect(walletLinkErrorKey(plain(code))).not.toBe(code)
      expect(walletLinkErrorKey(plain(code))).toMatch(/^(tourHub|notif)\./)
    }
  })
})
