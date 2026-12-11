/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { PriceFrom } from '../blocks/journeys/api';
import type {
  JourneysSnapshot,
  JourneysSnapshotExperience,
  JourneysSnapshotExtra,
  JourneysSnapshotUnitType,
  JourneysText,
} from '../blocks/journeys/snapshot';

/*
 * `hlou/site/verticals/journeys.json` → `snapshot.verticals.journeys` (decision
 * 395, Z1b-A2): the starter's first paint of a Journeys offer, so `pnpm dev`
 * in a starter folder draws the stays, the activities, the extras and their
 * « à partir de » the way a Hlou build would.
 *
 * The body's shape is Hlou Journeys' (`journeysSpecBodySchema` in
 * `@hlou/vertical-journeys/contracts/spec`); the renderer imports nothing of
 * Hlou's, so this reads its own copy of it, leniently: Hlou validates the file
 * on import, and here an entry missing what a block needs is left out rather
 * than failing the compile. `journeys-site-contract.test.ts` in the API holds
 * the copy to the schema, and this output to the snapshot's.
 *
 * - **ids** are derived from the keys (`stay:tente-dune`, `activity:day-pass`,
 *   `extra:demi-pension`): Hlou gives its own on import;
 * - **text** in each site locale, as Hlou reads it (the locale, its base, the
 *   site's languages in order, French, then any);
 * - **photos** are the spec's media, through the compile's media table;
 * - **« à partir de »** is the lowest rate, with its basis (`unit`, `person`);
 * - `data` holds the published entries; `preview`, when the file has drafts,
 *   holds them too (as Hlou's preview builds and canvas do).
 */

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

export interface JourneysSpecCompileContext {
  /** The site's enabled locales, the source first. */
  locales: readonly string[];
  /** A spec media path → the snapshot's media id. */
  media: (path: string) => string;
  /** Is this a spec media path? */
  isMediaPath: (value: unknown) => value is string;
}

type Status = 'draft' | 'published';

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const str = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const int = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isInteger(value) ? value : fallback;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** A text of the body (`{ fr, en }`) in a locale, as Hlou picks it. */
function pick(texts: Record<string, unknown>, locale: string, siteLocales: readonly string[]) {
  const base = locale.split('-')[0];
  const exact = str(texts[locale]);
  if (exact) return exact;
  for (const [key, value] of Object.entries(texts)) {
    if (key.split('-')[0] === base && str(value)) return value as string;
  }
  for (const code of siteLocales) if (str(texts[code])) return texts[code] as string;
  return str(texts.fr) ?? Object.values(texts).map(str).find(Boolean) ?? null;
}

/** A body text in every site locale that reads one; `{}` without. */
function texts(value: unknown, locales: readonly string[]): JourneysText {
  if (!isRecord(value)) return {};
  const out: JourneysText = {};
  for (const locale of locales) {
    const text = pick(value, locale, locales);
    if (text) out[locale] = text;
  }
  return out;
}

/** An entry's status, `null` for an archived one (never shown). */
function statusOf(value: unknown): Status | null {
  if (value === 'archived') return null;
  return value === 'draft' ? 'draft' : 'published';
}

/** The lowest rate as « à partir de », with what it counts. */
function priceFrom(rates: unknown, basis: PriceFrom['basis']): PriceFrom | null {
  let best: PriceFrom | null = null;
  for (const rate of list(rates)) {
    if (!isRecord(rate) || typeof rate.priceMinor !== 'number' || rate.priceMinor < 0) continue;
    if (best && best.amountMinor <= rate.priceMinor) continue;
    best = {
      amountMinor: rate.priceMinor,
      basis: rate.priceBasis === 'person' || rate.priceBasis === 'unit' ? rate.priceBasis : basis,
    };
  }
  return best;
}

function photos(value: unknown, ctx: JourneysSpecCompileContext): string[] {
  return list(value)
    .filter(ctx.isMediaPath)
    .map((path) => ctx.media(path));
}

/** Keyed entries of a list: the ones with a key and a name. */
function entries(value: unknown): Array<Record<string, unknown> & { key: string }> {
  return list(value).filter(
    (item): item is Record<string, unknown> & { key: string } =>
      isRecord(item) && typeof item.key === 'string' && item.key !== '' && isRecord(item.name)
  );
}

const BOOKING_MODES = ['instant', 'request'] as const;
const bookingMode = (value: unknown) => (value === 'request' ? 'request' : BOOKING_MODES[0]);

const EXTRA_KINDS = ['board', 'transfer', 'equipment', 'other'] as const;
const PRICING_UNITS = ['stay', 'night', 'person', 'person_night', 'vehicle'] as const;

/* -------------------------------------------------------------------------- */
/*                                  FUNCTIONS                                 */
/* -------------------------------------------------------------------------- */

/**
 * A Journeys body (the file without its envelope) → the site snapshot's
 * `verticals.journeys`: `{ data }`, plus `preview` when it has drafts. `null`
 * for a body with no property to show.
 */
export function compileJourneysSpec(
  body: unknown,
  ctx: JourneysSpecCompileContext
): { data: JourneysSnapshot; preview?: JourneysSnapshot } | null {
  if (!isRecord(body) || !isRecord(body.property)) return null;
  const { locales } = ctx;
  const property = body.property;
  const policies = isRecord(body.policies) ? body.policies : {};
  const children = isRecord(policies.children) ? policies.children : {};
  const childRules = isRecord(children.rules) ? children.rules : {};
  const phones = list(property.phones).map(str).filter(Boolean) as string[];
  const emails = list(property.emails).map(str).filter(Boolean) as string[];

  const unitTypes: JourneysSnapshotUnitType[] = [];
  for (const stay of entries(body.stays)) {
    const status = statusOf(stay.status);
    if (!status) continue;
    const lists = isRecord(stay.amenities) ? stay.amenities : {};
    const amenities: Record<string, string[]> = {};
    for (const locale of locales) {
      const own =
        lists[locale] ??
        lists[locale.split('-')[0]!] ??
        locales.map((code) => lists[code]).find(Array.isArray) ??
        lists.fr;
      amenities[locale] = list(own).map(str).filter(Boolean) as string[];
    }
    const maxOccupancy = int(stay.maxOccupancy, 1);
    unitTypes.push({
      id: `stay:${stay.key}`,
      status,
      name: texts(stay.name, locales),
      summary: texts(stay.summary, locales),
      description: texts(stay.description, locales),
      badge: texts(stay.badge, locales),
      amenities,
      bookingMode: bookingMode(stay.bookingMode),
      maxAdults: int(stay.maxAdults, maxOccupancy),
      maxChildren: int(stay.maxChildren, 0),
      maxOccupancy,
      mediaIds: photos(stay.photos, ctx),
      priceFrom: priceFrom(stay.rates, 'unit'),
    });
  }

  const experiences: JourneysSnapshotExperience[] = [];
  for (const activity of entries(body.activities)) {
    const status = statusOf(activity.status);
    if (!status) continue;
    const pricingMode = activity.pricingMode === 'per_group' ? 'per_group' : 'per_person';
    experiences.push({
      id: `activity:${activity.key}`,
      status,
      name: texts(activity.name, locales),
      summary: texts(activity.summary, locales),
      description: texts(activity.description, locales),
      badge: texts(activity.badge, locales),
      durationMin: int(activity.durationMin, 60),
      capacity: int(activity.capacity, 1),
      pricingMode,
      bookingMode: bookingMode(activity.bookingMode),
      meetingPoint: str(activity.meetingPoint),
      childDiscountPercent:
        typeof activity.childDiscountPercent === 'number' ? activity.childDiscountPercent : null,
      mediaIds: photos(activity.photos, ctx),
      priceFrom: priceFrom(activity.rates, pricingMode === 'per_person' ? 'person' : 'unit'),
    });
  }

  const extras: JourneysSnapshotExtra[] = [];
  for (const extra of entries(body.extras)) {
    const status = statusOf(extra.status);
    const pricingUnit = PRICING_UNITS.find((unit) => unit === extra.pricingUnit);
    if (!status || !pricingUnit || typeof extra.priceMinor !== 'number') continue;
    extras.push({
      id: `extra:${extra.key}`,
      status,
      name: texts(extra.name, locales),
      description: texts(extra.description, locales),
      kind: EXTRA_KINDS.find((kind) => kind === extra.kind) ?? 'other',
      pricingUnit,
      priceMinor: extra.priceMinor,
      maxQty: typeof extra.maxQty === 'number' ? extra.maxQty : null,
      mediaIds: photos(extra.photo === undefined ? [] : [extra.photo], ctx),
      icon: str(extra.icon),
    });
  }

  const preview: JourneysSnapshot = {
    property: {
      name: texts(property.name, locales),
      summary: texts(property.summary, locales),
      timezone: str(property.timezone) ?? 'Africa/Tunis',
      currency: str(property.currency) ?? 'TND',
      checkinTime: str(property.checkinTime) ?? '14:00',
      checkoutTime: str(property.checkoutTime) ?? '11:00',
      address: str(property.address),
      lat: typeof property.lat === 'number' ? property.lat : null,
      lng: typeof property.lng === 'number' ? property.lng : null,
      phone: phones[0] ?? null,
      whatsapp: str(property.whatsapp),
      email: emails[0] ?? null,
      childMaxAge: int(childRules.childMaxAge, 11),
    },
    unitTypes,
    experiences,
    extras,
  };
  const published = <T extends { status: Status }>(rows: T[]) =>
    rows.filter((row) => row.status === 'published');
  const data: JourneysSnapshot = {
    ...preview,
    unitTypes: published(unitTypes),
    experiences: published(experiences),
    extras: published(extras),
  };
  const drafts =
    data.unitTypes.length !== unitTypes.length ||
    data.experiences.length !== experiences.length ||
    data.extras.length !== extras.length;
  return drafts ? { data, preview } : { data };
}
