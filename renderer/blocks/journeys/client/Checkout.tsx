'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { ReactElement, ReactNode } from 'react';
import type { CheckoutAnswer, Offer, OfferExtra, Quote, Selection } from '../api';
import type { View } from './shared';
import { ConfirmationView } from './Confirmation';
import { quoteLines } from './Details';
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
  useOffer,
  useQuery,
} from './shared';

import { BOOKING_ERRORS, BOOKING_PARAM, BookingApiError, postBooking } from '../api';
import { clock, dayRange, dayWeek, fill, plural } from '../format';

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

type PayChoice = 'deposit' | 'full' | 'at_property' | 'bank_transfer';

type Phase =
  | { kind: 'loading' }
  | { kind: 'ready'; holdId: string; expiresAt: string }
  | { kind: 'gone'; alternatives: Array<{ checkIn: string; checkOut: string }> }
  | { kind: 'expired' }
  | { kind: 'failed' }
  | { kind: 'handoff'; link: string; amountMinor: number };

type Guest = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  arrivalTime: string;
  message: string;
};

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

/** The hold's last minutes, said in `--site-error` (JD answer 7). */
const HOLD_WARNING_MINUTES = 3;
const TICK_MS = 15_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

/** The selection the query names: a stay (`unit`, dates, guests) or seats (`departure`, `adults`). */
function selectionOf(query: URLSearchParams | null): Selection | null {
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
          childAges: agesOf(query.get('children')),
        },
      ],
      extras: [],
    };
  }
  return null;
}

/**
 * The extras ticked, as the API takes them. A per-person extra with no cap (half board,
 * `maxQty` unset) is for the whole party: it goes without `qty`, so the server counts the
 * stay's guests. Sending the box's `1` priced half board for one person (M50 Z1). A capped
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
function chargedNow(choice: PayChoice, quote: Quote): number {
  if (choice === 'full') return quote.totalMinor;
  if (choice === 'at_property') return 0;
  return Math.min(quote.deposit.amountMinor, quote.totalMinor);
}

function errorCode(error: unknown): string {
  return error instanceof BookingApiError ? error.code : 'NETWORK';
}

/* -------------------------------------------------------------------------- */
/*                                 COMPONENTS                                 */
/* -------------------------------------------------------------------------- */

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

/** A text field drawn like the M40 inputs: the label above, the error under. */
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
}): ReactElement {
  const props = {
    id,
    value,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-error` : undefined,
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
  const selection = useMemo(
    () => selectionOf(queryText === null ? null : new URLSearchParams(queryText)),
    [queryText]
  );
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [extras, setExtras] = useState<Record<string, number>>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [changed, setChanged] = useState(false);
  const [guest, setGuest] = useState<Guest>({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    arrivalTime: '',
    message: '',
  });
  const [agree, setAgree] = useState(false);
  const [choice, setChoice] = useState<PayChoice | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [clockNow, setClockNow] = useState(() => Date.now());

  const unit = offer?.unitTypes.find((entry) => entry.id === selection?.stays[0]?.unitTypeId);
  const experienceId = query?.get('experience') ?? '';
  const experience = offer?.experiences.find((entry) => entry.id === experienceId);
  const request = (unit ?? experience)?.bookingMode === 'request';
  const extraList = useMemo(
    () => extraChoices(extras, offer?.extras ?? []),
    [extras, offer?.extras]
  );

  /* Hold the nights (or seats) as the page opens, and again on demand. */
  const hold = useCallback(async () => {
    if (!target || !selection) return;
    setPhase({ kind: 'loading' });
    try {
      const held = await postBooking<{ holdId: string; expiresAt: string }>(target, 'holds', {
        stays: selection.stays,
        seats: selection.seats,
      });
      setPhase({ kind: 'ready', holdId: held.holdId, expiresAt: held.expiresAt });
    } catch (error) {
      if (errorCode(error) === BOOKING_ERRORS.unavailable) {
        const details = error instanceof BookingApiError ? error.details : null;
        const alternatives = Array.isArray(details?.alternatives)
          ? (details.alternatives as Array<{ checkIn: string; checkOut: string }>)
          : [];
        setPhase({ kind: 'gone', alternatives });
      } else {
        setPhase({ kind: 'failed' });
      }
    }
  }, [target, selection]);

  useEffect(() => {
    if (offer?.bookings === 'open' && selection) void hold();
  }, [offer?.bookings, selection, hold]);

  /* The server's price for the selection and the extras picked. */
  useEffect(() => {
    if (!target || !selection || offer?.bookings !== 'open') return;
    let live = true;
    postBooking<{ quote: Quote }>(target, 'quote', {
      stays: selection.stays,
      seats: selection.seats,
      extras: extraList,
    }).then(
      (data) => live && setQuote(data.quote),
      () => live && setQuote(null)
    );
    return () => {
      live = false;
    };
  }, [target, selection, extraList, offer?.bookings]);

  /* The hold's clock: the last minutes, then « no longer held ». */
  const expiresAt = phase.kind === 'ready' ? phase.expiresAt : null;
  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setInterval(() => {
      const tick = Date.now();
      if (tick >= Date.parse(expiresAt)) setPhase({ kind: 'expired' });
      else setClockNow(tick);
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
    if (!agree) found.agree = m.required;
    setErrors(found);
    if (Object.keys(found).length > 0) {
      document.getElementById(`${view.id}-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setBusy(true);
    setProblem('');
    const note = [
      guest.arrivalTime.trim() ? `${m.arrivalTime} : ${guest.arrivalTime.trim()}` : '',
      guest.message.trim(),
    ]
      .filter(Boolean)
      .join('\n');
    const confirmation = new URL(hrefWith(view.hrefs.confirmation, {}), window.location.href);
    try {
      const answer = await postBooking<CheckoutAnswer>(target, 'checkout', {
        holdId: phase.holdId,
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
        },
        ...(note ? { guestNote: note } : {}),
        locale,
        acceptPolicies: true,
        payment:
          picked === 'at_property' || picked === 'bank_transfer'
            ? { method: picked, amount: 'deposit' }
            : { method: 'online', amount: picked === 'full' ? 'full' : 'deposit' },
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
        setPhase({ kind: 'expired' });
      } else if (code === BOOKING_ERRORS.holdMismatch) {
        void hold();
      } else if (code === BOOKING_ERRORS.unavailable) {
        setPhase({
          kind: 'gone',
          alternatives: Array.isArray(details?.alternatives)
            ? (details.alternatives as Array<{ checkIn: string; checkOut: string }>)
            : [],
        });
      } else {
        setProblem(m.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const lines = quote ? quoteLines(view, offer, quote) : [];
  const set = (key: keyof Guest) => (value: string) => setGuest((g) => ({ ...g, [key]: value }));
  const fieldId = (key: string) => `${view.id}-${key}`;
  const offerExtras = request || seat ? [] : offer.extras;
  const nights = stay ? plural(quote?.stays[0]?.nights ?? 0, m.nights, locale) : '';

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
              onClick={() => void hold()}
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
              onClick={() => void hold()}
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
                    ? `${dayWeek(query.get('date') ?? '', locale)} · ${plural(seat.adults, m.people, locale)}`
                    : ''}
              </p>
            </div>
            <button type="button" className="hl-jr-link" onClick={() => window.history.back()}>
              {m.edit}
            </button>
          </div>
        </Section>

        {seat ? null : (
          <Section n={2} title={m.stepExtras}>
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
                          if (event.target.checked) next[extra.id] = 1;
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
        )}

        <Section n={seat ? 2 : 3} title={m.stepDetails}>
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

        <Section n={seat ? 3 : 4} title={m.stepPolicies}>
          {offer.policies.map((policy) => (
            <p key={policy.kind} className="hl-jr-soft">
              {policy.text}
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

        {request || !quote ? null : (
          <Section n={seat ? 4 : 5} title={m.stepPay}>
            <div className="hl-jr-grid2" role="radiogroup" aria-label={m.stepPay}>
              {choices.map((option) => {
                const amount = chargedNow(option, quote);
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
