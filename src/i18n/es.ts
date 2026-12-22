// SOLO para tests: todos los textos en un objeto, como antes de partirlos por bloques. El código de
// producción nunca lo importa (lo comprueba test/entryGraph.spec.ts): la app carga cada bloque
// bajo demanda con ensureMessages/ensureRouteMessages de ./index.
import publicMessages from './es.public'
import pagesMessages from './es.pages'
import appMessages from './es.app'
import marketingMessages from './es.marketing'
import contentMessages from './es.content'

export default {
  ...publicMessages,
  ...pagesMessages,
  ...appMessages,
  ...marketingMessages,
  ...contentMessages,
}
