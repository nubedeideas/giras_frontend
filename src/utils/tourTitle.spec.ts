import { describe, expect, it } from 'vitest'
import { tourDisplayTitle } from './tourTitle'

describe('tourDisplayTitle', () => {
  it.each([
    [{ name: 'European Tour', artist_name: 'De La Rose' }, 'De La Rose — European Tour'],
    [{ name: 'European Tour', artist_name: '' }, 'European Tour'],
    [{ name: 'giras', artist_name: 'Giras' }, 'giras'],
    [{ name: '', artist_name: 'Shakira' }, 'Shakira'],
    [{ name: '  Gira  ', artist_name: null }, 'Gira'],
  ])('%o → %s', (tour, expected) => {
    expect(tourDisplayTitle(tour)).toBe(expected)
  })
})
