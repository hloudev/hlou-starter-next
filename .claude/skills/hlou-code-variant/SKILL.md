---
name: hlou-code-variant
description: The one sanctioned way to change a Hlou block's markup — a codeVariant === 'custom:<name>' branch in renderer/blocks/<key>/Component.tsx that only the instances carrying that variant draw, with a worked example. Use when a request changes how a section or block looks beyond what Hlou's design tokens can do, adds a section no block draws, or wires custom code into a Hlou page.
---

# Code variants

A block type's `Component.tsx` draws **every instance of that type on every
page**. Restyling it wholesale changes the whole site and freezes the file
against Hlou's fixes. Instead, add a **variant**: a branch that only the
instances carrying `codeVariant: "custom:<name>"` draw. Every other instance
keeps Hlou's look.

## The canvas rule — read this before any code

Hlou's Design canvas and its « Draft · live » preview draw a site's blocks
**in the browser**, with Hlou's renderer and your edited `renderer/` files
compiled on the spot. Only a real build runs the site's Next app. So every file
a block's `Component.tsx` reaches may import **only**:

- other files **inside `renderer/`**, by a relative path (`../shared`, `../tw`,
  `./my-site/hero`);
- `react`, `react/jsx-runtime`, `zod`, `motion`, `motion/react`,
  `motion/react-client`.

**Never** `@/custom/…`, `@/lib/…`, `@/site/…`, `next/image`, `next/link`,
`next/navigation`, `next-intl` (or `/server`), `server-only`, `react-dom`, nor a
relative path that climbs out of `renderer/`. **No `async` component**, no
data loaded in the block. A Next build renders such code, but the canvas cannot:
it draws an error panel in place of the block, and the designer cannot see or
edit the section. `pnpm dev`, `pnpm hlou:compile`, `prebuild` and
`pnpm hlou:pack` all fail on it with
`<file>:<line> [canvas_unrunnable] …`. Never work around that error.

Where the code goes instead:

- **The design**: `'use client'` (or plain) components in
  **`renderer/blocks/custom/<site>/`** (`renderer/blocks/custom/acme/Hero.tsx`),
  imported relatively by the block's `Component.tsx`. Images with `<img>` or
  `MediaFigure`, links with `<a href>` or `SiteButton`.
- **The data**: refs in the node's props, resolved by Hlou before the block is
  drawn, on the canvas and in a build alike, **anywhere in the props, the
  `custom` block's `data` included**:

```json
"data": {
  "products": { "$collection": "products" },
  "slug": { "$record": "slug" },
  "copy": { "title": { "$slot": "site/ui.products-title" } }
}
```

What the block receives:

- `props.data.products`: the published records, in the page's locale, as
  `{ $resolved: "collection", records: [...] }`, each record `{ slug, data }`;
- `props.data.slug`: the current record's field, on a `collection_template`
  page;
- `props.data.copy.title`: the slot's text in the page's locale.

- **Server-only work** (reading files, secrets, `generateStaticParams`, a PDF):
  a page of its own in `app/(custom)/**`, which may import `custom/**` freely.
  `custom/**` is fine wherever only `app/(custom)/**` imports it.

## The rules

1. **Keep Hlou's render.** Leave the existing function body as it is; add your
   branch right after the `blockParts(…)` line and return early from it.
2. **Name it** `custom:<name>`, short kebab-case saying what it is
   (`custom:offre`, `custom:pricing-cards`); `^custom:[a-z0-9-]{1,40}$`.
3. **Draw with the props the schema already has.** Hlou validates against its
   own schema, so editing `schema.ts` changes nothing and new props do not
   exist. The `custom` block's `data` holds anything else: plain JSON, and
   `$collection`, `$record` and `$slot` refs for records and translated copy
   (the canvas rule above).
4. **No hardcoded copy.** Text and images come from props (`literal`,
   `literalMedia`), so they stay editable in the spec's content files and in
   Hlou Content.
5. **Keep the helpers**: spread `root` on your root element, use `el(…)` on
   named elements and `item(…)` on repeated ones; draw with `MediaFigure`,
   `SiteButton` and `Icon`. That keeps click-to-edit and the designer's styles.
6. **Style with the site tokens and logical utilities** (skill `hlou-blocks`).
7. **Set the variant on the instance in the spec.** In the page's document
   (`hlou/site/pages/<slug>.json`), add `"codeVariant": "custom:offre"` to that
   node's `props`, then `pnpm hlou:compile` (skill `hlou-site-spec`). Until then
   the branch draws nothing. The import carries the variant back to Hlou.

## Imports, and what the block may do at render time

The canvas rule above is the whole list. A variant within it shows on the
canvas at once and on the published site from the next build.

No `fetch`, timers, `window` or inline `<script>` at render time in the block
itself; components are server-rendered, and Hlou's canvas draws them in the
browser, where React never runs a `<script>`. Interactive parts are
`"use client"` components beside the block, in `renderer/blocks/custom/<site>/`
(or `renderer/blocks/<key>/`), never in `custom/`.

**Motion.** A block's appear, hover, press, loop, scroll effect or text
cascade is `style.motion` on the node, with presets by name, never a variant
(`AGENTS.md` › Animation). Write Motion code only for what that spec cannot
express. The component is a server component: draw `motion.*` elements from
`motion/react-client` in it, and put hooks (`useScroll`, `useTransform`,
`useReducedMotion`) in a `"use client"` file beside it. Its first frame must be
the complete content (never `initial={{ opacity: 0 }}`): a site Hlou builds
without Next renders client code once and never runs it.

**The current page.** A nav variant marks its link to the page being drawn
with `ariaCurrent` from `../../resolve/href`: `"page"` on the link to this
page, `"true"` on the link to the section it is in (`/archive` on
`/archive/workshop-1`). It reads `context.currentPath`, so it is right on
Hlou's canvas, in Preview and in a build alike, with no script:

```tsx
<a href={link.href} aria-current={ariaCurrent(link.href, context)}
   className="aria-[current=page]:text-site-accent">
```

Style it with `aria-[current=page]:…`, or `aria-[current]:…` for the section
too.

## CSS of your own

When utilities and tokens cannot say it (a hand-drawn logo sized by CSS, a
`@font-face`, a set of `kr-*` classes ported from a prototype), the rules go in
**`custom/styles.css`**, or in other files of `custom/` that it `@import`s
(`@import "./brand.css";`). `app/globals.css` imports `custom/styles.css` after
Tailwind and the block defaults; Hlou builds keep it, Design shows it on the
canvas, and an import brings it back. Never put CSS in `app/globals.css` (a
Hlou build uses its own) nor beside a block in `renderer/blocks/` (no build
loads it).

## A section no block draws

Do not bend a library block beyond recognition. In the page's document, add a
**`custom` block** node where the section belongs, its text bound to slots of
the page (eyebrow, title, text, items, media, buttons, `data`) with their
values in the content files; Hlou draws it plainly until a variant exists. Then
draw it here with a variant of `renderer/blocks/custom/Component.tsx`.

## Worked example: an offer banner above the rooms listing

The request: « Ajoute une bannière « Offre d'été » au-dessus de la liste des
chambres. »

- **In the spec**: in `hlou/site/pages/rooms.json`, a section `summer-offer`
  declaring a slot `summer-offer.title`, and a `custom` node above the listings
  with `"section": "summer-offer"`, `"title": { "$slot": "summer-offer.title" }`,
  an empty `"text"` (the default is placeholder copy),
  one button (« Réserver » → `/contact`) and `"codeVariant": "custom:offre"`;
  the title (« Offre d'été : −15 % en juillet ») in `content/fr.json` and the
  other locales' files. `pnpm hlou:compile`.
- **Here**, in `renderer/blocks/custom/Component.tsx`, right after
  `const { root, context, el, item } = blockParts(props, 'custom');`:

```tsx
if (props.codeVariant === "custom:offre") {
  const title = literal(props.title, "");
  const button = props.buttons[0];
  return (
    <section {...root}>
      <div className="max-w-site-content rounded-site bg-site-accent text-site-on-accent mx-auto flex w-full flex-wrap items-center justify-center gap-3 px-4 py-2">
        {title ? (
          <p {...el("title", "m-0 text-site-sm font-medium")}>{title}</p>
        ) : null}
        {button ? (
          <a
            {...item(
              "buttons",
              0,
              button,
              "text-site-sm underline underline-offset-4",
            )}
            href={button.href}
          >
            {literal(button.label, "")}
          </a>
        ) : null}
      </div>
    </section>
  );
}
```

It imports nothing outside `renderer/`, so `pnpm dev` draws it at once, and
Hlou's canvas as soon as the import is accepted. The listings block
is untouched. Had the request been to change the listings'
own markup, the branch would go in `renderer/blocks/listings/Component.tsx`
instead, set on that one instance.

## Worked example: porting a whole site into Hlou blocks

The request: « Porte le site Next.js d'Acme (dans `../acme-next`) sur ce
starter, pour que Hlou puisse l'éditer. » The old site has `components/Hero.tsx`
(`next/image`), `components/ProductGrid.tsx` (an async server component reading
`lib/products.ts`) and `app/[locale]/products/[slug]/page.tsx`.

1. **Data into the spec.** The products become
   `hlou/site/collections/products.json` (fields and records); the copy becomes
   slots: site-wide strings in `site.json` (`site/ui.*`), the rest on each page,
   with a value in every locale's `content/<locale>.json`. Images go under
   `public/media/<dir>/`. `pnpm hlou:compile`.
2. **Pages and sections into the spec.** Each page is
   `hlou/site/pages/<slug>.json`; the product page is a `collection_template`
   page on `products`. Each section that a Hlou block draws well stays a Hlou
   block; each one that needs Acme's markup is a `custom` node with its own
   variant, its data as refs:

```json
{
  "type": "custom",
  "props": {
    "codeVariant": "custom:acme-products",
    "title": { "$slot": "products.title" },
    "data": {
      "products": { "$collection": "products" },
      "copy": { "more": { "$slot": "site/ui.see-more" } }
    }
  }
}
```

and on the template page `"data": { "slug": { "$record": "slug" },
   "name": { "$record": "name" } }`. 3. **Components into `renderer/blocks/custom/acme/`.** Copy each component
there and make it canvas-runnable: `next/image` → `<img>` (or
`MediaFigure`), `next/link` → `<a href>` or `SiteButton`, as Hlou's own
blocks draw links,
`useTranslations`/`getTranslations` → the `$slot` values in `data`, the
async data read → `props.data.products.records`, hooks → a `'use client'`
file. Nothing in it imports `@/…`. 4. **One dispatch.** In `renderer/blocks/custom/Component.tsx`, right after
`blockParts(…)`:

```tsx
import { renderAcme } from "./acme";
// …
const acme = renderAcme(props, { root, context, el, item });
if (acme) return acme;
```

where `renderAcme` switches on `props.codeVariant` (`custom:acme-hero`,
`custom:acme-products`…) and returns `null` for any other value. 5. **Check.** `pnpm hlou:compile` prints no `canvas_unrunnable` line, and
`pnpm dev` draws every page. What truly needs a server (a PDF route, a
sitemap of its own) stays in `app/(custom)/**` with its helpers in
`custom/**`, which no block imports.
