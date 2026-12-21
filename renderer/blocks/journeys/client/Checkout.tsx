'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { ReactElement } from 'react';
import type { Departure, Quote, Selection, Term } from '../api';
import type { DraftWhat } from '../checkout/draft';
import type { Added, Guest, Offered, PayChoice } from '../checkout/logic';
import type { View } from './shared';
import { ConfirmationView } from './Confirmation';
import { childAgesFor, quoteLines } from './Details';
import {
  guestsText,
  hrefWith,
  Icon,
  moneyOf,
  Pending,
  Photo,
  Problem,
  searchParams,
  StateCard,
  useOffer,
  useQuery,
} from './shared';

import { BOOKING_ERRORS, BOOKING_PARAM, BookingApiError, getBooking } from '../api';
import { clearDraft, EMPTY_GUEST, onDraftCleared, readDraft, saveDraft } from '../checkout/draft';
import { ExperienceStep } from '../checkout/ExperienceStep';
import { ExtrasStep } from '../checkout/ExtrasStep';
import { GuestForm } from '../checkout/GuestForm';
import { errorCode, holdKey } from '../checkout/hold';
import {
  chargedNow,
  countryChoices,
  DIETARY_MAX,
  extraChoices,
  selectionOf,
  termsOf,
  withExperience,
} from '../checkout/logic';
import { PayStep } from '../checkout/PayStep';
import { Section } from '../checkout/Section';
import { Summary } from '../checkout/Summary';
import { goneOf, useHold } from '../checkout/use-hold';
import { useQuote } from '../checkout/use-quote';
import { clock, dayRange, dayWeek, fill, plural, shiftDay } from '../format';

/* The booking page. Its parts live in `../checkout`: the rules (`logic`), the hold
   (`hold`, `use-hold`), the price (`use-quote`) and one file per section. The names
   below are kept here for what already imports them. */
export type { PayChoice } from '../checkout/logic';
export {
  conditionsOf,
  extraChoices,
  initialExtraQty,
  settledBy,
  termsOf,
  withExperience,
} from '../checkout/logic';
export { QUOTE_DELAY_MS } from '../checkout/use-quote';

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

/** The hold's last minutes, said in `--site-error` (JD answer 7). */
const HOLD_WARNING_MINUTES = 3;
/** A stepper's clicks settle before the hold is taken again. */
const REHOLD_DELAY_MS = 350;
const TICK_MS = 15_000;
/** Typing settles before the booking is kept on the device (`draft.ts`). */
const DRAFT_DELAY_MS = 400;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WALL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

/** What a selection is about, for the draft the resume block reads; `null` without a day. */
function draftWhat(base: Selection, query: URLSearchParams): DraftWhat | null {
  const stay = base.stays[0];
  if (stay) {
    return {
      unitTypeId: stay.unitTypeId,
      from: stay.checkIn,
      to: stay.checkOut,
      adults: stay.adults,
      children: stay.childAges.length,
    };
  }
  const seat = base.seats[0];
  const day = query.get('date') ?? '';
  if (!seat || !DAY.test(day)) return null;
  const experienceId = query.get('experience') ?? '';
  return {
    ...(experienceId ? { experienceId } : {}),
    from: day,
    adults: seat.adults,
    children: seat.childAges.length,
  };
}

/* -------------------------------------------------------------------------- */
/*                                  COMPONENT                                 */
/* -------------------------------------------------------------------------- */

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
  const [extras, setExtras] = useState<Record<string, number>>({});
  const [changed, setChanged] = useState(false);
  const [guest, setGuest] = useState<Guest>(EMPTY_GUEST);
  const [agree, setAgree] = useState(false);
  const [choice, setChoice] = useState<PayChoice | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  /* The experience whose seats went while it was being added (its name). */
  const [seatGone, setSeatGone] = useState('');
  const addedName = useRef('');
  const [clockNow, setClockNow] = useState(() => Date.now());
  /* The booking kept on the device has been read back (`draft.ts`): until then the
     page neither holds nor keeps anything, so it starts from what the guest left. */
  const [restored, setRestored] = useState(false);
  /* Booked or cleared: nothing is kept any more, whatever a timer still has to say. */
  const finished = useRef(false);
  /* « Tout effacer » asked: the line asks again before it clears. */
  const [asking, setAsking] = useState(false);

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
  /* Meals are in the booking: the kitchen wants to know what the guests eat. */
  const withBoard = (offer?.extras ?? []).some(
    (extra) => extra.kind === 'board' && (extras[extra.id] ?? 0) > 0
  );

  /* Hold the nights (or seats) as the page opens, again on demand, and again when an
     experience joins the stay (`use-hold`). */
  const onSeatGone = useCallback(() => {
    setAdded(null);
    setSeatGone(addedName.current);
  }, []);
  const { holds, phase, setPhase, hold, queue } = useHold(target, onSeatGone);

  /* What the guest left on this device: their details always (the same person),
     the extras, the outing and the way to pay only for the same nights or seats.
     A booking page opened with no choice goes back to the one left. */
  const baseKey = base ? holdKey(base) : '';
  useEffect(() => {
    if (restored || !target || !offer || queryText === null) return;
    /* Its first day is past by the property's calendar, not the device's (JD1). */
    const draft = readDraft(target, new Date(), offer.property.timezone);
    if (draft?.kind === 'checkout') {
      const here = `${window.location.pathname}${window.location.search}`;
      if (!baseKey && draft.href !== here) {
        window.location.replace(draft.href);
        return;
      }
      /* The device's storage exists only once mounted: the server's HTML had none to read. */
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setGuest({ ...EMPTY_GUEST, ...draft.guest });
      if (draft.key === baseKey) {
        setExtras(draft.extras);
        setChoice(draft.choice);
        if (draft.added) {
          addedName.current =
            offer.experiences.find((entry) => entry.id === draft.added?.experienceId)?.name ?? '';
          setAdded(draft.added);
        }
      }
    }
    setRestored(true);
  }, [restored, target, offer, queryText, baseKey]);

  /* Cleared from another tab, or by the resume block beside this page: this one stops
     saving, so it never brings back what the guest dropped (L4e). */
  useEffect(() => {
    if (!target) return;
    return onDraftCleared(target, () => {
      finished.current = true;
    });
  }, [target]);

  /* Kept on the device as it changes, so a reload or a closed tab loses nothing. */
  const what = useMemo(
    () => (base && queryText !== null ? draftWhat(base, new URLSearchParams(queryText)) : null),
    [base, queryText]
  );
  useEffect(() => {
    if (!restored || !target || !what || finished.current) return;
    const timer = window.setTimeout(() => {
      if (finished.current) return;
      saveDraft(target, {
        v: 1,
        kind: 'checkout',
        savedAt: '',
        href: `${window.location.pathname}${window.location.search}`,
        key: baseKey,
        what,
        extras,
        added,
        guest,
        choice,
      });
    }, DRAFT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [restored, target, what, baseKey, extras, added, guest, choice]);

  useEffect(() => {
    if (!restored || offer?.bookings !== 'open' || !selectionKey) return;
    const next = selection;
    if (!next) return;
    /* The page's first hold at once (one kept from before a reload too); a change to
       the hold it shows once the steppers settle. */
    const timer = window.setTimeout(() => hold(next), phase.kind === 'ready' ? REHOLD_DELAY_MS : 0);
    return () => window.clearTimeout(timer);
  }, [restored, offer?.bookings, selectionKey, hold]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const { quote, setQuote, quoteFailed, quoteTerms, setQuoteTerms, retry } = useQuote(
    target,
    offer?.bookings === 'open',
    selectionKey,
    extraList,
    guest.nationality,
    locale
  );
  const countries = useMemo(() => countryChoices(locale), [locale]);

  /* The hold's clock: the last minutes, then « no longer held ». */
  const expiresAt = phase.kind === 'ready' ? phase.expiresAt : null;
  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setInterval(() => {
      const tick = Date.now();
      if (tick >= Date.parse(expiresAt)) {
        holds?.forget();
        setPhase({ kind: 'expired' });
      } else setClockNow(tick);
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [expiresAt, holds, setPhase]);

  /* A confirmation page that is also this page (`?booking=`). */
  if (query?.get(BOOKING_PARAM)) return <ConfirmationView view={view} />;
  if (!target) return <Pending rows={4} />;
  if (failed) return <Problem view={view} text={m.error} />;
  if (!offer || !query) return <Pending rows={4} />;
  if (offer.bookings !== 'open') return <StateCard view={view} offer={offer} />;
  if (!restored) return <Pending rows={4} />;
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
    if (holds?.held()?.key !== selectionKey) hold(selection);
    await queue.current;
    if (!holds || holds.held()?.key !== selectionKey) {
      setBusy(false);
      return;
    }
    try {
      const answer = await holds.checkout(
        { ...selection, extras: extraList },
        {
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
           (only what a guest chose is kept). */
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
        }
      );
      /* Booked: the device keeps only the way back to a payment not yet made. */
      finished.current = true;
      const paying = hrefWith(view.hrefs.confirmation, { [BOOKING_PARAM]: answer.token });
      if (answer.payment.link && what) {
        saveDraft(target, { v: 1, kind: 'payment', savedAt: '', href: paying, what });
      } else {
        clearDraft(target, { withHold: false });
      }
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
        holds.forget();
        setPhase({ kind: 'expired' });
      } else if (code === BOOKING_ERRORS.holdMismatch) {
        /* Not what the page thought it held: held again. */
        holds.forget();
        hold(selection);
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
        {view.showClear === false ? null : (
          <p className="hl-jr-clear" aria-live="polite">
            {asking ? (
              <>
                <span>{m.clearAsk}</span>
                <button
                  type="button"
                  className="hl-jr-link"
                  onClick={() => {
                    finished.current = true;
                    clearDraft(target);
                    window.location.assign(view.hrefs.cleared || '/');
                  }}
                >
                  {m.clearYes}
                </button>
                <button type="button" className="hl-jr-link" onClick={() => setAsking(false)}>
                  {m.clearNo}
                </button>
              </>
            ) : (
              <button type="button" className="hl-jr-link" onClick={() => setAsking(true)}>
                {m.clearAll}
              </button>
            )}
          </p>
        )}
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
            <button
              type="button"
              className="hl-jr-link"
              onClick={() =>
                /* A tab opened on the kept booking has nothing to go back to. */
                window.history.length > 1
                  ? window.history.back()
                  : window.location.assign(view.hrefs.cleared || '/')
              }
            >
              {m.edit}
            </button>
          </div>
        </Section>

        {stay ? (
          <ExtrasStep
            view={view}
            n={steps.extras}
            request={request}
            offerExtras={offerExtras}
            extras={extras}
            setExtras={setExtras}
            party={party}
            money={money}
          />
        ) : null}

        {showExperiences && stay ? (
          <ExperienceStep
            view={view}
            n={steps.experience}
            offer={offer}
            stay={stay}
            offered={offered ?? []}
            added={added}
            setAdded={setAdded}
            seatGone={seatGone}
            onPick={(name) => {
              setSeatGone('');
              addedName.current = name;
            }}
          />
        ) : null}

        <GuestForm
          view={view}
          n={steps.details}
          guest={guest}
          set={set}
          errors={errors}
          stay={Boolean(stay)}
          countries={askNationality ? countries : null}
          withBoard={withBoard}
        />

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
          <PayStep
            view={view}
            n={steps.pay}
            quote={quote}
            choices={choices}
            picked={picked}
            onPick={setChoice}
            money={money}
          />
        )}
        {problem ? <Problem view={view} text={problem} /> : null}
      </div>
      <Summary
        view={view}
        holdLine={holdLine}
        quote={quote}
        lines={lines}
        request={request}
        now={now}
        later={later}
        quoteFailed={quoteFailed}
        onRetry={retry}
        cta={cta}
        disabled={busy || phase.kind !== 'ready' || !quote}
        money={money}
      />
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
