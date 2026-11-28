/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { ReactElement } from 'react';
import type { z } from 'zod';
import type { BlockDefinition, BlockProps } from '../types';
import type { JourneysKind } from './island-props';
import { JourneysShell } from './Component';
import {
  availabilityCalendarSchema,
  bookingCheckoutSchema,
  bookingConfirmationSchema,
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

/** A block drawn by the Journeys shell as `kind`, on the « Réservation » shelf. */
function journeysBlock<S extends z.ZodObject>(
  key: string,
  kind: JourneysKind,
  schema: S,
  defaults: z.infer<S>
): BlockDefinition<S> {
  return {
    key,
    label: key,
    category: 'booking',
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
 * The « Réservation » shelf (decision 372): Canvas shows it on Journeys sites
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
  { confirmationHref: '', ...STYLE }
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

export * from './schema';
export { JOURNEYS_BLOCK_LAYOUT } from './layout';
