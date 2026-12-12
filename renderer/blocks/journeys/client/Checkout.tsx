'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { ReactElement, ReactNode } from 'react';
import type {
  CheckoutAnswer,
  Departure,
  Offer,
  OfferExperience,
  OfferExtra,
  Quote,
  Selection,
  Term,
} from '../api';
import type { View } from './shared';
import { ConfirmationView } from './Confirmation';
import { childAgesFor, childUnder, quoteLines } from './Details';
import {
  agesOf,
  guestsText,
  hrefWith,
  Icon,
  moneyOf,
  Pending,
  Photo,
  Problem,
  searchOf,
  searchParams,
  StateCard,
  Stepper,
  StepRow,
  useOffer,
  useQuery,
} from './shared';

import { COUNTRY_CODES, countryFlag, countryName } from '../../../contracts/country-format';
import { BOOKING_ERRORS, BOOKING_PARAM, BookingApiError, getBooking, postBooking } from '../api';
import { clock, dayRange, dayWeek, departureTime, fill, plural, shiftDay } from '../format';

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

export type PayChoice = 'deposit' | 'full' | 'at_property' | 'bank_transfer';

type Phase =
  | { kind: 'loading' }
  | { kind: 'ready'; holdId: string; expiresAt: string }
  | { kind: 'gone'; alternatives: Array<{ checkIn: string; checkOut: string }> }
  | { kind: 'expired' }
  | { kind: 'failed' }
  | { kind: 'handoff'; link: string; amountMinor: number };

/** An experience added to the stay: its departure and who goes. */
type Added = {
  experienceId: string;
  departureId: string;
  adults: number;
  children: number;
};

/** A departure the stay's checkout offers, with its experience. */
type Offered = Departure & { experience: OfferExperience };

type Guest = {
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

/** The most a dietary line holds (the API's own limit). */
const DIETARY_MAX = 500;

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

/** The hold's last minutes, said in `--site-error` (JD answer 7). */
const HOLD_WARNING_MINUTES = 3;
/** A stepper's clicks settle before the hold is taken again. */
const REHOLD_DELAY_MS = 350;
/** An extra ticked or a nationality picked settles before the server prices it (`book.ts` waits as long). */
export const QUOTE_DELAY_MS = 350;
const TICK_MS = 15_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WALL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

/**
 * The selection the query names: a stay (`unit`, dates, guests) or seats (`departure`,
 * `adults`, `kids`: children counted, each as the property's child cut-off).
 */
function selectionOf(query: URLSearchParams | null, offer: Offer | null): Selection | null {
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
function chargedNow(choice: PayChoice, quote: Pick<Quote, 'totalMinor' | 'deposit'>): number {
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
function countryChoices(locale: string): Array<{ code: string; label: string }> {
  const collator = new Intl.Collator(locale);
  return COUNTRY_CODES.map((code) => ({ code, name: countryName(code, locale) }))
    .sort((a, b) => collator.compare(a.name, b.name))
    .map(({ code, name }) => ({ code, label: `${countryFlag(code)} ${name}` }));
}

/** Dates gone, with the free ones nearby the API names. */
function goneOf(details: Record<string, unknown> | null): Phase {
  const alternatives = details?.alternatives;
  return {
    kind: 'gone',
    alternatives: Array.isArray(alternatives)
      ? (alternatives as Array<{ checkIn: string; checkOut: string }>)
      : [],
  };
}

function errorCode(error: unknown): string {
  return error instanceof BookingApiError ? error.code : 'NETWORK';
}

/* -------------------------------------------------------------------------- */
/*                                 COMPONENTS                                 */
/* -------------------------------------------------------------------------- */

/**
 * Who goes on the experience added to the stay: adults and
 * children under the property's cut-off, the stay's party to start with, within the
 * seats the departure has left.
 */
function ExperienceParty({
  view,
  added,
  under,
  room,
  onChange,
  onRemove,
}: {
  view: View;
  added: Added;
  under: number;
  room: number;
  onChange: (next: Added) => void;
  onRemove: () => void;
}): ReactElement {
  const { messages: m } = view;
  return (
    <div className="hl-jr-grid2">
      <StepRow
        view={view}
        label={m.adultsLabel}
        value={added.adults}
        min={1}
        max={Math.max(1, room - added.children)}
        onChange={(adults) => onChange({ ...added, adults })}
      />
      <StepRow
        view={view}
        label={fill(m.childrenUnder, { under })}
        value={added.children}
        min={0}
        max={Math.max(0, room - added.adults)}
        onChange={(children) => onChange({ ...added, children })}
      />
      <button type="button" className="hl-jr-link" onClick={onRemove}>
        {m.experienceRemove}
      </button>
    </div>
  );
}

/** A numbered section of the one-page checkout (« 01 Le séjour »). */
function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="hl-jr-sec">
      <h2 className="hl-jr-sec__title">
        <i>{String(n).padStart(2, '0')}</i>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A text field drawn like the form's other inputs: the label above, the error under. */
function Field({
  id,
  label,
  value,
  onChange,
  error,
  type = 'text',
  autoComplete,
  wide,
  multiline,
  hint,
  maxLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  type?: string;
  autoComplete?: string;
  wide?: boolean;
  multiline?: boolean;
  /** A line under the field, read with it. */
  hint?: string;
  maxLength?: number;
}): ReactElement {
  const described = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean);
  const props = {
    id,
    value,
    maxLength,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': described.length ? described.join(' ') : undefined,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  };
  return (
    <div className={wide ? 'hl-jr-input hl-jr-input--wide' : 'hl-jr-input'}>
      <label className="hl-jr-label" htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea rows={2} {...props} />
      ) : (
        <input type={type} autoComplete={autoComplete} {...props} />
      )}
      {hint ? (
        <p id={`${id}-hint`} className="hl-jr-soft">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="hl-jr-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * `bookingCheckout` (JD 9E–9I, 13L): one page, five numbered sections — the
 * stay, extras, the guest, the policies, the way to pay — beside a summary
 * that always ends with what is charged now and what is left on site, and a
 * button that carries the amount (« Payer 240 TND »). The nights are held 15
 * minutes from the moment the page opens (`POST /holds`): the time shows as a
 * clock time, the last three minutes in `--site-error`. A changed price
 * (`PRICE_CHANGED`) shows the new total and asks again; a lost hold offers to
 * hold again; dates gone offer the free ones nearby.
 */
export function CheckoutView({ view }: { view: View }): ReactElement {
  const { messages: m, locale, target } = view;
  const { offer, failed } = useOffer(view);
  const query = useQuery();
  const queryText = query?.toString() ?? null;
  const base = useMemo(
    () => selectionOf(queryText === null ? null : new URLSearchParams(queryText), offer),
    [queryText, offer]
  );
  const [added, setAdded] = useState<Added | null>(null);
  const selection = useMemo(
    () => (base && offer ? withExperience(base, added, (n) => childAgesFor(n, offer)) : base),
    [base, added, offer]
  );
  const selectionKey = selection ? JSON.stringify([selection.stays, selection.seats]) : '';
  const [offered, setOffered] = useState<Offered[] | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  /* The live hold, given back when the selection changes (`replaces`). */
  const holdRef = useRef<string | null>(null);
  /* What the live hold holds (`selectionKey`'s shape): the checkout waits until it matches. */
  const heldKey = useRef('');
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [extras, setExtras] = useState<Record<string, number>>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  /* The price did not come back: said, with a way to ask again (`quoteAsk`). */
  const [quoteFailed, setQuoteFailed] = useState(false);
  const [quoteAsk, setQuoteAsk] = useState(0);
  /* The selection the last quote request priced: its first price is asked at once. */
  const quotedKey = useRef<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [guest, setGuest] = useState<Guest>({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    arrivalTime: '',
    message: '',
    nationality: '',
    dietary: '',
  });
  /* The server's answer on the terms; `undefined` from an older API. */
  const [quoteTerms, setQuoteTerms] = useState<Term[] | undefined>(undefined);
  const [agree, setAgree] = useState(false);
  const [choice, setChoice] = useState<PayChoice | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  /* The experience whose seats went while it was being added (its name). */
  const [seatGone, setSeatGone] = useState('');
  const addedName = useRef('');
  const [clockNow, setClockNow] = useState(() => Date.now());

  const unit = offer?.unitTypes.find((entry) => entry.id === selection?.stays[0]?.unitTypeId);
  const experienceId = query?.get('experience') ?? '';
  const experience = offer?.experiences.find((entry) => entry.id === experienceId);
  const addedExperience = offer?.experiences.find((entry) => entry.id === added?.experienceId);
  /* Either part on request makes the whole booking a request. */
  const request =
    (unit ?? experience)?.bookingMode === 'request' || addedExperience?.bookingMode === 'request';
  const extraList = useMemo(
    () => extraChoices(extras, offer?.extras ?? []),
    [extras, offer?.extras]
  );
  /* Meals are in the booking: the kitchen wants to know what the guests eat (decision 397). */
  const withBoard = (offer?.extras ?? []).some(
    (extra) => extra.kind === 'board' && (extras[extra.id] ?? 0) > 0
  );

  /*
   * Hold the nights (or seats) as the page opens, again on demand, and again when an
   * experience joins the stay: the live hold is given back in the same call
   * (`replaces`), so the nights are never free in between and the time stays the same.
   * Calls run one after another, each with the hold the last one left.
   */
  const hold = useCallback(
    (next: Selection) => {
      if (!target) return;
      const key = JSON.stringify([next.stays, next.seats]);
      queue.current = queue.current.then(async () => {
        const replaces = holdRef.current;
        /* Already held as asked (the checkout flushed it before the timer fired). */
        if (replaces && heldKey.current === key) return;
        if (!replaces) setPhase({ kind: 'loading' });
        try {
          const held = await postBooking<{ holdId: string; expiresAt: string }>(target, 'holds', {
            stays: next.stays,
            seats: next.seats,
            ...(replaces ? { replaces } : {}),
          });
          holdRef.current = held.holdId;
          heldKey.current = key;
          setPhase({ kind: 'ready', holdId: held.holdId, expiresAt: held.expiresAt });
        } catch (error) {
          const code = errorCode(error);
          const details = error instanceof BookingApiError ? error.details : null;
          if (replaces && code === BOOKING_ERRORS.unavailable && details?.departureId) {
            /* The experience's seats went; the stay's hold still stands. */
            setAdded(null);
            setSeatGone(addedName.current);
            return;
          }
          holdRef.current = null;
          heldKey.current = '';
          if (code === BOOKING_ERRORS.holdExpired) {
            setPhase({ kind: 'expired' });
          } else if (code === BOOKING_ERRORS.unavailable) {
            setPhase(goneOf(details));
          } else {
            setPhase({ kind: 'failed' });
          }
        }
      });
    },
    [target]
  );

  useEffect(() => {
    if (offer?.bookings !== 'open' || !selectionKey) return;
    const next = selection;
    if (!next) return;
    /* The first hold at once; a change once the steppers settle. */
    const timer = window.setTimeout(() => hold(next), holdRef.current ? REHOLD_DELAY_MS : 0);
    return () => window.clearTimeout(timer);
  }, [offer?.bookings, selectionKey, hold]); // eslint-disable-line react-hooks/exhaustive-deps

  /* The experiences leaving during the stay, with seats left. */
  const stayRange = base?.stays[0] ? `${base.stays[0].checkIn}|${base.stays[0].checkOut}` : '';
  useEffect(() => {
    if (!target || !offer || offer.bookings !== 'open' || !stayRange) return;
    const [checkIn, checkOut] = stayRange.split('|') as [string, string];
    let live = true;
    void Promise.all(
      offer.experiences.map((entry) =>
        getBooking<{ departures: Departure[] }>(target, `experiences/${entry.id}/departures`, {
          from: checkIn,
          to: shiftDay(checkOut, 1),
        }).then(
          (data) => data.departures.map((row) => ({ ...row, experience: entry })),
          () => [] as Offered[]
        )
      )
    ).then((lists) => {
      if (!live) return;
      setOffered(
        lists
          .flat()
          .filter((row) => row.seatsLeft > 0)
          .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      );
    });
    return () => {
      live = false;
    };
  }, [target, offer, stayRange]);

  /* The server's price for the selection, the extras picked and the guest's nationality
     (the tourist tax), with the terms it shows. A selection's first price, and a retry,
     are asked at once; a change of extras or nationality once the clicks settle, so a
     guest ticking three boxes asks once. A failure says so and offers to ask again. */
  const nationality = guest.nationality;
  useEffect(() => {
    if (!target || !selectionKey || offer?.bookings !== 'open') return;
    const [stays, seats] = JSON.parse(selectionKey) as [Selection['stays'], Selection['seats']];
    let live = true;
    const first = quotedKey.current !== selectionKey;
    quotedKey.current = selectionKey;
    const timer = window.setTimeout(
      () => {
        postBooking<{ quote: Quote; terms?: Term[] }>(target, 'quote', {
          stays,
          seats,
          extras: extraList,
          locale,
          ...(nationality ? { nationality } : {}),
        }).then(
          (data) => {
            if (!live) return;
            setQuote(data.quote);
            setQuoteTerms(data.terms);
            setQuoteFailed(false);
          },
          () => {
            if (!live) return;
            setQuote(null);
            setQuoteFailed(true);
          }
        );
      },
      first ? 0 : QUOTE_DELAY_MS
    );
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [target, selectionKey, extraList, offer?.bookings, nationality, locale, quoteAsk]);
  const countries = useMemo(() => countryChoices(locale), [locale]);

  /* The hold's clock: the last minutes, then « no longer held ». */
  const expiresAt = phase.kind === 'ready' ? phase.expiresAt : null;
  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setInterval(() => {
      const tick = Date.now();
      if (tick >= Date.parse(expiresAt)) {
        holdRef.current = null;
        setPhase({ kind: 'expired' });
      } else setClockNow(tick);
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  /* A confirmation page that is also this page (`?booking=`). */
  if (query?.get(BOOKING_PARAM)) return <ConfirmationView view={view} />;
  if (!target) return <Pending rows={4} />;
  if (failed) return <Problem view={view} text={m.error} />;
  if (!offer || !query) return <Pending rows={4} />;
  if (offer.bookings !== 'open') return <StateCard view={view} offer={offer} />;
  if (!selection || (!unit && !experience)) return <Problem view={view} text={m.nothingChosen} />;

  const money = moneyOf(view, offer.property.currency);
  const stay = selection.stays[0];
  const seat = selection.seats[0];

  if (phase.kind === 'gone') {
    return (
      <div className="hl-jr-done">
        <span className="hl-jr-seal hl-jr-seal--bad">
          <Icon view={view} name="x" />
        </span>
        <h1 className="hl-jr-h2">{m.goneTitle}</h1>
        <p className="hl-jr-lead">{m.goneLead}</p>
        {stay && phase.alternatives.length > 0 ? (
          <>
            <p className="hl-jr-soft">{m.goneTry}</p>
            <div className="hl-jr-chips">
              {phase.alternatives.slice(0, 3).map((alt) => (
                <a
                  key={alt.checkIn}
                  className="hl-jr-chip"
                  href={hrefWith('', {
                    unit: stay.unitTypeId,
                    ...searchParams({
                      from: alt.checkIn,
                      to: alt.checkOut,
                      adults: stay.adults,
                      childAges: stay.childAges,
                    }),
                  })}
                >
                  {dayRange(alt.checkIn, alt.checkOut, locale, view.dir)}
                </a>
              ))}
            </div>
          </>
        ) : null}
      </div>
    );
  }

  if (phase.kind === 'handoff') {
    return (
      <div className="hl-jr-done">
        <span className="hl-jr-seal hl-jr-seal--wait">
          <Icon view={view} name="lock" />
        </span>
        <h1 className="hl-jr-h2">{m.handoffTitle}</h1>
        <p className="hl-jr-lead">
          {fill(m.handoffBody, { amount: money(phase.amountMinor), site: offer.property.name })}
        </p>
        <a className="hl-jr-btn" href={phase.link}>
          <Icon view={view} name="arrow-right" />
          {m.payShort}
        </a>
      </div>
    );
  }

  /* The ways to pay the site offers here, each with what it charges now. */
  const methods = offer.property.paymentMethods;
  const depositOnly =
    quote !== null && quote.deposit.amountMinor > 0 && quote.deposit.amountMinor < quote.totalMinor;
  const choices: PayChoice[] = request
    ? []
    : [
        ...(methods.includes('online') && depositOnly ? (['deposit'] as const) : []),
        ...(methods.includes('online') ? (['full'] as const) : []),
        ...(methods.includes('at_property') ? (['at_property'] as const) : []),
        ...(methods.includes('bank_transfer') ? (['bank_transfer'] as const) : []),
      ];
  const picked: PayChoice | null =
    choice && choices.includes(choice) ? choice : (choices[0] ?? null);
  const terms = termsOf(
    quoteTerms === undefined ? null : { terms: quoteTerms },
    offer.policies,
    choices
  );
  const now = quote && picked ? chargedNow(picked, quote) : 0;
  const later = quote ? quote.totalMinor - now : 0;
  const cta = request
    ? m.requestCta
    : picked === 'deposit' || picked === 'full'
      ? fill(m.payCta, { amount: money(now) })
      : m.confirmCta;
  const minutesLeft = expiresAt ? Math.ceil((Date.parse(expiresAt) - clockNow) / 60_000) : null;
  const soon = minutesLeft !== null && minutesLeft <= HOLD_WARNING_MINUTES;
  const holdLine =
    phase.kind === 'ready' && expiresAt ? (
      <p className={soon ? 'hl-jr-hold hl-jr-hold--soon' : 'hl-jr-hold'}>
        <Icon view={view} name="timer" />
        {soon
          ? fill(m.heldSoon, { min: Math.max(1, minutesLeft ?? 1) })
          : fill(m.held, { time: clock(expiresAt, locale) })}
      </p>
    ) : null;
  const depositPercent =
    quote && quote.totalMinor > 0
      ? Math.round((quote.deposit.amountMinor / quote.totalMinor) * 100)
      : 0;

  const submit = async () => {
    if (phase.kind !== 'ready' || !quote || busy) return;
    const found: Record<string, string> = {};
    if (!guest.firstName.trim()) found.firstName = m.required;
    if (!guest.lastName.trim()) found.lastName = m.required;
    if (!EMAIL.test(guest.email.trim())) found.email = guest.email ? m.invalidEmail : m.required;
    /* The box is there, and needed, only when terms are shown. */
    if (terms.length > 0 && !agree) found.agree = m.required;
    setErrors(found);
    if (Object.keys(found).length > 0) {
      document.getElementById(`${view.id}-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setBusy(true);
    setProblem('');
    /* The arrival time travels on its own, apart from the guest's words. */
    const note = guest.message.trim();
    const dietary = withBoard ? guest.dietary.trim().slice(0, DIETARY_MAX) : '';
    const arrivalTime = WALL_TIME.test(guest.arrivalTime.trim()) ? guest.arrivalTime.trim() : '';
    const confirmation = new URL(hrefWith(view.hrefs.confirmation, {}), window.location.href);
    /* A change the steppers have not re-held yet (an experience just added): hold it now,
       and wait for every hold in flight, so the checkout names the hold it sends. */
    if (selection && heldKey.current !== selectionKey) hold(selection);
    await queue.current;
    const holdId = holdRef.current;
    if (!holdId || heldKey.current !== selectionKey) {
      setBusy(false);
      return;
    }
    try {
      const answer = await postBooking<CheckoutAnswer>(target, 'checkout', {
        holdId,
        stays: selection.stays,
        seats: selection.seats,
        extras: extraList,
        guest: {
          firstName: guest.firstName.trim(),
          lastName: guest.lastName.trim(),
          email: guest.email.trim(),
          ...(guest.phone.trim()
            ? { phone: guest.phone.trim(), whatsapp: guest.phone.trim() }
            : {}),
          ...(guest.nationality ? { nationality: guest.nationality } : {}),
        },
        ...(note ? { guestNote: note } : {}),
        ...(dietary ? { dietary } : {}),
        ...(stay && arrivalTime ? { arrivalTime } : {}),
        locale,
        ...(terms.length > 0 ? { acceptPolicies: agree } : {}),
        /* A request shows no way to pay: it names none, and the owner picks on accepting
           (decision 397 keeps only what a guest chose). */
        ...(request
          ? {}
          : {
              payment:
                picked === 'at_property' || picked === 'bank_transfer'
                  ? { method: picked, amount: 'deposit' }
                  : { method: 'online', amount: picked === 'full' ? 'full' : 'deposit' },
            }),
        returnUrl: confirmation.href,
        quotedTotalMinor: quote.totalMinor,
      });
      if (answer.payment.link) {
        setPhase({ kind: 'handoff', link: answer.payment.link, amountMinor: now });
        window.location.assign(answer.payment.link);
        return;
      }
      window.location.assign(
        hrefWith(view.hrefs.confirmation, {
          [BOOKING_PARAM]: answer.token,
          ...(picked === 'bank_transfer' ? { method: 'transfer' } : {}),
          ...(answer.payment.error ? { payment: 'failed' } : {}),
        })
      );
    } catch (error) {
      const code = errorCode(error);
      const details = error instanceof BookingApiError ? error.details : null;
      if (code === BOOKING_ERRORS.priceChanged && details && typeof details.quote === 'object') {
        setQuote(details.quote as Quote);
        setChanged(true);
      } else if (code === BOOKING_ERRORS.holdExpired) {
        holdRef.current = null;
        setPhase({ kind: 'expired' });
      } else if (code === BOOKING_ERRORS.holdMismatch) {
        if (selection) hold(selection);
      } else if (code === BOOKING_ERRORS.unavailable) {
        setPhase(goneOf(details));
      } else if (code === BOOKING_ERRORS.termsNotAccepted) {
        /* Terms the page did not show (changed meanwhile): show them, and ask. */
        if (details && Array.isArray(details.terms)) setQuoteTerms(details.terms as Term[]);
        setAgree(false);
        setErrors((all) => ({ ...all, agree: m.required }));
      } else {
        setProblem(m.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const lines = quote ? quoteLines(view, offer, quote) : [];
  const askNationality = offer.property.askNationality !== false;
  const set = (key: keyof Guest) => (value: string) => setGuest((g) => ({ ...g, [key]: value }));
  const fieldId = (key: string) => `${view.id}-${key}`;
  const offerExtras = request || !stay ? [] : offer.extras;
  const nights = stay ? plural(quote?.stays[0]?.nights ?? 0, m.nights, locale) : '';
  const party = stay ? stay.adults + stay.childAges.length : 0;
  /* The steps, numbered as they show: an experience only when one leaves during the stay. */
  const showExperiences = Boolean(stay) && (offered?.length ?? 0) > 0;
  let step = 1;
  const steps = {
    stay: step++,
    extras: stay ? step++ : 0,
    experience: showExperiences ? step++ : 0,
    details: step++,
    policies: terms.length > 0 ? step++ : 0,
    pay: step++,
  };

  const summary = (
    <aside className="hl-jr-card hl-jr-summary hl-jr-checkout__side" aria-label={m.checkoutTitle}>
      <p className="hl-jr-label">{m.checkoutTitle}</p>
      {holdLine}
      {quote ? (
        <>
          {lines.map((line, index) => (
            <div key={index} className="hl-jr-line">
              <span>{line.label}</span>
              <span>{money(line.amountMinor)}</span>
            </div>
          ))}
          <div className="hl-jr-total">
            <span>{m.totalLabel}</span>
            <b>{money(quote.totalMinor)}</b>
          </div>
          <div className="hl-jr-now">
            <div>
              <span>{request ? m.nothingNow : m.nowLabel}</span>
              <span>{money(now)}</span>
            </div>
            {request ? null : (
              <div>
                <span>{m.laterLabel}</span>
                <span>{money(later)}</span>
              </div>
            )}
          </div>
        </>
      ) : quoteFailed ? (
        <Problem view={view} text={m.quoteError}>
          <button
            type="button"
            className="hl-jr-btn hl-jr-btn--ghost"
            onClick={() => {
              /* Asked again at once, as a first price. */
              quotedKey.current = null;
              setQuoteFailed(false);
              setQuoteAsk((n) => n + 1);
            }}
          >
            {m.retry}
          </button>
        </Problem>
      ) : (
        <Pending rows={3} />
      )}
      <button
        type="submit"
        className="hl-jr-btn hl-jr-btn--wide"
        disabled={busy || phase.kind !== 'ready' || !quote}
      >
        <Icon view={view} name="lock" />
        {cta}
      </button>
    </aside>
  );

  return (
    <form
      className="hl-jr-checkout"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="hl-jr-checkout__main">
        <h1 className="hl-jr-h1">{m.checkoutTitle}</h1>
        {holdLine}
        {phase.kind === 'expired' ? (
          <Problem view={view} text={`${m.expiredTitle} ${m.expiredLead}`}>
            <button
              type="button"
              className="hl-jr-btn hl-jr-btn--ghost"
              onClick={() => selection && hold(selection)}
            >
              {m.rehold}
            </button>
          </Problem>
        ) : null}
        {phase.kind === 'failed' ? (
          <Problem view={view} text={m.error}>
            <button
              type="button"
              className="hl-jr-btn hl-jr-btn--ghost"
              onClick={() => selection && hold(selection)}
            >
              {m.retry}
            </button>
          </Problem>
        ) : null}
        {changed && quote ? (
          <div className="hl-jr-notice" role="alert">
            <b>{m.priceChangedTitle}</b>
            <span>{fill(m.priceChangedLead, { amount: money(quote.totalMinor) })}</span>
          </div>
        ) : null}

        <Section n={1} title={m.stepStay}>
          <div className="hl-jr-card hl-jr-staycard">
            <Photo view={view} id={unit?.id ?? experience?.id} className="hl-jr-staycard__media" />
            <div>
              <b className="hl-jr-h3">{unit?.name ?? experience?.name}</b>
              <p className="hl-jr-soft">
                {stay
                  ? `${dayRange(stay.checkIn, stay.checkOut, locale, view.dir)} · ${nights} · ${guestsText(view, stay.adults, stay.childAges.length)}`
                  : seat
                    ? `${dayWeek(query.get('date') ?? '', locale)} · ${guestsText(view, seat.adults, seat.childAges.length)}`
                    : ''}
              </p>
            </div>
            <button type="button" className="hl-jr-link" onClick={() => window.history.back()}>
              {m.edit}
            </button>
          </div>
        </Section>

        {stay ? (
          <Section n={steps.extras} title={m.stepExtras}>
            {request ? <p className="hl-jr-soft">{m.extrasOnRequest}</p> : null}
            {offerExtras.map((extra) => {
              const qty = extras[extra.id] ?? 0;
              const on = qty > 0;
              const max = extra.maxQty ?? 1;
              return (
                <div key={extra.id} className="hl-jr-extra">
                  <label className="hl-jr-check">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(event) =>
                        setExtras((current) => {
                          const next = { ...current };
                          if (event.target.checked) next[extra.id] = initialExtraQty(extra, party);
                          else delete next[extra.id];
                          return next;
                        })
                      }
                    />
                    <span>
                      <b>{extra.name}</b>
                      {extra.description ? <small>{extra.description}</small> : null}
                    </span>
                  </label>
                  {on && max > 1 ? (
                    <Stepper
                      view={view}
                      label={extra.name}
                      value={qty}
                      min={1}
                      max={max}
                      onChange={(value) =>
                        setExtras((current) => ({ ...current, [extra.id]: value }))
                      }
                    />
                  ) : (
                    <span />
                  )}
                  <span className="hl-jr-num">{money(extra.priceMinor)}</span>
                </div>
              );
            })}
          </Section>
        ) : null}

        {showExperiences && stay ? (
          <Section n={steps.experience} title={m.stepExperience}>
            <p className="hl-jr-soft">{m.experienceLead}</p>
            {seatGone ? (
              <Problem view={view} text={fill(m.experienceFull, { name: seatGone })} />
            ) : null}
            <div className="hl-jr-deps" role="radiogroup" aria-label={m.stepExperience}>
              {(offered ?? []).map((entry) => {
                const on = added?.departureId === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    className={on ? 'hl-jr-dep hl-jr-dep--on' : 'hl-jr-dep'}
                    onClick={() => {
                      setSeatGone('');
                      addedName.current = entry.experience.name;
                      const room = Math.max(1, entry.seatsLeft);
                      const adults = Math.min(Math.max(1, stay.adults), room);
                      setAdded(
                        on
                          ? null
                          : {
                              experienceId: entry.experience.id,
                              departureId: entry.id,
                              adults,
                              children: Math.min(stay.childAges.length, room - adults),
                            }
                      );
                    }}
                  >
                    <b>{entry.experience.name}</b>
                    <span>
                      {dayWeek(entry.localDate, locale)} ·{' '}
                      {departureTime(entry.startsAt, offer.property.timezone, locale)}
                    </span>
                    <span>{plural(entry.seatsLeft, m.seatsLeft, locale)}</span>
                  </button>
                );
              })}
            </div>
            {added ? (
              <ExperienceParty
                view={view}
                added={added}
                under={childUnder(offer)}
                room={offered?.find((entry) => entry.id === added.departureId)?.seatsLeft ?? 1}
                onChange={setAdded}
                onRemove={() => setAdded(null)}
              />
            ) : null}
          </Section>
        ) : null}

        <Section n={steps.details} title={m.stepDetails}>
          <div className="hl-jr-grid2">
            <Field
              id={fieldId('firstName')}
              label={m.firstName}
              value={guest.firstName}
              onChange={set('firstName')}
              error={errors.firstName}
              autoComplete="given-name"
            />
            <Field
              id={fieldId('lastName')}
              label={m.lastName}
              value={guest.lastName}
              onChange={set('lastName')}
              error={errors.lastName}
              autoComplete="family-name"
            />
            <Field
              id={fieldId('email')}
              label={m.email}
              value={guest.email}
              onChange={set('email')}
              error={errors.email}
              type="email"
              autoComplete="email"
            />
            <Field
              id={fieldId('phone')}
              label={m.phone}
              value={guest.phone}
              onChange={set('phone')}
              type="tel"
              autoComplete="tel"
            />
            {stay ? (
              <Field
                id={fieldId('arrivalTime')}
                label={m.arrivalTime}
                value={guest.arrivalTime}
                onChange={set('arrivalTime')}
                type="time"
              />
            ) : null}
            {askNationality ? (
              <div className="hl-jr-input">
                <label className="hl-jr-label" htmlFor={fieldId('nationality')}>
                  {m.nationality}
                </label>
                <select
                  id={fieldId('nationality')}
                  value={guest.nationality}
                  autoComplete="country"
                  aria-describedby={`${fieldId('nationality')}-hint`}
                  onChange={(event) => set('nationality')(event.target.value)}
                >
                  <option value="" />
                  {countries.map((country) => (
                    <option key={country.code} value={country.code}>
                      {country.label}
                    </option>
                  ))}
                </select>
                <p id={`${fieldId('nationality')}-hint`} className="hl-jr-soft">
                  {m.nationalityHint}
                </p>
              </div>
            ) : null}
            {withBoard ? (
              <Field
                id={fieldId('dietary')}
                label={m.dietary}
                hint={m.dietaryHint}
                value={guest.dietary}
                onChange={set('dietary')}
                maxLength={DIETARY_MAX}
                wide
                multiline
              />
            ) : null}
            <Field
              id={fieldId('message')}
              label={m.message}
              value={guest.message}
              onChange={set('message')}
              wide
              multiline
            />
          </div>
        </Section>

        {terms.length > 0 ? (
          <Section n={steps.policies} title={m.stepPolicies}>
            {terms.map((term, index) => (
              <p key={`${term.kind}-${index}`} className="hl-jr-soft">
                {term.items?.length ? <b>{`${term.items.join(', ')} · `}</b> : null}
                {term.text}
              </p>
            ))}
            <label className="hl-jr-check">
              <input
                id={fieldId('agree')}
                type="checkbox"
                checked={agree}
                aria-invalid={errors.agree ? true : undefined}
                onChange={(event) => setAgree(event.target.checked)}
              />
              <span>{m.agree}</span>
            </label>
            {errors.agree ? <p className="hl-jr-error">{errors.agree}</p> : null}
          </Section>
        ) : null}

        {request || !quote ? null : (
          <Section n={steps.pay} title={m.stepPay}>
            <div className="hl-jr-grid2" role="radiogroup" aria-label={m.stepPay}>
              {choices.map((option) => {
                const amount = settledBy(option, quote);
                const title =
                  option === 'deposit'
                    ? fill(m.payDeposit, { percent: depositPercent })
                    : option === 'full'
                      ? m.payFull
                      : option === 'at_property'
                        ? m.payLater
                        : m.payTransfer;
                const hint =
                  option === 'deposit'
                    ? fill(m.payDepositHint, {
                        amount: money(amount),
                        rest: money(quote.totalMinor - amount),
                      })
                    : option === 'full'
                      ? fill(m.payFullHint, { amount: money(amount) })
                      : option === 'at_property'
                        ? m.payLaterHint
                        : m.payTransferHint;
                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={option === picked}
                    className={option === picked ? 'hl-jr-choice hl-jr-choice--on' : 'hl-jr-choice'}
                    onClick={() => setChoice(option)}
                  >
                    <span className="hl-jr-choice__dot" aria-hidden="true" />
                    <b>{title}</b>
                    <span className="hl-jr-choice__amount">{money(amount)}</span>
                    <small>{hint}</small>
                  </button>
                );
              })}
            </div>
            {picked === 'deposit' || picked === 'full' ? (
              <p className="hl-jr-note">
                <Icon view={view} name="lock" />
                {view.buildId ? m.state.testCard : m.secureNote}
              </p>
            ) : null}
          </Section>
        )}
        {problem ? <Problem view={view} text={problem} /> : null}
      </div>
      {summary}
      <div className="hl-jr-bar">
        <div>
          <small>{request ? m.nothingNow : m.nowLabel}</small>
          <b>{money(now)}</b>
          {request ? (
            <small>{m.answerIn}</small>
          ) : (
            <small>{`${m.laterLabel} ${money(later)}`}</small>
          )}
        </div>
        <button
          type="submit"
          className="hl-jr-btn"
          disabled={busy || phase.kind !== 'ready' || !quote}
        >
          {request
            ? m.requestCta
            : picked === 'deposit' || picked === 'full'
              ? m.payShort
              : m.confirmCta}
        </button>
      </div>
    </form>
  );
}
