import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import GoogleConnectCta from './GoogleConnectCta.vue'

beforeEach(() => {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

describe('GoogleConnectCta', () => {
  it.each([false, true])(
    'avisa del límite de 10 minutos bajo el botón (compact=%s, F5b-1)',
    (compact) => {
      const w = mount(GoogleConnectCta, {
        props: { purpose: 'calendar', returnTo: '/tour', compact },
        global: { plugins: [i18n] },
      })
      expect(w.get('[data-testid="google-connect-time-limit"]').text()).toBe(
        'Tienes 10 minutos para terminar en Google.'
      )
      const html = w.html()
      expect(html.indexOf('google-connect-calendar')).toBeLessThan(
        html.indexOf('google-connect-time-limit')
      )
    }
  )
})
