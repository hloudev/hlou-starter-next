/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { SiteSnapshot } from '../contracts';
import type { SiteEnv } from './env';
import { AI_CRAWLERS } from './crawlers';
import { absoluteUrl, siteIsIndexable } from './env';
import { escapeHtml } from './head';
import {
  getSiteDescription,
  getSiteName,
  getSourceLocale,
  hasSvgIcon,
  localePath,
  siteRoutes,
  themeColor,
  themeColorValue,
} from './routes';
import { pageSeo } from './seo';

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

/** Shaped as Next's `MetadataRoute.Sitemap[number]`, so the starter returns it as is. */
export type SitemapEntry = {
  url: string;
  changeFrequency: 'weekly' | 'monthly';
  priority: number;
  alternates: { languages: Record<string, string> };
};

/** One `robots.txt` group: who, and allow or disallow. */
export type RobotsRule =
  | { userAgent: string | string[]; allow: string }
  | { userAgent: string | string[]; disallow: string };

/**
 * Shaped as Next's `MetadataRoute.Robots`: one rule, or one per group when
 * the site turns AI crawlers away.
 */
export type RobotsData = {
  rules: RobotsRule | RobotsRule[];
  sitemap: string;
};

/** Shaped as Next's `MetadataRoute.Manifest`. */
export type WebManifest = {
  name: string;
  short_name: string;
  description?: string;
  start_url: string;
  display: 'standalone';
  background_color: string;
  theme_color: string;
  icons: { src: string; sizes: string; type: string; purpose?: 'maskable' }[];
};

/* -------------------------------------------------------------------------- */
/*                                   SITEMAP                                  */
/* -------------------------------------------------------------------------- */

/**
 * One entry per exported page; each carries every locale as an alternate. A
 * page marked `indexable: false` is left out — it is `noindex` anyway.
 */
export function sitemapEntries(snapshot: SiteSnapshot, env: SiteEnv): SitemapEntry[] {
  const defaultLocale = getSourceLocale(snapshot).code;
  const byPath = new Map<string, Set<string>>();
  for (const route of siteRoutes(snapshot)) {
    if (route.page.indexable === false) continue;
    const locales = byPath.get(route.path) ?? new Set<string>();
    locales.add(route.locale);
    byPath.set(route.path, locales);
  }

  const entries: SitemapEntry[] = [];
  for (const [path, locales] of byPath) {
    const languages: Record<string, string> = {};
    for (const locale of locales) languages[locale] = absoluteUrl(env, localePath(locale, path));
    const depth = path.split('/').filter(Boolean).length;
    for (const locale of locales) {
      entries.push({
        url: absoluteUrl(env, localePath(locale, path)),
        changeFrequency: path === '/' ? 'weekly' : 'monthly',
        priority: locale === defaultLocale ? (path === '/' ? 1 : depth > 1 ? 0.7 : 0.85) : 0.6,
        alternates: { languages },
      });
    }
  }
  return entries;
}

/** `sitemap.xml`, written the way Next writes it. */
export function sitemapXml(entries: readonly SitemapEntry[]): string {
  const urls = entries.map((entry) => {
    const alternates = Object.entries(entry.alternates.languages).map(
      ([hreflang, href]) =>
        `<xhtml:link rel="alternate" hreflang="${hreflang}" href="${escapeHtml(href)}" />\n`
    );
    return (
      `<url>\n<loc>${escapeHtml(entry.url)}</loc>\n${alternates.join('')}` +
      `<changefreq>${entry.changeFrequency}</changefreq>\n<priority>${entry.priority}</priority>\n</url>\n`
    );
  });
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
    urls.join('') +
    '</urlset>\n'
  );
}

/* -------------------------------------------------------------------------- */
/*                                   ROBOTS                                   */
/* -------------------------------------------------------------------------- */

/**
 * The site's crawl rule: nothing on a preview build, on a build the platform
 * closed, or when the site is set not to be indexed; otherwise everything,
 * less the AI-crawler families the site turned away (`settings.seo`).
 * Closed wins: a closed site writes no AI group, everyone is already out.
 */
export function robotsData(env: SiteEnv, snapshot: SiteSnapshot): RobotsData {
  const sitemap = `${env.siteUrl}/sitemap.xml`;
  if (!siteIsIndexable(env, snapshot.settings)) {
    return { rules: { userAgent: '*', disallow: '/' }, sitemap };
  }
  const seo = snapshot.settings.seo;
  const blocked = [
    ...(seo?.aiSearch === false ? AI_CRAWLERS.aiSearch : []),
    ...(seo?.aiTraining === false ? AI_CRAWLERS.aiTraining : []),
  ];
  const all: RobotsRule = { userAgent: '*', allow: '/' };
  if (blocked.length === 0) return { rules: all, sitemap };
  return { rules: [all, { userAgent: blocked, disallow: '/' }], sitemap };
}

/** `robots.txt`, written the way Next writes it. */
export function robotsTxt(data: RobotsData): string {
  const rules = Array.isArray(data.rules) ? data.rules : [data.rules];
  const groups = rules.map((rule) => {
    const agents = Array.isArray(rule.userAgent) ? rule.userAgent : [rule.userAgent];
    const directive = 'allow' in rule ? `Allow: ${rule.allow}` : `Disallow: ${rule.disallow}`;
    return `${agents.map((agent) => `User-Agent: ${agent}`).join('\n')}\n${directive}\n`;
  });
  return `${groups.join('\n')}\nSitemap: ${data.sitemap}\n`;
}

/* -------------------------------------------------------------------------- */
/*                                  LLMS.TXT                                  */
/* -------------------------------------------------------------------------- */

/** One line of Markdown: no line breaks, no brackets that would end a link early. */
function inline(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/[[\]]/g, '').trim();
}

/**
 * `llms.txt` (llmstxt.org): the site's name and description, then every page
 * the sitemap lists — title, absolute URL, description — one section per
 * locale, the source locale first. `null` when the site is closed to search
 * engines (what crawlers may not read, the file does not advertise), or when
 * the site chose to publish none (`settings.seo.llmsTxt: false`).
 */
export function llmsTxt(snapshot: SiteSnapshot, env: SiteEnv): string | null {
  if (!siteIsIndexable(env, snapshot.settings)) return null;
  if (snapshot.settings.seo?.llmsTxt === false) return null;
  const source = getSourceLocale(snapshot).code;
  const byLocale = new Map<string, string[]>();
  for (const route of siteRoutes(snapshot)) {
    if (route.page.indexable === false) continue;
    const { title, description } = pageSeo(snapshot, route.locale, route);
    const url = absoluteUrl(env, localePath(route.locale, route.path));
    const line = `- [${inline(title) || url}](${url})${description ? `: ${inline(description)}` : ''}`;
    const lines = byLocale.get(route.locale) ?? [];
    lines.push(line);
    byLocale.set(route.locale, lines);
  }

  const description = getSiteDescription(snapshot, source);
  const parts = [`# ${inline(getSiteName(snapshot, source))}`];
  if (description) parts.push(`> ${inline(description)}`);
  const locales = [...byLocale.keys()].sort((a, b) =>
    a === source ? -1 : b === source ? 1 : a.localeCompare(b)
  );
  for (const locale of locales) {
    const heading = locales.length > 1 ? `## Pages (${locale})` : '## Pages';
    parts.push(`${heading}\n\n${(byLocale.get(locale) ?? []).join('\n')}`);
  }
  return `${parts.join('\n\n')}\n`;
}

/* -------------------------------------------------------------------------- */
/*                                  MANIFEST                                  */
/* -------------------------------------------------------------------------- */

/**
 * The install manifest: the generated PNGs (both templates ship
 * fallbacks), the maskable one marked so, `icon.svg` when the set has one —
 * and the same theme colour the head names (`themeColorValue`).
 */
export function webManifest(snapshot: SiteSnapshot): WebManifest {
  const name = getSiteName(snapshot);
  return {
    name,
    short_name: name,
    description: getSiteDescription(snapshot),
    start_url: `/${getSourceLocale(snapshot).code}/`,
    display: 'standalone',
    background_color: themeColor(snapshot, 'paper', '#f4f1ea'),
    theme_color: themeColorValue(snapshot),
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ...(hasSvgIcon(snapshot) ? [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }] : []),
    ],
  };
}
