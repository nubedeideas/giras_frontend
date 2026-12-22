// "content" block: feature pages and glossary (F3-F5). Same keys as es.content.ts. The English
// pages are not indexed; this is only for the language switcher.
const messages = {
  featurePages: {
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
      import: {
        title: 'AI import',
        body: 'Upload the itinerary as a PDF, Excel file, photo or calendar and the AI builds the schedule and the team.',
      },
      whatsapp: {
        title: 'Personalised WhatsApp notifications',
        body: 'Each person gets their own times, transfers and changes, with their name and a button to confirm.',
      },
    },
    hub: {
      meta: {
        title: 'Giras features: AI, WhatsApp and day sheet',
        description:
          'AI import, personalised WhatsApp notifications, a daily day sheet and a team portal: this is how Giras handles the logistics of your music tour.',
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
          body: 'Link a calendar, a spreadsheet or an iCal subscription to the tour. Giras reads them again, brings you the changes to review and, once you confirm them, reschedules the notifications.',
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
          a: 'No. Everything the AI reads goes through a review screen. Only what you confirm is created, and notifications are scheduled afterwards.',
        },
        {
          q: 'Can I import the team too?',
          a: 'Yes. If the document has names, phone numbers or roles, Giras suggests the contacts and tells you if any already exists or is missing a phone number.',
        },
        {
          q: 'What if the itinerary changes later?',
          a: 'You can upload the document again or, better, link the calendar or the spreadsheet: the changes come to you for review and Giras reschedules the notifications once you confirm them.',
        },
      ],
    },
    whatsapp: {
      meta: {
        title: "Personalised WhatsApp notifications for your team {'|'} Giras",
        description:
          'Personalised WhatsApp notifications for every person on the team: only their times, transfers and changes, with a button to confirm. No forwarding.',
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
          heading: 'Each person only gets what concerns them',
          items: {
            byType: {
              title: 'Reminders by activity type',
              body: 'Flights, hotels, transfers, load-in, soundchecks, shows and press, each with its own timing.',
            },
            roleGroups: {
              title: 'Role groups',
              body: 'Backline, production, musicians, catering… Giras suggests the groups from your team and you adjust them.',
            },
            perActivity: {
              title: 'Recipients per activity',
              body: 'Add or remove people on a specific activity without touching the rest.',
            },
            showDay: {
              title: 'Show day alert',
              body: 'On the morning of the show, the day’s schedule goes to the whole team.',
            },
          },
        },
        confirmations: {
          heading: 'You know who has read it',
          body: 'Every WhatsApp notification has a "Confirm" button. On the activity you see who has confirmed and, with one click, you remind only those who haven’t.',
        },
        changes: {
          heading: 'Last-minute changes, without a message chain',
          items: {
            affected: {
              title: 'Only to the people affected',
              body: 'If you change a time or cancel an activity, Giras prepares the notice for the people it affects.',
            },
            youDecide: {
              title: 'You decide',
              body: 'Review the notice before it goes out or approve it with one tap from your WhatsApp.',
            },
            urgent: {
              title: 'Urgent notices',
              body: 'Write a notice to the whole tour or a group and it goes out right away through the channel you choose: WhatsApp, email or in the app.',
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
          a: 'Reminders can also go out by email: you choose the channel for each activity type. And from their personal link they can check the schedule and the day sheet.',
        },
        {
          q: 'Can I choose how far ahead each reminder goes out?',
          a: 'Yes. Each activity type has its own timing and channel, and you can change them for your tour.',
        },
        {
          q: 'What counts as a plan notification?',
          a: 'Each WhatsApp message sent to a person. Emails and in-app notices don’t use up the quota.',
        },
      ],
    },
  },
}

export default messages
