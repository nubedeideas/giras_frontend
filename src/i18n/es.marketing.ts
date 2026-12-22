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
        a: 'Por WhatsApp, con la API oficial de WhatsApp Business, y por email. Cada persona recibe solo lo que le toca según su grupo o la actividad, con su nombre, los datos que necesita y un botón para confirmar. No tienen que instalar nada.',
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
          a: 'Sí. Giras te sugiere grupos por rol (backline, producción, músicos…) a partir de tu equipo, y en cada actividad puedes añadir o quitar personas. Cada tipo de actividad tiene su antelación y su canal.',
        },
        {
          q: '¿Puedo revisar un aviso de cambio antes de que salga?',
          a: 'Sí. Cuando cambias una hora, Giras prepara el aviso solo para las personas afectadas y tú decides si sale. Si lo prefieres, te llega un WhatsApp para aprobar los cambios con un botón.',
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
          a: 'Sí. Escribes el aviso, eliges a toda la gira o a un grupo y Giras lo envía al momento por el canal que elijas: WhatsApp, email o en la app.',
        },
      ],
    },
  },
}
