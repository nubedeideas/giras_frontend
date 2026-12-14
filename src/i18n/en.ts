// SOLO para tests: todos los textos en un objeto, como antes de partirlos por bloques. El código de
// producción nunca lo importa (lo comprueba test/entryGraph.spec.ts): la app carga cada bloque
// bajo demanda con ensureMessages/ensureRouteMessages de ./index.
import publicMessages from './en.public'
import pagesMessages from './en.pages'
import appMessages from './en.app'

export default { ...publicMessages, ...pagesMessages, ...appMessages }
