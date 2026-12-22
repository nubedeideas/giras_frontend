// Textos del bloque «content»: páginas de funcionalidades (spec
// 2026-12-22-contenidos-web-spec.md §4.1 y §4.4, fases F3-F4). Se carga bajo demanda en esas rutas
// (`meta.messages: ['content']`). La estructura de cada página (qué secciones, en qué orden, qué
// puntos) está en src/features/catalog.ts; aquí solo los textos. Arrays (`faq`) con tm().
// F3: hub, importación y avisos. F4: day sheet y portal.
const messages = {
  featurePages: {
    // F4: day sheet y portal (§4.4.5 y §4.4.6), ajustados al motor real: el day sheet es el mismo
    // para todo el equipo (lo personal es el enlace), sale la víspera en la zona de la gira a una
    // hora que no elige el TM, va siempre a los TM y a quien se elija, y los días sin actividades solo
    // por email. El portal: agenda de la gira igual para todos, caducidad tras la gira y
    // revocación del enlace.
    daySheet: {
      meta: {
        title: "Day sheet diario para tu gira, por WhatsApp y email {'|'} Giras",
        description:
          'La víspera, las personas que elijas reciben por WhatsApp y email el day sheet de mañana: horas clave, traslados y contactos. En todos los planes.',
        ogImageAlt: 'Un day sheet para cada día de la gira — Giras',
      },
      name: 'Day sheet diario',
      title: 'Un day sheet para cada día de la gira',
      subtitle:
        'La víspera por la noche, Giras te envía el day sheet de mañana por WhatsApp y email, a ti y a las personas del equipo que elijas. Sale solo, a partir de la agenda, en todos los planes.',
      ctaSecondary: 'Qué es un day sheet',
      exampleLabel: 'Day sheet de ejemplo: el mensaje de WhatsApp y la página del día',
      // Copia del cuerpo de la plantilla `giras_v2_day_sheet` (backend, _whatsapp_templates_v2.py,
      // «4.16 Day Sheet») con datos de ejemplo: fecha en DD/MM/AAAA como la envía el motor y un
      // resumen de una línea como el que redacta la IA (horas «HH:mmH»).
      whatsapp: {
        sender: 'Giras',
        title: 'Day Sheet de {tour}',
        tour: 'Gira Europa 2026',
        greeting: 'Hola Ana, ya tienes el plan de mañana, {date}.',
        date: '04/12/2026',
        teaser: '5 actividades mañana: vuelo {flight}, prueba de sonido {soundcheck}, show {show}',
        closing: 'Pulsa «Ver Day Sheet» para ver horarios, traslados y contactos.',
        footer: 'Giras Pro',
        confirm: 'Confirmar',
        daySheet: 'Ver Day Sheet',
      },
      sections: {
        contents: {
          heading: 'Qué lleva el day sheet',
          items: {
            dayType: {
              title: 'El tipo de día',
              body: 'Show, viaje, ensayo o día libre, de un vistazo.',
            },
            keyTimes: {
              title: 'Las horas clave',
              body: 'Salida, vuelo y show arriba del todo.',
            },
            agenda: {
              title: 'La agenda completa',
              body: 'Todas las actividades del día de la gira, igual para todo el equipo, cada una en la hora local de su ciudad.',
            },
            directions: {
              title: 'Cómo llegar',
              body: 'Enlace al mapa, tiempo de traslado y distancia del hotel al recinto.',
            },
            contacts: {
              title: 'Los contactos del día',
              body: 'Con botón para llamar o escribir por WhatsApp.',
            },
            changes: {
              title: 'Lo que ha cambiado',
              body: 'Los cambios desde el último envío, marcados.',
            },
          },
        },
        delivery: {
          heading: 'Cuándo y a quién llega',
          items: {
            eve: {
              title: 'La víspera, en la hora de la gira',
              body: 'Llega la noche anterior, para que todo el mundo se acueste sabiendo a qué hora empieza su día.',
            },
            recipients: {
              title: 'A ti y a quien elijas',
              body: 'Tú lo recibes siempre y eliges qué personas del equipo lo reciben. Llega por email a quien tiene dirección y por WhatsApp a quien tiene teléfono; si lo prefieres, apagas el WhatsApp para la gira y sale solo por email. Los días sin actividades sale solo por email.',
            },
            summary: {
              title: 'Con un resumen escrito por la IA',
              body: 'El WhatsApp trae un resumen corto del día, un botón «Confirmar» y el botón «Ver Day Sheet», que abre la página completa desde el enlace personal de cada uno.',
            },
          },
        },
        noTemplates: {
          heading: 'Sin plantillas ni copiar y pegar',
          body: 'El day sheet sale de la agenda de la gira. Si cambias algo antes del envío, sale ya actualizado; si cambia después, el enlace muestra siempre la versión al día.',
        },
      },
      faqHeading: 'Preguntas frecuentes sobre el day sheet',
      faq: [
        {
          q: '¿El day sheet está en todos los planes?',
          a: 'Sí. Starter, Premium y Custom incluyen el day sheet diario. Cada WhatsApp del day sheet cuenta en el cupo del plan, como el resto de WhatsApp; el email no lo consume. Si el cupo se agota, el day sheet sigue saliendo por email.',
        },
        {
          q: '¿Puedo elegir quién recibe el day sheet?',
          a: 'Sí. Tú lo recibes siempre y eliges qué personas del equipo lo reciben. También decides, para toda la gira, si además del email sale por WhatsApp.',
        },
        {
          q: '¿Qué pasa los días sin show?',
          a: 'Si hay viaje, ensayo u otras actividades, el day sheet sale igual. Los días sin ninguna actividad sale solo por email, sin WhatsApp ni cupo.',
        },
        {
          q: '¿Y si algo cambia después de enviarlo?',
          a: 'El enlace del day sheet muestra siempre la versión actual y marca lo que ha cambiado. Además, los avisos de cambio de Giras llegan a las personas a las que afecta.',
        },
      ],
    },
    portal: {
      meta: {
        title: "Portal del equipo: la agenda de tu gira, sin app {'|'} Giras",
        description:
          'Tu equipo consulta la agenda de la gira, el day sheet de cada día, los documentos y los contactos desde un enlace personal. Sin app ni cuenta.',
        ogImageAlt: 'La agenda de la gira en el teléfono de cada persona, sin instalar nada — Giras',
      },
      name: 'Portal del equipo',
      title: 'La agenda de la gira en el teléfono de cada persona, sin instalar nada',
      subtitle:
        'Cada persona del equipo tiene un enlace personal a su portal: la agenda de la gira, el day sheet de cada día, los documentos y los contactos clave. Sin app, sin cuenta y sin contraseña.',
      ctaSecondary: 'Cómo funciona el day sheet',
      exampleLabel: 'Day sheet de ejemplo en el teléfono',
      sections: {
        sees: {
          heading: 'Qué ve tu equipo',
          items: {
            agenda: {
              title: 'La agenda, día a día',
              body: 'Los próximos días de la gira, igual para todo el equipo, en la hora local de cada ciudad y con el estado de cada actividad: confirmada, retrasada o cancelada.',
            },
            details: {
              title: 'Los detalles que se preguntan',
              body: 'Terminal, puerta y retraso del vuelo; localizador del hotel; vehículo y conductor del traslado.',
            },
            map: {
              title: 'El mapa a un toque',
              body: 'Cada lugar se abre en el mapa del teléfono.',
            },
            documents: {
              title: 'Documentos y contactos',
              body: 'Los documentos que decidas compartir y los contactos clave que anotes en la gira.',
            },
          },
        },
        access: {
          heading: 'Tú controlas el acceso',
          items: {
            signed: {
              title: 'Un enlace firmado por persona',
              body: 'Cada enlace es único y personal.',
            },
            revoke: {
              title: 'Lo desactivas o lo cambias',
              body: 'Si alguien deja la gira o reenvía su enlace, lo desactivas o generas uno nuevo.',
            },
            expires: {
              title: 'Caduca después de la gira',
              body: 'Unos días después de que acabe la gira, los enlaces dejan de funcionar.',
            },
          },
        },
        appForOrganisers: {
          heading: 'La app es para quien organiza',
          body: 'Solo los tour managers de la gira entran en Giras. El resto del equipo no necesita cuenta: recibe los avisos y abre su portal.',
        },
      },
      faqHeading: 'Preguntas frecuentes sobre el portal del equipo',
      faq: [
        {
          q: '¿El equipo tiene que descargar una app?',
          a: 'No. El portal se abre en el navegador del teléfono desde su enlace personal, que le llega con los avisos y con el day sheet.',
        },
        {
          q: '¿Qué pasa si alguien reenvía su enlace?',
          a: 'Desde la gira desactivas ese enlace o generas uno nuevo para esa persona.',
        },
        {
          q: '¿Hasta cuándo funciona el enlace?',
          a: 'Mientras dure la gira y unos días más. Al terminar, el portal avisa de la fecha en que caduca el enlace.',
        },
        {
          q: '¿Qué documentos ve el equipo?',
          a: 'Solo los documentos de la gira que marcas como visibles para el equipo.',
        },
      ],
    },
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
      daySheet: {
        title: 'Day sheet diario',
        body: 'La víspera de cada día, el plan de mañana por WhatsApp y email.',
      },
      portal: {
        title: 'Portal del equipo',
        body: 'La agenda, los documentos y los contactos de la gira en un enlace personal.',
      },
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
        title: 'Funcionalidades de Giras: IA, WhatsApp y day sheet',
        description:
          'Importación con IA, avisos personalizados por WhatsApp, day sheet diario y portal del equipo: así resuelve Giras la logística de tu gira musical.',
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
