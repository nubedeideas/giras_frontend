// Textos del bloque «content»: páginas de funcionalidades y glosario (spec
// 2026-12-22-contenidos-web-spec.md §4.1 y §4.4, fases F3-F5). Se carga bajo demanda en esas rutas
// (`meta.messages: ['content']`). La estructura de cada página (qué secciones, en qué orden, qué
// puntos) está en src/features/catalog.ts; aquí solo los textos. Arrays (`faq`) con tm().
// F3: hub, importación y avisos. Day sheet y portal llegan en F4; el glosario en F5.
const messages = {
  featurePages: {
    common: {
      eyebrow: 'Funcionalidad',
      breadcrumbLabel: 'Ruta de navegación',
      breadcrumbHome: 'Inicio',
      breadcrumbFeatures: 'Funcionalidades',
      ctaPrimary: 'Prueba tu primera gira',
      seeHow: 'Ver cómo funciona',
      faqMore: 'Más preguntas en el centro de soporte',
      explore: {
        heading: 'Sigue explorando',
        tourManagers: 'Giras para tour managers',
      },
      cta: {
        heading: 'Prueba tu primera gira sin tarjeta',
        text: 'Déjanos tu email y te ayudamos a montar tu primera gira.',
      },
    },
    // Tarjetas de cada funcionalidad: hub y «Sigue explorando» (§4.4.2).
    cards: {
      import: {
        title: 'Importación con IA',
        body: 'Sube el itinerario en PDF, Excel, foto o calendario y la IA monta la agenda y el equipo.',
      },
      whatsapp: {
        title: 'Avisos personalizados por WhatsApp',
        body: 'Cada persona recibe los horarios, traslados y cambios que le tocan, con su nombre y un botón para confirmar.',
      },
    },
    hub: {
      meta: {
        title: 'Funcionalidades de Giras: importación con IA y WhatsApp',
        description:
          'Importación del itinerario con IA y avisos personalizados por WhatsApp a cada persona del equipo: así resuelve Giras la logística de tu gira musical.',
        ogImageAlt: 'Todo lo que hace Giras por la logística de tu gira — Giras',
      },
      eyebrow: 'Funcionalidades',
      title: 'Todo lo que hace Giras por la logística de tu gira',
      subtitle:
        'Giras convierte el itinerario de tu gira en avisos por WhatsApp para cada persona del equipo y en un day sheet para cada día. Estas son las piezas.',
      listLabel: 'Funcionalidades de Giras',
      tourManagers: {
        heading: '¿Eres tour manager?',
        link: 'Giras para tour managers',
      },
    },
    import: {
      meta: {
        title: "Itinerario de gira con IA desde PDF, Excel o foto {'|'} Giras",
        description:
          'Sube el itinerario en PDF, Excel, foto, CSV o calendario y la IA de Giras monta la agenda y el equipo. Tú revisas antes de crear nada. Prueba sin tarjeta.',
        ogImageAlt: 'Importa el itinerario de tu gira con IA — Giras',
      },
      name: 'Importación con IA',
      title: 'Importa el itinerario de tu gira con IA',
      subtitle:
        'Sube el itinerario tal como te llega, en PDF, Excel, foto o calendario. La IA de Giras lo lee, propone las actividades y el equipo, y tú revisas antes de crear nada.',
      ctaSecondary: 'Ver la demo (45 s)',
      sections: {
        formats: {
          heading: 'Sube lo que ya tienes',
          items: {
            pdf: {
              title: 'PDF, también escaneados',
              body: 'El itinerario del promotor, la hoja de ruta de la agencia o un PDF escaneado.',
            },
            excel: {
              title: 'Excel y CSV',
              body: 'Hojas con varias pestañas, columnas en cualquier orden y fechas en cualquier formato habitual.',
            },
            photos: {
              title: 'Fotos',
              body: 'Una foto de la hoja del día en papel o una captura de pantalla.',
            },
            calendars: {
              title: 'Calendarios y texto',
              body: 'Archivos .ics o el texto pegado de un email o un mensaje.',
            },
          },
        },
        how: {
          heading: 'Cómo funciona',
          items: {
            upload: {
              title: 'Sube uno o varios archivos',
              body: 'Puedes mezclar formatos en la misma importación.',
            },
            propose: {
              title: 'La IA propone',
              body: 'Actividades con fecha, hora, lugar y tipo (vuelo, traslado, hotel, prueba de sonido, show…) y, si el documento lo trae, el equipo con nombre, teléfono y rol.',
            },
            review: {
              title: 'Revisas y confirmas',
              body: 'Corriges, descartas lo que sobra y confirmas. Hasta entonces no se crea ni se envía nada.',
            },
          },
        },
        extras: {
          heading: 'Lo que Giras añade al importar',
          items: {
            transfers: {
              title: 'Traslados y check-ins que faltan',
              body: 'A partir de los vuelos y los shows, Giras te sugiere los traslados y las entradas al hotel que no estaban en el documento.',
            },
            overlaps: {
              title: 'Solapes de horario',
              body: 'Te avisa si dos actividades se pisan.',
            },
            flights: {
              title: 'Datos del vuelo',
              body: 'Con el número de vuelo completa horarios y terminal.',
            },
            distances: {
              title: 'Distancias y tiempos',
              body: 'Calcula cuánto se tarda entre hotel, aeropuerto y recinto.',
            },
            timezones: {
              title: 'Zona horaria de cada ciudad',
              body: 'Cada actividad queda en la hora local de su ciudad.',
            },
          },
        },
        changes: {
          heading: 'Cuando el itinerario cambia',
          body: 'Vincula un calendario, una hoja de cálculo o una suscripción iCal a la gira y Giras los vuelve a leer: los cambios claros de hora o lugar se aplican solos y avisan a los afectados (o esperan tu revisión, si lo prefieres); el resto te llega para revisar y, al confirmarlo, Giras reprograma los avisos.',
          link: 'Así avisa Giras de los cambios',
        },
      },
      faqHeading: 'Preguntas frecuentes sobre la importación con IA',
      faq: [
        {
          q: '¿Qué formatos puedo subir?',
          a: 'PDF (también escaneados), Excel (.xlsx y .xls), CSV, imágenes JPG, PNG o WEBP, calendarios .ics y texto pegado. También puedes vincular un calendario, una hoja de cálculo o una suscripción iCal.',
        },
        {
          q: '¿La IA crea actividades sin que yo las vea?',
          a: 'No. Lo que importas pasa por una pantalla de revisión y solo se crea lo que confirmas; los avisos se programan después. En un calendario u hoja vinculados, los cambios claros de hora o lugar de actividades ya creadas pueden aplicarse solos si usas los avisos automáticos.',
        },
        {
          q: '¿Puedo importar también el equipo?',
          a: 'Sí. Si el documento trae nombres, teléfonos o roles, Giras propone los contactos y te avisa si alguno ya existe o le falta el teléfono.',
        },
        {
          q: '¿Qué pasa si después cambia el itinerario?',
          a: 'Puedes volver a subir el documento o, mejor, vincular el calendario o la hoja: Giras aplica los cambios claros y te deja el resto para revisar, y reprograma los avisos.',
        },
      ],
    },
    whatsapp: {
      meta: {
        title: "Avisos por WhatsApp personalizados para tu equipo {'|'} Giras",
        description:
          'Avisos personalizados por WhatsApp a cada persona del equipo: los horarios, traslados y cambios que le tocan, con su nombre y un botón para confirmar.',
        ogImageAlt: 'Avisos personalizados por WhatsApp para cada persona del equipo — Giras',
      },
      name: 'Avisos por WhatsApp',
      title: 'Avisos personalizados por WhatsApp para cada persona del equipo',
      subtitle:
        'Cada actividad programa sus recordatorios y Giras los envía por WhatsApp o email a quien le toca, con su nombre y los datos que necesita. Tú dejas de reenviar horarios.',
      ctaSecondary: 'Ver un aviso de ejemplo',
      exampleLabel: 'Aviso de WhatsApp de ejemplo',
      sections: {
        audience: {
          heading: 'Cada aviso, a quien le toca',
          items: {
            byType: {
              title: 'Recordatorios por tipo de actividad',
              body: 'Vuelos, hoteles, traslados, montaje, pruebas de sonido, shows y prensa, cada uno con su antelación. Por defecto avisa a todo el equipo de la gira; con grupos por tipo o por actividad, cada persona recibe solo lo suyo.',
            },
            roleGroups: {
              title: 'Grupos por rol',
              body: 'Banda, técnicos, conductores y producción: Giras te propone los grupos a partir de los roles de tu equipo y tú los ajustas o creas los tuyos.',
            },
            perActivity: {
              title: 'Destinatarios por actividad',
              body: 'Añade o quita personas en una actividad concreta sin tocar el resto.',
            },
            showDay: {
              title: 'Alerta del día de show',
              body: 'La mañana de cada show, un WhatsApp a todo el equipo con el recinto y las horas de la prueba de sonido y del show. Con «Ver agenda» recibe el plan completo del día.',
            },
          },
        },
        confirmations: {
          heading: 'Sabes quién lo ha leído',
          body: 'Los recordatorios por WhatsApp llevan un botón «Confirmar». En la actividad ves quién ha confirmado y, con un clic, recuerdas el aviso solo a quien falta (hasta dos veces).',
        },
        changes: {
          heading: 'Cambios de última hora, sin cadena de mensajes',
          items: {
            affected: {
              title: 'Solo a los afectados',
              body: 'Si cambias una hora o cancelas una actividad, Giras prepara el aviso para las personas a las que afecta.',
            },
            youDecide: {
              title: 'Tú eliges cómo salen',
              body: 'Automáticos a los pocos minutos del cambio, después de revisarlos tú en la app o con tu OK desde WhatsApp con un botón; si no respondes, salen a la hora límite.',
            },
            urgent: {
              title: 'Avisos urgentes',
              body: 'Desde cualquier actividad, escribe un aviso urgente para su equipo, un grupo o toda la gira y sale al momento por WhatsApp o email (o en la app, para los tour managers).',
            },
          },
        },
        official: {
          heading: 'WhatsApp oficial, sin cargos sorpresa',
          body: 'Giras usa la API oficial de WhatsApp Business, con plantillas aprobadas por Meta. Cada plan incluye un número de notificaciones por WhatsApp; si se acaban, Giras deja de enviar WhatsApp hasta que amplíes el plan. Nunca se envía nada que no esté incluido, así que no hay cargos sorpresa.',
        },
      },
      faqHeading: 'Preguntas frecuentes sobre los avisos por WhatsApp',
      faq: [
        {
          q: '¿Desde qué número llegan los WhatsApp?',
          a: 'Desde el número de WhatsApp Business de Giras. No se usa tu número personal ni hace falta crear grupos.',
        },
        {
          q: '¿Qué pasa si alguien no tiene WhatsApp?',
          a: 'Puedes poner recordatorios por email en los tipos de actividad que quieras, solos o junto a los de WhatsApp con otra antelación. Si en su ficha no hay teléfono, los avisos de cambios y el day sheet le llegan por email, y con su enlace personal consulta la agenda de la gira y el day sheet.',
        },
        {
          q: '¿Puedo elegir con cuánta antelación sale cada recordatorio?',
          a: 'Sí. Cada tipo de actividad tiene su antelación y su canal, y puedes cambiarlos para tu gira.',
        },
        {
          q: '¿Qué cuenta como notificación del plan?',
          a: 'Cada WhatsApp que Giras envía a una persona (la agenda que pide con «Ver agenda» no cuenta). Los emails y los avisos dentro de la app no consumen el cupo.',
        },
      ],
    },
  },
}

export default messages
