'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import type { Departure, Offer, OfferExperience, OfferExtra, Quote, Selection, Term } from '../api';

import { COUNTRY_CODES, countryFlag, countryName } from '../../../contracts/country-format';
import { childAgesFor } from '../client/Details';
import { agesOf, searchOf } from '../client/shared';

/* The booking page's rules, apart from what it draws: the selection its query
   names, what an extra counts, what each way to pay takes, the terms shown. */

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

export type PayChoice = 'deposit' | 'full' | 'at_property' | 'bank_transfer';

/** An experience added to the stay: its departure and who goes. */
export type Added = {
  experienceId: string;
  departureId: string;
  adults: number;
  children: number;
};

/** A departure the stay's checkout offers, with its experience. */
export type Offered = Departure & { experience: OfferExperience };

export type Guest = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  arrivalTime: string;
  message: string;
  /** ISO-2, or empty. */
  nationality: string;
  /** The guests' dietary needs: asked with a board extra (decision 397). */
  dietary: string;
};

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

/** The most a dietary line holds (the API's own limit). */
export const DIETARY_MAX = 500;

/* -------------------------------------------------------------------------- */
/*                                  FUNCTIONS                                 */
/* -------------------------------------------------------------------------- */

/**
 * The selection the query names: a stay (`unit`, dates, guests) or seats (`departure`,
 * `adults`, `kids`: children counted, each as the property's child cut-off).
 */
export function selectionOf(query: URLSearchParams | null, offer: Offer | null): Selection | null {
  if (!query) return null;
  const unit = query.get('unit');
  const search = searchOf(query);
  if (unit && search) {
    return {
      stays: [
        {
          unitTypeId: unit,
          checkIn: search.from,
          checkOut: search.to,
          adults: search.adults,
          childAges: search.childAges,
        },
      ],
      seats: [],
      extras: [],
    };
  }
  const departure = query.get('departure');
  if (departure) {
    return {
      stays: [],
      seats: [
        {
          departureId: departure,
          adults: Math.min(100, Math.max(1, Number(query.get('adults')) || 1)),
          childAges:
            query.get('kids') && offer
              ? childAgesFor(Number(query.get('kids')) || 0, offer)
              : agesOf(query.get('children')),
        },
      ],
      extras: [],
    };
  }
  return null;
}

/**
 * A per-person extra's first number when ticked: the party, never above
 * its cap; anything else starts at one.
 */
export function initialExtraQty(
  extra: Pick<OfferExtra, 'pricingUnit' | 'maxQty'>,
  party: number
): number {
  const perPerson = extra.pricingUnit === 'person' || extra.pricingUnit === 'person_night';
  if (!perPerson || extra.maxQty === null) return 1;
  return Math.max(1, Math.min(extra.maxQty, party));
}

/** The stay's selection with the experience added to it. */
export function withExperience(
  selection: Selection,
  added: Added | null,
  childAges: (count: number) => number[]
): Selection {
  if (!added || selection.stays.length === 0) return selection;
  return {
    ...selection,
    seats: [
      ...selection.seats,
      {
        departureId: added.departureId,
        adults: added.adults,
        childAges: childAges(added.children),
      },
    ],
  };
}

/**
 * The extras ticked, as the API takes them. A per-person extra with no cap (half board,
 * `maxQty` unset) is for the whole party: it goes without `qty`, so the server counts the
 * stay's guests. Sending the box's `1` priced half board for one person. A capped
 * one keeps the number chosen (the server refuses a party above its cap).
 */
export function extraChoices(
  ticked: Record<string, number>,
  offerExtras: readonly Pick<OfferExtra, 'id' | 'pricingUnit' | 'maxQty'>[]
): Array<{ extraId: string; qty?: number }> {
  return Object.entries(ticked).map(([extraId, qty]) => {
    const extra = offerExtras.find((entry) => entry.id === extraId);
    const perPerson = extra?.pricingUnit === 'person' || extra?.pricingUnit === 'person_night';
    return perPerson && extra?.maxQty === null ? { extraId } : { extraId, qty };
  });
}

/** What each way to pay takes now. */
export function chargedNow(
  choice: PayChoice,
  quote: Pick<Quote, 'totalMinor' | 'deposit'>
): number {
  if (choice === 'full') return quote.totalMinor;
  if (choice === 'at_property') return 0;
  return Math.min(quote.deposit.amountMinor, quote.totalMinor);
}

/** What a way to pay settles, shown on its card: paying at the property settles the whole
 *  stay there, never « 0 » (what it takes now is in the summary). */
export function settledBy(choice: PayChoice, quote: Pick<Quote, 'totalMinor' | 'deposit'>): number {
  return choice === 'at_property' ? quote.totalMinor : chargedNow(choice, quote);
}

/** The conditions the guest agrees to. When paying at the property is the only way, no
 *  deposit is taken, so the deposit rule is not one of them. */
export function conditionsOf<P extends { kind: string }>(
  policies: readonly P[],
  choices: readonly PayChoice[]
): P[] {
  const noDeposit = choices.length > 0 && choices.every((option) => option === 'at_property');
  return policies.filter((policy) => !(noDeposit && policy.kind === 'deposit'));
}

/**
 * The terms the checkout shows: the server's for the selection; an API
 * from before it, which names none, gets the offer's policies as before.
 */
export function termsOf(
  answer: { terms?: Term[] } | null,
  policies: ReadonlyArray<{ kind: Term['kind']; text: string }>,
  choices: readonly PayChoice[]
): Term[] {
  if (answer?.terms) return answer.terms;
  return conditionsOf(policies, choices).map((policy) => ({ ...policy, items: null }));
}

/** Every country, named in the page's language and sorted, its flag first. */
export function countryChoices(locale: string): Array<{ code: string; label: string }> {
  const collator = new Intl.Collator(locale);
  return COUNTRY_CODES.map((code) => ({ code, name: countryName(code, locale) }))
    .sort((a, b) => collator.compare(a.name, b.name))
    .map(({ code, name }) => ({ code, label: `${countryFlag(code)} ${name}` }));
}
