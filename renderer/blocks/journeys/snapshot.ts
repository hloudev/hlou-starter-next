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
 * The Hlou Journeys offer as a site snapshot carries it (`verticals.journeys`,
 * decision 365, M50 J8b). The renderer imports nothing from `@hlou/*`, so this
 * is a copy of the shape `@hlou/vertical-journeys` writes and validates
 * (`journeysSnapshotSchema`); `journeys-site-contract.test.ts` in
 * `packages/api` holds the two together. Text is per site locale; photos are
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
  /** The oldest age that counts as a child (decision 378); absent before F4. */
  childMaxAge?: number;
};

export type JourneysSnapshotUnitType = {
  id: string;
  status: 'draft' | 'published';
  name: JourneysText;
  summary: JourneysText;
  description: JourneysText;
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
  durationMin: number;
  capacity: number;
  pricingMode: 'per_person' | 'per_group';
  bookingMode: 'instant' | 'request';
  meetingPoint: string | null;
  /** « Tarif enfant » in percent, `null` when off (decision 378); absent before F4. */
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
    field('photo', 'media'),
    field('photos', 'media'),
    field('priceFrom', 'money'),
    field('maxOccupancy', 'number'),
  ],
  experiences: [
    field('name', 'text'),
    field('summary', 'text'),
    field('description', 'text'),
    field('photo', 'media'),
    field('photos', 'media'),
    field('priceFrom', 'money'),
    field('durationMin', 'number'),
  ],
  extras: [field('name', 'text'), field('description', 'text'), field('price', 'money')],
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

/** « à partir de » as a money value a list block formats, or `null`. */
function moneyFrom(priceFrom: PriceFrom | null, currency: string) {
  return priceFrom ? { amount: priceFrom.amountMinor, currency } : null;
}

/**
 * What a `{ $journeys: source }` binding resolves to (M50 J8b): a static
 * collection of the offer's entries in one locale — names and text, photos
 * resolved against the site's media, « à partir de » as money — so a list
 * block draws it as it draws records. A record's `slug` is the entry's id
 * (`hrefTemplate: '/sejour?unit={slug}'`). `property` is a collection of one.
 */
export function resolveJourneysSource(
  data: JourneysSnapshot | null,
  source: JourneysSource,
  read: JourneysReadContext
): ResolvedCollection {
  const currency = data?.property.currency ?? '';
  const records: ResolvedRecord[] = [];
  if (data && source === 'unitTypes') {
    for (const unit of data.unitTypes) {
      const photos = photosOf(unit.mediaIds, read);
      records.push({
        id: unit.id,
        slug: unit.id,
        data: {
          name: pickText(unit.name, read),
          summary: pickText(unit.summary, read),
          description: pickText(unit.description, read),
          photo: photos[0] ?? null,
          photos,
          priceFrom: moneyFrom(unit.priceFrom, currency),
          maxOccupancy: unit.maxOccupancy,
        },
      });
    }
  } else if (data && source === 'experiences') {
    for (const experience of data.experiences) {
      const photos = photosOf(experience.mediaIds, read);
      records.push({
        id: experience.id,
        slug: experience.id,
        data: {
          name: pickText(experience.name, read),
          summary: pickText(experience.summary, read),
          description: pickText(experience.description, read),
          photo: photos[0] ?? null,
          photos,
          priceFrom: moneyFrom(experience.priceFrom, currency),
          durationMin: experience.durationMin,
        },
      });
    }
  } else if (data && source === 'extras') {
    for (const extra of data.extras) {
      records.push({
        id: extra.id,
        slug: extra.id,
        data: {
          name: pickText(extra.name, read),
          description: pickText(extra.description, read),
          price: { amount: extra.priceMinor, currency },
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
 * The booking blocks' first paint (M50 J8b): the offer in one locale, shaped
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
      })),
      policies: [],
    },
    photos,
  };
}
