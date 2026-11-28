/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */

import type { CSSProperties } from 'react';

/* -------------------------------------------------------------------------- */
/*                                  CONSTANTS                                 */
/* -------------------------------------------------------------------------- */

/**
 * Every dimension the Journeys blocks draw with (JD board 09 and 13,
 * `docs/design/journeys/README.md` « JOURNEYS_BLOCK_LAYOUT »), in px. The
 * blocks never write one of these numbers themselves: the server shell sets
 * them as `--jr-*` custom properties on the block root
 * (`journeysLayoutStyle`), and `styles/site.css` reads them. Colours are the
 * site's own `--site-*` tokens; the one exception is the preview ribbon
 * (`testRibbon`), which a production build never draws.
 */
export const JOURNEYS_BLOCK_LAYOUT = {
  search: { fieldPadBlock: 12, fieldPadInline: 16, button: 52, pad: 8 },
  result: { media: 360, side: 260, padBlock: 26, padInline: 30, mediaPhone: 190 },
  calendar: { cell: 42, gap: 2, months: 2, monthGap: 36 },
  detail: { side: 380, gap: 56, gallery: 440 },
  checkout: { side: 400, gap: 48, section: 28, choicePad: 18 },
  summary: { pad: 26 },
  bar: { padBlock: 14, padEnd: 26 },
  confirmation: { seal: 72, max: 680 },
  departure: { date: 110, padBlock: 16 },
  state: { padBlock: 22, padInline: 24, seal: 48, max: 820 },
  testRibbon: { padBlock: 8, stripe: 10, size: 13 },
} as const;

/** The custom property each value travels in: `--jr-<group>-<name>` (kebab case). */
export function journeysLayoutVar(group: string, name: string): string {
  const kebab = (value: string) => value.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  return `--jr-${kebab(group)}-${kebab(name)}`;
}

/* -------------------------------------------------------------------------- */
/*                                  FUNCTIONS                                 */
/* -------------------------------------------------------------------------- */

/** The block root's `style`: every layout value as a `--jr-*` length (`months` stays a count). */
export function journeysLayoutStyle(): CSSProperties {
  const vars: Record<string, string> = {};
  for (const [group, values] of Object.entries(JOURNEYS_BLOCK_LAYOUT)) {
    for (const [name, value] of Object.entries(values)) {
      vars[journeysLayoutVar(group, name)] = name === 'months' ? String(value) : `${value}px`;
    }
  }
  return vars as CSSProperties;
}
