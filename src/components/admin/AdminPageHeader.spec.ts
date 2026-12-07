import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AdminPageHeader from './AdminPageHeader.vue'

describe('AdminPageHeader', () => {
  it('título en una línea con elipsis y bloque de texto a todo el ancho en móvil', () => {
    const w = mount(AdminPageHeader, { props: { title: 'Costes', subtitle: 'Largo' } })
    const h1 = w.get('h1')
    expect(h1.classes()).toContain('truncate')
    expect(h1.attributes('title')).toBe('Costes')
    // flex-1 (base 0) solo en escritorio: en móvil el bloque ocupa la línea y las acciones bajan
    expect(w.get('[data-testid="admin-page-header-text"]').classes()).toEqual(
      expect.arrayContaining(['w-full', 'lg:w-auto', 'lg:flex-1'])
    )
    expect(w.get('[data-testid="admin-page-header-text"]').classes()).not.toContain('flex-1')
  })

  it('subtítulo largo solo en escritorio; el corto solo en móvil y en una línea', () => {
    const w = mount(AdminPageHeader, {
      props: { title: 'Costes', subtitle: 'Twilio, IA y Chartmetric', subtitleShort: 'UTC' },
    })
    expect(w.get('[data-testid="admin-page-header-subtitle"]').classes()).toEqual(
      expect.arrayContaining(['hidden', 'lg:block'])
    )
    const short = w.get('[data-testid="admin-page-header-subtitle-short"]')
    expect(short.text()).toBe('UTC')
    expect(short.classes()).toEqual(expect.arrayContaining(['lg:hidden', 'truncate']))
  })

  it('sin subtitleShort no pinta subtítulo en móvil; las acciones van en su contenedor', () => {
    const w = mount(AdminPageHeader, {
      props: { title: 'Usuarios', subtitle: 'Sub' },
      slots: { actions: '<button data-testid="act">A</button>' },
    })
    expect(w.find('[data-testid="admin-page-header-subtitle-short"]').exists()).toBe(false)
    const actions = w.get('[data-testid="admin-page-header-actions"]')
    expect(actions.find('[data-testid="act"]').exists()).toBe(true)
  })
})
