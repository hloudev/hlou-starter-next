'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useEffect, useState } from 'react';

import type { ReactElement } from 'react';
import type { Booking, Offer, Payment } from '../api';
import type { JourneysIconName } from '../island-props';
import type { View } from './shared';
import { Icon, moneyOf, Pending, Problem, useOffer, useQuery, whatsappHref } from './shared';

import { BOOKING_PARAM, getBooking, PAYMENT_FAILED_PARAM, postBooking } from '../api';
import { clearDraft, readDraft } from '../checkout/draft';
import { clock, dayClock, dayRange, fill } from '../format';

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

/** While a card payment is still open, the page asks again this often, this many times. */
const POLL_MS = 3_000;
const POLL_TRIES = 15;

/** The statuses a confirmed stay goes through: all read « C'est réservé ». */
const BOOKED = new Set(['confirmed', 'checked_in', 'checked_out', 'no_show']);

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

type Variant =
  'paid' | 'deposit' | 'later' | 'transfer' | 'request' | 'failed' | 'lapsed' | 'checking';

/** What the page says, from the booking the API answered and the return's flags. */
export function confirmationVariant(
  booking: Booking,
  flags: { failed: boolean; transfer: boolean; settled: boolean }
): Variant {
  if (booking.status === 'request') return 'request';
  if (BOOKED.has(booking.status)) {
    if (booking.paidMinor >= booking.totalMinor) return 'paid';
    return booking.paidMinor > 0 ? 'deposit' : 'later';
  }
  if (booking.status === 'pending_payment') {
    if (flags.transfer || booking.transfer) return 'transfer';
    return flags.failed || flags.settled ? 'failed' : 'checking';
  }
  return 'lapsed';
}

/** A map link from the property's coordinates (or its address). */
export function mapHref(property: Offer['property']): string | null {
  if (property.lat !== null && property.lng !== null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${property.lat},${property.lng}`;
  }
  return property.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(property.address)}`
    : null;
}

/* -------------------------------------------------------------------------- */
/*                                 COMPONENTS                                 */
/* -------------------------------------------------------------------------- */

/**
 * `bookingConfirmation` (JD 9J–9N): reads `?booking=<token>` and asks the API
 * (`GET /bookings/:token`, which asks the gateway first) before it says
 * « paid »; while a card payment is still open it asks again for a while.
 * Paid, deposit, on site, transfer, request, failed (« Réessayer le
 * paiement » while `canPay`).
 */
export function ConfirmationView({ view }: { view: View }): ReactElement {
  const { messages: m, locale, target } = view;
  const d = m.done_;
  const { offer } = useOffer(view);
  const query = useQuery();
  const token = query?.get(BOOKING_PARAM) ?? '';
  const failed = query?.get(PAYMENT_FAILED_PARAM) === 'failed';
  const transfer = query?.get('method') === 'transfer';
  const [booking, setBooking] = useState<Booking | null>(null);
  const [missing, setMissing] = useState(false);
  const [tries, setTries] = useState(0);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState(false);

  useEffect(() => {
    if (!target || !token) return;
    let live = true;
    getBooking<Booking>(target, `bookings/${encodeURIComponent(token)}`).then(
      (data) => live && setBooking(data),
      () => live && setMissing(true)
    );
    return () => {
      live = false;
    };
  }, [target, token, tries]);

  const variant = booking
    ? confirmationVariant(booking, { failed, transfer, settled: tries >= POLL_TRIES })
    : null;
  useEffect(() => {
    if (variant !== 'checking') return;
    const timer = window.setTimeout(() => setTries((n) => n + 1), POLL_MS);
    return () => window.clearTimeout(timer);
  }, [variant, tries]);

  /* Settled one way or the other: the « Paiement en attente » this booking left on
     the device goes. A failed payment keeps it, for « Réessayer le paiement ». */
  useEffect(() => {
    if (!target || !variant || variant === 'failed' || variant === 'checking') return;
    const draft = readDraft(target, new Date(), offer?.property.timezone);
    if (draft?.kind !== 'payment') return;
    const left = new URL(draft.href, window.location.href).searchParams.get(BOOKING_PARAM);
    if (left === token) clearDraft(target, { withHold: false });
  }, [target, variant, token, offer?.property.timezone]);

  if (!target) return <Pending rows={3} />;
  if (!token || missing) return <Problem view={view} text={d.notFound} />;
  if (!booking || !variant) return <Pending rows={3} />;

  const money = moneyOf(view, booking.currency);
  const name = booking.guest.firstName ?? '';
  const due = booking.depositDueMinor > 0 ? booking.depositDueMinor : booking.balanceMinor;
  const until = booking.expiresAt ? clock(booking.expiresAt, locale) : '';
  const copy: Record<Variant, [JourneysIconName, string, string, string]> = {
    paid: [
      'check',
      '',
      fill(d.paid, { name }),
      fill(d.paidLead, { amount: money(booking.paidMinor) }),
    ],
    deposit: [
      'check',
      '',
      fill(d.deposit, { name }),
      fill(d.depositLead, { amount: money(booking.paidMinor), rest: money(booking.balanceMinor) }),
    ],
    later: [
      'check',
      '',
      fill(d.later, { name }),
      fill(d.laterLead, { amount: money(booking.balanceMinor) }),
    ],
    transfer: [
      'clock',
      'wait',
      fill(d.later, { name }),
      fill(d.transferLead, { amount: money(booking.transfer?.amountMinor ?? due) }),
    ],
    request: ['hourglass', 'wait', fill(d.request, { name }), fill(d.requestLead, { time: until })],
    failed: ['x', 'bad', d.failed, fill(d.failedLead, { time: until })],
    lapsed: ['x', 'bad', d.failed, m.error],
    checking: ['lock', 'wait', d.checking, ''],
  };
  const [icon, tone, title, lead] = copy[variant];

  const retry = async () => {
    setPaying(true);
    setPayError(false);
    try {
      const payment = await postBooking<Payment>(
        target,
        `bookings/${encodeURIComponent(token)}/pay`,
        { amount: 'deposit' }
      );
      if (payment.link) {
        window.location.assign(payment.link);
        return;
      }
      setPayError(true);
    } catch {
      setPayError(true);
    } finally {
      setPaying(false);
    }
  };

  const unitName = (id: string | null) =>
    offer?.unitTypes.find((unit) => unit.id === id)?.name ?? '';
  const stays = booking.items.filter((item) => item.kind === 'unit_stay');
  const whatsapp = offer ? whatsappHref(offer.property.whatsapp ?? offer.property.phone) : null;
  const map = offer ? mapHref(offer.property) : null;
  const showMoney = variant === 'paid' || variant === 'deposit' || variant === 'later';

  return (
    <div className="hl-jr-done" aria-live="polite">
      <span className={tone ? `hl-jr-seal hl-jr-seal--${tone}` : 'hl-jr-seal'}>
        <Icon view={view} name={icon} />
      </span>
      <p className="hl-jr-code">{fill(d.code, { code: booking.code })}</p>
      <h1 className="hl-jr-h2">{title}</h1>
      {lead ? <p className="hl-jr-lead">{lead}</p> : null}
      {showMoney || stays.length > 0 ? (
        <div className="hl-jr-card hl-jr-recap">
          {stays.map((item, index) => (
            <div key={index} className="hl-jr-line">
              <span>{unitName(item.unitTypeId)}</span>
              <span>
                {item.checkIn && item.checkOut
                  ? dayRange(item.checkIn, item.checkOut, locale, view.dir)
                  : ''}
              </span>
            </div>
          ))}
          {showMoney ? (
            <div className="hl-jr-now">
              <div>
                <span>{d.paidLabel}</span>
                <span>{money(booking.paidMinor)}</span>
              </div>
              <div>
                <span>{m.laterLabel}</span>
                <span>{money(booking.balanceMinor)}</span>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {variant === 'transfer' && booking.transfer ? (
        <div className="hl-jr-card hl-jr-recap" aria-label={d.bank.title}>
          <p className="hl-jr-label">{d.bank.title}</p>
          {(
            [
              [d.bank.amount, money(booking.transfer.amountMinor), false],
              [d.bank.holder, booking.transfer.holder, false],
              [d.bank.bank, booking.transfer.bank, false],
              [d.bank.iban, booking.transfer.iban, true],
              [d.bank.bic, booking.transfer.bic, true],
              [d.bank.reference, booking.transfer.reference, true],
              [
                d.bank.deadline,
                booking.transfer.deadline ? dayClock(booking.transfer.deadline, locale) : '',
                false,
              ],
            ] as Array<[string, string, boolean]>
          )
            .filter(([, value]) => value)
            .map(([label, value, code]) => (
              <div key={label} className="hl-jr-line">
                <span>{label}</span>
                <span className={code ? 'hl-jr-num' : undefined} dir={code ? 'ltr' : undefined}>
                  {value}
                </span>
              </div>
            ))}
          {booking.transfer.note ? <p className="hl-jr-soft">{booking.transfer.note}</p> : null}
        </div>
      ) : null}
      {variant === 'failed' && booking.canPay ? (
        <div className="hl-jr-row">
          <button
            type="button"
            className="hl-jr-btn"
            disabled={paying}
            onClick={() => void retry()}
          >
            {d.retry}
          </button>
        </div>
      ) : null}
      {payError ? <Problem view={view} text={m.error} /> : null}
      {variant !== 'checking' && (map || whatsapp) ? (
        <div className="hl-jr-row">
          {map ? (
            <a className="hl-jr-btn hl-jr-btn--ghost" href={map} rel="noopener">
              <Icon view={view} name="map-pin" />
              {d.directions}
            </a>
          ) : null}
          {whatsapp ? (
            <a className="hl-jr-btn hl-jr-btn--ghost" href={whatsapp} rel="noopener">
              <Icon view={view} name="whatsapp-logo" />
              {m.directions.whatsapp}
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** `directions`: the address, the GPS, the route, a call and WhatsApp. */
export function DirectionsView({ view }: { view: View }): ReactElement {
  const { messages: m } = view;
  const { offer, failed } = useOffer(view);
  if (failed) return <Problem view={view} text={m.error} />;
  if (!offer) return <Pending rows={2} />;
  const { property } = offer;
  const map = mapHref(property);
  const whatsapp = whatsappHref(property.whatsapp ?? property.phone);
  return (
    <div className="hl-jr-card hl-jr-directions">
      <p className="hl-jr-label">{m.directions.title}</p>
      <b className="hl-jr-h3">{property.name}</b>
      {property.address ? (
        <p className="hl-jr-amen">
          <span>
            <Icon view={view} name="map-pin" />
            {property.address}
          </span>
        </p>
      ) : null}
      {property.lat !== null && property.lng !== null ? (
        <p className="hl-jr-soft hl-jr-num" dir="ltr">
          {`${m.directions.gps} ${property.lat.toFixed(5)}, ${property.lng.toFixed(5)}`}
        </p>
      ) : null}
      <div className="hl-jr-row hl-jr-row--start">
        {map ? (
          <a className="hl-jr-btn" href={map} rel="noopener">
            <Icon view={view} name="compass" />
            {m.directions.open}
          </a>
        ) : null}
        {property.phone ? (
          <a
            className="hl-jr-btn hl-jr-btn--ghost"
            href={`tel:${property.phone.replace(/\s/g, '')}`}
          >
            <Icon view={view} name="phone" />
            {m.directions.call}
          </a>
        ) : null}
        {whatsapp ? (
          <a className="hl-jr-btn hl-jr-btn--ghost" href={whatsapp} rel="noopener">
            <Icon view={view} name="whatsapp-logo" />
            {m.directions.whatsapp}
          </a>
        ) : null}
      </div>
    </div>
  );
}
