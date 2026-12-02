import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import SecretField from './SecretField.vue'

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

function mountField(props: Record<string, unknown> = {}) {
  return mount(SecretField, {
    props: {
      id: 'stripe-secret_key',
      label: 'Clave secreta',
      state: { is_set: true, last4: 'AbCd', source: 'db' },
      ...props,
    },
    global: { plugins: [i18n] },
  })
}

describe('SecretField', () => {
  it('muestra el estado, nunca un valor', () => {
    const w = mountField()
    expect(w.get('[data-test="secret-status"]').text()).toBe('Configurado ····AbCd')
    expect(w.find('input').exists()).toBe(false)
    const unset = mountField({ state: { is_set: false, last4: null, source: 'none' } })
    expect(unset.get('[data-test="secret-status"]').text()).toBe('Sin configurar')
    expect(unset.find('[data-test="secret-remove"]').exists()).toBe(false)
  })

  it('«Cambiar» abre un input de contraseña; escribir emite el valor; «Cancelar» no emite valor', async () => {
    const w = mountField()
    await w.get('[data-test="secret-change"]').trigger('click')
    const input = w.get('[data-test="secret-input"]')
    expect(input.attributes('type')).toBe('password')
    expect(input.attributes('autocomplete')).toBe('new-password')
    expect((input.element as HTMLInputElement).value).toBe('')

    await w.get('[data-test="secret-cancel"]').trigger('click')
    expect(w.emitted('update:value')).toBeUndefined()
    expect(w.emitted('reset')).toHaveLength(1)

    await w.get('[data-test="secret-change"]').trigger('click')
    await w.get('[data-test="secret-input"]').setValue('sk_test_nuevo')
    const emitted = w.emitted('update:value') ?? []
    expect(emitted[emitted.length - 1]).toEqual(['sk_test_nuevo'])
  })

  it('«Quitar» emite null y muestra que se quitará al guardar', async () => {
    const w = mountField()
    await w.get('[data-test="secret-remove"]').trigger('click')
    expect(w.emitted('update:value')).toEqual([[null]])
    await w.setProps({ value: null })
    expect(w.get('[data-test="secret-status"]').text()).toBe('Se quitará al guardar')
    await w.get('[data-test="secret-undo"]').trigger('click')
    expect(w.emitted('reset')).toHaveLength(1)
  })

  it('valor del servidor: etiqueta y sin «Quitar»', () => {
    const w = mountField({ state: { is_set: true, last4: null, source: 'env' } })
    expect(w.get('[data-test="secret-status"]').text()).toBe('Configurado')
    expect(w.get('[data-test="secret-env"]').text()).toBe('Valor del servidor')
    expect(w.find('[data-test="secret-remove"]').exists()).toBe(false)
  })
})
