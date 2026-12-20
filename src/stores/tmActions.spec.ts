import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { jsonResponse } from '@/test/http'
import { stubFetch } from '@/test/reminders'
import { tmAction, tmActionDetail, tmPage } from '@/test/tmActions'
import { useTmActionsStore } from './tmActions'

// Store de acciones del TM de la gira activa (spec 2026-12-19-conector §7.3, C3).

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

describe('useTmActionsStore', () => {
  it('separa la pendiente del historial y pagina con «Ver más» sin duplicar', async () => {
    const fn = stubFetch((url) => {
      const page = url.searchParams.get('page')
      if (page === '2') {
        return jsonResponse(tmPage([tmAction({ uuid: 'TA0', status: 'executed' }), tmAction({ uuid: 'TA8', status: 'expired' })]))
      }
      return jsonResponse(
        tmPage(
          [tmAction(), tmAction({ uuid: 'TA0', status: 'executed' })],
          'http://localhost:8000/api/tm-actions/?page=2&tour=T1'
        )
      )
    })
    const store = useTmActionsStore()
    await store.load('T1')
    expect(store.pending.map((a) => a.uuid)).toEqual(['TA1'])
    expect(store.history.map((a) => a.uuid)).toEqual(['TA0'])
    expect(store.hasMore).toBe(true)
    await store.loadMore()
    expect(new URL(String(fn.mock.calls[1][0])).searchParams.get('page')).toBe('2')
    expect(store.history.map((a) => a.uuid)).toEqual(['TA0', 'TA8'])
    expect(store.hasMore).toBe(false)
  })

  it('setDetail refleja el nuevo estado en el historial', async () => {
    stubFetch(() => jsonResponse(tmPage([tmAction()])))
    const store = useTmActionsStore()
    await store.load('T1')
    store.setDetail(tmActionDetail({ status: 'executed', resolved_via: 'app' }))
    expect(store.pending).toHaveLength(0)
    expect(store.history[0].status).toBe('executed')
    expect('version' in store.history[0]).toBe(false)
    expect(store.details.get('TA1')?.version).toBe('v1')
  })

  it('fetchDetail de otra gira tras cambiarla no se guarda', async () => {
    let release: (r: Response) => void = () => undefined
    stubFetch((url) => {
      if (url.pathname === '/api/tm-actions/TA1/') {
        return new Promise<Response>((r) => {
          release = r
        }) as unknown as Response
      }
      return jsonResponse(tmPage([]))
    })
    const store = useTmActionsStore()
    await store.load('T1')
    const pendingDetail = store.fetchDetail('TA1')
    store.reset('T2')
    release(jsonResponse(tmActionDetail()))
    await pendingDetail
    expect(store.details.size).toBe(0)
    expect(store.items).toHaveLength(0)
  })

  it('una respuesta sin `results` no rompe la store', async () => {
    stubFetch(() => jsonResponse({}))
    const store = useTmActionsStore()
    await store.load('T1')
    expect(store.items).toEqual([])
    expect(store.loaded).toBe(true)
  })

  it('setDetail con gira: ignora la respuesta si el store ya está en otra', () => {
    const store = useTmActionsStore()
    store.reset('T2')
    store.setDetail(tmActionDetail({ status: 'executed' }), 'T1')
    expect(store.details.has('TA1')).toBe(false)
    store.setDetail(tmActionDetail({ status: 'executed' }), 'T2')
    expect(store.details.has('TA1')).toBe(true)
  })
})
