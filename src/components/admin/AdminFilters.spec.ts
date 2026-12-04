import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AdminSearchInput from './AdminSearchInput.vue'
import AdminSelect from './AdminSelect.vue'

describe('AdminSearchInput', () => {
  it('v-model y nombre accesible', async () => {
    const w = mount(AdminSearchInput, {
      props: { modelValue: '', label: 'Buscar por email', placeholder: 'Buscar…' },
    })
    const input = w.get('input')
    expect(input.attributes('aria-label')).toBe('Buscar por email')
    expect(input.attributes('placeholder')).toBe('Buscar…')
    await input.setValue('tm@x.es')
    expect(w.emitted('update:modelValue')?.[0]).toEqual(['tm@x.es'])
  })
})

describe('AdminSelect', () => {
  it('opciones, v-model, nombre accesible y altura táctil en móvil', async () => {
    const w = mount(AdminSelect, {
      props: {
        modelValue: '',
        label: 'Estado',
        options: [
          { value: '', label: 'Todos' },
          { value: 'open', label: 'Abiertas' },
        ],
      },
    })
    const select = w.get('select')
    expect(select.attributes('aria-label')).toBe('Estado')
    expect(select.classes()).toEqual(expect.arrayContaining(['min-h-[44px]']))
    expect(w.findAll('option').map((o) => o.text())).toEqual(['Todos', 'Abiertas'])
    await select.setValue('open')
    expect(w.emitted('update:modelValue')?.[0]).toEqual(['open'])
  })
})
