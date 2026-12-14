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
 * The hold outlives the page and the tab (`localStorage`, one slot per site
 * and environment, with what it holds): a reload, or the guest coming back
 * later in another tab, checks out with it instead of holding a second time,
 * so their own hold never makes the last room look taken. The slot is read
 * again before each call, so two tabs agree on the live hold.
 *
 * `release` (the guest clearing their booking, `draft.ts`) lets go of it on
 * this side but keeps its bare id until it runs out: the next hold takes it
 * over (`replaces`), so clearing and starting again never waits on it.
 *
 * A checkout whose answer never came may have booked. The same selection
 * sends the same hold again and the server answers the booking it made
 *. Another selection must not book beside it: once the server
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

/** A hold let go of on this side (`release`): only its id, until it runs out. */
type Released = { id: string; expiresAt: string };

/**
 * What the slot keeps: the live hold, one that is gone and may have booked, and
 * one the guest cleared that the next hold takes over.
 */
type Kept = [held: Held | null, doubt: Held | null, released?: Released | null];

export type Holds = ReturnType<typeof createHolds>;

/* -------------------------------------------------------------------------- */
/*                                  FUNCTIONS                                 */
/* -------------------------------------------------------------------------- */

/** The browser's `localStorage`, or `null` (a private window that blocks it, a server). */
export function siteStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The slot of `name` for the site and environment `target` names. */
export function siteSlot(name: string, target: ApiTarget): string {
  return `hl-jr-${name}:${target.endpoint}|${target.buildId ?? ''}`;
}

/** Still running at `now`: no time said counts as running. */
const running = (expiresAt: string, now = Date.now()) => !expiresAt || Date.parse(expiresAt) > now;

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
  const slot = siteSlot('hold', target);
  let held: Held | null = null;
  let doubt: Held | null = null;
  let released: Released | null = null;

  /* What the slot holds now (another tab may have changed it). No storage (a
     private window, a server): the hold lives as long as the page. */
  /* Storage that failed once (full, or blocked half-way) is not read again: what this
     page knows is then the truth, or a write that did not land would bring back the hold
     before it at every read. */
  let deaf = false;
  const load = () => {
    const storage = siteStorage();
    if (!storage || deaf) return;
    let raw: string | null;
    try {
      raw = storage.getItem(slot);
    } catch {
      deaf = true;
      return;
    }
    try {
      const kept = JSON.parse(raw ?? '[null,null,null]') as Kept;
      [held, doubt] = kept;
      released = kept[2] ?? null;
    } catch {
      held = doubt = released = null;
    }
    if (released && !running(released.expiresAt)) released = null;
  };

  const save = () => {
    try {
      const storage = siteStorage();
      if (!held && !doubt && !released) storage?.removeItem(slot);
      else storage?.setItem(slot, JSON.stringify([held, doubt, released] satisfies Kept));
    } catch {
      deaf = true;
    }
  };

  /**
   * Lets go of the hold on this side: the server's copy runs out on its own. Only
   * the one this page knew: one another tab took since is that tab's.
   */
  const forget = () => {
    const mine = held?.id;
    load();
    if (!held || held.id !== mine) return;
    if (held.lost) doubt = held;
    held = null;
    save();
  };

  /**
   * The guest cleared their booking: nothing of it stays but the hold's bare id,
   * which the next hold takes over. A doubt stays (no guest data in it): a
   * checkout that may have booked must still be asked before booking again.
   */
  const release = () => {
    load();
    if (held?.lost) doubt = held;
    else if (held) released = { id: held.id, expiresAt: held.expiresAt };
    held = null;
    save();
  };

  load();
  /* Kept from before this page, and run out since. A hold that runs out while the
     page is open is the page's to say (`HOLD_EXPIRED`, the checkout's clock). */
  /* `load` wrote `held` (TypeScript cannot see it through the closure). */
  const before = held as Held | null;
  if (before?.expiresAt && !running(before.expiresAt)) {
    if (before.lost) doubt = before;
    held = null;
  }
  save();

  /**
   * The hold on `selection`: the live one while it holds the same nights and
   * seats, else a new one that takes the live one over. A hold handed over
   * that the server no longer has (`HOLD_EXPIRED`) is forgotten; `afresh`
   * then holds the selection again, once, instead of saying so.
   */
  const take = async (selection: HeldSelection, afresh = false): Promise<Held> => {
    load();
    const key = holdKey(selection);
    if (held?.key === key) return held;
    /* A hold the guest cleared is taken over too, but quietly: they never saw it. */
    const quiet = !held && released !== null;
    const replaces = held?.id ?? released?.id;
    try {
      const answer = await postBooking<{ holdId: string; expiresAt?: string }>(target, 'holds', {
        stays: selection.stays,
        seats: selection.seats,
        ...(replaces ? { replaces } : {}),
      });
      held = { id: answer.holdId, key, expiresAt: answer.expiresAt ?? '' };
      released = null;
      save();
      return held;
    } catch (error) {
      if (!replaces || errorCode(error) !== BOOKING_ERRORS.holdExpired) throw error;
      if (quiet) {
        released = null;
        save();
        return take(selection);
      }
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
    load();
    const send = (holdId: string | undefined, stays: unknown, seats: unknown) =>
      postBooking<CheckoutAnswer>(target, 'checkout', {
        holdId,
        stays,
        seats,
        extras: selection.extras,
        ...rest,
      });
    /* A doubt whose key does not read (a slot edited by hand) names nothing to ask about. */
    let asked: [unknown, unknown] | null = null;
    try {
      asked = doubt ? (JSON.parse(doubt.key) as [unknown, unknown]) : null;
    } catch {
      doubt = null;
    }
    if (doubt && asked) {
      const [stays, seats] = asked;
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

  return {
    held: () => {
      load();
      return held;
    },
    take,
    forget,
    release,
    checkout,
  };
}
