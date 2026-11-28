/* -------------------------------------------------------------------------- */
/*                              LOCAL DEFINITIONS                             */
/* -------------------------------------------------------------------------- */

/*
 * What Hlou's canvas can draw (the canvas rule). Design's canvas and the
 * « Draft · live » preview draw a site's blocks in the browser: Hlou's
 * bundled renderer, with the site's edited `renderer/` files compiled and run
 * in their place (Hlou's live evaluator). Only a real build
 * runs the site's Next app. So a block file may import:
 *
 * - another file inside `renderer/`, by a relative path;
 * - the packages the canvas hands in (`CANVAS_EXTERNALS`).
 *
 * Nothing else: no `next/*`, `next-intl`, `server-only`, `@/custom/*`,
 * `@/lib/*`, `@/site/*`. And no `async` component: React draws a client tree.
 * A block reads the site's data through its props — `{ $collection }`,
 * `{ $record }` and `{ $slot }` refs, resolved anywhere in them.
 *
 * One rule, read by the canvas's evaluator, the code tools, the starter's
 * `pnpm dev` / `hlou:compile` / `prebuild` (`checkCanvasRunnable`), Hlou
 * Desktop and the spec plan. No imports: the starter loads it as it is.
 */

/** Where the renderer is vendored in every generated site. */
export const CANVAS_RENDERER_DIR = 'renderer';

/**
 * Packages an edited block may import, handed in by the canvas (never
 * fetched): React and zod, and Motion — `motion` (the vanilla
 * API), `motion/react` (components and hooks, for a `'use client'` file) and
 * `motion/react-client` (the `motion.*` elements a server component may draw).
 */
export const CANVAS_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'zod',
  'motion',
  'motion/react',
  'motion/react-client',
] as const;
export type CanvasExternal = (typeof CANVAS_EXTERNALS)[number];

/** Motion is loaded on first use: only a page whose edits import it pays for it. */
export const CANVAS_LAZY_EXTERNALS = ['motion', 'motion/react', 'motion/react-client'] as const;
export type CanvasLazyExternal = (typeof CANVAS_LAZY_EXTERNALS)[number];

/** What the canvas hands in, in words — the refusals' and the checker's. */
export const CANVAS_IMPORTS_LABEL =
  'react, react/jsx-runtime, zod, motion (motion/react, motion/react-client)';

/** The checker's error code (`file:line [canvas_unrunnable] message`). */
export const CANVAS_UNRUNNABLE = 'canvas_unrunnable';

export type CanvasImport =
  | { kind: 'renderer'; id: string }
  | { kind: 'external'; id: CanvasExternal }
  | { kind: 'unsupported'; specifier: string };

/** One import or `require` of a source, as written. */
export interface SourceImport {
  specifier: string;
  /** 1-based. */
  line: number;
  /** `import type …` (or every name `type`): erased, never loaded. */
  typeOnly: boolean;
}

/** Why the canvas cannot draw a block. */
export interface CanvasIssue {
  code: typeof CANVAS_UNRUNNABLE;
  /** The file at fault, from the site's root (`renderer/blocks/custom/Component.tsx`). */
  file: string;
  /** 1-based. */
  line: number;
  /** `import`: an import the canvas cannot load; `async`: an async component. */
  kind: 'import' | 'async';
  /** The import that blocks it (`@/custom/bardo/BardoLoader`); the component's name for `async`. */
  subject: string;
  /** The block types whose `Component.tsx` reaches the file, sorted. */
  blocks: string[];
  message: string;
}

const BLOCK_COMPONENT = /^renderer\/blocks\/([A-Za-z0-9_-]+)\/Component\.tsx$/;
const SCRIPT = /\.(tsx?|jsx?)$/;
/** A file with an extension that is not a script: a stylesheet, JSON, an image. */
const OTHER_FILE = /\.[A-Za-z0-9]+$/;

/** A Motion specifier after `from`, `import` or `require(` — see `lazyCanvasExternalsIn`. */
const LAZY_SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"](motion(?:\/react(?:-client)?)?)['"]/g;

/* -------------------------------------------------------------------------- */
/*                                  RESOLVERS                                 */
/* -------------------------------------------------------------------------- */

/**
 * A vendored file's module id, as `@hlou/site-renderer/live` keys it:
 * `renderer/blocks/shared.tsx` → `blocks/shared`, `renderer/richtext/index.tsx`
 * → `richtext`. `null` outside `renderer/` or for a non-script file.
 */
export function canvasModuleIdOf(path: string): string | null {
  if (!path.startsWith(`${CANVAS_RENDERER_DIR}/`) || !SCRIPT.test(path)) return null;
  const id = path
    .slice(CANVAS_RENDERER_DIR.length + 1)
    .replace(SCRIPT, '')
    .replace(/(^|\/)index$/, '');
  return id === '' ? '.' : id;
}

/** The block type a file swaps on the canvas — only `renderer/blocks/<key>/Component.tsx`. */
export function canvasBlockTypeOf(path: string): string | null {
  return BLOCK_COMPONENT.exec(path)?.[1] ?? null;
}

/** `renderer/blocks/hero/Component.tsx` + `../shared` → `renderer/blocks/shared`. */
function joinRelative(fromPath: string, specifier: string): string[] {
  const folder = fromPath.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '.' || part === '') continue;
    if (part === '..') folder.pop();
    else folder.push(part);
  }
  return folder;
}

function isRelative(specifier: string): boolean {
  return (
    specifier === '.' ||
    specifier === '..' ||
    specifier.startsWith('./') ||
    specifier.startsWith('../')
  );
}

/**
 * Resolves `specifier` as imported by the file at `fromPath`
 * (`renderer/blocks/hero/Component.tsx` + `../shared` → `blocks/shared`).
 * Imports that climb out of `renderer/`, or reach a package the canvas does
 * not hand in, are unsupported.
 */
export function resolveCanvasImport(fromPath: string, specifier: string): CanvasImport {
  if ((CANVAS_EXTERNALS as readonly string[]).includes(specifier)) {
    return { kind: 'external', id: specifier as CanvasExternal };
  }
  if (!isRelative(specifier)) return { kind: 'unsupported', specifier };

  const folder = joinRelative(fromPath, specifier);
  if (folder[0] !== CANVAS_RENDERER_DIR) return { kind: 'unsupported', specifier };
  if (folder.length === 1) return { kind: 'renderer', id: '.' };
  const id = canvasModuleIdOf(`${folder.join('/').replace(SCRIPT, '')}.ts`);
  return id ? { kind: 'renderer', id } : { kind: 'unsupported', specifier };
}

/**
 * The lazily loaded packages a source imports — `motion` in an import,
 * an `export … from`, an `import()` or a `require()`,
 * before or after the transform. A string that merely looks like one only
 * loads Motion early; it never resolves anything.
 */
export function lazyCanvasExternalsIn(source: string): CanvasLazyExternal[] {
  const found = new Set<CanvasLazyExternal>();
  for (const match of source.matchAll(LAZY_SPECIFIER)) {
    const specifier = match[1] as CanvasLazyExternal;
    if ((CANVAS_LAZY_EXTERNALS as readonly string[]).includes(specifier)) found.add(specifier);
  }
  return CANVAS_LAZY_EXTERNALS.filter((id) => found.has(id));
}

/* -------------------------------------------------------------------------- */
/*                                   SCANNING                                 */
/* -------------------------------------------------------------------------- */

/** Before a `/`, these mean a regular expression starts, not a division. */
const REGEX_PRECEDES = new Set([
  '',
  '(',
  ',',
  '=',
  ':',
  '[',
  '!',
  '&',
  '|',
  '?',
  '{',
  '}',
  ';',
  '+',
  '-',
  '*',
  '%',
  '<',
  '>',
  '~',
  '^',
]);

/**
 * The source with its comments blanked (same length, newlines kept), so a
 * commented-out import is not one and every offset still maps to its line.
 * Strings, template literals and regular expressions are skipped whole.
 */
export function stripComments(source: string): string {
  const out = source.split('');
  let i = 0;
  let previous = '';
  const blank = (from: number, to: number) => {
    for (let k = from; k < to; k += 1) if (out[k] !== '\n') out[k] = ' ';
  };
  while (i < source.length) {
    const char = source.charAt(i);
    const next = source.charAt(i + 1);
    if (char === '/' && next === '/') {
      const end = source.indexOf('\n', i);
      const stop = end === -1 ? source.length : end;
      blank(i, stop);
      i = stop;
      continue;
    }
    if (char === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? source.length : end + 2;
      blank(i, stop);
      i = stop;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      let k = i + 1;
      while (k < source.length && source[k] !== char) {
        if (source[k] === '\\') k += 1;
        else if (char !== '`' && source[k] === '\n') break;
        k += 1;
      }
      i = k + 1;
      previous = char;
      continue;
    }
    if (char === '/' && REGEX_PRECEDES.has(previous)) {
      let k = i + 1;
      let inClass = false;
      while (k < source.length && source[k] !== '\n') {
        if (source[k] === '\\') k += 1;
        else if (source[k] === '[') inClass = true;
        else if (source[k] === ']') inClass = false;
        else if (source[k] === '/' && !inClass) break;
        k += 1;
      }
      i = k + 1;
      previous = '/';
      continue;
    }
    if (!/\s/.test(char)) previous = /[\w$)\]]/.test(char) ? 'w' : char;
    i += 1;
  }
  return out.join('');
}

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let k = 0; k < index; k += 1) if (text.charCodeAt(k) === 10) line += 1;
  return line;
}

const STATIC_IMPORT =
  /\b(import|export)\s+(type\s+)?([\w$*{},\s]*?)\s*\bfrom\s*(['"])([^'"\n]+)\4/g;
const SIDE_EFFECT_IMPORT = /\bimport\s*(['"])([^'"\n]+)\1/g;
const DYNAMIC_IMPORT = /\bimport\s*\(\s*(['"`])([^'"`\n]+)\1\s*\)/g;
const REQUIRE = /\brequire\s*\(\s*(['"`])([^'"`\n]+)\1\s*\)/g;

/** `{ type A, type B }` — names that are all types: the import is erased. */
function allTypeNames(clause: string): boolean {
  const braces = /^\{([^}]*)\}$/.exec(clause.trim());
  if (!braces) return false;
  const names = (braces[1] ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  return names.length > 0 && names.every((name) => name.startsWith('type '));
}

/**
 * Every module a source loads: static imports and re-exports, side-effect
 * imports, `import()` and `require()`, with their line. Comments do not count.
 */
export function sourceImports(source: string): SourceImport[] {
  const text = stripComments(source);
  const found = new Map<number, SourceImport>();
  for (const match of text.matchAll(STATIC_IMPORT)) {
    const specifier = match[5] ?? '';
    const index = match.index + match[0].length - specifier.length - 1;
    found.set(index, {
      specifier,
      line: lineAt(text, match.index),
      typeOnly: Boolean(match[2]) || allTypeNames(match[3] ?? ''),
    });
  }
  for (const pattern of [SIDE_EFFECT_IMPORT, DYNAMIC_IMPORT, REQUIRE]) {
    for (const match of text.matchAll(pattern)) {
      const specifier = match[2] ?? '';
      const index = match.index + match[0].indexOf(specifier);
      if (found.has(index)) continue;
      found.set(index, { specifier, line: lineAt(text, match.index), typeOnly: false });
    }
  }
  return [...found.entries()].sort(([a], [b]) => a - b).map(([, value]) => value);
}

const ASYNC_FUNCTION = /\basync\s+function\s*\*?\s*([A-Z][\w$]*)/g;
const ASYNC_ARROW = /\b(?:const|let|var)\s+([A-Z][\w$]*)\s*(?::(?:[^;=\n]|=>)*)?=\s*async\b/g;
const ASYNC_DEFAULT = /\bexport\s+default\s+async\s+function\b(?!\s*\*?\s*[A-Za-z_$])/g;

/**
 * The async components a source declares: `async function Hero()`,
 * `const Hero = async (…) =>`, `export default async function ()`. A
 * capitalised name is React's own test for a component.
 */
export function asyncComponents(source: string): Array<{ name: string; line: number }> {
  const text = stripComments(source);
  const found: Array<{ name: string; line: number; index: number }> = [];
  for (const pattern of [ASYNC_FUNCTION, ASYNC_ARROW]) {
    for (const match of text.matchAll(pattern)) {
      found.push({ name: match[1] ?? '', line: lineAt(text, match.index), index: match.index });
    }
  }
  for (const match of text.matchAll(ASYNC_DEFAULT)) {
    found.push({ name: 'default', line: lineAt(text, match.index), index: match.index });
  }
  return found.sort((a, b) => a.index - b.index).map(({ name, line }) => ({ name, line }));
}

/* -------------------------------------------------------------------------- */
/*                                    CHECK                                   */
/* -------------------------------------------------------------------------- */

const GUIDE =
  "keep a block's code in renderer/blocks/<block>/ ('use client' files) and hand it data through its props: { $collection }, { $record }, { $slot } (skill hlou-code-variant)";

function importMessage(specifier: string, outside: boolean): string {
  return outside
    ? `imports '${specifier}', outside renderer/: Hlou's canvas runs only renderer/ files and ${CANVAS_IMPORTS_LABEL} — ${GUIDE}`
    : `imports '${specifier}', which Hlou's canvas cannot load: it runs only renderer/ files and ${CANVAS_IMPORTS_LABEL} — ${GUIDE}`;
}

/**
 * Every reason Hlou's canvas cannot draw a site's blocks: walks each
 * `renderer/blocks/<key>/Component.tsx` and the `renderer/` files it reaches,
 * and reports the imports outside the rule and the async components. `files`
 * holds the site's renderer scripts by path from its root (others are
 * ignored). A file nothing in `renderer/blocks` reaches is not judged:
 * `custom/**` that only `app/(custom)/**` imports is the site's business.
 */
export function checkCanvasRunnable(files: Readonly<Record<string, string>>): CanvasIssue[] {
  /* Module id → the file that holds it (`.tsx` before `.ts`, `index` last). */
  const byId = new Map<string, string>();
  for (const path of Object.keys(files).sort()) {
    const id = canvasModuleIdOf(path);
    if (id !== null && !byId.has(id)) byId.set(id, path);
  }

  const reachedBy = new Map<string, Set<string>>();
  const queue: string[] = [];
  for (const path of Object.keys(files)) {
    const block = canvasBlockTypeOf(path);
    if (!block) continue;
    reachedBy.set(path, new Set([block]));
    queue.push(path);
  }
  /* Blocks spread along the imports until nothing new is learnt. */
  const edges = new Map<string, string[]>();
  const issues = new Map<string, Omit<CanvasIssue, 'blocks'> & { from: string }>();
  for (const [path, source] of Object.entries(files)) {
    if (!path.startsWith(`${CANVAS_RENDERER_DIR}/`) || !SCRIPT.test(path)) continue;
    const targets: string[] = [];
    for (const item of sourceImports(source)) {
      if (item.typeOnly) continue;
      const resolved = resolveCanvasImport(path, item.specifier);
      if (resolved.kind === 'external') continue;
      if (resolved.kind === 'renderer') {
        const target = byId.get(resolved.id);
        if (target) {
          targets.push(target);
          continue;
        }
        const joined = joinRelative(path, item.specifier).join('/');
        if (!OTHER_FILE.test(item.specifier) || SCRIPT.test(item.specifier)) continue;
        issues.set(`${path}:${item.line}:${item.specifier}`, {
          code: CANVAS_UNRUNNABLE,
          file: path,
          line: item.line,
          kind: 'import',
          subject: item.specifier,
          message: `imports '${item.specifier}' (${joined}), which is not a script: the canvas loads only .ts/.tsx renderer files — a block's CSS goes in custom/styles.css`,
          from: path,
        });
        continue;
      }
      issues.set(`${path}:${item.line}:${item.specifier}`, {
        code: CANVAS_UNRUNNABLE,
        file: path,
        line: item.line,
        kind: 'import',
        subject: item.specifier,
        message: importMessage(item.specifier, isRelative(item.specifier)),
        from: path,
      });
    }
    for (const component of asyncComponents(source)) {
      issues.set(`${path}:${component.line}:async:${component.name}`, {
        code: CANVAS_UNRUNNABLE,
        file: path,
        line: component.line,
        kind: 'async',
        subject: component.name,
        message: `${component.name === 'default' ? 'the default export' : component.name} is an async component: the canvas draws blocks in the browser, where a component cannot be async — read data through the block's props ({ $collection }, { $record }, { $slot })`,
        from: path,
      });
    }
    edges.set(path, targets);
  }

  while (queue.length > 0) {
    const path = queue.shift() as string;
    const blocks = reachedBy.get(path) as Set<string>;
    for (const target of edges.get(path) ?? []) {
      const known = reachedBy.get(target) ?? new Set<string>();
      const before = known.size;
      for (const block of blocks) known.add(block);
      reachedBy.set(target, known);
      if (known.size !== before) queue.push(target);
    }
  }

  return [...issues.values()]
    .filter((issue) => reachedBy.has(issue.from))
    .map(({ from, ...issue }) => ({
      ...issue,
      blocks: [...(reachedBy.get(from) as Set<string>)].sort(),
    }))
    .sort((a, b) => (a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1));
}

/** `renderer/blocks/custom/Component.tsx:24 [canvas_unrunnable] block custom: imports …`. */
export function formatCanvasIssue(issue: CanvasIssue): string {
  const blocks = issue.blocks.length === 1 ? 'block' : 'blocks';
  return `${issue.file}:${issue.line} [${issue.code}] ${blocks} ${issue.blocks.join(', ')}: ${issue.message}`;
}

/** The block types the canvas cannot draw, sorted. */
export function canvasUnrunnableBlocks(issues: readonly CanvasIssue[]): string[] {
  return [...new Set(issues.flatMap((issue) => issue.blocks))].sort();
}
