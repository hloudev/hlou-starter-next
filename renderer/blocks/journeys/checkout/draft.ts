/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { ApiTarget, Booking } from '../api';
import type { Added, Guest, PayChoice } from './logic';
import { createHolds, siteSlot, siteStorage } from './hold';

import { BOOKING_PARAM, BookingApiError, getBooking } from '../api';

/*
 * The booking a guest started and did not finish, kept on their device
 * (`localStorage`, one slot per site and environment) so that a reload, a
 * closed tab or a payment page left half-way never loses it: the checkout
 * fills itself again from it, and a `bookingResume` block offers to go back
 * to it. Like a cart, without a cart.
 *
 * Two kinds. `checkout`: the booking page's choices and the guest's details,
 * until the booking is made. `payment`: a booking made and sent to pay, until
 * the confirmation page sees it settled; it keeps only the confirmation link.
 *
 * It lasts at most `DRAFT_TTL_MS` (seven days) from its first save, whatever
 * the visits since, and never past the stay's or outing's first day, a day of
 * the property's calendar when the reader knows its time zone. `clearDraft`
 * drops it with the hold (the guest's « Tout effacer »), and a tab that hears
 * it (`onDraftCleared`) stops saving. A `payment` draft also goes once the
 * booking's own state says it no longer waits (`settlePaymentDraft`). The
 * consent box is never kept: it is asked again each time.
 * No React: the checkout, the confirmation and the resume block share it.
 */

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

/** What the draft is about, enough for the resume block to say it. */
export type DraftWhat = {
  unitTypeId?: string;
  experienceId?: string;
  /** The stay's check-in, or the outing's day (`YYYY-MM-DD`). */
  from: string;
  /** The stay's check-out; none for an outing. */
  to?: string;
  adults: number;
  children: number;
};

export type CheckoutDraft = {
  v: 1;
  kind: 'checkout';
  savedAt: string;
  /** The booking page with its query, path from the site's root. */
  href: string;
  /** The held selection the query names (`holdKey`): the choices below are for it. */
  key: string;
  what: DraftWhat;
  extras: Record<string, number>;
  added: Added | null;
  guest: Guest;
  choice: PayChoice | null;
};

export type PaymentDraft = {
  v: 1;
  kind: 'payment';
  savedAt: string;
  /** The confirmation page with its `?booking=` token. */
  href: string;
  what: DraftWhat;
};

export type Draft = CheckoutDraft | PaymentDraft;

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

/** A guest who typed nothing yet. */
export const EMPTY_GUEST: Guest = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  arrivalTime: '',
  message: '',
  nationality: '',
  dietary: '',
};

/** The longest a draft is kept (decided 2026-12-14): seven days. */
export const DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** The window event a draft change raises in this tab (`storage` tells the others). */
export const DRAFT_EVENT = 'hl-jr-draft';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const PAY_CHOICES: ReadonlySet<string> = new Set([
  'deposit',
  'full',
  'at_property',
  'bank_transfer',
]);
const GUEST_KEYS = Object.keys(EMPTY_GUEST) as Array<keyof Guest>;
/** The longest text a guest field keeps (the message is the long one). */
const TEXT_MAX = 2000;

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const count = (value: unknown, max = 100): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;

/** The device's day, `YYYY-MM-DD`. */
export function localDay(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/** A path on this site (`/…`), never another origin. */
function sitePath(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//');
}

function whatOf(value: unknown): DraftWhat | null {
  if (!isRecord(value) || typeof value.from !== 'string' || !DAY.test(value.from)) return null;
  if (value.to !== undefined && (typeof value.to !== 'string' || !DAY.test(value.to))) return null;
  if (!count(value.adults) || !count(value.children)) return null;
  const id = (key: 'unitTypeId' | 'experienceId') =>
    typeof value[key] === 'string' && value[key] ? { [key]: value[key] as string } : {};
  return {
    ...id('unitTypeId'),
    ...id('experienceId'),
    from: value.from,
    ...(value.to ? { to: value.to as string } : {}),
    adults: value.adults,
    children: value.children,
  };
}

function guestOf(value: unknown): Guest | null {
  if (!isRecord(value)) return null;
  const guest = {} as Guest;
  for (const key of GUEST_KEYS) {
    const text = value[key] ?? '';
    if (typeof text !== 'string') return null;
    guest[key] = text.slice(0, TEXT_MAX);
  }
  return guest;
}

function addedOf(value: unknown): Added | null {
  if (
    !isRecord(value) ||
    typeof value.experienceId !== 'string' ||
    typeof value.departureId !== 'string' ||
    !count(value.adults) ||
    !count(value.children)
  ) {
    return null;
  }
  return {
    experienceId: value.experienceId,
    departureId: value.departureId,
    adults: value.adults,
    children: value.children,
  };
}

function extrasOf(value: unknown): Record<string, number> | null {
  if (!isRecord(value)) return null;
  const extras: Record<string, number> = {};
  for (const [id, qty] of Object.entries(value)) {
    if (!count(qty, 1000)) return null;
    extras[id] = qty;
  }
  return extras;
}

/** A stored value as a draft, or `null` when it is not one (an old shape, a hand edit). */
export function draftOf(value: unknown): Draft | null {
  if (!isRecord(value) || value.v !== 1 || typeof value.savedAt !== 'string') return null;
  if (!sitePath(value.href)) return null;
  const what = whatOf(value.what);
  if (!what) return null;
  const base = { v: 1 as const, savedAt: value.savedAt, href: value.href, what };
  if (value.kind === 'payment') return { ...base, kind: 'payment' };
  if (value.kind !== 'checkout' || typeof value.key !== 'string') return null;
  const guest = guestOf(value.guest);
  const extras = extrasOf(value.extras);
  if (!guest || !extras) return null;
  const choice =
    typeof value.choice === 'string' && PAY_CHOICES.has(value.choice)
      ? (value.choice as PayChoice)
      : null;
  return {
    ...base,
    kind: 'checkout',
    key: value.key,
    extras,
    added: value.added === null ? null : addedOf(value.added),
    guest,
    choice,
  };
}

/** The day in `timeZone` (IANA), `YYYY-MM-DD`; the device's day for a zone it does not know. */
export function dayIn(timeZone: string, at: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(at);
    const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? '';
    const day = `${part('year')}-${part('month')}-${part('day')}`;
    return DAY.test(day) ? day : localDay(at);
  } catch {
    return localDay(at);
  }
}

/** Younger than the TTL at `now`, counted from its first save. */
function draftYoung(draft: Draft, now: Date): boolean {
  const saved = Date.parse(draft.savedAt);
  return Number.isFinite(saved) && now.getTime() - saved <= DRAFT_TTL_MS;
}

/**
 * Still worth keeping at `now`: younger than the TTL, its first day not past. The day
 * is the property's when `timeZone` names its zone (the offer's, or the snapshot's at
 * first paint); without it, the device's, which can be a day off for a guest far from
 * the property (JD1).
 */
export function draftAlive(draft: Draft, now: Date, timeZone?: string): boolean {
  if (!draftYoung(draft, now)) return false;
  return draft.what.from >= (timeZone ? dayIn(timeZone, now) : localDay(now));
}

/** The same draft as the one kept: its seven days go on, they do not start again. */
function sameDraft(kept: Draft, next: Draft): boolean {
  if (kept.kind !== next.kind) return false;
  /* A checkout draft is the guest's one booking in progress, whatever they pick next;
     a payment draft is one booking, named by its confirmation link. */
  return kept.kind === 'checkout' || kept.href === next.href;
}

/** The slot's raw value as a draft, or `null`; nothing is dropped. */
function keptDraft(
  storage: NonNullable<ReturnType<typeof siteStorage>>,
  slot: string
): Draft | null {
  try {
    const raw = storage.getItem(slot);
    return raw === null ? null : draftOf(JSON.parse(raw));
  } catch {
    return null;
  }
}

function announce(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DRAFT_EVENT));
}

/* -------------------------------------------------------------------------- */
/*                                  FUNCTIONS                                 */
/* -------------------------------------------------------------------------- */

/**
 * Drops every other draft of this origin that is no longer worth keeping (a preview
 * build's slot nobody opens again, a site left for good): a guest's details never stay
 * past the draft's life only because its page was not visited again.
 */
function sweepDrafts(storage: NonNullable<ReturnType<typeof siteStorage>>, own: string, now: Date) {
  try {
    const all = storage as Storage;
    const dead: string[] = [];
    for (let index = 0; index < all.length; index += 1) {
      const key = all.key(index);
      if (!key?.startsWith('hl-jr-draft:') || key === own) continue;
      let draft: Draft | null = null;
      try {
        draft = draftOf(JSON.parse(all.getItem(key) ?? ''));
      } catch {
        /* Not JSON: dropped below. */
      }
      /* Another site's time zone is not known here, and its day is never more than
         one behind the device's: a draft is swept a day late rather than a day early. */
      const alive =
        draft &&
        draftYoung(draft, now) &&
        draft.what.from >= localDay(new Date(now.getTime() - DAY_MS));
      if (!alive) dead.push(key);
    }
    dead.forEach((key) => all.removeItem(key));
  } catch {
    /* Blocked storage holds nothing to sweep. */
  }
}

/**
 * The guest's unfinished booking on the site `target` names, or `null`. One
 * too old, past its first day or not a draft is dropped as it is read.
 * `timeZone`: the property's, when the caller has it (`draftAlive`).
 */
export function readDraft(target: ApiTarget, now = new Date(), timeZone?: string): Draft | null {
  const storage = siteStorage();
  if (!storage) return null;
  const slot = siteSlot('draft', target);
  sweepDrafts(storage, slot, now);
  try {
    const raw = storage.getItem(slot);
    if (raw === null) return null;
    const draft = draftOf(JSON.parse(raw));
    if (draft && draftAlive(draft, now, timeZone)) return draft;
    storage.removeItem(slot);
  } catch {
    /* Blocked or not JSON: nothing kept. */
  }
  return null;
}

/**
 * Keeps `draft`. Its `savedAt` is the first save's: a draft already kept and still
 * young keeps its own, so the seven days count from the day the guest started, not
 * from each visit (the checkout saves again after every restore, L4d). A new draft,
 * or one after a clear, starts at `now`. Full or blocked storage keeps nothing.
 */
export function saveDraft(target: ApiTarget, draft: Draft, now = new Date()): void {
  try {
    const storage = siteStorage();
    if (!storage) return;
    const slot = siteSlot('draft', target);
    const kept = keptDraft(storage, slot);
    const savedAt =
      kept && sameDraft(kept, draft) && draftYoung(kept, now) ? kept.savedAt : now.toISOString();
    storage.setItem(slot, JSON.stringify({ ...draft, savedAt }));
  } catch {
    return;
  }
  announce();
}

/**
 * Forgets the guest's booking: the draft, and the hold (let go of here; the
 * next hold takes it over, `hold.ts`). `withHold: false` when a booking was
 * just made from it (the hold went with the booking).
 */
export function clearDraft(target: ApiTarget, { withHold = true } = {}): void {
  try {
    siteStorage()?.removeItem(siteSlot('draft', target));
  } catch {
    /* Blocked storage holds nothing to clear. */
  }
  if (withHold) createHolds(target).release();
  announce();
}

/** Calls `fn` when the draft changes, in this tab or another; returns the stop. */
export function onDraftChange(target: ApiTarget, fn: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const slot = siteSlot('draft', target);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === slot) fn();
  };
  window.addEventListener(DRAFT_EVENT, fn);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(DRAFT_EVENT, fn);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Calls `fn` when the draft is cleared, in this tab or another: a change that leaves
 * the slot empty. A checkout page stops saving on it, so a tab left open never brings
 * back what « Effacer » dropped elsewhere (L4e). Returns the stop.
 */
export function onDraftCleared(target: ApiTarget, fn: () => void): () => void {
  const slot = siteSlot('draft', target);
  return onDraftChange(target, () => {
    try {
      if (siteStorage()?.getItem(slot) == null) fn();
    } catch {
      /* Blocked storage keeps nothing: there is nothing to stop. */
    }
  });
}

/** A booking still waiting for its online payment: « Paiement en attente » is true. */
export function paymentWaits(booking: Pick<Booking, 'status' | 'transfer'>): boolean {
  return booking.status === 'pending_payment' && !booking.transfer;
}

/**
 * Asks the booking a `payment` draft names how it stands, and drops the draft once it
 * no longer waits for an online payment (paid, cancelled, run out, to be paid by
 * transfer) or is gone: the confirmation page does the same when it is opened, and a
 * guest who paid and closed the tab never opens it (L4c). Kept when the API cannot be
 * asked. Resolves `true` when the draft was dropped.
 */
export async function settlePaymentDraft(
  target: ApiTarget,
  draft: Draft,
  ask: (target: ApiTarget, path: string) => Promise<Booking> = getBooking<Booking>
): Promise<boolean> {
  if (draft.kind !== 'payment') return false;
  const token = new URL(draft.href, 'https://site.invalid').searchParams.get(BOOKING_PARAM);
  if (!token) return false;
  let settled: boolean;
  try {
    settled = !paymentWaits(await ask(target, `bookings/${encodeURIComponent(token)}`));
  } catch (error) {
    settled = error instanceof BookingApiError && error.status === 404;
  }
  if (!settled) return false;
  /* The answer took a while: only the draft that was asked about goes. */
  const storage = siteStorage();
  const kept = storage ? keptDraft(storage, siteSlot('draft', target)) : null;
  if (kept?.kind !== 'payment' || kept.href !== draft.href) return false;
  clearDraft(target, { withHold: false });
  return true;
}
