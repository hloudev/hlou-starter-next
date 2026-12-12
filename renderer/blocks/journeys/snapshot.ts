/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type {
  FieldDoc,
  MediaDoc,
  ResolvedCollection,
  ResolvedMedia,
  ResolvedRecord,
} from '../../contracts';
import type { JourneysSource } from '../../contracts/guards';
import type { Offer, OfferExperience, OfferExtra, OfferUnitType, PriceFrom } from './api';
import type { IslandPhoto } from './island-props';

import { mediaImgAttrs } from '../media';

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

/*
 * The Hlou Journeys offer as a site snapshot carries it (`verticals.journeys`).
 * The renderer imports nothing from Hlou's packages, so this
 * is a copy of the shape the booking service writes and validates
 * (`journeysSnapshotSchema`); `journeys-site-contract.test.ts` in
 * the API holds the two together. Text is per site locale; photos are
 * media ids of the site's library, resolved against `snapshot.media` like any
 * other medium. Prices are « à partir de », for first paint only: the booking
 * API stays the truth.
 */

/** Text in each site locale: `{ fr: 'Tente Oasis', ar: '…' }`. */
export type JourneysText = Record<string, string>;

export type JourneysSnapshotProperty = {
  name: JourneysText;
  summary: JourneysText;
  timezone: string;
  currency: string;
  checkinTime: string;
  checkoutTime: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  /** The oldest age that counts as a child; absent before F4. */
  childMaxAge?: number;
};

export type JourneysSnapshotUnitType = {
  id: string;
  status: 'draft' | 'published';
  name: JourneysText;
  summary: JourneysText;
  description: JourneysText;
  /** « Coup de cœur » per locale; absent before decision 397. */
  badge?: JourneysText;
  amenities: Record<string, string[]>;
  bookingMode: 'instant' | 'request';
  maxAdults: number;
  maxChildren: number;
  maxOccupancy: number;
  mediaIds: string[];
  priceFrom: PriceFrom | null;
};

export type JourneysSnapshotExperience = {
  id: string;
  status: 'draft' | 'published';
  name: JourneysText;
  summary: JourneysText;
  description: JourneysText;
  /** A short label per locale; absent before decision 397. */
  badge?: JourneysText;
  durationMin: number;
  capacity: number;
  pricingMode: 'per_person' | 'per_group';
  bookingMode: 'instant' | 'request';
  meetingPoint: string | null;
  /** « Tarif enfant » in percent, `null` when off; absent before F4. */
  childDiscountPercent?: number | null;
  mediaIds: string[];
  priceFrom: PriceFrom | null;
};

export type JourneysSnapshotExtra = {
  id: string;
  status: 'draft' | 'published';
  name: JourneysText;
  description: JourneysText;
  kind: OfferExtra['kind'];
  pricingUnit: OfferExtra['pricingUnit'];
  priceMinor: number;
  maxQty: number | null;
  /** Its photo (one at most); absent before decision 397. */
  mediaIds?: string[];
  /** A Phosphor icon name; absent before decision 397. */
  icon?: string | null;
};

export type JourneysSnapshot = {
  property: JourneysSnapshotProperty;
  unitTypes: JourneysSnapshotUnitType[];
  experiences: JourneysSnapshotExperience[];
  extras: JourneysSnapshotExtra[];
};

/** What one read of the offer needs from the snapshot around it. */
export type JourneysReadContext = {
  locale: string;
  /** The site's source locale: the fallback of a text missing in `locale`. */
  source: string;
  media: Readonly<Record<string, MediaDoc>>;
};

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const hasId = (value: unknown): boolean => isRecord(value) && typeof value.id === 'string';

/**
 * A record's spec key from its name, as the site spec's export writes them
 * (`specKeyOf` in `@hlou/vertical-journeys/contracts/spec`, copied: the
 * renderer imports no Hlou package): accents dropped, lower case, words joined
 * by `-`; `fallback` when nothing is left (a name in Arabic script only).
 */
export function journeysKeyOf(name: string, fallback: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
  return slug || fallback;
}

/**
 * The keys of one list, unique in it (`dune`, `dune-2`): an id a compiled spec
 * wrote (`stay:dune`) names its key itself; a database id gets the key of its
 * name in the site's source language, as the export would write it.
 */
function keysOf(
  entries: ReadonlyArray<{ id: string; name: JourneysText }>,
  prefix: string,
  read: JourneysReadContext
): Map<string, string> {
  const used = new Set<string>();
  const keys = new Map<string, string>();
  entries.forEach((entry, index) => {
    const own = /^[a-z]+:(.+)$/.exec(entry.id)?.[1];
    const name = pickText(entry.name, { ...read, locale: read.source });
    const base = own ?? journeysKeyOf(name, `${prefix}-${index + 1}`);
    let key = base;
    for (let n = 2; used.has(key); n += 1) key = `${base}-${n}`;
    used.add(key);
    keys.set(entry.id, key);
  });
  return keys;
}

/** A text in the locale, else the source's, else any; `''` with none. */
export function pickText(text: JourneysText | undefined, read: JourneysReadContext): string {
  if (!isRecord(text)) return '';
  return text[read.locale] ?? text[read.source] ?? Object.values(text)[0] ?? '';
}

const orNull = (value: string) => (value === '' ? null : value);

/** One library asset as a block draws it, alt in the page's locale. */
function resolvedMedia(id: string, read: JourneysReadContext): ResolvedMedia | null {
  const asset = read.media[id];
  if (!asset) return null;
  return {
    url: asset.url,
    width: asset.width,
    height: asset.height,
    alt: asset.alt[read.locale] ?? asset.alt[read.source] ?? Object.values(asset.alt)[0] ?? '',
    mime: asset.mime,
    ...(asset.renditions ? { renditions: asset.renditions } : {}),
  };
}

function photosOf(ids: readonly string[], read: JourneysReadContext): ResolvedMedia[] {
  return ids.flatMap((id) => {
    const media = resolvedMedia(id, read);
    return media ? [media] : [];
  });
}

/* -------------------------------------------------------------------------- */
/*                                  FUNCTIONS                                 */
/* -------------------------------------------------------------------------- */

/**
 * The snapshot's Journeys part, narrowed: `null` for anything that is not an
 * offer (a site without Journeys, a version frozen before the seam). The
 * vertical validated it when it wrote it; this only refuses what is not
 * shaped like one.
 */
export function readJourneysSnapshot(value: unknown): JourneysSnapshot | null {
  if (!isRecord(value) || !isRecord(value.property)) return null;
  const { unitTypes, experiences, extras } = value;
  if (!Array.isArray(unitTypes) || !Array.isArray(experiences) || !Array.isArray(extras)) {
    return null;
  }
  return {
    property: value.property as JourneysSnapshotProperty,
    unitTypes: unitTypes.filter(hasId) as JourneysSnapshotUnitType[],
    experiences: experiences.filter(hasId) as JourneysSnapshotExperience[],
    extras: extras.filter(hasId) as JourneysSnapshotExtra[],
  };
}

const field = (key: string, type: FieldDoc['type']): FieldDoc => ({
  key,
  label: key,
  type,
  required: false,
  localized: false,
});

/** The fields each source's records carry, typed so a list block prints them right. */
const SOURCE_FIELDS: Record<JourneysSource, FieldDoc[]> = {
  unitTypes: [
    field('name', 'text'),
    field('summary', 'text'),
    field('description', 'text'),
    field('badge', 'text'),
    field('photo', 'media'),
    field('photos', 'media'),
    field('priceFrom', 'money'),
    field('maxOccupancy', 'number'),
    field('key', 'text'),
  ],
  experiences: [
    field('name', 'text'),
    field('summary', 'text'),
    field('description', 'text'),
    field('badge', 'text'),
    field('photo', 'media'),
    field('photos', 'media'),
    field('priceFrom', 'money'),
    field('durationMin', 'number'),
    field('key', 'text'),
  ],
  extras: [
    field('name', 'text'),
    field('description', 'text'),
    field('price', 'money'),
    field('photo', 'media'),
    field('icon', 'text'),
    field('pricingUnit', 'text'),
    field('maxQty', 'number'),
    field('key', 'text'),
  ],
  offer: [
    field('kind', 'text'),
    field('name', 'text'),
    field('summary', 'text'),
    field('description', 'text'),
    field('badge', 'text'),
    field('photo', 'media'),
    field('photos', 'media'),
    field('priceFrom', 'money'),
    field('key', 'text'),
  ],
  property: [
    field('name', 'text'),
    field('summary', 'text'),
    field('address', 'text'),
    field('phone', 'phone'),
    field('whatsapp', 'phone'),
    field('email', 'email'),
    field('checkinTime', 'text'),
    field('checkoutTime', 'text'),
  ],
};

/**
 * « à partir de » as a money value a list block formats, or `null`. `basis` says
 * what it counts (`unit`: a night of the unit, `person`: a night or a seat per person,
 * decision 397); a money reader ignores it.
 */
function moneyFrom(priceFrom: PriceFrom | null, currency: string) {
  return priceFrom
    ? { amount: priceFrom.amountMinor, currency, basis: priceFrom.basis ?? 'unit' }
    : null;
}

/** A stay's record data, as `unitTypes` and `offer` give it. */
function unitTypeData(unit: JourneysSnapshotUnitType, currency: string, read: JourneysReadContext) {
  const photos = photosOf(unit.mediaIds, read);
  return {
    name: pickText(unit.name, read),
    summary: pickText(unit.summary, read),
    description: pickText(unit.description, read),
    badge: pickText(unit.badge, read),
    photo: photos[0] ?? null,
    photos,
    priceFrom: moneyFrom(unit.priceFrom, currency),
  };
}

/** An activity's record data, as `experiences` and `offer` give it. */
function experienceData(
  experience: JourneysSnapshotExperience,
  currency: string,
  read: JourneysReadContext
) {
  const photos = photosOf(experience.mediaIds, read);
  return {
    name: pickText(experience.name, read),
    summary: pickText(experience.summary, read),
    description: pickText(experience.description, read),
    badge: pickText(experience.badge, read),
    photo: photos[0] ?? null,
    photos,
    priceFrom: moneyFrom(experience.priceFrom, currency),
  };
}

/**
 * What a `{ $journeys: source }` binding resolves to: a static
 * collection of the offer's entries in one locale — names and text, photos
 * resolved against the site's media, « à partir de » as money — so a list
 * block draws it as it draws records. A record's `slug` is the entry's id
 * (`hrefTemplate: '/sejour?unit={slug}'`). `property` is a collection of one.
 * `offer` (decision 397) is the stays then the activities, each in its position
 * order, every record with `kind: 'stay' | 'activity'` and the fields both share.
 * Every stay, activity and extra also carries `key`, its spec key (`keysOf`):
 * what a link can name instead of an id that changes per import (`?stay=dune`).
 */
export function resolveJourneysSource(
  data: JourneysSnapshot | null,
  source: JourneysSource,
  read: JourneysReadContext
): ResolvedCollection {
  const currency = data?.property.currency ?? '';
  const records: ResolvedRecord[] = [];
  const stayKeys = keysOf(data?.unitTypes ?? [], 'stay', read);
  const activityKeys = keysOf(data?.experiences ?? [], 'activity', read);
  if (data && source === 'unitTypes') {
    for (const unit of data.unitTypes) {
      records.push({
        id: unit.id,
        slug: unit.id,
        data: {
          ...unitTypeData(unit, currency, read),
          maxOccupancy: unit.maxOccupancy,
          key: stayKeys.get(unit.id) ?? '',
        },
      });
    }
  } else if (data && source === 'experiences') {
    for (const experience of data.experiences) {
      records.push({
        id: experience.id,
        slug: experience.id,
        data: {
          ...experienceData(experience, currency, read),
          durationMin: experience.durationMin,
          key: activityKeys.get(experience.id) ?? '',
        },
      });
    }
  } else if (data && source === 'offer') {
    for (const unit of data.unitTypes) {
      records.push({
        id: unit.id,
        slug: unit.id,
        data: {
          kind: 'stay',
          ...unitTypeData(unit, currency, read),
          key: stayKeys.get(unit.id) ?? '',
        },
      });
    }
    for (const experience of data.experiences) {
      records.push({
        id: experience.id,
        slug: experience.id,
        data: {
          kind: 'activity',
          ...experienceData(experience, currency, read),
          key: activityKeys.get(experience.id) ?? '',
        },
      });
    }
  } else if (data && source === 'extras') {
    const extraKeys = keysOf(data.extras, 'extra', read);
    for (const extra of data.extras) {
      records.push({
        id: extra.id,
        slug: extra.id,
        data: {
          name: pickText(extra.name, read),
          description: pickText(extra.description, read),
          price: { amount: extra.priceMinor, currency },
          photo: photosOf(extra.mediaIds ?? [], read)[0] ?? null,
          icon: extra.icon ?? '',
          pricingUnit: extra.pricingUnit,
          maxQty: extra.maxQty,
          key: extraKeys.get(extra.id) ?? '',
        },
      });
    }
  } else if (data && source === 'property') {
    const { property } = data;
    records.push({
      id: 'property',
      slug: 'property',
      data: {
        name: pickText(property.name, read),
        summary: pickText(property.summary, read),
        address: property.address ?? '',
        phone: property.phone ?? '',
        whatsapp: property.whatsapp ?? '',
        email: property.email ?? '',
        checkinTime: property.checkinTime,
        checkoutTime: property.checkoutTime,
      },
    });
  }
  return {
    $resolved: 'collection',
    collectionKey: `journeys.${source}`,
    delivery: 'static',
    fields: SOURCE_FIELDS[source],
    records,
  };
}

/**
 * A photo as the island draws it: the `<img>` attributes the server worked out.
 * No width and height: the frame sizes it (`img.hl-jr-media`), and their ratio
 * would size the frame instead.
 */
function islandPhoto(media: ResolvedMedia): IslandPhoto {
  const attrs = mediaImgAttrs(media, { sizes: '(min-width: 768px) 50vw, 100vw' });
  return {
    src: attrs.src,
    ...(attrs.srcSet ? { srcSet: attrs.srcSet, sizes: attrs.sizes } : {}),
    alt: media.alt ?? '',
  };
}

/** The most photos a block draws of one entry (the gallery: one large, two small). */
const PHOTOS_PER_ENTRY = 3;

/**
 * The booking blocks' first paint: the offer in one locale, shaped
 * as `GET /offer` answers it, and each unit type's and outing's photos. The
 * island draws it before the API answers and keeps the API's answer after.
 * `bookings` reads `open` until then: what the site takes, and every price,
 * comes from the API.
 */
export function journeysFirstPaint(
  data: JourneysSnapshot,
  read: JourneysReadContext & { environment: Offer['environment'] }
): { offer: Offer; photos: Record<string, IslandPhoto[]> } {
  const photos: Record<string, IslandPhoto[]> = {};
  const keep = (id: string, mediaIds: readonly string[]) => {
    const list = photosOf(mediaIds.slice(0, PHOTOS_PER_ENTRY), read).map(islandPhoto);
    if (list.length > 0) photos[id] = list;
  };
  const unitTypes: OfferUnitType[] = data.unitTypes.map((unit) => {
    keep(unit.id, unit.mediaIds);
    return {
      id: unit.id,
      status: unit.status,
      name: pickText(unit.name, read),
      summary: orNull(pickText(unit.summary, read)),
      description: orNull(pickText(unit.description, read)),
      badge: orNull(pickText(unit.badge, read)),
      amenities: unit.amenities?.[read.locale] ?? unit.amenities?.[read.source] ?? [],
      bookingMode: unit.bookingMode,
      maxAdults: unit.maxAdults,
      maxChildren: unit.maxChildren,
      maxOccupancy: unit.maxOccupancy,
      mediaIds: unit.mediaIds,
      priceFrom: unit.priceFrom,
    };
  });
  const experiences: OfferExperience[] = data.experiences.map((experience) => {
    keep(experience.id, experience.mediaIds);
    return {
      id: experience.id,
      status: experience.status,
      name: pickText(experience.name, read),
      summary: orNull(pickText(experience.summary, read)),
      description: orNull(pickText(experience.description, read)),
      badge: orNull(pickText(experience.badge, read)),
      durationMin: experience.durationMin,
      capacity: experience.capacity,
      pricingMode: experience.pricingMode,
      bookingMode: experience.bookingMode,
      meetingPoint: experience.meetingPoint,
      childDiscountPercent: experience.childDiscountPercent ?? null,
      mediaIds: experience.mediaIds,
      priceFrom: experience.priceFrom,
    };
  });
  const { property } = data;
  return {
    offer: {
      environment: read.environment,
      bookings: 'open',
      locale: read.locale,
      property: {
        name: pickText(property.name, read),
        timezone: property.timezone,
        currency: property.currency,
        checkinTime: property.checkinTime,
        address: property.address,
        lat: property.lat,
        lng: property.lng,
        phone: property.phone,
        whatsapp: property.whatsapp,
        email: property.email,
        ...(property.childMaxAge !== undefined ? { childMaxAge: property.childMaxAge } : {}),
        paymentMethods: [],
      },
      unitTypes,
      experiences,
      extras: data.extras.map((extra) => ({
        id: extra.id,
        name: pickText(extra.name, read),
        description: orNull(pickText(extra.description, read)),
        kind: extra.kind,
        pricingUnit: extra.pricingUnit,
        priceMinor: extra.priceMinor,
        maxQty: extra.maxQty,
        mediaIds: extra.mediaIds ?? [],
        icon: extra.icon ?? null,
      })),
      policies: [],
    },
    photos,
  };
}
