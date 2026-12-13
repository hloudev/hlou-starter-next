/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { ApiTarget, CheckoutAnswer, Selection } from '../api';

import { BOOKING_ERRORS, BookingApiError, postBooking } from '../api';

/*
 * The one hold a guest has on a site, for both checkouts: the booking page
 * (`client/Checkout.tsx`, through `use-hold`) and a booking scope's book
 * island (`book.ts`). No React: the rule lives here once. The same nights and
 * seats reuse the live hold; another selection takes it over in the same call
 * (`replaces`), so the guest never holds twice and the nights are never free
 * in between; a booking made from it ends it.
 *
 * The hold outlives the page (`sessionStorage`, one slot per site and
 * environment, with what it holds): a reload on the same selection checks out
 * with it instead of holding a second time.
 *
 * A checkout whose answer never came may have booked. The same selection
 * sends the same hold again and the server answers the booking it made
 * (decision 399). Another selection must not book beside it: once the server
 * says that hold is gone, the next checkout first asks with it — which can
 * only answer the booking made from it or refuse, a hold that is gone books
 * nothing — and books the new selection only after a refusal.
 */

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

/** What a hold holds: extras are priced, never held. */
type HeldSelection = Pick<Selection, 'stays' | 'seats'>;

/**
 * The live hold: its id, what it holds (`holdKey`) and when it runs out (`''`: not
 * said). `lost`: a checkout with it got no answer, so it may be a booking already.
 */
export type Held = { id: string; key: string; expiresAt: string; lost?: true };

/** What the slot keeps: the live hold, and one that is gone and may have booked. */
type Kept = [held: Held | null, doubt: Held | null];

export type Holds = ReturnType<typeof createHolds>;

/* -------------------------------------------------------------------------- */
/*                                  FUNCTIONS                                 */
/* -------------------------------------------------------------------------- */

/** The nights and seats of a selection, as one comparable string. */
export function holdKey(selection: HeldSelection): string {
  return JSON.stringify([selection.stays, selection.seats]);
}

/** An API error's code; `NETWORK` when nothing came back. */
export function errorCode(error: unknown): string {
  return error instanceof BookingApiError ? error.code : 'NETWORK';
}

/** No answer came back (nothing, or a server error): the request may still have been done. */
function unanswered(error: unknown): boolean {
  const status = (error as { status?: number }).status ?? 0;
  return !status || status >= 500;
}

/** The guest's hold on the site `target` names. */
export function createHolds(target: ApiTarget) {
  const slot = `hl-jr-hold:${target.endpoint}|${target.buildId ?? ''}`;
  let held: Held | null = null;
  let doubt: Held | null = null;
  try {
    [held, doubt] = JSON.parse(sessionStorage.getItem(slot) ?? '[null,null]') as Kept;
  } catch {
    /* No storage (a private window, a server): the hold lives as long as the page. */
  }

  const save = () => {
    try {
      sessionStorage.setItem(slot, JSON.stringify([held, doubt] satisfies Kept));
    } catch {
      /* As above. */
    }
  };

  /** Lets go of the hold on this side: the server's copy runs out on its own. */
  const forget = () => {
    if (held?.lost) doubt = held;
    held = null;
    save();
  };

  /* Kept from before this page, and run out since. */
  if (held?.expiresAt && Date.parse(held.expiresAt) <= Date.now()) forget();

  /**
   * The hold on `selection`: the live one while it holds the same nights and
   * seats, else a new one that takes the live one over. A hold handed over
   * that the server no longer has (`HOLD_EXPIRED`) is forgotten; `afresh`
   * then holds the selection again, once, instead of saying so.
   */
  const take = async (selection: HeldSelection, afresh = false): Promise<Held> => {
    const key = holdKey(selection);
    if (held?.key === key) return held;
    const replaces = held?.id;
    try {
      const answer = await postBooking<{ holdId: string; expiresAt?: string }>(target, 'holds', {
        stays: selection.stays,
        seats: selection.seats,
        ...(replaces ? { replaces } : {}),
      });
      held = { id: answer.holdId, key, expiresAt: answer.expiresAt ?? '' };
      save();
      return held;
    } catch (error) {
      if (!replaces || errorCode(error) !== BOOKING_ERRORS.holdExpired) throw error;
      forget();
      if (!afresh) throw error;
      return take(selection);
    }
  };

  /**
   * Books what is held: `selection` with its extras, and `rest` (the guest,
   * the consent, the way to pay). The booking takes the hold with it; a
   * refusal keeps it, for the next try. A hold that is gone and may have
   * booked is asked first: its booking is the answer, and nothing more is booked.
   */
  const checkout = async (selection: Selection, rest: object): Promise<CheckoutAnswer> => {
    const send = (holdId: string | undefined, stays: unknown, seats: unknown) =>
      postBooking<CheckoutAnswer>(target, 'checkout', {
        holdId,
        stays,
        seats,
        extras: selection.extras,
        ...rest,
      });
    if (doubt) {
      const [stays, seats] = JSON.parse(doubt.key) as [unknown, unknown];
      try {
        const made = await send(doubt.id, stays, seats);
        /* It had booked: the hold taken since runs out on its own. */
        held = doubt = null;
        save();
        return made;
      } catch (error) {
        /* Still no answer: nothing is booked until one comes. */
        if (unanswered(error)) throw error;
        doubt = null;
        save();
      }
    }
    try {
      const answer = await send(held?.id, selection.stays, selection.seats);
      held = null;
      save();
      return answer;
    } catch (error) {
      if (held && unanswered(error)) {
        held = { ...held, lost: true };
        save();
      }
      throw error;
    }
  };

  return { held: () => held, take, forget, checkout };
}
