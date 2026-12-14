/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { PluralForms } from '../../widgets/calendar/locale';

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

/**
 * The Journeys blocks' copy on a site (`site.journeys.*` of the JD design).
 * Server only: the shell picks the visitor's language and
 * hands the island its one copy as props, so the Journeys chunk ships no
 * catalog. `{name}` placeholders are filled by `fill`; plurals are
 * `Intl.PluralRules` forms with `{n}`.
 *
 * The design's camp words (« Au camp », « Dans la tente ») are the demo
 * camp's; a riad or a guest house books through the same blocks, so the
 * copy here says « sur place », « équipements ».
 */
export type JourneysMessages = {
  state: {
    soonTitle: string;
    soonBody: string;
    closedTitle: string;
    closedBody: string;
    write: string;
    ribbon: string;
    testCard: string;
  };
  nights: PluralForms;
  adults: PluralForms;
  children: PluralForms;
  people: PluralForms;
  /** An extra priced by the vehicle (a transfer): « 1 véhicule ». */
  vehicles: PluralForms;
  seatsLeft: PluralForms;
  arrival: string;
  departure: string;
  guests: string;
  adultsLabel: string;
  childrenLabel: string;
  childrenHint: string;
  /** `{n}`: the child's number. */
  childAge: string;
  /** `{n}`: years. */
  years: string;
  less: string;
  more: string;
  done: string;
  search: string;
  resultsTitle: string;
  forStay: string;
  choose: string;
  ask: string;
  answerIn: string;
  instant: string;
  unavailable: string;
  tryDates: string;
  sleeps: string;
  amenities: string;
  calendarTitle: string;
  from: string;
  perNight: string;
  perPerson: string;
  perGroup: string;
  pickDates: string;
  noResults: string;
  duringStay: string;
  see: string;
  departures: string;
  full: string;
  participants: string;
  /** `{under}`: the property's child cut-off (« moins de 12 ans »),. */
  childrenUnder: string;
  /** « Enfant (−12 ans) : 22,500 TND »: `{under}`, `{amount}`. */
  childPrice: string;
  /** `{under}`: a quote line's children (« −12 ans »). */
  childTag: string;
  /** « Ajouter une activité »: the stay checkout's step. */
  stepExperience: string;
  experienceLead: string;
  experienceRemove: string;
  /** The seat just went: `{name}`. */
  experienceFull: string;
  duration: string;
  durationMinutes: string;
  meetingPoint: string;
  checkoutTitle: string;
  secure: string;
  held: string;
  heldSoon: string;
  stepStay: string;
  stepExtras: string;
  stepDetails: string;
  stepPolicies: string;
  stepPay: string;
  edit: string;
  extrasOnRequest: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  arrivalTime: string;
  message: string;
  /** The guest's nationality: the tourist tax reads it. */
  nationality: string;
  nationalityHint: string;
  /** The guests' dietary needs: asked when a board extra is in the booking (decision 397). */
  dietary: string;
  dietaryHint: string;
  agree: string;
  /** A site's own wizard booked without its terms ticked (`TERMS_NOT_ACCEPTED`). */
  termsRequired: string;
  required: string;
  invalidEmail: string;
  payDeposit: string;
  payDepositHint: string;
  payFull: string;
  payFullHint: string;
  payLater: string;
  payLaterHint: string;
  payTransfer: string;
  payTransferHint: string;
  nowLabel: string;
  laterLabel: string;
  totalLabel: string;
  taxLine: string;
  /** `{percent}`: the VAT rate. */
  vat: string;
  payCta: string;
  payShort: string;
  confirmCta: string;
  requestCta: string;
  nothingNow: string;
  secureNote: string;
  handoffTitle: string;
  handoffBody: string;
  priceChangedTitle: string;
  priceChangedLead: string;
  expiredTitle: string;
  expiredLead: string;
  rehold: string;
  error: string;
  retry: string;
  /** The checkout's price did not come back: said above its « retry ». */
  quoteError: string;
  nothingChosen: string;
  goneTitle: string;
  goneLead: string;
  goneTry: string;
  /** The checkout's « Tout effacer » line, and the question it asks first. */
  clearAll: string;
  clearAsk: string;
  clearYes: string;
  clearNo: string;
  /** `bookingResume`: the booking left on this device (`checkout/draft.ts`). */
  resume_: {
    title: string;
    cta: string;
    clear: string;
    payTitle: string;
    payLead: string;
    payCta: string;
  };
  done_: {
    paid: string;
    paidLead: string;
    deposit: string;
    depositLead: string;
    later: string;
    laterLead: string;
    transferLead: string;
    request: string;
    requestLead: string;
    failed: string;
    failedLead: string;
    retry: string;
    payLater: string;
    code: string;
    directions: string;
    checking: string;
    notFound: string;
    paidLabel: string;
    /** The bank details a transfer goes to (`booking.transfer`, decision 397). */
    bank: {
      title: string;
      holder: string;
      bank: string;
      iban: string;
      bic: string;
      reference: string;
      amount: string;
      deadline: string;
    };
  };
  directions: { title: string; open: string; call: string; whatsapp: string; gps: string };
};

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

const FR: JourneysMessages = {
  state: {
    soonTitle: 'Réservations bientôt ouvertes',
    soonBody: 'En attendant, écrivez-nous : nous répondons vite.',
    closedTitle: 'Réservations fermées pour le moment',
    closedBody:
      'Nous ne prenons pas de nouvelles réservations en ligne. Écrivez-nous pour vos dates.',
    write: 'Écrire sur WhatsApp',
    ribbon:
      'Test · version de prévisualisation : rien n’est débité, les e-mails partent à l’équipe',
    testCard: 'Payez avec une carte de test de la Monétique.',
  },
  nights: { one: '{n} nuit', other: '{n} nuits' },
  adults: { one: '{n} adulte', other: '{n} adultes' },
  children: { one: '{n} enfant', other: '{n} enfants' },
  people: { one: '{n} personne', other: '{n} personnes' },
  vehicles: { one: '{n} véhicule', other: '{n} véhicules' },
  seatsLeft: { one: '{n} place', other: '{n} places' },
  arrival: 'Arrivée',
  departure: 'Départ',
  guests: 'Voyageurs',
  adultsLabel: 'Adultes',
  childrenLabel: 'Enfants',
  childrenHint: 'De 0 à 17 ans',
  childAge: 'Âge de l’enfant {n}',
  years: '{n} ans',
  less: 'Moins : {label}',
  more: 'Plus : {label}',
  done: 'Valider',
  search: 'Voir les disponibilités',
  resultsTitle: 'Libre du {from} au {to}',
  forStay: 'pour {nights}',
  choose: 'Réserver',
  ask: 'Envoyer une demande',
  answerIn: 'Réponse sous 24 h',
  instant: 'Confirmé tout de suite',
  unavailable: 'Pris à ces dates',
  tryDates: 'Libre aussi :',
  sleeps: '{count} pers.',
  amenities: 'Équipements',
  calendarTitle: 'Disponibilités',
  from: 'à partir de {amount}',
  perNight: '/ nuit',
  perPerson: '/ pers.',
  perGroup: '/ groupe',
  pickDates: 'Choisissez vos dates pour voir les prix.',
  noResults: 'Rien de libre à ces dates. Essayez d’autres dates.',
  duringStay: 'Pendant votre séjour',
  see: 'Voir',
  departures: 'Départs',
  full: 'Complet',
  participants: 'Participants',
  childrenUnder: 'Enfants (moins de {under} ans)',
  childPrice: 'Enfant (−{under} ans) : {amount}',
  childTag: '−{under} ans',
  stepExperience: 'Ajouter une activité',
  experienceLead: 'Pendant votre séjour, réservée et payée avec lui.',
  experienceRemove: 'Retirer',
  experienceFull: 'Plus de place pour {name} à cette heure-là.',
  duration: '{h} h',
  durationMinutes: '{h} h {m}',
  meetingPoint: 'Rendez-vous',
  checkoutTitle: 'Votre séjour',
  secure: 'Réservation sécurisée',
  held: 'Gardé pour vous jusqu’à {time}',
  heldSoon: 'Encore {min} min pour terminer',
  stepStay: 'Le séjour',
  stepExtras: 'Pour aller plus loin',
  stepDetails: 'Vos coordonnées',
  stepPolicies: 'Conditions',
  stepPay: 'Paiement',
  edit: 'Modifier',
  extrasOnRequest: 'Les extras vous seront proposés avec la réponse.',
  firstName: 'Prénom',
  lastName: 'Nom',
  email: 'E-mail',
  phone: 'Téléphone (WhatsApp)',
  arrivalTime: 'Heure d’arrivée prévue',
  message: 'Un mot pour nous',
  nationality: 'Nationalité',
  nationalityHint: 'Pour la taxe de séjour.',
  dietary: 'Régime alimentaire, allergies',
  dietaryHint: 'Végétarien, sans gluten, une allergie : dites-le à la cuisine.',
  agree: 'J’accepte ces conditions.',
  termsRequired: 'Acceptez les conditions pour réserver.',
  required: 'À remplir',
  invalidEmail: 'Adresse e-mail invalide',
  payDeposit: 'Acompte de {percent} %',
  payDepositHint: '{amount} maintenant, {rest} sur place',
  payFull: 'Tout payer',
  payFullHint: '{amount} maintenant, rien sur place',
  payLater: 'Payer sur place',
  payLaterHint: 'Espèces ou carte à l’arrivée',
  payTransfer: 'Virement bancaire',
  payTransferHint: 'Sous 3 jours, coordonnées par e-mail',
  nowLabel: 'À payer maintenant',
  laterLabel: 'Sur place',
  totalLabel: 'Total',
  taxLine: 'Taxe de séjour',
  vat: 'TVA {percent} %',
  payCta: 'Payer {amount}',
  payShort: 'Payer',
  confirmCta: 'Confirmer la réservation',
  requestCta: 'Envoyer la demande',
  nothingNow: 'Rien à payer maintenant',
  secureNote: 'Paiement sur la page sécurisée de la Monétique Tunisie.',
  handoffTitle: 'On vous emmène vers la page de paiement…',
  handoffBody: 'Vous allez payer {amount} à {site}. Revenez ici une fois le paiement fait.',
  priceChangedTitle: 'Le prix vient de changer.',
  priceChangedLead: 'Le total est maintenant de {amount}. Vérifiez, puis confirmez.',
  expiredTitle: 'Vos dates ne sont plus gardées.',
  expiredLead: 'Le délai de 15 minutes est passé. Rien n’a été débité.',
  rehold: 'Reprendre ces dates',
  error: 'Quelque chose n’a pas marché. Rien n’a été débité.',
  retry: 'Réessayer',
  quoteError: 'Le prix n’a pas pu être calculé.',
  nothingChosen: 'Choisissez d’abord un hébergement ou une activité.',
  goneTitle: 'Ces dates viennent de partir.',
  goneLead:
    'Quelqu’un a réservé la dernière place pendant que vous choisissiez. Rien n’a été débité.',
  goneTry: 'Ces dates sont libres :',
  clearAll: 'Tout effacer',
  clearAsk: 'Effacer vos choix et vos coordonnées de cet appareil ?',
  clearYes: 'Oui, effacer',
  clearNo: 'Non',
  resume_: {
    title: 'Réservation en cours',
    cta: 'Reprendre',
    clear: 'Effacer',
    payTitle: 'Paiement en attente',
    payLead: 'Votre réservation attend son paiement.',
    payCta: 'Finaliser le paiement',
  },
  done_: {
    paid: 'C’est réservé, {name}.',
    paidLead: '{amount} payés. Le bon de séjour est dans votre boîte mail.',
    deposit: 'C’est réservé, {name}.',
    depositLead: 'Acompte de {amount} payé. Il restera {rest} à régler sur place.',
    later: 'C’est réservé, {name}.',
    laterLead: 'Rien n’a été payé : {amount} à régler à l’arrivée.',
    transferLead:
      'Rien n’a été débité : les coordonnées du virement de {amount} sont dans votre boîte mail.',
    request: 'Demande envoyée, {name}.',
    requestLead: 'Nous vous répondons avant {time}. Rien n’a été payé.',
    failed: 'Le paiement n’est pas passé.',
    failedLead: 'Rien n’a été débité. Vos dates restent gardées jusqu’à {time}.',
    retry: 'Réessayer le paiement',
    payLater: 'Payer plutôt sur place',
    code: 'Réservation {code}',
    directions: 'Comment venir',
    checking: 'On vérifie votre paiement…',
    notFound: 'Cette réservation est introuvable.',
    paidLabel: 'Payé',
    bank: {
      title: 'Le virement à faire',
      holder: 'Titulaire',
      bank: 'Banque',
      iban: 'IBAN',
      bic: 'BIC',
      reference: 'Référence',
      amount: 'Montant',
      deadline: 'Avant le',
    },
  },
  directions: {
    title: 'Comment venir',
    open: 'Ouvrir l’itinéraire',
    call: 'Appeler',
    whatsapp: 'WhatsApp',
    gps: 'GPS',
  },
};

const EN: JourneysMessages = {
  state: {
    soonTitle: 'Bookings opening soon',
    soonBody: 'Meanwhile, write to us: we answer fast.',
    closedTitle: 'Bookings closed for now',
    closedBody: 'We aren’t taking new online bookings. Write to us about your dates.',
    write: 'Message on WhatsApp',
    ribbon: 'Test · preview build: nothing is charged, emails go to the team',
    testCard: 'Pay with a Monétique test card.',
  },
  nights: { one: '{n} night', other: '{n} nights' },
  adults: { one: '{n} adult', other: '{n} adults' },
  children: { one: '{n} child', other: '{n} children' },
  people: { one: '{n} person', other: '{n} people' },
  vehicles: { one: '{n} vehicle', other: '{n} vehicles' },
  seatsLeft: { one: '{n} seat left', other: '{n} seats left' },
  arrival: 'Arrival',
  departure: 'Departure',
  guests: 'Guests',
  adultsLabel: 'Adults',
  childrenLabel: 'Children',
  childrenHint: 'Ages 0 to 17',
  childAge: 'Age of child {n}',
  years: '{n} years',
  less: 'Fewer: {label}',
  more: 'More: {label}',
  done: 'Done',
  search: 'See availability',
  resultsTitle: 'Free from {from} to {to}',
  forStay: 'for {nights}',
  choose: 'Book',
  ask: 'Send a request',
  answerIn: 'Answer within 24 h',
  instant: 'Confirmed right away',
  unavailable: 'Taken on these dates',
  tryDates: 'Also free:',
  sleeps: 'Sleeps {count}',
  amenities: 'Amenities',
  calendarTitle: 'Availability',
  from: 'from {amount}',
  perNight: '/ night',
  perPerson: '/ person',
  perGroup: '/ group',
  pickDates: 'Choose your dates to see prices.',
  noResults: 'Nothing free on these dates. Try other dates.',
  duringStay: 'During your stay',
  see: 'See',
  departures: 'Departures',
  full: 'Full',
  participants: 'Participants',
  childrenUnder: 'Children (under {under})',
  childPrice: 'Child (under {under}): {amount}',
  childTag: 'under {under}',
  stepExperience: 'Add an activity',
  experienceLead: 'During your stay, booked and paid with it.',
  experienceRemove: 'Remove',
  experienceFull: 'No seat left on {name} at that time.',
  duration: '{h} h',
  durationMinutes: '{h} h {m}',
  meetingPoint: 'Meeting point',
  checkoutTitle: 'Your stay',
  secure: 'Secure booking',
  held: 'Held for you until {time}',
  heldSoon: '{min} min left to finish',
  stepStay: 'The stay',
  stepExtras: 'Add to your stay',
  stepDetails: 'Your details',
  stepPolicies: 'Policies',
  stepPay: 'Payment',
  edit: 'Change',
  extrasOnRequest: 'Extras are offered with the answer.',
  firstName: 'First name',
  lastName: 'Last name',
  email: 'Email',
  phone: 'Phone (WhatsApp)',
  arrivalTime: 'Expected arrival time',
  message: 'A note for us',
  nationality: 'Nationality',
  nationalityHint: 'For the tourist tax.',
  dietary: 'Dietary needs, allergies',
  dietaryHint: 'Vegetarian, gluten-free, an allergy: tell the kitchen.',
  agree: 'I accept these terms.',
  termsRequired: 'Accept the terms to book.',
  required: 'Required',
  invalidEmail: 'Invalid email address',
  payDeposit: '{percent}% deposit',
  payDepositHint: '{amount} now, {rest} on site',
  payFull: 'Pay in full',
  payFullHint: '{amount} now, nothing on site',
  payLater: 'Pay on site',
  payLaterHint: 'Cash or card on arrival',
  payTransfer: 'Bank transfer',
  payTransferHint: 'Within 3 days, details by email',
  nowLabel: 'Due now',
  laterLabel: 'On site',
  totalLabel: 'Total',
  taxLine: 'Tourist tax',
  vat: 'VAT {percent}%',
  payCta: 'Pay {amount}',
  payShort: 'Pay',
  confirmCta: 'Confirm the booking',
  requestCta: 'Send the request',
  nothingNow: 'Nothing to pay now',
  secureNote: 'Payment on Monétique Tunisie’s secure page.',
  handoffTitle: 'Taking you to the payment page…',
  handoffBody: 'You will pay {amount} to {site}. You’ll come back here once it’s done.',
  priceChangedTitle: 'The price just changed.',
  priceChangedLead: 'The total is now {amount}. Check it, then confirm.',
  expiredTitle: 'Your dates are no longer held.',
  expiredLead: 'The 15 minutes are up. Nothing was charged.',
  rehold: 'Hold these dates again',
  error: 'Something went wrong. Nothing was charged.',
  retry: 'Try again',
  quoteError: 'The price could not be worked out.',
  nothingChosen: 'Choose a stay or an activity first.',
  goneTitle: 'Those dates were just taken.',
  goneLead: 'Someone booked the last place while you were choosing. Nothing was charged.',
  goneTry: 'These dates are free:',
  clearAll: 'Clear everything',
  clearAsk: 'Clear your choices and details from this device?',
  clearYes: 'Yes, clear',
  clearNo: 'No',
  resume_: {
    title: 'Booking in progress',
    cta: 'Pick up where you left off',
    clear: 'Clear',
    payTitle: 'Payment pending',
    payLead: 'Your booking is waiting for its payment.',
    payCta: 'Complete payment',
  },
  done_: {
    paid: 'You’re booked, {name}.',
    paidLead: '{amount} paid. Your voucher is in your inbox.',
    deposit: 'You’re booked, {name}.',
    depositLead: '{amount} deposit paid. {rest} is left to pay on site.',
    later: 'You’re booked, {name}.',
    laterLead: 'Nothing was charged: {amount} is paid on arrival.',
    transferLead: 'Nothing was charged: the details to transfer {amount} are in your inbox.',
    request: 'Request sent, {name}.',
    requestLead: 'We answer before {time}. Nothing was charged.',
    failed: 'The payment didn’t go through.',
    failedLead: 'Nothing was charged. Your dates are held until {time}.',
    retry: 'Try the payment again',
    payLater: 'Pay on site instead',
    code: 'Booking {code}',
    directions: 'Getting here',
    checking: 'Checking your payment…',
    notFound: 'This booking can’t be found.',
    paidLabel: 'Paid',
    bank: {
      title: 'The transfer to make',
      holder: 'Account holder',
      bank: 'Bank',
      iban: 'IBAN',
      bic: 'BIC',
      reference: 'Reference',
      amount: 'Amount',
      deadline: 'Before',
    },
  },
  directions: {
    title: 'Getting here',
    open: 'Open the route',
    call: 'Call',
    whatsapp: 'WhatsApp',
    gps: 'GPS',
  },
};

const AR: JourneysMessages = {
  state: {
    soonTitle: 'الحجوزات ستُفتح قريبًا',
    soonBody: 'في الأثناء، راسلنا: نردّ بسرعة.',
    closedTitle: 'الحجوزات مغلقة حاليًا',
    closedBody: 'لا نستقبل حجوزات جديدة عبر الإنترنت. راسلنا بشأن تواريخك.',
    write: 'راسلنا على واتساب',
    ribbon: 'اختبار · نسخة معاينة: لا يُخصم شيء، والرسائل تذهب إلى الفريق',
    testCard: 'ادفع ببطاقة اختبار من النقدية.',
  },
  nights: {
    zero: 'لا ليالٍ',
    one: 'ليلة واحدة',
    two: 'ليلتان',
    few: '{n} ليالٍ',
    many: '{n} ليلة',
    other: '{n} ليلة',
  },
  adults: {
    one: 'بالغ واحد',
    two: 'بالغان',
    few: '{n} بالغين',
    many: '{n} بالغًا',
    other: '{n} بالغ',
  },
  children: {
    one: 'طفل واحد',
    two: 'طفلان',
    few: '{n} أطفال',
    many: '{n} طفلًا',
    other: '{n} طفل',
  },
  people: { one: 'شخص واحد', two: 'شخصان', few: '{n} أشخاص', many: '{n} شخصًا', other: '{n} شخص' },
  vehicles: {
    one: 'مركبة واحدة',
    two: 'مركبتان',
    few: '{n} مركبات',
    many: '{n} مركبة',
    other: '{n} مركبة',
  },
  seatsLeft: {
    one: 'مقعد واحد',
    two: 'مقعدان',
    few: '{n} مقاعد',
    many: '{n} مقعدًا',
    other: '{n} مقعد',
  },
  arrival: 'الوصول',
  departure: 'المغادرة',
  guests: 'الضيوف',
  adultsLabel: 'البالغون',
  childrenLabel: 'الأطفال',
  childrenHint: 'من 0 إلى 17 سنة',
  childAge: 'عمر الطفل {n}',
  years: '{n} سنوات',
  less: 'أقل: {label}',
  more: 'أكثر: {label}',
  done: 'تم',
  search: 'عرض التوفّر',
  resultsTitle: 'متاح من {from} إلى {to}',
  forStay: 'لـ {nights}',
  choose: 'احجز',
  ask: 'أرسل طلبًا',
  answerIn: 'الرد خلال 24 ساعة',
  instant: 'تأكيد فوري',
  unavailable: 'محجوز في هذه التواريخ',
  tryDates: 'متاح أيضًا:',
  sleeps: '{count} أشخاص',
  amenities: 'التجهيزات',
  calendarTitle: 'التوفّر',
  from: 'ابتداءً من {amount}',
  perNight: '/ ليلة',
  perPerson: '/ شخص',
  perGroup: '/ مجموعة',
  pickDates: 'اختر تواريخك لرؤية الأسعار.',
  noResults: 'لا شيء متاح في هذه التواريخ. جرّب تواريخ أخرى.',
  duringStay: 'خلال إقامتك',
  see: 'عرض',
  departures: 'المواعيد',
  full: 'مكتمل',
  participants: 'المشاركون',
  childrenUnder: 'الأطفال (أقل من {under} سنة)',
  childPrice: 'طفل (أقل من {under} سنة): {amount}',
  childTag: 'أقل من {under} سنة',
  stepExperience: 'أضف نشاطًا',
  experienceLead: 'خلال إقامتك، يُحجز ويُدفع معها.',
  experienceRemove: 'إزالة',
  experienceFull: 'لا مكان متبقٍ في {name} في ذلك الموعد.',
  duration: '{h} س',
  durationMinutes: '{h} س {m} د',
  meetingPoint: 'نقطة اللقاء',
  checkoutTitle: 'إقامتك',
  secure: 'حجز آمن',
  held: 'محجوز لك حتى {time}',
  heldSoon: 'تبقّى {min} دقيقة للإتمام',
  stepStay: 'الإقامة',
  stepExtras: 'أضف إلى إقامتك',
  stepDetails: 'بياناتك',
  stepPolicies: 'الشروط',
  stepPay: 'الدفع',
  edit: 'تعديل',
  extrasOnRequest: 'نقترح عليك الإضافات مع الرد.',
  firstName: 'الاسم',
  lastName: 'اللقب',
  email: 'البريد الإلكتروني',
  phone: 'الهاتف (واتساب)',
  arrivalTime: 'ساعة الوصول المتوقعة',
  message: 'كلمة لنا',
  nationality: 'الجنسية',
  nationalityHint: 'من أجل ضريبة الإقامة.',
  dietary: 'النظام الغذائي، الحساسية',
  dietaryHint: 'نباتي، بدون غلوتين، حساسية: أخبر المطبخ.',
  agree: 'أوافق على هذه الشروط.',
  termsRequired: 'وافق على الشروط لإتمام الحجز.',
  required: 'مطلوب',
  invalidEmail: 'عنوان بريد إلكتروني غير صالح',
  payDeposit: 'عربون {percent}٪',
  payDepositHint: '{amount} الآن و{rest} في المكان',
  payFull: 'دفع الكل',
  payFullHint: '{amount} الآن ولا شيء في المكان',
  payLater: 'الدفع في المكان',
  payLaterHint: 'نقدًا أو بالبطاقة عند الوصول',
  payTransfer: 'تحويل بنكي',
  payTransferHint: 'خلال 3 أيام، التفاصيل بالبريد',
  nowLabel: 'للدفع الآن',
  laterLabel: 'في المكان',
  totalLabel: 'المجموع',
  taxLine: 'ضريبة الإقامة',
  vat: 'الأداء على القيمة المضافة {percent}٪',
  payCta: 'ادفع {amount}',
  payShort: 'ادفع',
  confirmCta: 'تأكيد الحجز',
  requestCta: 'إرسال الطلب',
  nothingNow: 'لا شيء للدفع الآن',
  secureNote: 'الدفع على صفحة النقدية التونسية الآمنة.',
  handoffTitle: 'ننقلك إلى صفحة الدفع…',
  handoffBody: 'ستدفع {amount} إلى {site}. ستعود إلى هنا بعد الدفع.',
  priceChangedTitle: 'تغيّر السعر للتو.',
  priceChangedLead: 'المجموع الآن {amount}. تحقّق ثم أكّد.',
  expiredTitle: 'لم تعد تواريخك محجوزة.',
  expiredLead: 'انتهت مهلة 15 دقيقة. لم يُخصم شيء.',
  rehold: 'احجز هذه التواريخ من جديد',
  error: 'حدث خطأ. لم يُخصم شيء.',
  retry: 'إعادة المحاولة',
  quoteError: 'تعذّر حساب السعر.',
  nothingChosen: 'اختر إقامة أو نشاطًا أولًا.',
  goneTitle: 'حُجزت هذه التواريخ للتو.',
  goneLead: 'حجز أحدهم آخر مكان بينما كنت تختار. لم يُخصم شيء.',
  goneTry: 'هذه التواريخ متاحة:',
  clearAll: 'مسح الكل',
  clearAsk: 'مسح اختياراتك وبياناتك من هذا الجهاز؟',
  clearYes: 'نعم، امسح',
  clearNo: 'لا',
  resume_: {
    title: 'حجز قيد الإنجاز',
    cta: 'متابعة الحجز',
    clear: 'مسح',
    payTitle: 'الدفع معلّق',
    payLead: 'حجزك في انتظار الدفع.',
    payCta: 'إتمام الدفع',
  },
  done_: {
    paid: 'تم الحجز يا {name}.',
    paidLead: 'دُفع {amount}. قسيمة الإقامة في بريدك.',
    deposit: 'تم الحجز يا {name}.',
    depositLead: 'دُفع عربون {amount}. يبقى {rest} للدفع في المكان.',
    later: 'تم الحجز يا {name}.',
    laterLead: 'لم يُدفع شيء: {amount} يُدفع عند الوصول.',
    transferLead: 'لم يُخصم شيء: تفاصيل تحويل {amount} في بريدك.',
    request: 'أُرسل الطلب يا {name}.',
    requestLead: 'نردّ قبل {time}. لم يُدفع شيء.',
    failed: 'لم يتم الدفع.',
    failedLead: 'لم يُخصم شيء. تواريخك محجوزة حتى {time}.',
    retry: 'إعادة محاولة الدفع',
    payLater: 'الدفع في المكان بدلًا من ذلك',
    code: 'الحجز {code}',
    directions: 'كيف تصل',
    checking: 'نتحقّق من الدفع…',
    notFound: 'لم نعثر على هذا الحجز.',
    paidLabel: 'مدفوع',
    bank: {
      title: 'التحويل المطلوب',
      holder: 'صاحب الحساب',
      bank: 'البنك',
      iban: 'IBAN',
      bic: 'BIC',
      reference: 'المرجع',
      amount: 'المبلغ',
      deadline: 'قبل',
    },
  },
  directions: {
    title: 'كيف تصل',
    open: 'فتح المسار',
    call: 'اتصال',
    whatsapp: 'واتساب',
    gps: 'GPS',
  },
};

const JOURNEYS_MESSAGES: Record<'fr' | 'en' | 'ar', JourneysMessages> = { fr: FR, en: EN, ar: AR };

/* -------------------------------------------------------------------------- */
/*                                  FUNCTIONS                                 */
/* -------------------------------------------------------------------------- */

/** The Journeys copy for a site locale: its primary subtag when Hlou ships it, else English. */
export function journeysMessages(locale: string): JourneysMessages {
  const primary = locale.toLowerCase().split(/[-_]/)[0] ?? '';
  return primary === 'fr' || primary === 'ar' ? JOURNEYS_MESSAGES[primary] : JOURNEYS_MESSAGES.en;
}
