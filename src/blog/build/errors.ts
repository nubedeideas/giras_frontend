// Error de contenido del blog: lista todos los problemas encontrados (archivo y campo en cada
// línea) para que el build falle con un único mensaje completo.
export class BlogContentError extends Error {
  readonly errors: string[]

  constructor(errors: string[]) {
    super(`Errores en el contenido del blog:\n- ${errors.join('\n- ')}`)
    this.name = 'BlogContentError'
    this.errors = errors
  }
}
