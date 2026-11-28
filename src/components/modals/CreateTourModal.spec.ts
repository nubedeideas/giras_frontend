import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { useToursStore } from '@/stores/tours'
import { defaultTourZone } from '@/utils/timezones'
import CreateTourModal from './CreateTourModal.vue'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function mountModal(show = true) {
  return mount(CreateTourModal, { props: { show }, global: { plugins: [i18n] } })
}

describe('CreateTourModal', () => {
  it('cerrado no pinta el formulario', () => {
    expect(mountModal(false).find('[data-testid="tour-form"]').exists()).toBe(false)
  })

  it('crea la gira con la zona elegida, la activa y cierra', async () => {
    const posted: Record<string, unknown>[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (_input, init) => {
        if (init?.method === 'POST') {
          const body = JSON.parse(String(init.body))
          posted.push(body)
          return jsonResponse({ ...body, uuid: 'C', owner_email: 'x', status: 'draft' }, 201)
        }
        return jsonResponse({ count: 0, next: null, previous: null, results: [] })
      })
    )
    const w = mountModal()
    expect(w.text()).toContain('Crear Gira')
    expect(w.get('[data-testid="tour-form"]').attributes('data-layout')).toBe('modal')
    const select = w.get<HTMLSelectElement>('[data-testid="tour-form-timezone"]')
    expect(select.element.value).toBe(defaultTourZone())
    await select.setValue('Europe/Lisbon')
    await w.get('#tour-form-name').setValue('Gira C')
    await w.get('#tour-form-artist').setValue('Abc')
    await w.get('[data-testid="tour-form-start-city"]').setValue('Lisboa')
    await w.get('[data-testid="tour-form-submit"]').trigger('click')
    await flushPromises()
    expect(posted).toHaveLength(1)
    expect(posted[0].timezone).toBe('Europe/Lisbon')
    expect(posted[0].start_city).toBe('Lisboa')
    const store = useToursStore()
    expect(store.tours.map((t) => t.uuid)).toEqual(['C'])
    expect(store.activeTour?.uuid).toBe('C')
    expect(w.emitted('created')).toHaveLength(1)
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('«Cancelar» y la X emiten close sin crear nada', async () => {
    const fn = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fn)
    const w = mountModal()
    await w.findAll('button').find((b) => b.text() === 'Cancelar')!.trigger('click')
    await w.get('[data-testid="create-tour-close"]').trigger('click')
    expect(w.emitted('close')).toHaveLength(2)
    expect(fn).not.toHaveBeenCalled()
  })

  it('error del alta: mensaje visible y el modal sigue abierto', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => jsonResponse({}, 500))
    )
    const w = mountModal()
    await w.get('#tour-form-name').setValue('Gira C')
    await w.get('#tour-form-artist').setValue('Abc')
    await w.get('[data-testid="tour-form-submit"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="tour-form-error"]').exists()).toBe(true)
    expect(w.emitted('close')).toBeUndefined()
  })
})
