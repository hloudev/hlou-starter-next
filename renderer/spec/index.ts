/* -------------------------------------------------------------------------- */
/*                                   EXPORTS                                  */
/* -------------------------------------------------------------------------- */

/* The site spec, format 1: defined here, beside the blocks
   and the document it validates against. Nothing else defines the format. */
export * from './paths';
export * from './schema';
export * from './lock';
export * from './validate';
export * from './block-props';
export * from './json-schema';
/* What Hlou's canvas can draw: the starter's `canvas_unrunnable` check. */
export * from './canvas-check';
/* The starter's compiler: spec → `SiteSnapshot`. */
export * from './compile';
/* A vertical's file, painted by the starter (decision 395). */
export * from './verticals-journeys';
