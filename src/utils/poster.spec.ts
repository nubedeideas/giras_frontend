import { describe, expect, it } from 'vitest'
import { POSTER_MAX_BYTES, posterProblem } from './poster'

function file(name: string, type: string, size = 10) {
  const f = new File(['x'], name, { type })
  Object.defineProperty(f, 'size', { value: size })
  return f
}

describe('posterProblem', () => {
  it('JPEG y PNG de hasta 5 MB valen', () => {
    expect(posterProblem(file('a.jpg', 'image/jpeg', POSTER_MAX_BYTES))).toBeNull()
    expect(posterProblem(file('a.png', 'image/png'))).toBeNull()
  })

  it('más de 5 MB o de otro tipo, no', () => {
    expect(posterProblem(file('a.png', 'image/png', POSTER_MAX_BYTES + 1))).toBe('tooLarge')
    expect(posterProblem(file('a.webp', 'image/webp'))).toBe('invalidType')
    expect(posterProblem(file('a.gif', 'image/gif'))).toBe('invalidType')
  })

  it('sin tipo MIME decide la extensión', () => {
    expect(posterProblem(file('cartel.JPEG', ''))).toBeNull()
    expect(posterProblem(file('cartel.pdf', ''))).toBe('invalidType')
  })
})
