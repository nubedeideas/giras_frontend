// Textos del bloque «marketing»: contenido extra de la portada y de /tour-managers (FAQ) que no
// cabe en el chunk de entrada. Se carga bajo demanda en esas dos rutas (`meta.messages`). Ver
// src/i18n/index.ts y la spec 2026-12-22-contenidos-web-spec.md §4.1.
export default {
  landingFaq: {
    heading: 'Preguntas frecuentes sobre Giras',
    more: 'Más preguntas en el centro de soporte',
    items: [
      {
        q: '¿Qué es Giras?',
        a: 'Giras es una app de gestión y logística de giras musicales. Sube el itinerario en el formato que tengas, la IA de Giras monta la agenda y Giras avisa por WhatsApp y email a cada persona del equipo, con un day sheet para cada día de la gira.',
      },
      {
        q: '¿Para quién es?',
        a: 'Para tour managers y production managers, y para artistas, promotores y agencias que llevan una o varias giras. Solo quien organiza la gira entra en la app; el resto del equipo recibe los avisos y consulta la agenda desde su enlace personal.',
      },
      {
        q: '¿Qué documentos puedo importar?',
        a: 'PDF (también escaneados), Excel, CSV, fotos, archivos de calendario .ics o texto pegado de un email. También puedes vincular un calendario, una hoja de cálculo o una suscripción iCal para que Giras te traiga los cambios. Antes de crear nada, revisas lo que ha leído la IA.',
      },
      {
        q: '¿Cómo reciben los avisos las personas del equipo?',
        a: 'Por WhatsApp, con la API oficial de WhatsApp Business, y por email. Por defecto avisa a todo el equipo de la gira; con grupos por tipo o por actividad, cada persona recibe solo lo suyo, con su nombre, los datos que necesita y un botón para confirmar. No tienen que instalar nada.',
      },
      {
        q: '¿Qué es el day sheet y cuándo llega?',
        a: 'Es el plan del día siguiente: horas clave, agenda, traslados y contactos. Giras lo envía la víspera por la noche, en la hora de la gira, por WhatsApp y email a las personas que elijas. Está incluido en todos los planes.',
      },
      {
        q: '¿Cuánto cuesta?',
        a: 'Pagas por gira, sin cuota mensual: Starter, Premium o Custom para agencias con varias giras. Cada plan incluye un número de shows y de notificaciones por WhatsApp. Tu primera gira empieza sin tarjeta.',
      },
      {
        q: '¿Qué pasa si se acaban los WhatsApp del plan?',
        a: 'Giras deja de enviar WhatsApp cuando se acaba el cupo y nunca envía nada que no esté incluido: no hay cargos sorpresa. Puedes ampliar el plan cuando quieras.',
      },
      {
        q: '¿Sirve para giras internacionales?',
        a: 'Sí. Cada actividad usa la zona horaria de su ciudad, también en vuelos entre países, y los avisos salen con la antelación que configures respecto a la hora local de cada actividad.',
      },
    ],
    // Enlace tras la respuesta de algunos items (rutas en LandingView.vue).
    links: {
      tourManagers: 'Giras para tour managers',
      schedule: 'Cómo montar la agenda',
      notifications: 'Cómo funcionan los avisos',
      daySheet: 'Más sobre el day sheet',
      pricing: 'Ver los planes',
    },
  },
  tmExtra: {
    // «Qué recibe tu equipo» (§4.3.1). El mensaje copia el cuerpo de la plantilla de WhatsApp
    // `giras_v2_traslado` con datos de ejemplo (whatsapp-reminder-card.vue).
    team: {
      eyebrow: 'Lo que llega a cada teléfono',
      heading: 'Qué recibe tu equipo',
      intro:
        'Tú subes el itinerario una vez. A partir de ahí, cada persona recibe por WhatsApp sus avisos con su nombre y, la víspera de cada día, el day sheet con todo lo que necesita.',
      whatsapp: {
        heading: 'Un aviso por WhatsApp',
        sender: 'Giras',
        message: {
          title: 'Traslado programado',
          greeting: 'Hola Ana, tienes un traslado de la gira {tour}.',
          tour: 'Gira Europa 2026',
          activity: 'Traslado hotel - recinto',
          pickup: 'Recogida: {when} · Hotel Ritz',
          pickupWhen: '04/12 a las 15:40',
          destination: 'Destino: Palau Sant Jordi · llegada estimada {time}',
          distance: 'Trayecto: 6,8 km · 25 min en coche',
          vehicle: 'Vehículo: Autobús · matrícula 1234 ABC',
          driver: 'Conductor: Luis · +34 600 00 00 00',
          route: 'Ruta: (enlace al mapa)',
          closing: 'Estate en el punto de recogida unos minutos antes.',
        },
        footer: 'Giras Pro',
        confirm: 'Confirmar',
        daySheet: 'Ver Day Sheet',
        caption:
          'Cada aviso lleva el nombre de quien lo recibe y un botón para confirmar. Tú ves quién lo ha leído.',
      },
      daySheet: {
        heading: 'El day sheet de mañana',
        caption:
          'Horas clave, agenda, traslados y contactos del día, la víspera por la noche. Sin instalar nada.',
        whatIs: 'Qué es un day sheet',
        howItWorks: 'Cómo funciona el day sheet',
      },
      portal:
        '¿Y el resto de la gira? Cada persona tiene su portal con la agenda, los documentos y los contactos.',
    },
    // «Precios por gira» (§4.3.2). Precios y límites: utils/landingPlans.ts.
    pricing: {
      heading: 'Precios por gira, sin cuota mensual',
      perTour: '/gira',
      customPrice: 'a medida, anual',
      plans: {
        starter: 'Hasta {shows} shows y {count} notificaciones por WhatsApp.',
        premium:
          'Hasta {shows} shows y {count} notificaciones por WhatsApp. Grupos por rol e informes de gira.',
        custom: 'Para agencias con varias giras a la vez.',
      },
      included:
        'Todos los planes incluyen la importación con IA, los avisos por WhatsApp y email y el day sheet diario. Tu primera gira empieza sin tarjeta.',
      more: 'Ver los planes completos',
    },
    faq: {
      heading: 'Preguntas frecuentes de tour managers',
      more: 'Más preguntas en el centro de soporte',
      items: [
        {
          q: '¿Tengo que pasar el itinerario a mano?',
          a: 'No. Sube el PDF, el Excel, una foto o el calendario tal como te llegan. La IA de Giras propone las actividades y el equipo (nombres, teléfonos y roles), y tú corriges y confirmas. Hasta que confirmas, no se crea ni se envía nada.',
        },
        {
          q: '¿Puedo decidir quién recibe cada aviso?',
          a: 'Sí. Giras te propone grupos (banda, técnicos, conductores y producción) a partir de los roles de tu equipo; tú los ajustas o creas los tuyos, y en cada actividad puedes añadir o quitar personas. Cada tipo de actividad tiene su antelación y su canal.',
        },
        {
          q: '¿Puedo revisar un aviso de cambio antes de que salga?',
          a: 'Sí. Eliges cómo salen los avisos de cambio: automáticos a los pocos minutos, después de revisarlos tú en la app o con tu OK desde WhatsApp (si no respondes, salen a la hora límite).',
        },
        {
          q: '¿Cómo sé quién ha leído el aviso?',
          a: 'Cada WhatsApp lleva un botón «Confirmar». En la actividad ves quién ha confirmado y puedes enviar un recordatorio solo a quien falta.',
        },
        {
          q: '¿Mi equipo necesita una cuenta?',
          a: 'No. Cada persona tiene un enlace personal a su agenda y al day sheet. Si alguien deja la gira, desactivas su enlace; y cuando la gira termina, los enlaces caducan solos.',
        },
        {
          q: '¿Puedo mandar un aviso urgente a todo el equipo?',
          a: 'Sí. Desde cualquier actividad escribes el aviso, eliges su equipo, un grupo o toda la gira y Giras lo envía al momento por WhatsApp o email (o en la app, para los tour managers).',
        },
      ],
    },
  },
}
