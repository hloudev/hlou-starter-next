/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { SiteSnapshot, SiteStructuredData } from '../contracts';
import type { SiteEnv } from './env';
import { absoluteUrl, resolveSiteUrl } from './env';
import { getSiteDescription, getSiteLogo, getSiteName, getSourceLocale } from './routes';
import { socialProfileUrls } from './social';

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

export type JsonLd = Record<string, unknown> & {
  '@context': 'https://schema.org';
};

/* -------------------------------------------------------------------------- */
/*                                  FUNCTIONS                                 */
/* -------------------------------------------------------------------------- */

/**
 * The owner for the site — emitted once per page: `Organization`, or
 * `LocalBusiness` when the Référencement tab says so (`settings.seo.structuredData`).
 * `logo` is the source locale's `site.logoImage` (Google wants one stable
 * logo), `sameAs` the site's social profiles; the address, phone, email,
 * price range and hours are the tab's.
 */
export function organizationJsonLd(snapshot: SiteSnapshot, env: SiteEnv, locale?: string): JsonLd {
  const logo = getSiteLogo(snapshot, getSourceLocale(snapshot).code);
  const description = getSiteDescription(snapshot, locale);
  const sameAs = socialProfileUrls(snapshot.settings.social);
  const data = snapshot.settings.seo?.structuredData;
  const local = data?.type === 'LocalBusiness';
  const address = data ? postalAddress(data) : null;
  const hours = local ? openingHours(data.openingHours) : [];
  return {
    '@context': 'https://schema.org',
    '@type': local ? 'LocalBusiness' : 'Organization',
    name: getSiteName(snapshot, locale),
    url: env.siteUrl,
    ...(logo ? { logo: resolveSiteUrl(env, logo.url) } : {}),
    /* Google reads a LocalBusiness's picture from `image`. */
    ...(logo && local ? { image: resolveSiteUrl(env, logo.url) } : {}),
    ...(description ? { description } : {}),
    ...(address ? { address } : {}),
    ...(data?.phone ? { telephone: data.phone } : {}),
    ...(data?.email ? { email: data.email } : {}),
    ...(local && data.priceRange ? { priceRange: data.priceRange } : {}),
    ...(hours.length > 0 ? { openingHours: hours } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

/** A `PostalAddress` from the fields given; `null` when none is. */
function postalAddress(data: SiteStructuredData): Record<string, string> | null {
  const fields: Array<[string, string | undefined]> = [
    ['streetAddress', data.streetAddress],
    ['postalCode', data.postalCode],
    ['addressLocality', data.locality],
    ['addressRegion', data.region],
    ['addressCountry', data.country?.toUpperCase()],
  ];
  const given = fields.filter((entry): entry is [string, string] => Boolean(entry[1]));
  if (given.length === 0) return null;
  return { '@type': 'PostalAddress', ...Object.fromEntries(given) };
}

/** schema.org's `openingHours` text, one rule per line (`Mo-Fr 09:00-18:00`). */
function openingHours(text: string | undefined): string[] {
  return (text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

/** `WebSite` with every locale's home as `inLanguage` alternates. */
export function webSiteJsonLd(snapshot: SiteSnapshot, env: SiteEnv, locale: string): JsonLd {
  const description = getSiteDescription(snapshot, locale);
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: getSiteName(snapshot, locale),
    url: absoluteUrl(env, `/${locale}`),
    inLanguage: snapshot.locales.map((info) => info.code),
    ...(description ? { description } : {}),
  };
}

/** `WebPage` for one rendered route. */
export function webPageJsonLd(
  env: SiteEnv,
  input: { locale: string; path: string; title: string; description?: string }
): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: input.title,
    url: absoluteUrl(env, `/${input.locale}${input.path === '/' ? '' : input.path}`),
    inLanguage: input.locale,
    isPartOf: { '@type': 'WebSite', url: absoluteUrl(env, `/${input.locale}`) },
    ...(input.description ? { description: input.description } : {}),
  };
}

/** Serialised for a `<script type="application/ld+json">`; `<` escaped so a title can't close the tag. */
export function serializeJsonLd(items: JsonLd[]): string {
  return JSON.stringify(items.length === 1 ? items[0] : items).replace(/</g, '\\u003c');
}
