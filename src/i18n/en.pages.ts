// Textos del bloque «pages»: soporte, términos, privacidad y blog (y los enlaces legales del
// login). Se cargan bajo demanda en las rutas con `meta.messages: ['pages']`. Ver src/i18n/index.ts.
export default {
  termsPage: {
    lastUpdated: 'September 2026',
    lastUpdatedLabel: 'Last updated:',
    metaDescription: "Terms and conditions of use for Giras, the logistics management platform for music tours.",
    eyebrow: 'Legal',
    titleLine1: 'Terms',
    titleHighlight: '& Conditions',
    sections: [
      {
        title: '1. Acceptance of Terms',
        body: 'By creating an account or using Giras, you accept these Terms and Conditions in full. If you do not agree with any part, you must not use the service.',
      },
      {
        title: '2. Service Description',
        body: 'Giras is a logistics management platform for music tours. It lets you sync calendars (Google Calendar), automate crew notifications via WhatsApp Business, and import contacts, among other features.',
      },
      {
        title: '3. User Accounts',
        body: 'You are responsible for keeping your access credentials confidential and for all activity carried out under your account. You must notify us immediately of any unauthorized use.',
      },
      {
        title: '4. Third-Party Integrations',
        body: 'Giras connects with external services such as Google Calendar, Google Contacts, the WhatsApp Business API, and Spotify to provide its features. Use of these integrations is also subject to those providers’ own terms and privacy policies.',
      },
      {
        title: '5. Data Use and Privacy',
        body: 'We collect and process only the data strictly necessary to operate the service: calendar events, crew contacts, and notification messages. We do not sell or share your information with third parties beyond what is necessary for the integrations you yourself authorize.',
      },
      {
        title: '6. Intellectual Property',
        body: 'The software, design, brand, and content of Giras are the property of its creators. Reproduction or distribution without express authorization is not permitted.',
      },
      {
        title: '7. Limitation of Liability',
        body: 'Giras is provided "as is". We do not guarantee uninterrupted service availability and are not responsible for third-party failures (Google, WhatsApp, Spotify) that may affect syncing or notification delivery.',
      },
      {
        title: '8. Changes to These Terms',
        body: 'We may update these Terms and Conditions periodically. We will notify relevant changes through the app or by email.',
      },
      {
        title: '9. Contact',
        body: 'For any questions about these terms, write to us at giras@nubedeideas.com or visit our Support section.',
      },
    ],
  },

  privacy: {
    lastUpdated: 'November 30, 2026',
    lastUpdatedLabel: 'Last updated:',
    metaTitle: 'Privacy Policy — Giras',
    metaDescription:
      'How Giras handles your personal data: account, tours, crew contacts, WhatsApp and email notifications, the Google Calendar, Google Contacts and Google Sheets integration and your GDPR rights.',
    eyebrow: 'Legal',
    titleLine1: 'Privacy',
    titleHighlight: 'Policy',
    intro:
      'This policy explains what personal data we process when you use Giras, what we use it for, who we share it with and how you can exercise your rights.',
    linkLabel: 'Privacy Policy',
    loginAnd: 'and',
    termsCta: 'Learn how we handle your data in our',
    sections: [
      {
        id: 'responsable',
        title: '1. Data controller',
        paragraphs: [
          'The controller of your account data is Nube De Ideas Consulting (tax ID B86209434), Calle Impresores, 20, 28660 Madrid (Spain), owner of the Giras service (giras.pro).',
          'For any privacy-related question, write to us at giras@nubedeideas.com.',
          'For your crew data and any other contacts you enter or import into Giras, you (or the company you manage the tour for) are the controller and Giras acts as processor, handling that data only to provide the service and following your instructions.',
        ],
      },
      {
        id: 'datos',
        title: '2. What data we process',
        paragraphs: ['Depending on how you use Giras, we process the following categories of data:'],
        items: [
          'Account data: name, email and profile picture, obtained when you sign in with Google or through a magic link sent to your email, plus the data you fill in on your profile and during onboarding.',
          'Tours and activities: tour and artist name, dates, times, venues, flights, hotels, transport, notes and documents you add or import.',
          "Crew contacts: name, role, phone number, email, organization and job title of the people you add to your tours, whether manually, from a file or by importing them from Google Contacts. For the ones you import from Google Contacts we also store the link to their Google photo, which is only shown inside the Giras app, to you and to the tour members who have a Giras account.",
          'Notifications: content of the messages Giras sends by WhatsApp and email, recipients, send time, delivery and read statuses, confirmations and replies.',
          'Billing: subscribed plan, amounts and payment status. You enter your card details directly in the payment gateway and Giras does not store them.',
          'Access requests: if you leave your email on our website, we store it together with campaign source data (UTM and similar parameters).',
          'Technical and usage data: IP address, browser and device type, access and error logs and, only if you accept them, browsing analytics.',
        ],
      },
      {
        id: 'finalidades',
        title: '3. How we use your data',
        paragraphs: [
          'We use your data to provide the service: creating and managing your tours, syncing activities, automatically sending logistics notifications to your crew by WhatsApp and email, showing delivery and confirmation reports and generating daily tour summaries.',
          'We also use it to manage your subscription and payments, provide support, keep the platform secure, prevent abuse and, if you accept, measure website usage to improve it.',
          "We do not sell your data or your crew's data, and we do not use it for advertising.",
        ],
      },
      {
        id: 'datos-de-google',
        title: '4. Google data',
        paragraphs: [
          'If you sign in with Google, we only receive your name, email and profile picture (openid, email and profile scopes) to create and verify your account. Signing in does not give access to your calendars, contacts or files.',
          'Other permissions are requested only when you choose to connect Google Calendar, Google Contacts or Google Sheets from Giras (under Settings → Calendars and sheets, when adding contacts or team, in the setup wizard or when linking a sheet), and each time only those for that feature:',
        ],
        items: [
          'Google Calendar, read-only (calendar.readonly): we read the list of your calendars so you can choose which one to link to a tour and, after that, only the events of that calendar (title, description, location, dates, times and recurrence), about once an hour. New, changed or cancelled events are proposed to you in the import review screen: no activity is created or changed until you confirm it. We never write to your Google Calendar.',
          "Google Contacts, read-only (contacts.readonly): when you open the contacts import, we show you your Google contacts list (name, emails, phone numbers, organization and photo) so you can choose who to add. That list is read on the spot and not stored: Giras only saves the contacts you import (name, emails, phone numbers, organization, job title and the link to their photo). The photo is only shown inside the Giras app, to you and to the tour members who have a Giras account; never on the crew portal or the day sheet. We never modify your Google contacts.",
          "Google Drive, chosen files (drive.file): we only have access to the spreadsheets you choose in Google's picker to link them to a tour. We read their content (the tabs you select) every 6 hours to suggest new or changed activities and people, which you also review before confirming. Although the permission would allow it, we never modify, create or delete files, and we can't see the rest of your Drive.",
        ],
        paragraphsAfter: [
          'We use this data exclusively to provide those features within Giras. We do not sell Google data, we do not use it for advertising or profiling, and we only transfer it in the cases described in this section and to the service providers described in this policy that are required to run the service. No one at Giras reads it unless you give us explicit permission (for example, to solve a support issue), when necessary for security or when required by law.',
          "The contacts you import become part of your tour and receive WhatsApp and email notices about the activities they take part in. In addition, if you mark a contact under My Tour → Crew → Day sheet contacts, that tour's crew will see on the day sheet and in their crew portal the contact's name, role and a button to message them on WhatsApp or call them (which includes their phone number), only on the days they take part. You choose this visibility contact by contact and can remove it at any time.",
          "To suggest activities, we process with Google Gemini the title and description of the events in the calendars you link and the content of the sheets you link; before sending them we replace phone numbers, emails and ID numbers with placeholders. Gemini also writes the tour's daily summary from the time, type, title and place of the next day's activities and, if you tap \"Suggest with AI\" on an activity, suggests who to notify from its title, type, place and description, without phone numbers or emails. Your Google contacts are not sent to Gemini. Google data is not used to train generalized artificial intelligence models.",
          'Data is transmitted encrypted (HTTPS/TLS) and stored on servers located in Lithuania (European Union) managed by Hostinger, with restricted access. Backups are stored encrypted. Google access tokens are encrypted at rest.',
          "You can disconnect your Google account at any time from Settings → Calendars and sheets → Disconnect Google: we revoke the access in Google, delete the credentials and delete the Google contacts you haven't imported, except those that already appear in a tour's notification history, of which we only keep what that history needs. The contacts you imported and the activities you confirmed stay in Giras because they are part of your tours; you can delete them yourself or ask us to delete them at giras@nubedeideas.com. You can also revoke access from your Google account.",
        ],
        statement:
          "Giras' use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.",
        links: [
          {
            label: 'Google API Services User Data Policy',
            href: 'https://developers.google.com/terms/api-services-user-data-policy',
          },
          {
            label: "Revoke Giras' access in your Google account",
            href: 'https://myaccount.google.com/permissions',
          },
        ],
      },
      {
        id: 'proveedores',
        title: '5. Who we share your data with',
        paragraphs: [
          'To provide the service we work with the following providers, which process data only on behalf of Giras and under the appropriate contractual safeguards:',
        ],
        items: [
          'Hostinger: hosting of the servers and the database.',
          'Twilio: sending WhatsApp Business notifications and receiving their delivery statuses and replies.',
          'Mailgun: sending emails (notifications, sign-in links and summaries), in its EU region.',
          'Google: sign-in, Google Calendar, Google Contacts and Google Sheets (with access only to the sheets you choose); Google Maps to geolocate venues and estimate travel times; Google Gemini to read the files, photos and text you import (team, itineraries, .ics calendars and Google Sheets) — before sending them we replace phone numbers, emails and ID numbers in spreadsheets, text and text-based PDFs with placeholders; photos and scanned PDFs are sent in full, without photo location data or PDF metadata — to classify the events of the calendars you link (title and description only, also masked), for daily summaries and for suggestions of who to notify; Google Drive to store encrypted backups; and Google Tag Manager and Google Analytics, only if you accept analytics cookies.',
          'Cirium: checking the status and schedule of the flights in your activities from the flight number.',
          'Cobry and Viva Wallet: processing subscription payments.',
          'Spotify and Chartmetric: looking up public artist data when you create a tour.',
          'Apple Wallet and Google Wallet: issuing tour passes for the crew (name, role and tour dates), only if you enable that feature.',
        ],
        paragraphsAfter: [
          'International transfers. Hostinger (Lithuania) and Mailgun (EU region) process data within the European Economic Area. Twilio, Google, Cirium, Apple, Spotify and Chartmetric may process data in the United States: Twilio, Google and Apple are certified under the EU-U.S. Data Privacy Framework and additionally apply the European Commission Standard Contractual Clauses; for Cirium, Spotify and Chartmetric the transfer relies on the Standard Contractual Clauses. Cobry and Viva Wallet operate within the European Union.',
          'We will only disclose data to authorities when required by law.',
        ],
      },
      {
        id: 'base-legal',
        title: '6. Legal basis',
        items: [
          'Performance of a contract: we process your account, tours, crew, notifications and billing data because it is necessary to provide the service you sign up for.',
          'Consent: connecting Google Calendar, Google Contacts or Google Sheets and analytics cookies depend on your consent, which you can withdraw at any time without affecting the lawfulness of prior processing.',
          'Legitimate interest: we process technical data to keep the platform secure, prevent fraud and abuse and fix errors, and the email from access requests to get back to you.',
          'Legal obligation: we keep billing data for the periods required by tax and commercial law.',
        ],
      },
      {
        id: 'conservacion',
        title: '7. How long we keep data',
        paragraphs: [
          'We keep your data while your account is active. If you ask us to delete your account or any specific data, we remove it from our systems, except information we must keep by law (for example, invoices), which is kept blocked for the legal period.',
          'Backups are encrypted and rotated periodically, so deleted data also disappears from them once the backups expire.',
        ],
      },
      {
        id: 'seguridad',
        title: '8. Security',
        paragraphs: [
          'We apply reasonable technical and organizational measures to protect your data: encrypted connections (HTTPS/TLS), restricted access to servers and the database, credentials and API keys kept out of the code, and encrypted backups.',
        ],
      },
      {
        id: 'derechos',
        title: '9. Your rights',
        paragraphs: [
          'You can exercise at any time your rights of access, rectification, erasure, portability, objection and restriction of processing, and withdraw any consent you have given us.',
          'To do so, write to giras@nubedeideas.com from your account email stating the right you want to exercise. We will reply within one month at the latest.',
          'If you are a crew member on a tour managed in Giras, you can contact the person in charge of that tour or write to us and we will forward your request.',
          'If you believe we have not handled your request properly, you can file a complaint with the Spanish Data Protection Agency (www.aepd.es).',
        ],
      },
      {
        id: 'cookies',
        title: '10. Cookies and local storage',
        paragraphs: [
          'Giras uses browser local storage that is strictly necessary to work: keeping you signed in and remembering your language, visual theme and cookie choice. This storage does not require consent.',
          'The website loads Google Tag Manager and, only if you accept the cookie notice, Google Analytics sets analytics cookies to measure, in aggregate, how the website is used. Until you accept, those cookies stay disabled. If you reject or do not respond, they are not set.',
        ],
      },
      {
        id: 'menores',
        title: '11. Minors',
        paragraphs: [
          'Giras is a professional tool and is not intended for minors. We do not knowingly process data from children under 14. If you believe a minor has signed up, write to us and we will delete their data.',
        ],
      },
      {
        id: 'cambios',
        title: '12. Changes to this policy',
        paragraphs: [
          'We may update this policy to reflect changes in the service or in the law. We will always publish the current version on this page with its update date and, if the changes are significant, we will notify you by email or within the app.',
        ],
      },
    ],
  },

  support: {
    eyebrow: '// README.md',
    title: 'Support',
    titleHighlight: 'Center',
    intro: 'Everything you need to get the most out of Giras, straight from the team manual.',
    tocHeading: 'Index',
    toc: {
      'primeros-pasos': 'Getting started',
      agenda: 'Building the schedule',
      notificaciones: 'Notifications',
      'day-sheet': 'Day sheet and crew',
      integraciones: 'Integrations',
      planes: 'Plans and quota',
      faq: 'FAQ',
      contacto: 'Contact',
    },
    gettingStarted: {
      heading: '01 / Getting Started',
      body: 'The first time you sign in, the wizard walks you through four steps: create your tour (with the artist and dates), build your crew (by hand or by importing your contacts), connect your calendar if you like and review how each person will be notified. You can reopen the wizard anytime from the tour selector in the header.',
    },
    schedule: {
      heading: '02 / Building the Schedule',
      body: "Giras builds the schedule from what you already have. Every import goes through a review screen: you see the proposed activities, fix whatever needs fixing, discard what you don't need and confirm. Nothing is created or sent until you confirm.",
      items: [
        {
          name: 'Excel, PDF and photos',
          desc: 'upload the itinerary just as it was sent to you, even a photo of a paper day sheet.',
        },
        {
          name: 'Calendar',
          desc: 'link a calendar to the tour: new, changed or deleted events come to you for review.',
        },
        {
          name: 'Spreadsheets and iCal',
          desc: 'link a sheet or an iCal subscription and Giras rereads it periodically.',
        },
        {
          name: 'Automatic proposals',
          desc: 'based on flights and shows, Giras suggests the missing transfers and check-ins.',
        },
        {
          name: 'Conflicts and flight data',
          desc: 'flags schedule overlaps, fills in flight details and works out distances and travel times between hotel, airport and venue.',
        },
      ],
    },
    notifications: {
      heading: '03 / Notifications',
      body: 'Each activity type has its own reminders: how far in advance, through which channel and to whom. WhatsApp messages go out through the official WhatsApp Business API; email and the in-app inbox always arrive.',
      items: [
        {
          name: 'Reminders per type',
          desc: 'flights, hotels, transfers, soundchecks and shows, each with its own lead time.',
        },
        {
          name: 'Role groups',
          desc: 'backline, production, musicians… Giras suggests groups from your crew and you fine-tune them.',
        },
        {
          name: 'Read confirmation',
          desc: "every message carries a confirm button; you see who has read it and can nudge those who haven't.",
        },
        {
          name: 'On-demand notices',
          desc: 'write an urgent notice to the whole tour or to a group and Giras sends it right away.',
        },
        {
          name: 'Show day alert',
          desc: "on the morning of the show, the day's schedule goes to the whole team.",
        },
      ],
    },
    daySheet: {
      heading: '04 / Day Sheet and Crew',
      body: "Every night, the evening before and in tour time, Giras sends the next day's day sheet by email and WhatsApp to whoever you choose: key times, full schedule, transfers with travel times and the day's contacts with call and WhatsApp buttons. The crew opens it from a unique, personal link, cryptographically signed for each team member, and from that same portal they see the whole tour and the documents you share.",
    },
    integrations: {
      heading: '05 / Integrations',
      items: [
        {
          name: 'Calendar',
          desc: 'link a calendar to each tour; read-only, we never write to your calendar.',
        },
        {
          name: 'Contacts',
          desc: 'choose which contacts to import into the crew; only the ones you import are stored.',
        },
        {
          name: 'Spreadsheets',
          desc: 'link an itinerary sheet and Giras rereads it every few hours.',
        },
        { name: 'WhatsApp Business API', desc: 'official channel, no account blocks.' },
        { name: 'Email', desc: 'reminders, notices and day sheet by email too.' },
        { name: 'Flight data', desc: 'real-time status and times from the flight number.' },
        {
          name: 'Chartmetric',
          desc: "public data on the artist and their audience by country and city for the tour's profile.",
        },
      ],
    },
    plans: {
      heading: '06 / Plans and Quota',
      body: "Each tour has its own plan, with a number of shows and WhatsApp messages included. You see usage on the home screen and in Settings › Subscription. Giras stops sending WhatsApp messages when the quota runs out and never sends anything that isn't included: there are no surprise charges. You can upgrade the plan whenever you want.",
    },
    faq: {
      heading: '07 / FAQ',
      items: [
        {
          q: 'How do I set up a tour quickly?',
          a: 'Create the tour with its dates and upload whatever itinerary you have: Excel, PDF, photo, iCal or a spreadsheet, or link your calendar. Review the proposed activities and confirm. In a few minutes you have the schedule and the reminders scheduled.',
        },
        {
          q: 'What happens if a time changes?',
          a: 'Edit the activity in Giras or change the event in your linked calendar or sheet: the change comes to you for review and, once you confirm it, Giras reschedules the reminders and, if you want, tells the team about the change.',
        },
        {
          q: "Why aren't WhatsApp notifications arriving?",
          a: 'Check that the contact has their number with the international prefix, that they are in the group or activity being notified and that the tour has WhatsApp quota left. In Reports you see the status of every message and the reason if it failed.',
        },
        {
          q: 'Does the crew need to install anything?',
          a: 'No. They get messages by WhatsApp or email and open their schedule and the day sheet from a personal link, with no account or password.',
        },
        {
          q: 'Can I import my contacts?',
          a: 'Yes. From Contacts › Add or in the wizard, connect your contacts, search and choose who joins the crew and with which role. Only the ones you import are stored.',
        },
        {
          q: 'What data from my calendar and contacts does Giras use?',
          a: 'It only reads the calendar you link and the contacts you choose to import. It never writes to your calendar or changes your contacts, and you can disconnect it anytime from Settings. The privacy policy explains it.',
        },
        {
          q: 'How does read confirmation work?',
          a: "Every WhatsApp message carries a confirm button. In the activity you see who has confirmed and, with one click, you send a reminder only to those who haven't.",
        },
      ],
    },
    contact: {
      heading: '08 / Contact',
      body: "Didn't find what you were looking for? Write to us and we'll get back to you in under 24 hours.",
      emailLabel: 'email:',
      hoursLabel: 'hours:',
      hoursValue: 'Mon-Fri 09:00-18:00 (CET)',
    },
  },
  blog: {
    meta: {
      title: 'Giras blog: tour logistics for tour managers',
      description:
        'Practical guides for tour managers: day sheets, crew updates, itineraries and tour logistics without the chaos.',
    },
    eyebrow: 'Blog',
    title: 'Tour logistics,',
    titleHighlight: 'without the chaos',
    intro: 'A weekly article on running the tour and keeping your crew informed.',
    listLabel: 'Articles',
    empty: 'Our first article is coming soon.',
    emptyCta: 'Meanwhile, see Giras for tour managers',
    readingTime: '{n} min read',
    updatedOn: 'Updated {date}',
    by: 'By {author}',
    breadcrumbLabel: 'Breadcrumb',
    breadcrumbHome: 'Home',
    backToBlog: 'Back to the blog',
    draftBadge: 'Draft',
    rssLabel: 'Subscribe via RSS',
    languageNote: 'Our articles are written in Spanish.',
    cta: {
      title: "Stop being your tour's call centre",
      body: 'Upload your itinerary and Giras updates every crew member on WhatsApp. Try your first tour with no card.',
      button: 'Try Giras',
    },
    author: {
      metaTitle: "{name} {'|'} Giras blog",
      eyebrow: 'Author',
      postsTitle: 'Articles by {name}',
      empty: '{name} has not published any articles yet.',
      emptyCta: 'See all blog articles',
    },
  },
}
