import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import i18n from '@/i18n'
import type { WalletPassLinks } from '@/composables/useCrewPortal'
import type { WalletDevice } from '@/wallet/device'
import CrewWalletPass from './CrewWalletPass.vue'

const TOKEN = 'tok-1.sig'
const APPLE = 'https://app.giras.pro/api/wallet-passes/w/tok-1.sig/apple.pkpass'
const GOOGLE = 'https://app.giras.pro/api/wallet-passes/w/tok-1.sig/google'

const qrState = vi.hoisted(() => ({ fail: false, encoded: [] as string[] }))
vi.mock('uqr', () => ({
  get encode() {
    if (qrState.fail) throw new Error('chunk no disponible')
    return (text: string) => {
      qrState.encoded.push(text)
      // Matriz 21×21 con un patrón de tablero
      const data = Array.from({ length: 21 }, (_, y) =>
        Array.from({ length: 21 }, (_, x) => (x + y) % 2 === 0)
      )
      return { version: 1, size: 21, maskPattern: 0, data, types: [] }
    }
  },
}))

const resolve = vi.hoisted(() =>
  vi.fn((to: { params: { token: string } }) => ({ href: `/w/${to.params.token}` }))
)
vi.mock('vue-router', () => ({ useRouter: () => ({ resolve }) }))

function mountPass(device: WalletDevice, links: Partial<WalletPassLinks> = {}) {
  return mount(CrewWalletPass, {
    props: { token: TOKEN, device, links: { apple_url: null, google_url: null, ...links } },
    global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
  })
}

beforeEach(() => {
  i18n.global.locale.value = 'es'
  qrState.fail = false
  qrState.encoded = []
})

function expectAgendaLink(w: ReturnType<typeof mountPass>) {
  const link = w.getComponent(RouterLinkStub)
  expect(link.props('to')).toEqual({ name: 'crew-portal', params: { token: TOKEN } })
  expect(link.text()).toBe('Ver mi agenda')
}

describe('CrewWalletPass', () => {
  it('iPhone con apple_url: distintivo oficial de Apple, enlace normal', async () => {
    const w = mountPass('ios', { apple_url: APPLE, google_url: GOOGLE })
    await flushPromises()
    const a = w.get('[data-testid="wallet-add-apple"]')
    expect(a.attributes('href')).toBe(APPLE)
    expect(a.attributes('target')).toBeUndefined()
    expect(a.attributes('download')).toBeUndefined()
    expect(a.attributes('rel')).toBe('nofollow noreferrer')
    const img = a.get('img')
    expect(img.attributes('src')).toBe('/wallet-badges/apple/add-to-apple-wallet-es.svg')
    expect(img.attributes('alt')).toBe('Añadir a Apple Wallet')
    expect(img.attributes('height')).toBe('48')
    expect(w.find('[data-testid="wallet-add-google"]').exists()).toBe(false)
    expect(w.find('[data-testid="wallet-android-note"]').exists()).toBe(false)
    expect(w.find('[data-testid="wallet-qr"]').exists()).toBe(false)
    expect(qrState.encoded).toEqual([])
    expectAgendaLink(w)
  })

  it('iPhone sin apple_url: «Muy pronto» de Apple y sin enlace de descarga', async () => {
    const w = mountPass('ios', { google_url: GOOGLE })
    await flushPromises()
    expect(w.get('[data-testid="wallet-platform-soon"]').text()).toBe(
      'Muy pronto podrás añadir la gira a Apple Wallet.'
    )
    expect(w.find('a[href]').exists()).toBe(false)
    expectAgendaLink(w)
  })

  it('Android con google_url: distintivo de Google y la nota de los avisos que suenan', async () => {
    const w = mountPass('android', { google_url: GOOGLE })
    await flushPromises()
    const a = w.get('[data-testid="wallet-add-google"]')
    expect(a.attributes('href')).toBe(GOOGLE)
    expect(a.get('img').attributes('src')).toBe(
      '/wallet-badges/google/add-to-google-wallet-es.svg'
    )
    expect(a.get('img').attributes('alt')).toBe('Añadir a Google Wallet')
    expect(w.get('[data-testid="wallet-android-note"]').text()).toContain(
      'En Android solo suenan los avisos importantes'
    )
    expect(w.find('[data-testid="wallet-add-apple"]').exists()).toBe(false)
  })

  it('Android sin google_url: «Muy pronto» de Google', async () => {
    const w = mountPass('android', { apple_url: APPLE })
    await flushPromises()
    expect(w.get('[data-testid="wallet-platform-soon"]').text()).toBe(
      'Muy pronto podrás añadir la gira a Google Wallet.'
    )
    expect(w.find('[data-testid="wallet-add-google"]').exists()).toBe(false)
  })

  it('escritorio con alguna URL: QR de /w/<token> como <svg>, sin v-html', async () => {
    const w = mountPass('desktop', { apple_url: APPLE })
    await flushPromises()
    const svg = w.get('[data-testid="wallet-qr"]')
    expect(svg.element.tagName.toLowerCase()).toBe('svg')
    expect(svg.attributes('role')).toBe('img')
    expect(svg.attributes('aria-label')).toBe('Código QR para abrir este enlace en tu móvil')
    expect(svg.attributes('viewBox')).toBe('0 0 21 21')
    expect(svg.findAll('rect').length).toBeGreaterThan(0)
    expect(w.html()).not.toContain('<script')
    expect(qrState.encoded).toEqual([`${window.location.origin}/w/${TOKEN}`])
    expect(w.text()).toContain('Escanea el código con tu móvil para añadir el pase.')
    expect(w.find('[data-testid="wallet-add-apple"]').exists()).toBe(false)
    expectAgendaLink(w)
  })

  it('escritorio sin ninguna URL: «Muy pronto» sin QR', async () => {
    const w = mountPass('desktop')
    await flushPromises()
    expect(w.find('[data-testid="wallet-qr"]').exists()).toBe(false)
    expect(w.get('[data-testid="wallet-platform-soon"]').text()).toBe(
      'Mientras tanto, tienes toda la agenda en tu enlace personal.'
    )
  })

  it('escritorio con el import del QR que falla: sin QR, con la agenda y sin error visible', async () => {
    qrState.fail = true
    const w = mountPass('desktop', { google_url: GOOGLE })
    await flushPromises()
    expect(w.find('[data-testid="wallet-qr"]').exists()).toBe(false)
    expect(w.text()).not.toMatch(/error|chunk/i)
    expectAgendaLink(w)
  })

  it('en inglés usa los distintivos -en.svg', async () => {
    i18n.global.locale.value = 'en'
    const ios = mountPass('ios', { apple_url: APPLE })
    const android = mountPass('android', { google_url: GOOGLE })
    await flushPromises()
    expect(ios.get('img').attributes('src')).toBe('/wallet-badges/apple/add-to-apple-wallet-en.svg')
    expect(ios.get('img').attributes('alt')).toBe('Add to Apple Wallet')
    expect(android.get('img').attributes('src')).toBe(
      '/wallet-badges/google/add-to-google-wallet-en.svg'
    )
  })
})
