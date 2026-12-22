// Textos del bloque «pages»: soporte, términos, privacidad y blog (y los enlaces legales del
// login). Se cargan bajo demanda en las rutas con `meta.messages: ['pages']`. Ver src/i18n/index.ts.
export default {
  termsPage: {
    lastUpdated: 'Septiembre 2026',
    lastUpdatedLabel: 'Última actualización:',
    metaDescription: 'Términos y condiciones de uso de Giras, la plataforma de gestión logística para giras musicales.',
    eyebrow: 'Legal',
    titleLine1: 'Términos',
    titleHighlight: '& Condiciones',
    sections: [
      {
        title: '1. Aceptación de los Términos',
        body: 'Al crear una cuenta o utilizar Giras, aceptas estos Términos y Condiciones en su totalidad. Si no estás de acuerdo con alguna parte, no debes utilizar el servicio.',
      },
      {
        title: '2. Descripción del Servicio',
        body: 'Giras es una plataforma de gestión logística para giras musicales. Permite sincronizar calendarios (Google Calendar), automatizar notificaciones al crew vía WhatsApp Business, e importar contactos, entre otras funcionalidades.',
      },
      {
        title: '3. Cuentas de Usuario',
        body: 'Eres responsable de mantener la confidencialidad de tus credenciales de acceso y de toda actividad realizada bajo tu cuenta. Debes notificarnos de inmediato ante cualquier uso no autorizado.',
      },
      {
        title: '4. Integraciones de Terceros',
        body: 'Giras se conecta con servicios externos como Google Calendar, Google Contacts, WhatsApp Business API y Spotify para brindar sus funcionalidades. El uso de estas integraciones también está sujeto a los términos y políticas de privacidad de esos proveedores.',
      },
      {
        title: '5. Uso de Datos y Privacidad',
        body: 'Recopilamos y procesamos los datos estrictamente necesarios para operar el servicio: eventos de calendario, contactos del crew y mensajes de notificación. No vendemos ni compartimos tu información con terceros salvo lo necesario para el funcionamiento de las integraciones que tú mismo autorizas.',
      },
      {
        title: '6. Propiedad Intelectual',
        body: 'El software, diseño, marca y contenido de Giras son propiedad de sus creadores. No está permitida su reproducción o distribución sin autorización expresa.',
      },
      {
        title: '7. Limitación de Responsabilidad',
        body: 'Giras se ofrece "tal cual". No garantizamos disponibilidad ininterrumpida del servicio ni nos hacemos responsables por fallas de terceros (Google, WhatsApp, Spotify) que puedan afectar la sincronización o el envío de notificaciones.',
      },
      {
        title: '8. Cambios a estos Términos',
        body: 'Podemos actualizar estos Términos y Condiciones periódicamente. Notificaremos cambios relevantes a través de la aplicación o por correo electrónico.',
      },
      {
        title: '9. Contacto',
        body: 'Ante cualquier consulta sobre estos términos, escríbenos a giras@nubedeideas.com o visita nuestra sección de Soporte.',
      },
    ],
  },

  privacy: {
    lastUpdated: '30 de noviembre de 2026',
    lastUpdatedLabel: 'Última actualización:',
    metaTitle: 'Política de privacidad — Giras',
    metaDescription:
      'Cómo trata Giras tus datos personales: cuenta, giras, contactos del crew, notificaciones por WhatsApp y email, integración con Google Calendar, Google Contacts y Google Sheets y tus derechos RGPD.',
    eyebrow: 'Legal',
    titleLine1: 'Política de',
    titleHighlight: 'Privacidad',
    intro:
      'En esta política te explicamos qué datos personales tratamos cuando usas Giras, para qué los usamos, con quién los compartimos y cómo puedes ejercer tus derechos.',
    linkLabel: 'Política de privacidad',
    loginAnd: 'y la',
    termsCta: 'Consulta cómo tratamos tus datos en nuestra',
    sections: [
      {
        id: 'responsable',
        title: '1. Responsable del tratamiento',
        paragraphs: [
          'El responsable del tratamiento de los datos de tu cuenta es Nube De Ideas Consulting (NIF B86209434), con domicilio en Calle Impresores, 20, 28660 Madrid (España), titular del servicio Giras (giras.pro).',
          'Puedes escribirnos para cualquier cuestión relacionada con la privacidad a giras@nubedeideas.com.',
          'Respecto de los datos de tu crew y de los demás contactos que introduces o importas en Giras, tú (o la empresa para la que gestionas la gira) eres el responsable del tratamiento y Giras actúa como encargado, tratándolos solo para prestarte el servicio y siguiendo tus instrucciones.',
        ],
      },
      {
        id: 'datos',
        title: '2. Qué datos tratamos',
        paragraphs: ['Según cómo uses Giras, tratamos las siguientes categorías de datos:'],
        items: [
          'Datos de cuenta: nombre, email y foto de perfil, obtenidos al iniciar sesión con Google o mediante enlace mágico (magic link) enviado a tu email, además de los datos que completas en tu perfil y en el onboarding.',
          'Giras y actividades: nombre de la gira y del artista, fechas, horarios, lugares, vuelos, hoteles, transportes, notas y documentos que añades o importas.',
          'Contactos del crew: nombre, rol, teléfono, email, organización y cargo de las personas que añades a tus giras, ya sea a mano, desde un archivo o importándolas desde Google Contacts. De las que importas desde Google Contacts guardamos también el enlace a su foto de Google, que solo se muestra dentro de la aplicación de Giras, a ti y a los miembros de la gira con cuenta en Giras.',
          'Notificaciones: contenido de los mensajes que Giras envía por WhatsApp y email, destinatarios, fecha de envío, estados de entrega y lectura, confirmaciones y respuestas.',
          'Facturación: plan contratado, importes y estado de los pagos. Los datos de tu tarjeta los introduces directamente en la pasarela de pago y Giras no los almacena.',
          'Solicitudes de acceso: si nos dejas tu email en la web, guardamos ese email junto con datos de la campaña de origen (parámetros UTM y similares).',
          'Datos técnicos y de uso: dirección IP, tipo de navegador y dispositivo, registros de acceso y de errores y, solo si lo aceptas, datos de analítica de navegación.',
        ],
      },
      {
        id: 'finalidades',
        title: '3. Para qué usamos tus datos',
        paragraphs: [
          'Usamos tus datos para prestarte el servicio: crear y gestionar tus giras, sincronizar actividades, enviar automáticamente las notificaciones logísticas a tu crew por WhatsApp y email, mostrarte informes de entrega y confirmaciones y generar los resúmenes diarios de la gira.',
          'También los usamos para gestionar tu suscripción y los pagos, darte soporte, mantener la seguridad de la plataforma, prevenir abusos y, si lo aceptas, medir el uso de la web para mejorarla.',
          'No vendemos tus datos ni los de tu crew, y no los usamos para publicidad.',
        ],
      },
      {
        id: 'datos-de-google',
        title: '4. Datos de Google',
        paragraphs: [
          'Si inicias sesión con Google, recibimos solo tu nombre, tu email y tu foto de perfil (permisos openid, email y profile) para crear y verificar tu cuenta. Iniciar sesión no da acceso a tus calendarios, a tus contactos ni a tus archivos.',
          'Los demás permisos se piden solo cuando eliges conectar Google Calendar, Google Contacts o Google Sheets desde Giras (en Ajustes → Calendarios y hojas, al añadir contactos o equipo, en el asistente inicial o al vincular una hoja), y en cada caso únicamente los de esa función:',
        ],
        items: [
          'Google Calendar, lectura (calendar.readonly): leemos la lista de tus calendarios para que elijas cuál vincular a una gira y, después, solo los eventos de ese calendario (título, descripción, ubicación, fechas, horas y repetición), aproximadamente cada hora. Los eventos nuevos, cambiados o cancelados te los proponemos en la pantalla de revisión de la importación: no se crea ni se cambia ninguna actividad hasta que lo confirmas. Nunca escribimos en tu Google Calendar.',
          'Google Contacts, lectura (contacts.readonly): cuando abres la importación de contactos, te mostramos tu lista de contactos de Google (nombre, emails, teléfonos, organización y foto) para que elijas a quién añadir. Esa lista se lee en el momento y no se guarda: en Giras solo se guardan los contactos que importas (nombre, emails, teléfonos, organización, cargo y el enlace a su foto). La foto solo se muestra dentro de la aplicación de Giras, a ti y a los miembros de la gira con cuenta en Giras; nunca en el portal del crew ni en el day sheet. Nunca modificamos tus contactos de Google.',
          'Google Drive, archivos elegidos (drive.file): solo tenemos acceso a las hojas de cálculo que eliges en el selector de Google para vincularlas a una gira. Leemos su contenido (las pestañas que marcas) cada 6 horas para proponerte actividades y personas nuevas o cambiadas, que también revisas antes de confirmar. Aunque el permiso lo permitiría, nunca modificamos, creamos ni borramos archivos, y no vemos el resto de tu Drive.',
        ],
        paragraphsAfter: [
          'Usamos estos datos exclusivamente para ofrecerte esas funciones dentro de Giras. No vendemos los datos de Google, no los usamos para publicidad ni para crear perfiles, y solo los transferimos en los casos que explica este apartado y a los proveedores necesarios para prestar el servicio descritos en esta política. Ninguna persona de Giras los lee salvo que nos des tu permiso expreso (por ejemplo, para resolver una incidencia de soporte), cuando sea necesario por seguridad o cuando lo exija la ley.',
          'Los contactos que importas pasan a formar parte de tu gira y reciben por WhatsApp y email los avisos de las actividades en las que participan. Además, si en Mi Gira → Crew → Contactos del day sheet marcas a un contacto, el crew de esa gira verá en el day sheet y en su portal del crew su nombre, su rol y un botón para escribirle por WhatsApp o llamarle (lo que incluye su teléfono), solo en los días en que participa. Esa visibilidad la eliges tú, contacto a contacto, y puedes quitarla cuando quieras.',
          'Para proponerte actividades procesamos con Google Gemini el título y la descripción de los eventos de los calendarios que vinculas y el contenido de las hojas que vinculas; antes de enviarlos sustituimos por marcadores los teléfonos, los emails y los números de documento. Gemini también redacta el resumen diario de la gira a partir de la hora, el tipo, el título y el lugar de las actividades del día siguiente y, si pulsas «Sugerir con IA» en una actividad, propone a quién avisar a partir de su título, tipo, lugar y descripción, sin teléfonos ni emails. Tus contactos de Google no se envían a Gemini. Los datos de Google no se usan para entrenar modelos de inteligencia artificial generalizados.',
          'Los datos se transmiten cifrados (HTTPS/TLS) y se almacenan en servidores situados en Lituania (Unión Europea) gestionados por Hostinger, con acceso restringido. Las copias de seguridad se guardan cifradas. Los tokens de acceso a Google se guardan cifrados en reposo.',
          'Puedes desconectar tu cuenta de Google en cualquier momento desde Ajustes → Calendarios y hojas → Desconectar Google: revocamos el acceso en Google, borramos las credenciales y eliminamos los contactos de Google que no hayas importado, salvo los que ya figuren en el historial de avisos de una gira, de los que solo conservamos lo necesario para ese historial. Los contactos que importaste y las actividades que confirmaste se quedan en Giras porque forman parte de tus giras; puedes borrarlos tú o pedirnos que los eliminemos en giras@nubedeideas.com. También puedes revocar el acceso desde tu cuenta de Google.',
        ],
        statement:
          'El uso que Giras hace de la información recibida de las APIs de Google, y su transferencia a cualquier otra aplicación, se ajusta a la Política de datos de usuario de los servicios de API de Google, incluidos los requisitos de uso limitado.',
        links: [
          {
            label: 'Política de datos de usuario de los servicios de API de Google',
            href: 'https://developers.google.com/terms/api-services-user-data-policy',
          },
          {
            label: 'Revocar el acceso de Giras en tu cuenta de Google',
            href: 'https://myaccount.google.com/permissions',
          },
        ],
      },
      {
        id: 'proveedores',
        title: '5. Con quién compartimos tus datos',
        paragraphs: [
          'Para prestar el servicio trabajamos con los siguientes proveedores, que tratan los datos solo por cuenta de Giras y con las garantías contractuales correspondientes:',
        ],
        items: [
          'Hostinger: alojamiento de los servidores y de la base de datos.',
          'Twilio: envío de las notificaciones por WhatsApp Business y recepción de sus estados de entrega y respuestas.',
          'Mailgun: envío de emails (notificaciones, enlaces de acceso y resúmenes), en su región de la UE.',
          'Google: inicio de sesión, Google Calendar, Google Contacts y Google Sheets (con acceso solo a las hojas que eliges); Google Maps para geolocalizar lugares y estimar trayectos; Google Gemini para leer los archivos, fotos y textos que importas (equipo, itinerarios, calendarios .ics y hojas de Google) —antes de enviarlos sustituimos por marcadores los teléfonos, emails y números de documento de las hojas de cálculo, los textos y los PDF con texto; las fotos y los PDF escaneados se envían completos, sin los datos de ubicación de las fotos ni los metadatos del PDF—, para clasificar los eventos de los calendarios que vinculas (solo título y descripción, también enmascarados), para los resúmenes diarios y para las sugerencias de a quién avisar; Google Drive para guardar las copias de seguridad cifradas; y Google Tag Manager y Google Analytics, solo si aceptas las cookies de analítica.',
          'Cirium: consulta del estado y los horarios de los vuelos de tus actividades a partir del número de vuelo.',
          'Cobry y Viva Wallet: procesamiento de los pagos de las suscripciones.',
          'Spotify y Chartmetric: búsqueda de datos públicos del artista al crear una gira.',
          'Apple Wallet y Google Wallet: emisión de pases de gira para el equipo (nombre, rol y fechas de la gira), solo si activas esa función.',
        ],
        paragraphsAfter: [
          'Transferencias internacionales. Hostinger (Lituania) y Mailgun (región UE) tratan los datos dentro del Espacio Económico Europeo. Twilio, Google, Cirium, Apple, Spotify y Chartmetric pueden tratar datos en Estados Unidos: Twilio, Google y Apple están adheridos al Marco de Privacidad de Datos UE-EE. UU. (Data Privacy Framework) y, además, aplican las Cláusulas Contractuales Tipo de la Comisión Europea; con Cirium, Spotify y Chartmetric la transferencia se ampara en las Cláusulas Contractuales Tipo. Cobry y Viva Wallet operan en la Unión Europea.',
          'Solo comunicaremos datos a autoridades cuando una ley nos obligue a ello.',
        ],
      },
      {
        id: 'base-legal',
        title: '6. Base legal',
        items: [
          'Ejecución del contrato: tratamos los datos de tu cuenta, tus giras, tu crew, las notificaciones y la facturación porque son necesarios para prestarte el servicio que contratas.',
          'Consentimiento: conectar Google Calendar, Google Contacts o Google Sheets y las cookies de analítica dependen de tu consentimiento, que puedes retirar en cualquier momento sin que afecte a la licitud del tratamiento anterior.',
          'Interés legítimo: tratamos datos técnicos para mantener la seguridad de la plataforma, prevenir fraudes y abusos y resolver errores, y el email de las solicitudes de acceso para responderte.',
          'Obligación legal: conservamos los datos de facturación durante los plazos que exige la normativa fiscal y mercantil.',
        ],
      },
      {
        id: 'conservacion',
        title: '7. Cuánto tiempo conservamos los datos',
        paragraphs: [
          'Conservamos tus datos mientras tu cuenta esté activa. Si nos pides eliminar tu cuenta o algún dato concreto, lo borramos de nuestros sistemas, salvo la información que debamos guardar por obligación legal (por ejemplo, las facturas), que se conserva bloqueada durante el plazo legal.',
          'Las copias de seguridad están cifradas y se renuevan periódicamente, de modo que los datos eliminados desaparecen también de ellas al caducar las copias.',
        ],
      },
      {
        id: 'seguridad',
        title: '8. Seguridad',
        paragraphs: [
          'Aplicamos medidas técnicas y organizativas razonables para proteger tus datos: conexiones cifradas (HTTPS/TLS), acceso restringido a los servidores y a la base de datos, credenciales y claves de API fuera del código y copias de seguridad cifradas.',
        ],
      },
      {
        id: 'derechos',
        title: '9. Tus derechos',
        paragraphs: [
          'Puedes ejercer en cualquier momento tus derechos de acceso, rectificación, supresión, portabilidad, oposición y limitación del tratamiento, así como retirar los consentimientos que nos hayas dado.',
          'Para ello, escríbenos a giras@nubedeideas.com desde el email de tu cuenta indicando el derecho que quieres ejercer. Te responderemos en el plazo máximo de un mes.',
          'Si eres miembro del crew de una gira gestionada en Giras, puedes dirigirte al responsable de esa gira o escribirnos y trasladaremos tu solicitud.',
          'Si consideras que no hemos atendido correctamente tu solicitud, puedes presentar una reclamación ante la Agencia Española de Protección de Datos (www.aepd.es).',
        ],
      },
      {
        id: 'cookies',
        title: '10. Cookies y almacenamiento local',
        paragraphs: [
          'Giras usa almacenamiento local del navegador estrictamente necesario para funcionar: mantener tu sesión iniciada y recordar tu idioma, tu tema visual y tu elección sobre las cookies. Este almacenamiento no requiere consentimiento.',
          'La web carga Google Tag Manager y, solo si aceptas el aviso de cookies, Google Analytics instala cookies de analítica para medir de forma agregada cómo se usa la web. Mientras no aceptes, esas cookies permanecen desactivadas. Si rechazas o no respondes, no se instalan.',
        ],
      },
      {
        id: 'menores',
        title: '11. Menores',
        paragraphs: [
          'Giras es una herramienta profesional y no está dirigida a menores de edad. No tratamos conscientemente datos de menores de 14 años. Si crees que se ha registrado un menor, escríbenos y eliminaremos sus datos.',
        ],
      },
      {
        id: 'cambios',
        title: '12. Cambios en esta política',
        paragraphs: [
          'Podemos actualizar esta política para reflejar cambios en el servicio o en la normativa. Publicaremos siempre la versión vigente en esta página con su fecha de actualización y, si los cambios son relevantes, te avisaremos por email o dentro de la aplicación.',
        ],
      },
    ],
  },

  support: {
    eyebrow: '// README.md',
    title: 'Centro de',
    titleHighlight: 'Soporte',
    intro: 'Todo lo que necesitas para sacarle partido a Giras, directo del manual del equipo.',
    tocHeading: 'Índice',
    toc: {
      'primeros-pasos': 'Primeros pasos',
      agenda: 'Montar la agenda',
      notificaciones: 'Notificaciones',
      'day-sheet': 'Day sheet y crew',
      integraciones: 'Integraciones',
      planes: 'Planes y cupo',
      faq: 'Preguntas frecuentes',
      contacto: 'Contacto',
    },
    gettingStarted: {
      heading: '01 / Primeros Pasos',
      body: 'Al entrar por primera vez, el asistente te guía en cuatro pasos: crea tu gira (con el artista y las fechas), monta el crew (a mano o importando tus contactos), conecta tu calendario si quieres y revisa cómo se avisará a cada uno. Puedes reabrir el asistente cuando quieras desde el selector de giras del encabezado.',
    },
    schedule: {
      heading: '02 / Montar la Agenda',
      body: 'Giras monta la agenda a partir de lo que ya tienes. Cada importación pasa por una pantalla de revisión: ves las actividades propuestas, corriges lo que haga falta, descartas lo que sobra y confirmas. Hasta que confirmas no se crea nada ni se envía nada.',
      items: [
        {
          name: 'Excel, PDF y fotos',
          desc: 'sube el itinerario tal cual te lo mandan, incluso una foto del day sheet en papel.',
        },
        {
          name: 'Calendario',
          desc: 'vincula un calendario a la gira: los eventos nuevos, cambiados o borrados te llegan a revisar.',
        },
        {
          name: 'Hojas de cálculo e iCal',
          desc: 'vincula una hoja o una suscripción iCal y Giras la relee periódicamente.',
        },
        {
          name: 'Propuestas automáticas',
          desc: 'a partir de vuelos y shows, Giras sugiere los traslados y check-ins que faltan.',
        },
        {
          name: 'Conflictos y datos de vuelo',
          desc: 'detecta solapes de horario, completa los datos del vuelo y calcula distancias y tiempos entre hotel, aeropuerto y venue.',
        },
      ],
    },
    notifications: {
      heading: '03 / Notificaciones',
      body: 'Cada tipo de actividad tiene sus recordatorios: cuánto antes, por qué canal y a quién. Los mensajes de WhatsApp salen por la API oficial de WhatsApp Business; el email y el inbox de la app llegan siempre.',
      items: [
        {
          name: 'Recordatorios por tipo',
          desc: 'vuelos, hoteles, traslados, pruebas de sonido y shows, cada uno con su antelación.',
        },
        {
          name: 'Grupos por rol',
          desc: 'backline, producción, músicos… Giras sugiere los grupos a partir de tu crew y tú los ajustas.',
        },
        {
          name: 'Confirmación de lectura',
          desc: 'cada mensaje lleva un botón para confirmar; ves quién lo ha leído y puedes recordárselo a quien no.',
        },
        {
          name: 'Avisos bajo demanda',
          desc: 'escribe un aviso urgente a toda la gira o a un grupo y Giras lo envía al momento.',
        },
        {
          name: 'Alerta del día de show',
          desc: 'la mañana del show, la agenda del día a todo el equipo.',
        },
      ],
    },
    daySheet: {
      heading: '04 / Day Sheet y Crew',
      body: 'Cada noche, la víspera y en la hora de la gira, Giras envía el day sheet del día siguiente por email y WhatsApp a quien elijas: horas clave, agenda completa, traslados con tiempos y los contactos del día con botón de llamada y WhatsApp. El crew lo abre desde un enlace único y personal, firmado criptográficamente para cada miembro del equipo, y desde ese mismo portal ve toda la gira y los documentos que compartas.',
    },
    integrations: {
      heading: '05 / Integraciones',
      items: [
        {
          name: 'Calendario',
          desc: 'vincula un calendario a cada gira; solo lectura, nunca escribimos en tu calendario.',
        },
        {
          name: 'Contactos',
          desc: 'elige qué contactos importar al crew; solo se guardan los que importas.',
        },
        {
          name: 'Hojas de cálculo',
          desc: 'vincula una hoja de itinerario y Giras la relee cada pocas horas.',
        },
        { name: 'WhatsApp Business API', desc: 'canal oficial, sin bloqueos de cuenta.' },
        { name: 'Email', desc: 'recordatorios, avisos y day sheet también por correo.' },
        {
          name: 'Datos de vuelo',
          desc: 'estado y horarios en tiempo real a partir del número de vuelo.',
        },
        {
          name: 'Chartmetric',
          desc: 'datos públicos del artista y de su audiencia por países y ciudades para la ficha de la gira.',
        },
      ],
    },
    plans: {
      heading: '06 / Planes y Cupo',
      body: 'Cada gira tiene su plan, con un número de shows y de mensajes de WhatsApp incluidos. Ves el consumo en Inicio y en Configuración › Suscripción. Si se agota el cupo de WhatsApp, los recordatorios siguen saliendo por email y por el inbox de la app hasta que amplíes el plan: nunca se envía nada que no esté incluido.',
    },
    faq: {
      heading: '07 / Preguntas Frecuentes',
      items: [
        {
          q: '¿Cómo monto una gira rápido?',
          a: 'Crea la gira con sus fechas y sube el itinerario que tengas: Excel, PDF, foto, iCal o una hoja de cálculo, o vincula tu calendario. Revisa las actividades propuestas y confirma. En unos minutos tienes la agenda y los recordatorios programados.',
        },
        {
          q: '¿Qué pasa si cambia un horario?',
          a: 'Edita la actividad en Giras o cambia el evento en tu calendario o tu hoja vinculada: el cambio te llega a revisar y, al confirmarlo, Giras reprograma los recordatorios y, si quieres, avisa al equipo del cambio.',
        },
        {
          q: '¿Por qué no llegan las notificaciones por WhatsApp?',
          a: 'Comprueba que el contacto tiene el número con prefijo internacional, que está en el grupo o la actividad que se notifica y que la gira tiene cupo de WhatsApp. En Informes ves el estado de cada envío y el motivo si ha fallado.',
        },
        {
          q: '¿El crew necesita instalarse algo?',
          a: 'No. Recibe los mensajes por WhatsApp o email y abre su agenda y el day sheet desde un enlace personal, sin cuenta ni contraseña.',
        },
        {
          q: '¿Puedo importar mis contactos?',
          a: 'Sí. Desde Contactos › Añadir o en el asistente, conecta tus contactos, busca y elige quién entra en el crew y con qué rol. Solo se guardan los que importas.',
        },
        {
          q: '¿Qué datos de mi calendario y mis contactos usa Giras?',
          a: 'Solo lee el calendario que vinculas y los contactos que eliges importar. Nunca escribe en tu calendario ni modifica tus contactos, y puedes desconectarlo cuando quieras desde Ajustes. Lo explica la política de privacidad.',
        },
        {
          q: '¿Cómo funciona la confirmación de lectura?',
          a: 'Cada WhatsApp lleva un botón de confirmar. En la actividad ves quién ha confirmado y, con un clic, mandas un recordatorio solo a quienes no lo han hecho.',
        },
      ],
    },
    contact: {
      heading: '08 / Contacto',
      body: '¿No has encontrado lo que buscabas? Escríbenos y te respondemos en menos de 24 horas.',
      emailLabel: 'email:',
      hoursLabel: 'horario:',
      hoursValue: 'Lun-Vie 09:00-18:00 (CET)',
    },
  },
  blog: {
    meta: {
      title: 'Blog de Giras: logística de giras para tour managers',
      description:
        'Guías prácticas para tour managers: day sheets, avisos al equipo, hojas de ruta y logística de gira sin caos.',
    },
    eyebrow: 'Blog',
    title: 'Logística de gira,',
    titleHighlight: 'sin caos',
    intro: 'Un artículo a la semana sobre cómo organizar la gira y mantener informado a tu equipo.',
    listLabel: 'Artículos',
    empty: 'Muy pronto publicaremos el primer artículo.',
    emptyCta: 'Mientras tanto, descubre Giras para tour managers',
    readingTime: '{n} min de lectura',
    updatedOn: 'Actualizado el {date}',
    by: 'Por {author}',
    breadcrumbLabel: 'Ruta de navegación',
    breadcrumbHome: 'Inicio',
    backToBlog: 'Volver al blog',
    draftBadge: 'Borrador',
    rssLabel: 'Suscríbete por RSS',
    languageNote: 'Nuestros artículos están escritos en español.',
    cta: {
      title: 'Deja de ser el call center de tu gira',
      body: 'Sube tu hoja de ruta y Giras avisa por WhatsApp a cada persona del equipo. Prueba tu primera gira sin tarjeta.',
      button: 'Prueba Giras',
    },
    author: {
      metaTitle: '{name} — Blog de Giras',
      eyebrow: 'Autor',
      postsTitle: 'Artículos de {name}',
      empty: '{name} todavía no ha publicado ningún artículo.',
      emptyCta: 'Ver todos los artículos del blog',
    },
  },
}
