/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { BookFormInput, BookResult } from '../../state/book-bridge';
import type { CatalogEntry, LineItem, LinesValue } from '../../state/schema';
import type { ScopeStore } from '../../state/store';
import type { ApiTarget, CheckoutAnswer, Departure, Quote, QuoteLine, Selection } from './api';
import type { BookIslandConfig } from './island-props';
import type { JourneysMessages } from './messages';
import { BOOKING_ERRORS, BOOKING_PARAM, BookingApiError, getBooking, postBooking } from './api';
import { fill, isStayDay, money, plural, shiftDay } from './format';

import { registerBooker } from '../../state/book-bridge';

/*
 * A scope that books with Hlou Journeys (decision 396): the site's own
 * wizard — a stay or activity choice, dates, the party, extras, the way to
 * pay — drives the public booking API itself. Pure mapping first (the scope's
 * values → a selection), then the controller the book island starts: a live
 * quote in the scope's `quote` channel, and the booker the form calls on
 * submit (hold, then checkout). No React: the island is a one-line effect.
 */

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

/** What the scope's values ask for, before any departure is looked up. */
export type BookPlan = {
  kind: 'stay' | 'activity';
  /** The unit type (a stay) or the experience (an activity). */
  id: string;
  /** `YYYY-MM-DD`; `to` exclusive (a stay's check-out, the day after an activity's last). */
  from: string;
  to: string;
  adults: number;
  childAges: number[];
  /** How many of the unit type; 1 for an activity. */
  units: number;
  extras: Array<{ extraId: string; qty: number }>;
};

/** `quote.status`: `idle` while the scope names no complete selection. */
export type QuoteStatus = 'idle' | 'ready' | 'loading' | 'unavailable' | 'error';

/** The online payment the guest picked: `plan` × `method` → the API's. */
export type BookPayment = { method: 'online' | 'bank_transfer'; amount: 'deposit' | 'full' };

/** The guest as the checkout takes it, and the words beside it. */
export type BookGuest = {
  guest: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    whatsapp?: string;
    nationality?: string;
  };
  note: string;
  dietary: string;
};

export type BookingOptions = {
  store: ScopeStore;
  config: BookIslandConfig;
  target: ApiTarget;
  messages: JourneysMessages;
  locale: string;
  /** Follows the payment link or the confirmation page. */
  navigate: (href: string) => void;
  /** The page's URL, for an absolute `returnUrl`. */
  pageUrl: string;
  /** How long a change settles before it is quoted. */
  debounceMs?: number;
};

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

/** A change settles this long before the server prices it. */
export const QUOTE_DEBOUNCE_MS = 350;

/** The channel the quote is written to: `$state: 'quote.total'`. */
export const QUOTE_CHANNEL = 'quote';

/** The scope's boolean field a booking reads the guest's consent from when `book.terms` names none. */
export const TERMS_FIELD = 'terms';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* Form field keys, normalised (lower case, no `_`/`-`), that name a guest's part. */
const FIRST_NAME = new Set(['firstname', 'prenom', 'prénom', 'givenname']);
const LAST_NAME = new Set(['lastname', 'nom', 'familyname', 'surname']);
const FULL_NAME = new Set(['name', 'fullname', 'nomcomplet']);
const NOTE = new Set([
  'note',
  'notes',
  'message',
  'comment',
  'comments',
  'commentaire',
  'remarks',
  'remarques',
]);
const DIETARY = new Set(['dietary', 'diet', 'allergies', 'regime', 'régime']);

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A count ≥ 0, rounded down; anything else 0. */
function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalised(key: string): string {
  return key.toLowerCase().replace(/[_\-\s]/g, '');
}

/** A scope date value as `[from, to)`: a range's ends, or one day. */
function datesOf(value: unknown, kind: BookPlan['kind']): [string, string] | null {
  if (isStayDay(value)) return [value, shiftDay(value, 1)];
  if (!isRecord(value) || !isStayDay(value.from)) return null;
  if (!isStayDay(value.to))
    return kind === 'activity' ? [value.from, shiftDay(value.from, 1)] : null;
  if (value.to < value.from) return null;
  /* An activity's days are `[from, to)` (one day when they meet); a stay ends on its check-out. */
  if (kind === 'activity') {
    return [value.from, value.to > value.from ? value.to : shiftDay(value.from, 1)];
  }
  return value.to > value.from ? [value.from, value.to] : null;
}

/* -------------------------------------------------------------------------- */
/*                                   MAPPING                                  */
/* -------------------------------------------------------------------------- */

/**
 * The plan the scope's values name, or `null` while one is missing (no stay
 * picked, no dates, nobody). A record's `kind` comes from the catalog (the
 * `{ $journeys }` source); a record without one is a stay.
 */
export function bookPlanOf(
  read: (path: string) => unknown,
  catalog: Readonly<Record<string, CatalogEntry>>,
  config: Pick<
    BookIslandConfig,
    'stay' | 'dates' | 'adults' | 'children' | 'units' | 'extras' | 'childAge'
  >
): BookPlan | null {
  const id = text(read(config.stay));
  if (!id) return null;
  const kind = catalog[id]?.kind ?? 'stay';
  const dates = datesOf(read(config.dates), kind);
  const adults = count(read(config.adults));
  const children = count(read(config.children));
  if (!dates || adults + children === 0) return null;
  const extras: BookPlan['extras'] = [];
  const picked = config.extras ? read(config.extras) : null;
  if (isRecord(picked)) {
    for (const [extraId, qty] of Object.entries(picked)) {
      if (count(qty) > 0) extras.push({ extraId, qty: count(qty) });
    }
  }
  return {
    kind,
    id,
    from: dates[0],
    to: dates[1],
    adults,
    childAges: Array.from({ length: children }, () => config.childAge),
    units: kind === 'stay' && config.units ? Math.max(1, count(read(config.units))) : 1,
    extras,
  };
}

/**
 * The party across `units` stays, round robin: adults first, then the
 * children after them, so the stays fill evenly. Never more stays than
 * adults (each stay has one), and at least one.
 */
export function splitParty(
  adults: number,
  childAges: readonly number[],
  units: number
): Array<{ adults: number; childAges: number[] }> {
  const n = Math.max(1, Math.min(units, Math.max(1, adults)));
  const out = Array.from({ length: n }, () => ({ adults: 0, childAges: [] as number[] }));
  for (let i = 0; i < adults; i += 1) out[i % n]!.adults += 1;
  childAges.forEach((age, j) => out[(adults + j) % n]!.childAges.push(age));
  return out;
}

/** Every day of `[from, to)`. */
export function daysOf(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day < to && days.length < 31; day = shiftDay(day, 1)) days.push(day);
  return days;
}

/**
 * An activity's seats: on each day of the plan, the first departure with
 * room for the party (else the day's first). Days without a departure are
 * `missing`.
 */
export function seatsOf(
  plan: BookPlan,
  departures: readonly Departure[]
): { seats: Selection['seats']; missing: string[] } {
  const party = plan.adults + plan.childAges.length;
  const seats: Selection['seats'] = [];
  const missing: string[] = [];
  for (const day of daysOf(plan.from, plan.to)) {
    const onDay = departures
      .filter((departure) => departure.localDate === day)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const departure = onDay.find((entry) => entry.seatsLeft >= party) ?? onDay[0];
    if (!departure) missing.push(day);
    else seats.push({ departureId: departure.id, adults: plan.adults, childAges: plan.childAges });
  }
  return { seats, missing };
}

/** The selection a plan books: its stays, or its seats on the departures found. */
export function selectionOf(plan: BookPlan, departures: readonly Departure[] = []): Selection {
  const extras = plan.extras.map(({ extraId, qty }) => ({ extraId, qty }));
  if (plan.kind === 'activity')
    return { stays: [], seats: seatsOf(plan, departures).seats, extras };
  return {
    stays: splitParty(plan.adults, plan.childAges, plan.units).map((party) => ({
      unitTypeId: plan.id,
      checkIn: plan.from,
      checkOut: plan.to,
      ...party,
    })),
    seats: [],
    extras,
  };
}

/** `plan` (`deposit | full`) and `method` (`card | transfer`) → the checkout's payment. */
export function paymentOf(plan: unknown, method: unknown): BookPayment {
  return {
    method: method === 'transfer' ? 'bank_transfer' : 'online',
    amount: plan === 'full' ? 'full' : 'deposit',
  };
}

/**
 * The guest from the form's fields: the email, phone and country fields by
 * type, the names by key (`firstName`, `prenom`, `lastName`, `nom`; a single
 * `name` splits at its first space), a note and dietary needs by key. `null`
 * without a name or an email.
 */
export function guestOf(input: BookFormInput): BookGuest | null {
  let first = '';
  let last = '';
  let full = '';
  let email = '';
  let phone = '';
  let nationality = '';
  const notes: string[] = [];
  const dietary: string[] = [];
  for (const field of input.fields) {
    const value = input.values[field.key];
    const key = normalised(field.key);
    const typed = text(value);
    if (!typed) continue;
    if (field.type === 'email') email ||= typed;
    else if (field.type === 'phone') phone ||= typed;
    else if (field.type === 'country') nationality ||= typed.toUpperCase();
    else if (FIRST_NAME.has(key)) first ||= typed;
    else if (LAST_NAME.has(key)) last ||= typed;
    else if (FULL_NAME.has(key)) full ||= typed;
    else if (DIETARY.has(key)) dietary.push(typed);
    else if (NOTE.has(key)) notes.push(typed);
  }
  if (!first && full) {
    const space = full.indexOf(' ');
    first = space > 0 ? full.slice(0, space) : full;
    last ||= space > 0 ? full.slice(space + 1).trim() : full;
  }
  if (!first || !EMAIL.test(email)) return null;
  return {
    guest: {
      firstName: first.slice(0, 120),
      lastName: (last || first).slice(0, 120),
      email,
      ...(phone ? { phone, whatsapp: phone } : {}),
      ...(/^[A-Z]{2}$/.test(nationality) ? { nationality } : {}),
    },
    note: notes.join('\n'),
    dietary: dietary.join('\n'),
  };
}

/**
 * How much of an extra a quote line counts, in the unit the extra is priced
 * by (the line's key ends with it): « × 2 personnes », « 2 personnes × 3
 * nuits », « × 1 véhicule », « × 3 nuits »; an extra priced by the stay says
 * its number alone.
 */
export function extraDetail(
  line: Pick<QuoteLine, 'key' | 'params' | 'quantity'>,
  messages: Pick<JourneysMessages, 'people' | 'nights' | 'vehicles'>,
  locale: string
): string {
  const whole = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : fallback;
  const unit = line.key.split('.').pop() ?? '';
  const nights = whole(line.params.nights, 1);
  const qty = whole(line.params.qty, Math.max(1, Math.round(line.quantity / nights)));
  switch (unit) {
    case 'person':
      return `× ${plural(qty, messages.people, locale)}`;
    case 'person_night':
      return `${plural(qty, messages.people, locale)} × ${plural(nights, messages.nights, locale)}`;
    case 'vehicle':
      return `× ${plural(qty, messages.vehicles, locale)}`;
    case 'night':
      return qty > 1
        ? `${qty} × ${plural(nights, messages.nights, locale)}`
        : `× ${plural(nights, messages.nights, locale)}`;
    default:
      return `× ${qty}`;
  }
}

/**
 * The quote as the scope reads it (`quote.total`, `quote.deposit`,
 * `quote.balance`, `quote.stay`, `quote.tax`: money; `quote.lines`: every
 * line, `quote.extras`: the extras only, as `lines` values the summary draws;
 * `quote.status`). Lines are titled from the scope's catalog: a stay's
 * nights by its unit type, an extra by its name, an activity's seats by
 * its experience, the tourist tax by its words. An extra's line says its
 * own unit (`detail`, `extraDetail`), which the summary draws in place of
 * its one unit word.
 */
export function quoteChannel(
  status: QuoteStatus,
  quote: Quote | null,
  catalog: Readonly<Record<string, CatalogEntry>>,
  messages: Pick<JourneysMessages, 'taxLine' | 'people' | 'nights' | 'vehicles'>,
  locale = 'fr'
): Record<string, unknown> {
  if (!quote) {
    const none: LinesValue = { items: [], total: 0 };
    return {
      status,
      total: null,
      deposit: null,
      balance: null,
      stay: null,
      tax: null,
      lines: none,
      extras: none,
    };
  }
  const { currency } = quote;
  const moneyOf = (amount: number) => ({ amount, currency });
  const groups = new Map<string, LineItem>();
  for (const line of quote.lines) {
    if (line.amountMinor === 0) continue;
    const ref = (key: string) => String(line.params[key] ?? '');
    const [id, title, qty] =
      line.kind === 'night'
        ? [`night:${ref('unitTypeId')}`, catalog[ref('unitTypeId')]?.title ?? '', 1]
        : line.kind === 'extra'
          ? [`extra:${ref('extraId')}`, catalog[ref('extraId')]?.title ?? '', line.quantity]
          : line.kind === 'seat'
            ? [
                `seat:${ref('experienceId')}:${String(line.ref?.party ?? '')}`,
                catalog[ref('experienceId')]?.title ?? '',
                line.quantity,
              ]
            : [`tax:${line.key}`, messages.taxLine, line.quantity];
    const item = groups.get(id);
    if (item) {
      item.qty += qty;
      item.amount = (item.amount ?? 0) + line.amountMinor;
      /* Two lines in one row: no single count says both. */
      delete item.detail;
    } else {
      groups.set(id, {
        id,
        title,
        qty,
        unit: null,
        amount: line.amountMinor,
        ...(line.kind === 'extra' ? { detail: extraDetail(line, messages, locale) } : {}),
      });
    }
  }
  const items = [...groups.values()].map((item) => ({
    ...item,
    unit: item.qty > 0 && item.amount !== null ? Math.round(item.amount / item.qty) : null,
  }));
  const lines: LinesValue = { items, total: quote.totalMinor };
  /* The parts a summary draws on rows of their own: the stay (its nights,
     or an activity's seats), the extras as lines, and the tax. */
  const sum = (prefixes: string[]) =>
    items
      .filter((item) => prefixes.some((prefix) => item.id.startsWith(prefix)))
      .reduce((total, item) => total + (item.amount ?? 0), 0);
  const extraItems = items.filter((item) => item.id.startsWith('extra:'));
  const tax = sum(['tax:']);
  return {
    status,
    total: moneyOf(quote.totalMinor),
    deposit: moneyOf(Math.min(quote.deposit.amountMinor, quote.totalMinor)),
    balance: moneyOf(quote.balance.amountMinor),
    stay: moneyOf(sum(['night:', 'seat:'])),
    tax: tax > 0 ? moneyOf(tax) : null,
    lines,
    extras: { items: extraItems, total: sum(['extra:']) } satisfies LinesValue,
  };
}

/** What the form says for a booking's code, in the Journeys words (FR/EN/AR). */
export function bookErrorText(
  code: string,
  messages: JourneysMessages,
  amount: string | null = null
): string {
  switch (code) {
    case BOOKING_ERRORS.priceChanged:
      return amount
        ? `${messages.priceChangedTitle} ${fill(messages.priceChangedLead, { amount })}`
        : messages.priceChangedTitle;
    case BOOKING_ERRORS.unavailable:
      return `${messages.goneTitle} ${messages.goneLead}`;
    case BOOKING_ERRORS.holdExpired:
      return `${messages.expiredTitle} ${messages.expiredLead}`;
    case BOOKING_ERRORS.notOpen:
      return `${messages.state.soonTitle}. ${messages.state.soonBody}`;
    case BOOKING_ERRORS.closed:
      return `${messages.state.closedTitle}. ${messages.state.closedBody}`;
    case BOOKING_ERRORS.termsNotAccepted:
      return messages.termsRequired;
    case 'NOTHING':
      return messages.nothingChosen;
    default:
      return messages.error;
  }
}

/** `base` with `params` in its query (a site path, or this page when empty). */
export function withQuery(base: string, params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const search = query.toString();
  if (!search) return base;
  const cut = base.includes('#') ? base.indexOf('#') : base.length;
  const path = base.slice(0, cut);
  return `${path}${path.includes('?') ? '&' : '?'}${search}${base.slice(cut)}`;
}

function errorCode(error: unknown): string {
  return error instanceof BookingApiError ? error.code : 'NETWORK';
}

/* -------------------------------------------------------------------------- */
/*                                 CONTROLLER                                 */
/* -------------------------------------------------------------------------- */

/**
 * Starts a booking scope's book island: keeps the `quote` channel current
 * (debounced after every change, `POST quote`), and takes the form's
 * bookings — hold, then checkout (a lost hold is taken again once), then
 * the payment link or the confirmation page (`?booking=`). A failure tells
 * the scope (`failed`, with its code) and answers the form with its words.
 * The hold outlives a failed checkout: the next booking of the same nights
 * and seats checks out with it, and another selection takes it over
 * (`replaces`), so the guest never holds twice. The guest's consent
 * (`acceptPolicies`) is read from the scope: `book.terms`, else its boolean
 * field `terms`; a scope with neither sends `true`, as before the path
 * existed. Returns the stop.
 */
export function startBooking(options: BookingOptions): () => void {
  const { store, config, target, messages, locale } = options;
  const catalog = store.def.catalog;
  const debounceMs = options.debounceMs ?? QUOTE_DEBOUNCE_MS;
  const departures = new Map<string, Promise<Departure[]>>();
  let live = true;
  let booking = false;
  let lastKey: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let seq = 0;
  /* The last quote and the selection it priced. */
  let priced: { key: string; quote: Quote } | null = null;
  /* The live hold and what it holds: kept after a failed checkout, given back
     when the selection changes (`replaces`), forgotten once it books or is lost. */
  let held: { id: string; key: string } | null = null;
  /* Where the guest's consent is read: the path named, else the scope's own `terms` box. */
  const termsPath =
    config.terms ??
    (store.def.fields.some((field) => field.key === TERMS_FIELD && field.type === 'boolean')
      ? TERMS_FIELD
      : null);

  const put = (status: QuoteStatus, quote: Quote | null) =>
    store.put(QUOTE_CHANNEL, quoteChannel(status, quote, catalog, messages, locale));

  const planNow = () => bookPlanOf(store.read, catalog, config);

  /** An activity's departures over the plan's days (one request per experience and range). */
  const departuresFor = (plan: BookPlan): Promise<Departure[]> => {
    const key = `${plan.id}|${plan.from}|${plan.to}`;
    let pending = departures.get(key);
    if (!pending) {
      pending = getBooking<{ departures: Departure[] }>(
        target,
        `experiences/${plan.id}/departures`,
        {
          from: plan.from,
          to: plan.to,
        }
      ).then((data) => data.departures);
      pending.catch(() => departures.delete(key));
      departures.set(key, pending);
    }
    return pending;
  };

  /** The plan's selection, or a code when it cannot be booked as asked. */
  const selectionFor = async (plan: BookPlan): Promise<Selection | string> => {
    if (plan.kind === 'stay') return selectionOf(plan);
    const found = seatsOf(plan, await departuresFor(plan));
    if (found.missing.length > 0 || found.seats.length === 0) return BOOKING_ERRORS.unavailable;
    return { stays: [], seats: found.seats, extras: plan.extras };
  };

  const quoteOf = (selection: Selection) =>
    postBooking<{ quote: Quote }>(target, 'quote', {
      stays: selection.stays,
      seats: selection.seats,
      extras: selection.extras,
      locale,
    }).then((data) => data.quote);

  const refresh = async (plan: BookPlan, key: string, mine: number) => {
    try {
      const selection = await selectionFor(plan);
      if (!live || mine !== seq) return;
      if (typeof selection === 'string') return put('unavailable', null);
      const quote = await quoteOf(selection);
      if (!live || mine !== seq) return;
      priced = { key, quote };
      put(quote.ok ? 'ready' : 'unavailable', quote);
    } catch (error) {
      if (!live || mine !== seq) return;
      put(errorCode(error) === BOOKING_ERRORS.unavailable ? 'unavailable' : 'error', null);
    }
  };

  const onChange = () => {
    if (booking) return;
    const plan = planNow();
    const key = plan ? JSON.stringify(plan) : '';
    if (key === lastKey) return;
    lastKey = key;
    clearTimeout(timer);
    seq += 1;
    if (!plan) return put('idle', null);
    put('loading', priced?.quote ?? null);
    const mine = seq;
    timer = setTimeout(() => void refresh(plan, key, mine), debounceMs);
  };

  /**
   * The hold a checkout of `selection` names: the live one while it holds the
   * same nights and seats, else a new one that takes the live one over. A live
   * hold the server no longer knows is forgotten, and the selection held afresh.
   */
  const holdFor = async (selection: Selection): Promise<string> => {
    const key = JSON.stringify([selection.stays, selection.seats]);
    if (held?.key === key) return held.id;
    const take = (replaces?: string) =>
      postBooking<{ holdId: string }>(target, 'holds', {
        stays: selection.stays,
        seats: selection.seats,
        ...(replaces ? { replaces } : {}),
      });
    let answer: { holdId: string };
    try {
      answer = await take(held?.id);
    } catch (error) {
      if (!held || errorCode(error) !== BOOKING_ERRORS.holdExpired) throw error;
      held = null;
      answer = await take();
    }
    held = { id: answer.holdId, key };
    return answer.holdId;
  };

  const fail = (code: string, amount: string | null = null): BookResult => {
    store.emit('failed', code);
    return { ok: false, code, message: bookErrorText(code, messages, amount) };
  };

  const book = async (input: BookFormInput): Promise<BookResult> => {
    const plan = planNow();
    if (!plan) return fail('NOTHING');
    const who = guestOf(input);
    if (!who) return fail('GUEST');
    const read = (path: string | undefined) => (path ? store.read(path) : undefined);
    const note = [text(read(config.note)), who.note].filter(Boolean).join('\n');
    const dietary = [text(read(config.dietary)), who.dietary].filter(Boolean).join('\n');
    /* Read before the scope forgets the booking (`submitted`). */
    const payment = paymentOf(read(config.plan), read(config.method));
    const acceptPolicies = termsPath ? store.read(termsPath) === true : true;
    booking = true;
    try {
      const selection = await selectionFor(plan);
      if (typeof selection === 'string') return fail(selection);
      const key = JSON.stringify(plan);
      const quote = priced?.key === key ? priced.quote : await quoteOf(selection);
      if (!quote.ok) {
        put('unavailable', quote);
        return fail(BOOKING_ERRORS.unavailable);
      }
      const checkout = (holdId: string) =>
        postBooking<CheckoutAnswer>(target, 'checkout', {
          holdId,
          stays: selection.stays,
          seats: selection.seats,
          extras: selection.extras,
          guest: who.guest,
          ...(who.guest.nationality ? { nationality: who.guest.nationality } : {}),
          ...(note ? { guestNote: note.slice(0, 2_000) } : {}),
          ...(dietary ? { dietary: dietary.slice(0, 500) } : {}),
          locale,
          acceptPolicies,
          payment,
          returnUrl: new URL(config.confirmationHref, options.pageUrl).href,
          quotedTotalMinor: quote.totalMinor,
        });
      let answer: CheckoutAnswer;
      try {
        answer = await checkout(await holdFor(selection));
      } catch (error) {
        /* A hold lost on the way (expired, or not the one asked): take it again, once. */
        const code = errorCode(error);
        if (code !== BOOKING_ERRORS.holdExpired && code !== BOOKING_ERRORS.holdMismatch) {
          throw error;
        }
        held = null;
        answer = await checkout(await holdFor(selection));
      }
      /* Booked: the hold is the reservation's now. */
      held = null;
      store.submitted();
      if (answer.payment.link) {
        options.navigate(answer.payment.link);
        return { ok: true };
      }
      const base =
        answer.booking.bookingMode === 'request' && config.requestHref
          ? config.requestHref
          : config.confirmationHref;
      options.navigate(
        withQuery(base, {
          [BOOKING_PARAM]: answer.token,
          /* The booking's short code, for a landing page that shows it (`fromQuery: 'ref'`). */
          ref: answer.booking.code || undefined,
          method: payment.method === 'bank_transfer' ? 'transfer' : undefined,
          payment: answer.payment.error ? 'failed' : undefined,
        })
      );
      return { ok: true };
    } catch (error) {
      const code = errorCode(error);
      const details = error instanceof BookingApiError ? error.details : null;
      const changed = details?.quote;
      if (code === BOOKING_ERRORS.priceChanged && isRecord(changed)) {
        const quote = changed as unknown as Quote;
        priced = { key: JSON.stringify(plan), quote };
        put('ready', quote);
        return fail(code, money(quote.totalMinor, quote.currency, locale));
      }
      if (code === BOOKING_ERRORS.unavailable) put('unavailable', priced?.quote ?? null);
      return fail(code);
    } finally {
      booking = false;
      lastKey = null;
      onChange();
    }
  };

  const unsubscribe = store.subscribe(onChange);
  const release = registerBooker(store.id, book);
  onChange();
  return () => {
    live = false;
    clearTimeout(timer);
    unsubscribe();
    release();
  };
}
