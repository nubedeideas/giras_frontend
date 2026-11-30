import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { jsonResponse } from '@/test/http'
import { useContactsStore } from '@/stores/contacts'
import { useToursStore } from '@/stores/tours'
import type { Tour } from '@/types'

function contact(uuid: string) {
  return { uuid, full_name: uuid, primary_email: '', company_name: '', job_title: '' }
}

/** fetch por gira: cada respuesta queda colgada hasta llamar a `release(tour)`. */
function stubByTour() {
  const pending = new Map<string, Array<() => void>>()
  const fn = vi.fn<typeof fetch>((input) => {
    const tour = new URL(String(input)).searchParams.get('tour') ?? ''
    return new Promise<Response>((resolve) => {
      const list = pending.get(tour) ?? []
      list.push(() =>
        resolve(
          jsonResponse({ count: 1, next: null, previous: null, results: [contact(`${tour}-c`)] })
        )
      )
      pending.set(tour, list)
    })
  })
  vi.stubGlobal('fetch', fn)
  return {
    fn,
    release(tour: string) {
      pending.get(tour)?.shift()?.()
    },
  }
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  const tours = useToursStore()
  tours.tours = [
    { id: 1, uuid: 'T1', name: 'Uno' } as Tour,
    { id: 2, uuid: 'T2', name: 'Dos' } as Tour,
  ]
  tours.setActiveTour(1)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('contacts store: fetchContacts', () => {
  it('una recarga con otra en vuelo no se pierde: pide de nuevo y manda la última', async () => {
    const api = stubByTour()
    const store = useContactsStore()
    const first = store.fetchContacts()
    const second = store.fetchContacts()
    expect(api.fn).toHaveBeenCalledTimes(2)
    api.release('T1')
    api.release('T1')
    await Promise.all([first, second])
    expect(store.loading).toBe(false)
    expect(store.contacts.map((c) => c.uuid)).toEqual(['T1-c'])
  })

  it('cambio de gira con una carga en vuelo: la respuesta de la gira anterior se descarta', async () => {
    const api = stubByTour()
    const store = useContactsStore()
    store.fetchContacts()
    useToursStore().setActiveTour(2)
    await flushPromises()
    expect(api.fn).toHaveBeenCalledTimes(2)

    api.release('T2')
    await flushPromises()
    expect(store.contacts.map((c) => c.uuid)).toEqual(['T2-c'])
    expect(store.loading).toBe(false)

    api.release('T1')
    await flushPromises()
    expect(store.contacts.map((c) => c.uuid)).toEqual(['T2-c'])
    expect(store.loading).toBe(false)
  })
})
