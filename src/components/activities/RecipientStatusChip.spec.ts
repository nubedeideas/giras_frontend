import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import RecipientStatusChip from './RecipientStatusChip.vue'

function recipient(over: Record<string, unknown> = {}) {
  return {
    status: 'skipped' as const,
    confirmed_at: null,
    delivered_at: null,
    read_at: null,
    error_message: 'Twilio: algo interno',
    duplicate_of_name: 'Ana Pérez',
    ...over,
  }
}

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

describe('RecipientStatusChip', () => {
  it('skipped: «Mismo número», subtítulo con quien lo recibe y sin error_message', () => {
    const w = mount(RecipientStatusChip, {
      props: { recipient: recipient(), confirmable: true },
      global: { plugins: [i18n] },
    })
    expect(w.text()).toContain('Mismo número')
    expect(w.text()).toContain('Lo recibe Ana Pérez')
    expect(w.html()).not.toContain('Twilio')
    expect(w.find('.bg-off-bg.text-off-fg').exists()).toBe(true)
  })

  it('skipped sin nombre: solo la etiqueta', () => {
    const w = mount(RecipientStatusChip, {
      props: { recipient: recipient({ duplicate_of_name: null }), confirmable: false },
      global: { plugins: [i18n] },
    })
    expect(w.text()).toBe('Mismo número')
  })

  it('en inglés', () => {
    i18n.global.locale.value = 'en'
    const w = mount(RecipientStatusChip, {
      props: { recipient: recipient(), confirmable: false },
      global: { plugins: [i18n] },
    })
    expect(w.text()).toContain('Same number')
    expect(w.text()).toContain('Sent to Ana Pérez')
  })
})
