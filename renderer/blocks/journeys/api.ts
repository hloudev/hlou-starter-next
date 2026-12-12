/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

/*
 * The Hlou Journeys public booking API as the blocks read it
 * (`/api/v1/public/journeys/:projectId/*`). The renderer imports nothing from
 * Hlou's packages, so these are copies of the shapes it reads from
 * the API's public contracts (`public*Schema`) — only the
 * fields a block uses. No zod: this module is in the Journeys island.
 */

export type BookingState = 'open' | 'not_open' | 'closed';
export type BookingMode = 'instant' | 'request';
export type PaymentMethod = 'online' | 'at_property' | 'bank_transfer';

/** « à partir de »: `basis` says what it counts, a unit's night or a person's (decision 397). */
export type PriceFrom = { amountMinor: number; basis: 'unit' | 'person' };

export type OfferUnitType = {
  id: string;
  status: 'draft' | 'published';
  name: string;
  summary: string | null;
  description: string | null;
  /** « Coup de cœur »; `null` or absent: none (decision 397). */
  badge?: string | null;
  amenities: string[];
  bookingMode: BookingMode;
  maxAdults: number;
  maxChildren: number;
  maxOccupancy: number;
  mediaIds: string[];
  priceFrom: PriceFrom | null;
};

export type OfferExperience = {
  id: string;
  status: 'draft' | 'published';
  name: string;
  summary: string | null;
  description: string | null;
  /** A short label; `null` or absent: none (decision 397). */
  badge?: string | null;
  durationMin: number;
  capacity: number;
  pricingMode: 'per_person' | 'per_group';
  bookingMode: BookingMode;
  meetingPoint: string | null;
  /** « Tarif enfant »: a child's discount in percent, `null` when off. */
  childDiscountPercent?: number | null;
  mediaIds: string[];
  priceFrom: PriceFrom | null;
};

export type OfferExtra = {
  id: string;
  name: string;
  description: string | null;
  kind: 'board' | 'transfer' | 'equipment' | 'other';
  pricingUnit: 'stay' | 'night' | 'person' | 'person_night' | 'vehicle';
  priceMinor: number;
  maxQty: number | null;
  /** Its photo, a media id of the site's library (decision 397). */
  mediaIds?: string[];
  /** A Phosphor icon name, or `null` (decision 397). */
  icon?: string | null;
};

export type OfferProperty = {
  name: string;
  timezone: string;
  currency: string;
  checkinTime: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  /** The oldest age that counts as a child (11: « moins de 12 ans »). */
  childMaxAge?: number;
  paymentMethods: PaymentMethod[];
  /** Whether the checkout asks the guest's nationality; absent: it does. */
  askNationality?: boolean;
};

/** A term the selection shows, labelled by item when its items differ. */
export type Term = {
  kind: 'cancellation' | 'deposit' | 'children' | 'house';
  text: string;
  items: string[] | null;
};

export type Offer = {
  environment: 'production' | 'preview';
  bookings: BookingState;
  locale: string;
  property: OfferProperty;
  unitTypes: OfferUnitType[];
  experiences: OfferExperience[];
  extras: OfferExtra[];
  policies: Array<{ kind: 'cancellation' | 'deposit' | 'children' | 'house'; text: string }>;
};

export type QuoteLine = {
  kind: 'night' | 'extra' | 'seat' | 'tax';
  key: string;
  params: Record<string, string | number>;
  quantity: number;
  amountMinor: number;
  ref?: Record<string, string | number | null>;
};

export type Quote = {
  ok: boolean;
  problems: Array<{ code: string }>;
  currency: string;
  lines: QuoteLine[];
  stays: Array<{ unitTypeId: string; checkIn: string; checkOut: string; nights: number }>;
  totalMinor: number;
  taxesMinor: number;
  deposit: { amountMinor: number };
  balance: { amountMinor: number };
};

export type Availability = {
  unitTypes: Array<{
    unitTypeId: string;
    bookingMode: BookingMode;
    available: boolean;
    quote: Quote | null;
    problems: string[];
    alternatives: Array<{ checkIn: string; checkOut: string }>;
  }>;
};

export type Departure = {
  id: string;
  startsAt: string;
  localDate: string;
  capacity: number;
  seatsLeft: number;
};

export type Booking = {
  code: string;
  status: string;
  environment: 'production' | 'preview';
  bookingMode: BookingMode;
  arrival: string | null;
  departure: string | null;
  currency: string;
  totalMinor: number;
  paidMinor: number;
  balanceMinor: number;
  depositDueMinor: number;
  expiresAt: string | null;
  canPay: boolean;
  /** Where to send a bank transfer, when the booking is paid that way (decision 397). */
  transfer?: BookingTransfer | null;
  guest: { firstName: string | null; lastName: string | null };
  items: Array<{
    kind: string;
    unitTypeId: string | null;
    checkIn: string | null;
    checkOut: string | null;
  }>;
};

/** The property's bank details and what to transfer (`booking.transfer`, decision 397). */
export type BookingTransfer = {
  holder: string;
  bank: string;
  iban: string;
  bic: string;
  note: string | null;
  reference: string;
  amountMinor: number;
  deadline: string | null;
};

export type Payment = {
  method: PaymentMethod | null;
  link: string | null;
  expiresAt: string | null;
  error: { code: string } | null;
};

export type CheckoutAnswer = { token: string; booking: Booking; payment: Payment };

/** The selection a checkout carries: one stay (and an experience during it), or seats on one departure. */
export type Selection = {
  stays: Array<{
    unitTypeId: string;
    checkIn: string;
    checkOut: string;
    adults: number;
    childAges: number[];
  }>;
  seats: Array<{ departureId: string; adults: number; childAges: number[] }>;
  extras: Array<{ extraId: string; qty?: number }>;
};

/** Where every call goes, and which build asks (`X-Hlou-Build`). */
export type ApiTarget = { endpoint: string; buildId?: string };

/** An API error: its `APP_ERR_*` code (`NETWORK` when nothing came back) and details. */
export class BookingApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly details: Record<string, unknown> | null
  ) {
    super(code);
  }
}

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

/** The codes a block answers in words (`APP_ERR_JOURNEYS_*`, J2). */
export const BOOKING_ERRORS = {
  priceChanged: 'APP_ERR_JOURNEYS_PRICE_CHANGED',
  holdExpired: 'APP_ERR_JOURNEYS_HOLD_EXPIRED',
  /* A hold the site does not have (410, refactor J1): read as `holdExpired`, see `call`. */
  holdNotFound: 'APP_ERR_JOURNEYS_HOLD_NOT_FOUND',
  holdMismatch: 'APP_ERR_JOURNEYS_HOLD_MISMATCH',
  notOpen: 'APP_ERR_JOURNEYS_NOT_OPEN',
  closed: 'APP_ERR_JOURNEYS_CLOSED',
  unavailable: 'APP_ERR_JOURNEYS_UNAVAILABLE',
  termsNotAccepted: 'APP_ERR_JOURNEYS_TERMS_NOT_ACCEPTED',
} as const;

/** The token a confirmation page reads (`?booking=`), and the failed return's flag. */
export const BOOKING_PARAM = 'booking';
export const PAYMENT_FAILED_PARAM = 'payment';

/* -------------------------------------------------------------------------- */
/*                                  FUNCTIONS                                 */
/* -------------------------------------------------------------------------- */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A route under the endpoint, with a GET's query (`build` too: a GET needs no preflight). */
export function bookingUrl(
  target: ApiTarget,
  path: string,
  query: Record<string, string | number | undefined> = {}
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const search = params.toString();
  return `${target.endpoint.replace(/\/+$/, '')}/${path}${search ? `?${search}` : ''}`;
}

async function call<T>(url: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new BookingApiError('NETWORK', 0, null);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = isRecord(body) && isRecord(body.error) ? body.error : {};
    const code = typeof error.code === 'string' ? error.code : 'HTTP';
    throw new BookingApiError(
      /* A hold that is gone is gone, expired or never there: one code for every block,
         which forgets it and holds again. */
      code === BOOKING_ERRORS.holdNotFound ? BOOKING_ERRORS.holdExpired : code,
      response.status,
      isRecord(error.details) ? error.details : null
    );
  }
  return (isRecord(body) ? body.data : null) as T;
}

/** `GET <path>?…` with the build as `?build=` (no preflight). */
export function getBooking<T>(
  target: ApiTarget,
  path: string,
  query: Record<string, string | number | undefined> = {}
): Promise<T> {
  return call<T>(bookingUrl(target, path, { ...query, build: target.buildId }), {
    headers: { accept: 'application/json' },
  });
}

/** `POST <path>` with a JSON body and the build in `X-Hlou-Build`. */
export function postBooking<T>(target: ApiTarget, path: string, body: unknown): Promise<T> {
  return call<T>(bookingUrl(target, path), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      ...(target.buildId ? { 'x-hlou-build': target.buildId } : {}),
    },
    body: JSON.stringify(body),
  });
}

const offers = new Map<string, Promise<Offer>>();

/**
 * `GET /offer` once per page and language: every Journeys block on a page
 * shares the one request (they share the chunk, hence this map).
 */
export function loadOffer(target: ApiTarget, locale: string): Promise<Offer> {
  const key = `${target.endpoint}|${target.buildId ?? ''}|${locale}`;
  let pending = offers.get(key);
  if (!pending) {
    pending = getBooking<Offer>(target, 'offer', { locale });
    pending.catch(() => offers.delete(key));
    offers.set(key, pending);
  }
  return pending;
}

/** Tests: forget the cached offers. */
export function forgetOffers(): void {
  offers.clear();
}
