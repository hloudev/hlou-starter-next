/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import { z } from 'zod';

import { styleProps } from '../style-props';

/* -------------------------------------------------------------------------- */
/*                                   SCHEMAS                                  */
/* -------------------------------------------------------------------------- */

/*
 * The eleven Hlou Journeys blocks (the « Réservation » shelf). Their
 * content is the site's offer, read from the booking API at runtime, so the
 * props only say how a block looks and where each step leads. A `…Href` is a
 * site path (base path added at resolve time); empty means « this page ». An
 * id left empty is read from the page's query (`?unit=`, `?experience=`).
 */

const href = z.string().max(500);
const offerId = z.string().max(64);

export const bookingSearchSchema = z.object({
  /** On a photo with the pop shadow, or the slim bar over a list. */
  look: z.enum(['hero', 'compact']),
  /** The page holding the results (`unitTypeList`). */
  resultsHref: href,
  ...styleProps([]),
});

export const unitTypeListSchema = z.object({
  /** The compact search over the list. */
  showSearch: z.boolean(),
  /** The outings under the stays (« Pendant votre séjour »). */
  showExperiences: z.boolean(),
  detailHref: href,
  experienceHref: href,
  checkoutHref: href,
  ...styleProps([]),
});

export const unitTypeDetailSchema = z.object({
  unitTypeId: offerId,
  checkoutHref: href,
  ...styleProps([]),
});

export const experienceListSchema = z.object({
  experienceHref: href,
  ...styleProps([]),
});

export const experienceDetailSchema = z.object({
  experienceId: offerId,
  checkoutHref: href,
  ...styleProps([]),
});

export const availabilityCalendarSchema = z.object({
  unitTypeId: offerId,
  checkoutHref: href,
  ...styleProps([]),
});

export const priceFromSchema = z.object({
  /** Empty with no outing either: the lowest price of the stays. */
  unitTypeId: offerId,
  experienceId: offerId,
  ...styleProps([]),
});

export const bookingCheckoutSchema = z.object({
  /** The page holding `bookingConfirmation`; the payment returns there. */
  confirmationHref: href,
  /** « Tout effacer »: the guest drops the booking kept on their device. */
  showClear: z.boolean().default(true),
  /** Where « Tout effacer » leads; the site's home when empty. */
  clearedHref: href.default('/'),
  ...styleProps([]),
});

export const bookingConfirmationSchema = z.object({
  ...styleProps([]),
});

export const directionsSchema = z.object({
  ...styleProps([]),
});

export const bookingResumeSchema = z.object({
  /** A strip across the page, or a card with the photo. */
  look: z.enum(['strip', 'card']),
  ...styleProps([]),
});

export type BookingSearchProps = z.infer<typeof bookingSearchSchema>;
export type UnitTypeListProps = z.infer<typeof unitTypeListSchema>;
export type UnitTypeDetailProps = z.infer<typeof unitTypeDetailSchema>;
export type ExperienceListProps = z.infer<typeof experienceListSchema>;
export type ExperienceDetailProps = z.infer<typeof experienceDetailSchema>;
export type AvailabilityCalendarProps = z.infer<typeof availabilityCalendarSchema>;
export type PriceFromProps = z.infer<typeof priceFromSchema>;
export type BookingCheckoutProps = z.infer<typeof bookingCheckoutSchema>;
export type BookingConfirmationProps = z.infer<typeof bookingConfirmationSchema>;
export type DirectionsProps = z.infer<typeof directionsSchema>;
export type BookingResumeProps = z.infer<typeof bookingResumeSchema>;
