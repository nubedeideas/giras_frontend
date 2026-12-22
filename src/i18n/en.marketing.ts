// "marketing" block: extra content for the home page and /tour-managers (FAQ), loaded on demand.
// Same keys as es.marketing.ts (enforced by i18n/scopes.spec.ts).
export default {
  landingFaq: {
    heading: 'Frequently asked questions about Giras',
    more: 'More questions in the support centre',
    items: [
      {
        q: 'What is Giras?',
        a: "Giras is a tour management and logistics app for music tours. Upload the itinerary in whatever format you have, Giras' AI builds the schedule, and Giras notifies every person on the team by WhatsApp and email, with a day sheet for every day of the tour.",
      },
      {
        q: 'Who is it for?',
        a: 'Tour managers and production managers, plus artists, promoters and agencies running one or more tours. Only the people organising the tour use the app; the rest of the team gets the notifications and checks the schedule from their personal link.',
      },
      {
        q: 'Which documents can I import?',
        a: 'PDF (scanned ones too), Excel, CSV, photos, .ics calendar files or text pasted from an email. You can also link a calendar, a spreadsheet or an iCal subscription so Giras brings you the changes. You review what the AI has read before anything is created.',
      },
      {
        q: 'How does the team get notified?',
        a: 'By WhatsApp, through the official WhatsApp Business API, and by email. By default it notifies the whole tour team; with groups by type or by activity, each person only gets what concerns them, with their name, the details they need and a button to confirm. Nobody has to install anything.',
      },
      {
        q: 'What is the day sheet and when does it arrive?',
        a: "It's the plan for the next day: key times, schedule, transfers and contacts. Giras sends it the night before, in the tour's time zone, by WhatsApp and email to the people you choose. It's included in every plan.",
      },
      {
        q: 'How much does it cost?',
        a: 'You pay per tour, with no monthly fee: Starter, Premium, or Custom for agencies running several tours. Each plan includes a number of shows and WhatsApp notifications. Your first tour starts with no card required.',
      },
      {
        q: 'What happens if the plan runs out of WhatsApp messages?',
        a: "Giras stops sending WhatsApp messages when the quota runs out and never sends anything that isn't included: there are no surprise charges. You can upgrade the plan whenever you want.",
      },
      {
        q: 'Does it work for international tours?',
        a: "Yes. Each activity uses its city's time zone, including flights between countries, and notifications go out with the lead time you set relative to each activity's local time.",
      },
    ],
    links: {
      tourManagers: 'Giras for tour managers',
      schedule: 'How to build the schedule',
      notifications: 'How notifications work',
      daySheet: 'More about the day sheet',
      pricing: 'See the plans',
    },
  },
  tmExtra: {
    team: {
      eyebrow: 'What lands on every phone',
      heading: 'What your team gets',
      intro:
        'You upload the itinerary once. From then on, each person gets their notifications by WhatsApp with their name and, the night before each day, the day sheet with everything they need.',
      whatsapp: {
        heading: 'A WhatsApp notification',
        sender: 'Giras',
        message: {
          title: 'Transfer scheduled',
          greeting: 'Hi Ana, you have a transfer on the {tour} tour.',
          tour: 'Gira Europa 2026',
          activity: 'Hotel - venue transfer',
          pickup: 'Pickup: {when} · Hotel Ritz',
          pickupWhen: '04/12 at 15:40',
          destination: 'Destination: Palau Sant Jordi · estimated arrival {time}',
          distance: 'Journey: 6.8 km · 25 min by car',
          vehicle: 'Vehicle: Bus · plate 1234 ABC',
          driver: 'Driver: Luis · +34 600 00 00 00',
          route: 'Route: (map link)',
          closing: 'Be at the pickup point a few minutes early.',
        },
        footer: 'Giras Pro',
        confirm: 'Confirm',
        daySheet: 'View Day Sheet',
        caption:
          'Every notification carries the name of whoever receives it and a button to confirm. You see who has read it.',
      },
      daySheet: {
        heading: "Tomorrow's day sheet",
        caption:
          "The day's key times, schedule, transfers and contacts, the night before. Nothing to install.",
        whatIs: 'What is a day sheet',
        howItWorks: 'How the day sheet works',
      },
      portal:
        'And the rest of the tour? Each person has their own portal with the schedule, the documents and the contacts.',
    },
    pricing: {
      heading: 'Per-tour pricing, no monthly fee',
      perTour: '/tour',
      customPrice: 'custom, yearly',
      plans: {
        starter: 'Up to {shows} shows and {count} WhatsApp notifications.',
        premium:
          'Up to {shows} shows and {count} WhatsApp notifications. Role groups and tour reports.',
        custom: 'For agencies running several tours at once.',
      },
      included:
        'Every plan includes AI import, WhatsApp and email notifications and the daily day sheet. Your first tour starts with no card required.',
      more: 'See the full plans',
    },
    faq: {
      heading: 'Frequently asked questions from tour managers',
      more: 'More questions in the support centre',
      items: [
        {
          q: 'Do I have to retype the itinerary?',
          a: "No. Upload the PDF, the Excel file, a photo or the calendar as you received them. Giras' AI suggests the activities and the team (names, phone numbers and roles), and you fix and confirm. Nothing is created or sent until you confirm.",
        },
        {
          q: 'Can I choose who gets each notification?',
          a: 'Yes. Giras suggests groups (band, crew, drivers and production) from your team’s roles; you adjust them or create your own, and you can add or remove people on each activity. Each activity type has its own timing and channel.',
        },
        {
          q: 'Can I review a change notice before it goes out?',
          a: 'Yes. You choose how change notices go out: automatically a few minutes later, after you review them in the app, or with your OK from WhatsApp (if you don’t reply, they go out at the deadline).',
        },
        {
          q: 'How do I know who has read it?',
          a: 'Every WhatsApp message has a "Confirm" button. On the activity you see who has confirmed and you can send a reminder only to those who haven\'t.',
        },
        {
          q: 'Does my team need an account?',
          a: 'No. Each person has a personal link to their schedule and the day sheet. If someone leaves the tour you deactivate their link, and when the tour ends the links expire on their own.',
        },
        {
          q: 'Can I send an urgent notice to the whole team?',
          a: 'Yes. From any activity, write the notice, choose its team, a group or the whole tour, and Giras sends it right away by WhatsApp or email (or in the app, for tour managers).',
        },
      ],
    },
  },
}
