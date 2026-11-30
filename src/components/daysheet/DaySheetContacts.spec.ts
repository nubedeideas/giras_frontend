import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import { dayContact } from '@/test/daySheet'
import DaySheetContacts from './DaySheetContacts.vue'

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

describe('DaySheetContacts', () => {
  it('WhatsApp con wa.me en pestaña nueva, aria-label y 44 px', () => {
    const w = mount(DaySheetContacts, {
      props: { contacts: [dayContact({ activity_titles: ['Prueba', 'Concierto'] })] },
      global: { plugins: [i18n] },
    })
    const row = w.get('[data-testid="day-contact"]')
    expect(row.text()).toContain('Marta Ruiz')
    expect(row.text()).toContain('Producción')
    expect(row.text()).toContain('Prueba · Concierto')
    expect(row.text()).toContain('+34 612 34 56 78')
    const wa = w.get('[data-testid="day-contact-whatsapp"]')
    expect(wa.attributes('href')).toBe('https://wa.me/34612345678')
    expect(wa.attributes('target')).toBe('_blank')
    expect(wa.attributes('rel')).toBe('noopener noreferrer')
    expect(wa.attributes('aria-label')).toBe('Escribir a Marta Ruiz por WhatsApp')
    expect(wa.classes()).toContain('min-h-[44px]')
    expect(w.find('[data-testid="day-contact-call"]').exists()).toBe(false)
  })

  it('sin WhatsApp (fijo) ofrece Llamar con tel:', () => {
    const w = mount(DaySheetContacts, {
      props: { contacts: [dayContact({ whatsapp_url: null, tel_url: 'tel:+34912345678' })] },
      global: { plugins: [i18n] },
    })
    const call = w.get('[data-testid="day-contact-call"]')
    expect(call.attributes('href')).toBe('tel:+34912345678')
    expect(call.text()).toBe('Llamar')
    expect(call.classes()).toContain('min-h-[44px]')
  })

  it('sin contactos, el texto vacío', () => {
    const w = mount(DaySheetContacts, { props: { contacts: [] }, global: { plugins: [i18n] } })
    expect(w.get('[data-testid="day-contacts-empty"]').text()).toBe(
      'Tu tour manager no ha compartido contactos para este día.'
    )
  })
})
