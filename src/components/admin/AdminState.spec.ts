import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '@/i18n'
import AdminState from './AdminState.vue'

function mountState(props: Record<string, unknown> = {}) {
  return mount(AdminState, {
    props,
    slots: { default: '<p data-testid="content">datos</p>' },
    global: { plugins: [i18n] },
  })
}

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

describe('AdminState', () => {
  it('cargando: esqueleto con las filas pedidas y sin contenido', () => {
    const w = mountState({ loading: true, skeletonRows: 4 })
    const loading = w.get('[data-testid="admin-state-loading"]')
    expect(loading.attributes('aria-busy')).toBe('true')
    expect(loading.findAll('.animate-pulse')).toHaveLength(4)
    expect(w.find('[data-testid="content"]').exists()).toBe(false)
  })

  it('error: mensaje con role=alert y «Reintentar» emite retry', async () => {
    const w = mountState({ error: 'No se han podido cargar los datos: x' })
    const err = w.get('[data-testid="admin-state-error"]')
    expect(err.attributes('role')).toBe('alert')
    expect(err.text()).toContain('No se han podido cargar los datos: x')
    await w.get('[data-testid="admin-state-retry"]').trigger('click')
    expect(w.emitted('retry')).toHaveLength(1)
    expect(w.get('[data-testid="admin-state-retry"]').text()).toBe('Reintentar')
  })

  it('vacío: texto propio o «Sin resultados»', async () => {
    const w = mountState({ empty: true, emptyText: 'No hay discrepancias' })
    expect(w.get('[data-testid="admin-state-empty"]').text()).toBe('No hay discrepancias')
    await w.setProps({ emptyText: '' })
    expect(w.get('[data-testid="admin-state-empty"]').text()).toBe('Sin resultados')
  })

  it('la carga manda sobre el error y el error sobre el vacío', async () => {
    const w = mountState({ loading: true, error: 'x', empty: true })
    expect(w.find('[data-testid="admin-state-loading"]').exists()).toBe(true)
    await w.setProps({ loading: false })
    expect(w.find('[data-testid="admin-state-error"]').exists()).toBe(true)
    expect(w.find('[data-testid="admin-state-empty"]').exists()).toBe(false)
  })

  it('sin estados pinta el slot', () => {
    const w = mountState()
    expect(w.get('[data-testid="content"]').text()).toBe('datos')
  })

  it('en inglés, Retry', () => {
    i18n.global.locale.value = 'en'
    const w = mountState({ error: 'boom' })
    expect(w.get('[data-testid="admin-state-retry"]').text()).toBe('Retry')
  })
})
