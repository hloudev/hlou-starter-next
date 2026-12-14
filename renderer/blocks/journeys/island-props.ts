/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { CalendarLabels } from '../../widgets/calendar/Calendar';
import type { DateFieldLabels } from '../../widgets/calendar/DateField';
import type { Offer } from './api';
import type { JourneysMessages } from './messages';

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

/**
 * The eleven Journeys blocks, as the one island tells them apart, and `book`:
 * a booking scope's book island (decision 396), which draws nothing.
 */
export type JourneysKind =
  | 'book'
  | 'search'
  | 'unitList'
  | 'unitDetail'
  | 'experienceList'
  | 'experienceDetail'
  | 'calendar'
  | 'priceFrom'
  | 'checkout'
  | 'confirmation'
  | 'directions'
  | 'resume';

/** The icons a Journeys block draws, as path data the server picked (the island ships none). */
export type JourneysIconName =
  | 'lightning'
  | 'hourglass'
  | 'users'
  | 'bed'
  | 'timer'
  | 'check'
  | 'minus'
  | 'plus'
  | 'map-pin'
  | 'whatsapp-logo'
  | 'x'
  | 'calendar'
  | 'magnifying-glass'
  | 'lock'
  | 'pause'
  | 'phone'
  | 'compass'
  | 'clock'
  | 'arrow-right'
  | 'warning-circle';

/** The page each step leads to, base path included (`''`: this very page). */
export type JourneysHrefs = {
  results: string;
  detail: string;
  experience: string;
  checkout: string;
  confirmation: string;
  /** Where « Tout effacer » leads (the checkout): the site's home unless said. */
  cleared: string;
};

/**
 * A booking scope's `book` config as its island reads it (decision 396): the
 * scope's id, its paths, the child age filled in, the hrefs resolved (base
 * path included).
 */
export type BookIslandConfig = {
  scope: string;
  stay: string;
  dates: string;
  adults: string;
  children: string;
  units?: string;
  extras?: string;
  plan?: string;
  method?: string;
  dietary?: string;
  note?: string;
  /** The boolean path the guest's consent is read from; absent: the scope's `terms` field, if any. */
  terms?: string;
  childAge: number;
  confirmationHref: string;
  requestHref?: string;
};

/** One photo of the offer as the island draws it: the `<img>` the server worked out. */
export type IslandPhoto = {
  src: string;
  srcSet?: string;
  sizes?: string;
  alt: string;
};

/**
 * Everything the Journeys island renders from: plain JSON the server shell
 * wrote. `endpoint` empty (the canvas, a draft) draws the block's frame and
 * never fetches.
 */
export type JourneysIslandProps = {
  kind: JourneysKind;
  /** The block's id: the island's element ids start with it. */
  id: string;
  endpoint: string;
  /** A preview build's id (`X-Hlou-Build`): test mode. */
  buildId?: string;
  locale: string;
  dir: 'ltr' | 'rtl';
  /** 1 Monday … 7 Sunday. */
  firstDay: number;
  messages: JourneysMessages;
  calendar: DateFieldLabels & CalendarLabels;
  icons: Partial<Record<JourneysIconName, string[]>>;
  hrefs: JourneysHrefs;
  /** The block's own choices: the search's look, or the resume block's. */
  look?: 'hero' | 'compact' | 'strip' | 'card';
  /** The checkout's « Tout effacer » line; shown unless `false`. */
  showClear?: boolean;
  unitTypeId?: string;
  experienceId?: string;
  showExperiences?: boolean;
  showSearch?: boolean;
  /**
   * The site snapshot's offer (`{ $journeys }`): drawn first, before
   * `GET /offer` answers, then replaced by the answer. Its `bookings` and its
   * prices are first paint only. Lists and details get it.
   */
  first?: Offer;
  /** Each unit type's and outing's photos, by id, from the snapshot's media. */
  photos?: Record<string, IslandPhoto[]>;
  /** `book`: the scope it books for. */
  book?: BookIslandConfig;
  /** Tests: today's `YYYY-MM-DD`. */
  today?: string;
};
