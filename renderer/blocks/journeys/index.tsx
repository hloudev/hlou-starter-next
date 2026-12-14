/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { ReactElement } from 'react';
import type { z } from 'zod';
import type { VerticalBlockKey } from '../../verticals';
import type { BlockDefinition, BlockProps } from '../types';
import type { JourneysKind } from './island-props';
import { JourneysShell } from './Component';
import {
  availabilityCalendarSchema,
  bookingCheckoutSchema,
  bookingConfirmationSchema,
  bookingResumeSchema,
  bookingSearchSchema,
  directionsSchema,
  experienceDetailSchema,
  experienceListSchema,
  priceFromSchema,
  unitTypeDetailSchema,
  unitTypeListSchema,
} from './schema';

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

const STYLE = { style: {}, elements: {} };

/**
 * What each block is for, in an agent's terms (`BlockDefinition.purpose`): the design
 * agent's `list_block_types` reads it from the definition, so the vertical's blocks are
 * described where they are defined and no core file holds a Journeys paragraph.
 */
const PURPOSES: Record<VerticalBlockKey<'journeys'>, string> = {
  bookingSearch:
    'Hlou Journeys (Journeys sites only): the stay search — dates and guests (children with ages), then « Voir les disponibilités » to `resultsHref` with `?from&to&adults&children`. `look` hero (on a photo) or compact. While the site takes no bookings it draws « Réservations bientôt ouvertes » / « fermées ». Content comes from the booking API, never from props.',
  unitTypeList:
    'Hlou Journeys: the stays free on the searched dates with their price (taken ones greyed with nearby free dates), or « à partir de » without dates. `showSearch` adds the compact search, `showExperiences` the outings under it. Links: `detailHref`, `experienceHref`, `checkoutHref`.',
  unitTypeDetail:
    'Hlou Journeys: one unit type (`unitTypeId`, or `?unit=` from the list): gallery, description, amenities, the availability calendar and a sticky card that prices the stay, then `checkoutHref`.',
  availabilityCalendar:
    'Hlou Journeys: a two-month calendar for one unit type (`unitTypeId` or `?unit=`) that prices the dates picked, then `checkoutHref`.',
  priceFrom:
    'Hlou Journeys: « à partir de 240 TND / nuit » for `unitTypeId` or `experienceId` (both empty: the lowest stay price), read live.',
  experienceList:
    'Hlou Journeys: the outings with their length and « à partir de », each linking to `experienceHref?experience=<id>`.',
  experienceDetail:
    'Hlou Journeys: one outing (`experienceId` or `?experience=`): its next departures with the seats left, participants, then `checkoutHref`.',
  bookingCheckout:
    'Hlou Journeys: the one-page checkout (stay, extras, guest, policies, payment) with the 15-minute hold and the amount charged now; the payment returns to `confirmationHref`. What the guest chose and typed is kept on their device (7 days at most) and filled in again on return; `showClear` draws « Tout effacer », which drops it and goes to `clearedHref`. Put it alone on its page.',
  bookingConfirmation:
    'Hlou Journeys: the confirmation page the payment returns to (`?booking=<token>`): paid, deposit, on site, request or failed with a retry.',
  directions: 'Hlou Journeys: the property’s address, GPS, route link, phone and WhatsApp.',
  bookingResume:
    'Hlou Journeys: « Réservation en cours » — the booking the guest started on this device and did not finish (what, dates, guests) with « Reprendre » and « Effacer », or « Paiement en attente » for a booking left at the payment page. Draws nothing when there is none, so it can sit on any page (home, list). `look` strip or card.',
};

/** A block drawn by the Journeys shell as `kind`, on the « Réservation » shelf. */
function journeysBlock<S extends z.ZodObject>(
  key: VerticalBlockKey<'journeys'>,
  kind: JourneysKind,
  schema: S,
  defaults: z.infer<S>
): BlockDefinition<S> {
  return {
    key,
    label: key,
    category: 'booking',
    purpose: PURPOSES[key],
    schema,
    defaults,
    Component: (props: BlockProps<z.infer<S>>): ReactElement => (
      <JourneysShell kind={kind} blockKey={key} props={props as BlockProps<{ id: string }>} />
    ),
    bindable: [],
  };
}

/* -------------------------------------------------------------------------- */
/*                                   BLOCKS                                   */
/* -------------------------------------------------------------------------- */

/*
 * The « Réservation » shelf: Canvas shows it on Journeys sites
 * only. Every block draws through the one Journeys island.
 */

export const bookingSearchBlock = journeysBlock('bookingSearch', 'search', bookingSearchSchema, {
  look: 'hero',
  resultsHref: '',
  ...STYLE,
});

export const unitTypeListBlock = journeysBlock('unitTypeList', 'unitList', unitTypeListSchema, {
  showSearch: true,
  showExperiences: true,
  detailHref: '',
  experienceHref: '',
  checkoutHref: '',
  ...STYLE,
});

export const unitTypeDetailBlock = journeysBlock(
  'unitTypeDetail',
  'unitDetail',
  unitTypeDetailSchema,
  { unitTypeId: '', checkoutHref: '', ...STYLE }
);

export const experienceListBlock = journeysBlock(
  'experienceList',
  'experienceList',
  experienceListSchema,
  { experienceHref: '', ...STYLE }
);

export const experienceDetailBlock = journeysBlock(
  'experienceDetail',
  'experienceDetail',
  experienceDetailSchema,
  { experienceId: '', checkoutHref: '', ...STYLE }
);

export const availabilityCalendarBlock = journeysBlock(
  'availabilityCalendar',
  'calendar',
  availabilityCalendarSchema,
  { unitTypeId: '', checkoutHref: '', ...STYLE }
);

export const priceFromBlock = journeysBlock('priceFrom', 'priceFrom', priceFromSchema, {
  unitTypeId: '',
  experienceId: '',
  ...STYLE,
});

export const bookingCheckoutBlock = journeysBlock(
  'bookingCheckout',
  'checkout',
  bookingCheckoutSchema,
  { confirmationHref: '', showClear: true, clearedHref: '/', ...STYLE }
);

export const bookingConfirmationBlock = journeysBlock(
  'bookingConfirmation',
  'confirmation',
  bookingConfirmationSchema,
  { ...STYLE }
);

export const directionsBlock = journeysBlock('directions', 'directions', directionsSchema, {
  ...STYLE,
});

export const bookingResumeBlock = journeysBlock('bookingResume', 'resume', bookingResumeSchema, {
  look: 'strip',
  ...STYLE,
});

export * from './schema';
export { JOURNEYS_BLOCK_LAYOUT } from './layout';
