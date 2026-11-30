import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import type { Contact } from '@/types'
import ContactAvatar from './ContactAvatar.vue'
import ContactCard from './ContactCard.vue'

const PHOTO = 'https://lh3.googleusercontent.com/a/foto'

describe('ContactAvatar', () => {
  it('con foto: img sin referrer, lazy y sin iniciales', () => {
    const w = mount(ContactAvatar, { props: { photoUrl: PHOTO, firstName: 'Ana', lastName: 'López' } })
    const img = w.get('[data-test="contact-avatar-photo"]')
    expect(img.attributes('src')).toBe(PHOTO)
    expect(img.attributes('referrerpolicy')).toBe('no-referrer')
    expect(img.attributes('loading')).toBe('lazy')
    expect(w.find('[data-test="contact-avatar-initials"]').exists()).toBe(false)
  })

  it('sin foto: iniciales sobre el color del rol; sin nombre, la inicial de la empresa', () => {
    const w = mount(ContactAvatar, { props: { photoUrl: '', firstName: 'ana', lastName: 'lópez', bg: 'rgb(1, 2, 3)' } })
    expect(w.find('img').exists()).toBe(false)
    expect(w.get('[data-test="contact-avatar-initials"]').text()).toBe('AL')
    expect(w.get('[data-test="contact-avatar"]').attributes('style')).toContain('rgb(1, 2, 3)')
    const company = mount(ContactAvatar, { props: { fallbackName: 'Acme' } })
    expect(company.get('[data-test="contact-avatar-initials"]').text()).toBe('A')
  })

  it('si la foto falla, iniciales; con otra URL vuelve a intentarlo', async () => {
    const w = mount(ContactAvatar, { props: { photoUrl: PHOTO, firstName: 'Ana', lastName: 'López' } })
    await w.get('img').trigger('error')
    expect(w.find('img').exists()).toBe(false)
    expect(w.get('[data-test="contact-avatar-initials"]').text()).toBe('AL')
    await w.setProps({ photoUrl: `${PHOTO}2` })
    expect(w.get('img').attributes('src')).toBe(`${PHOTO}2`)
  })
})

describe('ContactCard (lista de Contactos)', () => {
  const base = {
    uuid: 'C1',
    contact_type: 'person',
    first_name: 'Ana',
    last_name: 'López',
    full_name: 'Ana López',
    primary_email: '',
    primary_phone: '',
    is_favorite: false,
    is_emergency: false,
  } as Contact

  it('muestra la foto de Google del contacto', () => {
    const w = mount(ContactCard, { props: { contact: { ...base, photo_url: PHOTO }, selected: false } })
    expect(w.get('[data-test="contact-avatar-photo"]').attributes('src')).toBe(PHOTO)
  })

  it('sin photo_url (contacto manual), iniciales', () => {
    const w = mount(ContactCard, { props: { contact: base, selected: false } })
    expect(w.find('img').exists()).toBe(false)
    expect(w.get('[data-test="contact-avatar-initials"]').text()).toBe('AL')
  })
})
