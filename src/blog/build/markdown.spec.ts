import { describe, expect, it } from 'vitest'
import { headingId, renderMarkdown } from './markdown'

const faq = (body: string) => renderMarkdown(body).faq

const html = (body: string) => renderMarkdown(body).html

describe('renderMarkdown', () => {
  it('el HTML crudo sale escapado, nunca como etiqueta', () => {
    const out = html('<script>alert(1)</script>\n\nTexto <img src=x onerror="alert(1)">')
    expect(out).toContain('&lt;script&gt;')
    expect(out).not.toContain('<script')
    expect(out).not.toMatch(/<img[^>]*onerror/)
  })

  it('enlaces javascript: y data: no generan href', () => {
    const out = html(
      '[x](javascript:alert(1)) [y](data:text/html,<b>hi</b>) [z](JAVASCRIPT:alert(1))'
    )
    expect(out).not.toMatch(/href="(javascript|data):/i)
    expect(out).not.toContain('<a')
  })

  it('https://giras.pro//otro.com no se reduce a //otro.com: queda externo con target y rel', () => {
    const { html } = renderMarkdown('[c](https://giras.pro//evil.com)')
    expect(html).not.toContain('href="//evil.com"')
    expect(html).toContain('href="https://giras.pro//evil.com" target="_blank" rel="noopener noreferrer"')
  })

  it('externo en pestaña nueva; internos (también https://giras.pro) como ruta, sin target', () => {
    const out = html(
      '[a](https://example.com) [b](/soporte) [c](https://giras.pro/soporte) [d](#seccion) [e](https://giras.pro)'
    )
    expect(out).toContain(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">a</a>'
    )
    expect(out).toContain('<a href="/soporte">b</a>')
    expect(out).toContain('<a href="/soporte">c</a>')
    expect(out).toContain('<a href="#seccion">d</a>')
    expect(out).toContain('<a href="/">e</a>')
    expect(out).not.toContain('giras.pro')
  })

  it('imágenes lazy y async; sin alt → error', () => {
    const ok = renderMarkdown('![Furgoneta](/blog/a.jpg)')
    expect(ok.errors).toEqual([])
    expect(ok.html).toContain(
      '<img src="/blog/a.jpg" alt="Furgoneta" loading="lazy" decoding="async">'
    )
    expect(renderMarkdown('![](/blog/a.jpg)').errors).toEqual([
      'imagen sin texto alternativo: /blog/a.jpg',
    ])
  })

  it('un h1 en el cuerpo es error (también el de subrayado)', () => {
    expect(renderMarkdown('# Título').errors[0]).toMatch(/^h1 en el cuerpo/)
    expect(renderMarkdown('Título\n===').errors[0]).toMatch(/^h1 en el cuerpo/)
    expect(renderMarkdown('## Sección').errors).toEqual([])
  })

  it('ids de h2 y h3 sin tildes; repetidos con sufijo', () => {
    const out = html('## Cómo enviarlo\n\n### Cómo enviarlo\n\n## ¿Qué lleva un día?')
    expect(out).toContain('<h2 id="como-enviarlo">Cómo enviarlo</h2>')
    expect(out).toContain('<h3 id="como-enviarlo-2">Cómo enviarlo</h3>')
    expect(out).toContain('<h2 id="que-lleva-un-dia">')
    expect(headingId('Año & España')).toBe('ano-espana')
  })

  it('comillas tipográficas «»', () => {
    expect(html('El "day sheet" de hoy')).toContain('El «day sheet» de hoy')
  })

  it('tablas GFM', () => {
    expect(html('| a | b |\n|---|---|\n| 1 | 2 |')).toContain('<table>')
  })

  it('minutos de lectura', () => {
    expect(renderMarkdown(Array(10).fill('palabra').join(' ')).readingMinutes).toBe(1)
    expect(renderMarkdown(Array(401).fill('palabra').join(' ')).readingMinutes).toBe(3)
    expect(renderMarkdown('').readingMinutes).toBe(1)
  })

  it('wordCount: palabras del texto visible, sin sintaxis ni URLs', () => {
    expect(renderMarkdown('').wordCount).toBe(0)
    expect(
      renderMarkdown('## Dos palabras\n\nUn [enlace largo](https://example.com/a/b) y **negrita**.')
        .wordCount
    ).toBe(7)
    expect(renderMarkdown('| hora | qué |\n|---|---|\n| 10:00 | prueba |').wordCount).toBe(4)
  })
})

describe('extractFaq (renderMarkdown().faq)', () => {
  it('un h4 dentro de una respuesta no la corta', () => {
    const body = '## Preguntas frecuentes\n\n### ¿A?\n\nResp A.\n\n#### Sub\n\nResto de A.\n\n### ¿B?\n\nResp B.'
    expect(faq(body)).toEqual([
      { q: '¿A?', a: 'Resp A. Sub Resto de A.' },
      { q: '¿B?', a: 'Resp B.' },
    ])
  })

  it('caso normal: cada ### de «Preguntas frecuentes» con su respuesta en texto plano', () => {
    const body = [
      '## Otra sección',
      '',
      '### ¿Esta no?',
      '',
      'No cuenta: está fuera de la sección.',
      '',
      '## Preguntas frecuentes',
      '',
      '### ¿Quién prepara el day sheet?',
      '',
      'El tour manager,',
      'con los datos del promotor.',
      '',
      'Y el management.',
      '',
      '### ¿Cuándo se envía?',
      '',
      'La noche anterior.',
      '',
      '## Después',
      '',
      '### ¿Tampoco esta?',
      '',
      'Fuera.',
    ].join('\n')
    expect(faq(body)).toEqual([
      {
        q: '¿Quién prepara el day sheet?',
        a: 'El tour manager, con los datos del promotor. Y el management.',
      },
      { q: '¿Cuándo se envía?', a: 'La noche anterior.' },
    ])
  })

  it('sin sección o con menos de 2 preguntas → []', () => {
    expect(faq('## Qué es\n\n### ¿Algo?\n\nSí.\n\n### ¿Otra?\n\nNo.')).toEqual([])
    expect(faq('## Preguntas frecuentes\n\n### ¿Solo una?\n\nSí.')).toEqual([])
    expect(faq('## Preguntas frecuentes\n\nTexto sin preguntas.')).toEqual([])
  })

  it('enlaces, negritas, cursivas y código se quedan en su texto', () => {
    const body = [
      '## Preguntas frecuentes',
      '',
      '### ¿Hay una **plantilla**?',
      '',
      'Sí: mira el [ejemplo](/blog/que-es-un-day-sheet#ejemplo) y **la tabla**, o _pregunta_ en `soporte`.',
      '',
      '### ¿Funciona con "WhatsApp"?',
      '',
      'Sí, con [Giras](https://giras.pro).',
    ].join('\n')
    expect(faq(body)).toEqual([
      {
        q: '¿Hay una plantilla?',
        a: 'Sí: mira el ejemplo y la tabla, o pregunta en soporte.',
      },
      { q: '¿Funciona con «WhatsApp»?', a: 'Sí, con Giras.' },
    ])
  })

  it('una lista se convierte en texto: elementos con «; » y punto final', () => {
    const body = [
      '## Preguntas frecuentes',
      '',
      '### ¿Qué lleva?',
      '',
      'Tres cosas:',
      '',
      '- Horarios.',
      '- Traslados con **hora de salida**',
      '- Contactos;',
      '',
      'Y nada más.',
      '',
      '### ¿Y en orden?',
      '',
      '1. Primero',
      '2. Después',
    ].join('\n')
    expect(faq(body)).toEqual([
      { q: '¿Qué lleva?', a: 'Tres cosas: Horarios; Traslados con hora de salida; Contactos. Y nada más.' },
      { q: '¿Y en orden?', a: 'Primero; Después.' },
    ])
  })
})
