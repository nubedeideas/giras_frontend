// "content" block: feature pages (F3-F4). Same keys as es.content.ts. The English
// pages are not indexed; this is only for the language switcher.
const messages = {
  featurePages: {
    // F4: day sheet and crew portal.
    daySheet: {
      meta: {
        title: "Daily day sheet for your tour, by WhatsApp and email {'|'} Giras",
        description:
          'The night before, the people you choose get tomorrow’s day sheet by WhatsApp and email: key times, transfers and contacts. In every plan.',
        ogImageAlt: 'A day sheet for every day of the tour — Giras',
      },
      name: 'Daily day sheet',
      title: 'A day sheet for every day of the tour',
      subtitle:
        'The night before, Giras sends tomorrow’s day sheet by WhatsApp and email, to you and to the team members you choose. It goes out on its own, built from the schedule, in every plan.',
      ctaSecondary: 'What is a day sheet',
      exampleLabel: 'Sample day sheet: the WhatsApp message and the day page',
      whatsapp: {
        sender: 'Giras',
        title: 'Day Sheet for {tour}',
        tour: 'Europe Tour 2026',
        greeting: 'Hi Ana, tomorrow’s plan is ready, {date}.',
        date: '04/12/2026',
        teaser: '5 activities tomorrow: flight {flight}, soundcheck {soundcheck}, show {show}',
        closing: 'Tap “View Day Sheet” to see times, transfers and contacts.',
        footer: 'Giras Pro',
        confirm: 'Confirm',
        daySheet: 'View Day Sheet',
      },
      sections: {
        contents: {
          heading: 'What the day sheet includes',
          items: {
            dayType: {
              title: 'The type of day',
              body: 'Show, travel, rehearsal or day off, at a glance.',
            },
            keyTimes: {
              title: 'The key times',
              body: 'Departure, flight and show at the very top.',
            },
            agenda: {
              title: 'The full schedule',
              body: 'Every activity of the tour day, the same for the whole team, each in its city’s local time.',
            },
            directions: {
              title: 'How to get there',
              body: 'Map link, transfer time and distance from the hotel to the venue.',
            },
            contacts: {
              title: 'The day’s contacts',
              body: 'With a button to call or message on WhatsApp.',
            },
            changes: {
              title: 'What has changed',
              body: 'Changes since the last send, highlighted.',
            },
          },
        },
        delivery: {
          heading: 'When and to whom it goes',
          items: {
            eve: {
              title: 'The night before, in the tour’s time zone',
              body: 'It arrives the night before, so everyone goes to bed knowing when their day starts.',
            },
            recipients: {
              title: 'To you and whoever you choose',
              body: 'You always get it, and you choose which team members get it. It goes by email to anyone with an address and by WhatsApp to anyone with a phone number; if you prefer, you turn off WhatsApp for the tour and it only goes by email. On days with no activities it only goes by email.',
            },
            summary: {
              title: 'With a summary written by the AI',
              body: 'The WhatsApp message brings a short summary of the day, a “Confirm” button and the “View Day Sheet” button, which opens the full page from each person’s personal link.',
            },
          },
        },
        noTemplates: {
          heading: 'No templates, no copy and paste',
          body: 'The day sheet is built from the tour schedule. If you change something before it goes out, it goes out updated; if it changes afterwards, the link always shows the current version.',
        },
      },
      faqHeading: 'Day sheet FAQ',
      faq: [
        {
          q: 'Is the day sheet included in every plan?',
          a: 'Yes. Starter, Premium and Custom include the daily day sheet. Each day sheet WhatsApp message counts towards the plan quota, like any other WhatsApp message; email does not. If the quota runs out, the day sheet still goes out by email.',
        },
        {
          q: 'Can I choose who gets the day sheet?',
          a: 'Yes. You always get it and you choose which team members get it. You also decide, for the whole tour, whether it goes by WhatsApp as well as email.',
        },
        {
          q: 'What happens on days without a show?',
          a: 'If there is travel, a rehearsal or other activities, the day sheet goes out as usual. On days with no activities at all it only goes by email, with no WhatsApp and no quota used.',
        },
        {
          q: 'What if something changes after it is sent?',
          a: 'The day sheet link always shows the current version and highlights what has changed. On top of that, Giras change notices reach the people affected.',
        },
      ],
    },
    portal: {
      meta: {
        title: "Crew portal: your tour schedule, no app needed {'|'} Giras",
        description:
          'Your team checks the tour schedule, each day’s day sheet, the documents and the contacts from a personal link. No app, no account.',
        ogImageAlt: 'The tour schedule on every team member’s phone, nothing to install — Giras',
      },
      name: 'Crew portal',
      title: 'The tour schedule on every team member’s phone, nothing to install',
      subtitle:
        'Every team member has a personal link to their portal: the tour schedule, each day’s day sheet, the documents and the key contacts. No app, no account and no password.',
      ctaSecondary: 'How the day sheet works',
      exampleLabel: 'Sample day sheet on a phone',
      sections: {
        sees: {
          heading: 'What your team sees',
          items: {
            agenda: {
              title: 'The schedule, day by day',
              body: 'The coming days of the tour, the same for the whole team, in each city’s local time and with the status of each activity: confirmed, delayed or cancelled.',
            },
            details: {
              title: 'The details people ask about',
              body: 'Flight terminal, gate and delay; hotel booking reference; transfer vehicle and driver.',
            },
            map: {
              title: 'The map in one tap',
              body: 'Every place opens in the phone’s maps app.',
            },
            documents: {
              title: 'Documents and contacts',
              body: 'The documents you decide to share and the key contacts you add to the tour.',
            },
          },
        },
        access: {
          heading: 'You control access',
          items: {
            signed: {
              title: 'One signed link per person',
              body: 'Each link is unique and personal.',
            },
            revoke: {
              title: 'Deactivate or replace it',
              body: 'If someone leaves the tour or forwards their link, you deactivate it or create a new one.',
            },
            expires: {
              title: 'It expires after the tour',
              body: 'A few days after the tour ends, the links stop working.',
            },
          },
        },
        appForOrganisers: {
          heading: 'The app is for the organisers',
          body: 'Only the tour’s tour managers use Giras. The rest of the team needs no account: they get the notifications and open their portal.',
        },
      },
      faqHeading: 'Crew portal FAQ',
      faq: [
        {
          q: 'Does the team have to download an app?',
          a: 'No. The portal opens in the phone’s browser from their personal link, which reaches them with the notifications and the day sheet.',
        },
        {
          q: 'What if someone forwards their link?',
          a: 'From the tour you deactivate that link or create a new one for that person.',
        },
        {
          q: 'How long does the link work?',
          a: 'For as long as the tour lasts and a few days more. When it ends, the portal shows the date the link expires.',
        },
        {
          q: 'Which documents does the team see?',
          a: 'Only the tour documents you mark as visible to the team.',
        },
      ],
    },
    common: {
      eyebrow: 'Feature',
      breadcrumbLabel: 'Breadcrumb',
      breadcrumbHome: 'Home',
      breadcrumbFeatures: 'Features',
      ctaPrimary: 'Try your first tour',
      seeHow: 'See how it works',
      faqMore: 'More questions in the help centre',
      explore: {
        heading: 'Keep exploring',
        tourManagers: 'Giras for tour managers',
      },
      cta: {
        heading: 'Try your first tour with no card',
        text: "Leave us your email and we'll help you set up your first tour.",
      },
    },
    cards: {
      daySheet: {
        title: 'Daily day sheet',
        body: 'The night before each day, tomorrow’s plan by WhatsApp and email.',
      },
      portal: {
        title: 'Crew portal',
        body: 'The tour schedule, documents and contacts in a personal link.',
      },
      import: {
        title: 'AI import',
        body: 'Upload the itinerary as a PDF, Excel file, photo or calendar and the AI builds the schedule and the team.',
      },
      whatsapp: {
        title: 'Personalised WhatsApp notifications',
        body: 'Each person gets the times, transfers and changes that concern them, with their name and a button to confirm.',
      },
    },
    hub: {
      meta: {
        title: 'Giras features: AI, WhatsApp and day sheet',
        description:
          'AI import, personalised WhatsApp notifications, a daily day sheet and a crew portal: this is how Giras handles the logistics of your music tour.',
        ogImageAlt: 'Everything Giras does for your tour logistics — Giras',
      },
      eyebrow: 'Features',
      title: 'Everything Giras does for your tour logistics',
      subtitle:
        'Giras turns your tour itinerary into WhatsApp notifications for every person on the team and a day sheet for every day. These are the pieces.',
      listLabel: 'Giras features',
      tourManagers: {
        heading: 'Are you a tour manager?',
        link: 'Giras for tour managers',
      },
    },
    import: {
      meta: {
        title: "Tour itinerary with AI from PDF, Excel or photo {'|'} Giras",
        description:
          'Upload the itinerary as a PDF, Excel file, photo, CSV or calendar and Giras’ AI builds the schedule and the team. You review before anything is created.',
        ogImageAlt: 'Import your tour itinerary with AI — Giras',
      },
      name: 'AI import',
      title: 'Import your tour itinerary with AI',
      subtitle:
        'Upload the itinerary as you received it, as a PDF, Excel file, photo or calendar. Giras’ AI reads it, suggests the activities and the team, and you review before anything is created.',
      ctaSecondary: 'Watch the demo (45 s)',
      sections: {
        formats: {
          heading: 'Upload what you already have',
          items: {
            pdf: {
              title: 'PDF, scanned ones too',
              body: 'The promoter’s itinerary, the agency’s road sheet or a scanned PDF.',
            },
            excel: {
              title: 'Excel and CSV',
              body: 'Spreadsheets with several tabs, columns in any order and dates in any common format.',
            },
            photos: {
              title: 'Photos',
              body: 'A photo of the printed day sheet or a screenshot.',
            },
            calendars: {
              title: 'Calendars and text',
              body: '.ics files or text pasted from an email or a message.',
            },
          },
        },
        how: {
          heading: 'How it works',
          items: {
            upload: {
              title: 'Upload one or more files',
              body: 'You can mix formats in the same import.',
            },
            propose: {
              title: 'The AI suggests',
              body: 'Activities with date, time, place and type (flight, transfer, hotel, soundcheck, show…) and, if the document includes it, the team with name, phone number and role.',
            },
            review: {
              title: 'You review and confirm',
              body: 'Fix things, discard what you don’t need and confirm. Nothing is created or sent until then.',
            },
          },
        },
        extras: {
          heading: 'What Giras adds when importing',
          items: {
            transfers: {
              title: 'Missing transfers and check-ins',
              body: 'Based on flights and shows, Giras suggests the transfers and hotel check-ins that weren’t in the document.',
            },
            overlaps: {
              title: 'Schedule overlaps',
              body: 'It warns you when two activities clash.',
            },
            flights: {
              title: 'Flight details',
              body: 'With the flight number it fills in times and terminal.',
            },
            distances: {
              title: 'Distances and travel times',
              body: 'It works out how long it takes between hotel, airport and venue.',
            },
            timezones: {
              title: 'Each city’s time zone',
              body: 'Every activity stays in its city’s local time.',
            },
          },
        },
        changes: {
          heading: 'When the itinerary changes',
          body: 'Link a calendar, a spreadsheet or an iCal subscription to the tour and Giras reads them again: clear changes of time or place are applied on their own and notify the people affected (or wait for your review, if you prefer); the rest comes to you for review and, once you confirm it, Giras reschedules the notifications.',
          link: 'How Giras notifies changes',
        },
      },
      faqHeading: 'AI import FAQ',
      faq: [
        {
          q: 'Which formats can I upload?',
          a: 'PDF (scanned ones too), Excel (.xlsx and .xls), CSV, JPG, PNG or WEBP images, .ics calendars and pasted text. You can also link a calendar, a spreadsheet or an iCal subscription.',
        },
        {
          q: 'Does the AI create activities without me seeing them?',
          a: 'No. What you import goes through a review screen and only what you confirm is created; notifications are scheduled afterwards. With a linked calendar or spreadsheet, clear changes of time or place to activities that already exist can be applied on their own if you use automatic notices.',
        },
        {
          q: 'Can I import the team too?',
          a: 'Yes. If the document has names, phone numbers or roles, Giras suggests the contacts and tells you if any already exists or is missing a phone number.',
        },
        {
          q: 'What if the itinerary changes later?',
          a: 'You can upload the document again or, better, link the calendar or the spreadsheet: Giras applies the clear changes, leaves the rest for you to review, and reschedules the notifications.',
        },
      ],
    },
    whatsapp: {
      meta: {
        title: "Personalised WhatsApp notifications for your team {'|'} Giras",
        description:
          'Personalised WhatsApp notifications for each team member: the times, transfers and changes that concern them, with their name and a button to confirm.',
        ogImageAlt: 'Personalised WhatsApp notifications for every person on the team — Giras',
      },
      name: 'WhatsApp notifications',
      title: 'Personalised WhatsApp notifications for every person on the team',
      subtitle:
        'Each activity schedules its reminders and Giras sends them by WhatsApp or email to whoever needs them, with their name and the details they need. You stop forwarding schedules.',
      ctaSecondary: 'See a sample notification',
      exampleLabel: 'Sample WhatsApp notification',
      sections: {
        audience: {
          heading: 'Each notification, to whoever it concerns',
          items: {
            byType: {
              title: 'Reminders by activity type',
              body: 'Flights, hotels, transfers, load-in, soundchecks, shows and press, each with its own timing. By default it notifies the whole tour team; with groups by type or by activity, each person only gets what concerns them.',
            },
            roleGroups: {
              title: 'Role groups',
              body: 'Band, crew, drivers and production: Giras suggests the groups from your team’s roles and you adjust them or create your own.',
            },
            perActivity: {
              title: 'Recipients per activity',
              body: 'Add or remove people on a specific activity without touching the rest.',
            },
            showDay: {
              title: 'Show day alert',
              body: 'On the morning of each show, a WhatsApp message to the whole team with the venue and the soundcheck and show times. With "See schedule" they get the full plan for the day.',
            },
          },
        },
        confirmations: {
          heading: 'You know who has read it',
          body: 'WhatsApp reminders come with a "Confirm" button. On the activity you see who has confirmed and, with one click, you remind only those who haven’t (up to twice).',
        },
        changes: {
          heading: 'Last-minute changes, without a message chain',
          items: {
            affected: {
              title: 'Only to the people affected',
              body: 'If you change a time or cancel an activity, Giras prepares the notice for the people it affects.',
            },
            youDecide: {
              title: 'You choose how they go out',
              body: 'Automatically a few minutes after the change, after you review them in the app, or with your OK from WhatsApp with one tap; if you don’t reply, they go out at the deadline.',
            },
            urgent: {
              title: 'Urgent notices',
              body: 'From any activity, write an urgent notice for its team, a group or the whole tour and it goes out right away by WhatsApp or email (or in the app, for tour managers).',
            },
          },
        },
        official: {
          heading: 'Official WhatsApp, no surprise charges',
          body: 'Giras uses the official WhatsApp Business API, with templates approved by Meta. Each plan includes a number of WhatsApp notifications; if they run out, Giras stops sending WhatsApp messages until you upgrade. Nothing that isn’t included is ever sent, so there are no surprise charges.',
        },
      },
      faqHeading: 'WhatsApp notifications FAQ',
      faq: [
        {
          q: 'Which number do the WhatsApp messages come from?',
          a: 'From Giras’ WhatsApp Business number. Your personal number isn’t used and there’s no need to create groups.',
        },
        {
          q: 'What if someone doesn’t have WhatsApp?',
          a: 'You can set email reminders on any activity types you like, on their own or alongside the WhatsApp ones with a different timing. If their contact has no phone number, change notices and the day sheet reach them by email, and with their personal link they can check the tour schedule and the day sheet.',
        },
        {
          q: 'Can I choose how far ahead each reminder goes out?',
          a: 'Yes. Each activity type has its own timing and channel, and you can change them for your tour.',
        },
        {
          q: 'What counts as a plan notification?',
          a: 'Each WhatsApp message Giras sends to a person (the schedule they request with "See schedule" doesn’t count). Emails and in-app notices don’t use up the quota.',
        },
      ],
    },
  },
}

export default messages
