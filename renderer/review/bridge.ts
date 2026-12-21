/*
 * PREVIEW'S COMMENT PINS ON A FRAMED BUILD. A page Hlou serves itself (the
 * draft, a build `/p` renders) is same-origin with Preview, which reads its
 * document directly. A hosted build, or a build with hand-written code, is
 * framed by `/p` on its own origin: nothing reaches its DOM, so Preview could
 * neither let it scroll in comment mode nor keep a pin on its block. The page
 * answers for itself instead, by message — only to its direct parent, only
 * at an origin it trusts (the motion bridge's rule: its own, the control
 * plane's, any local one from a local page), and nothing at all until that
 * parent has pinged it:
 *
 *     parent → page   { type: 'hl:review', action: 'ping', full? }
 *                     { type: 'hl:review', action: 'mode', comment, cursor }
 *                     { type: 'hl:review', action: 'scrollTo', top }
 *     page → parent   { type: 'hl:review', action: 'ready', v?, path? }
 *                     { type: 'hl:review', action: 'frame', viewport, scroll, doc, blocks? }
 *                     { type: 'hl:review', action: 'hover', block }
 *                     { type: 'hl:review', action: 'pick', x, y, block }
 *                     { type: 'hl:review', action: 'key', key, code, … }
 *
 * A `ping` is answered `ready`; the first one a page receives, or one that
 * asks `full`, also gets a `frame` with every block. Preview pings on a timer
 * to notice a page that stopped answering, so the others carry nothing more.
 * `frame` goes at most once per animation frame. Block boxes are in DOCUMENT
 * px, so they only change with the layout: a frame that only scrolled leaves
 * `blocks` out, and so does one whose boxes measure the same as the last sent
 * (a reveal class, a sticky header: the DOM changed, the layout did not). A
 * DOM change is measured a moment later, at most a few times a second, so a
 * page that mutates on every scroll frame does not send its blocks sixty
 * times a second. `ready` carries the page's `path` (its `location.pathname`,
 * added in refactor series 2; a page built before says none): the parent
 * learns of a link followed inside the frame. `ready` also carries the
 * protocol's version, `v` (`REVIEW_PROTOCOL_VERSION`; a page that says none
 * speaks 1). The wire is frozen: built sites and shipped apps speak it, so a
 * change is an optional field or a new action, never anything else. In comment mode the page keeps presses and clicks from its own
 * handlers (no link followed, no button pressed) and reports them as `pick`;
 * the wheel and touch scrolling stay the visitor's.
 *
 * It ships as an inline script (`reviewBridgeScript`), not an island: an
 * island would load React on pages that carry no other script. So
 * `listenForReview` is self-contained — it reads nothing outside its own body,
 * and its source text is the script.
 */

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

export const REVIEW_MESSAGE_TYPE = 'hl:review';
/**
 * The protocol's version, which `ready` carries as `v` since refactor series
 * 2. Absent means 1: every page built before says none.
 */
export const REVIEW_PROTOCOL_VERSION = 1;

/**
 * The timings both drivers keep, the web's Preview and the mobile app's relay
 * (they are not the page's: it only answers).
 *
 * - `REVIEW_POLL_MS`: how often the page is pinged.
 * - `REVIEW_STALE_MS`: a ping left unanswered this long, the page is gone.
 * - `REVIEW_SILENCE_MS`: how long a framed build has to answer before it is
 *   known silent (built before the review script, or a fully custom page):
 *   from its frame's load, else from the start.
 */
export const REVIEW_POLL_MS = 800;
export const REVIEW_STALE_MS = 3000;
export const REVIEW_SILENCE_MS = { afterLoad: 4000, atStart: 10000 } as const;
/** On the inline `<script>` that carries the bridge (`reviewBridgeScript`). */
export const REVIEW_SCRIPT_ATTRIBUTE = 'data-hl-review';

/** A box in the page's CSS px. Physical: `x` from the left, whatever the `dir`. */
export interface ReviewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A block the renderer drew, its box in DOCUMENT px. */
export interface ReviewBlock {
  id: string;
  type: string;
  box: ReviewRect;
}

export type ReviewCommand =
  | {
      type: typeof REVIEW_MESSAGE_TYPE;
      action: 'ping';
      /** Answer with a full `frame` too: the asker holds no blocks. */
      full?: boolean;
    }
  | { type: typeof REVIEW_MESSAGE_TYPE; action: 'mode'; comment: boolean; cursor: string }
  | { type: typeof REVIEW_MESSAGE_TYPE; action: 'scrollTo'; top: number };

export type ReviewFrame = {
  type: typeof REVIEW_MESSAGE_TYPE;
  action: 'frame';
  viewport: { width: number; height: number };
  scroll: { x: number; y: number };
  doc: { width: number; height: number };
  /** Every drawn block; absent when the layout has not moved since the last frame. */
  blocks?: ReviewBlock[];
};

export type ReviewKey = {
  type: typeof REVIEW_MESSAGE_TYPE;
  action: 'key';
  key: string;
  code: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
};

export type ReviewReport =
  | {
      type: typeof REVIEW_MESSAGE_TYPE;
      action: 'ready';
      /** The protocol the page speaks. Absent from a page built before it was sent: 1. */
      v?: number;
      /** The page's `location.pathname`. Absent from a page built before it was sent. */
      path?: string;
    }
  | ReviewFrame
  | { type: typeof REVIEW_MESSAGE_TYPE; action: 'hover'; block: ReviewBlock | null }
  | {
      type: typeof REVIEW_MESSAGE_TYPE;
      action: 'pick';
      /** The click, in the page's VIEWPORT px. */
      x: number;
      y: number;
      block: ReviewBlock | null;
    }
  | ReviewKey;

/* -------------------------------------------------------------------------- */
/*                                   READERS                                  */
/* -------------------------------------------------------------------------- */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function readSize(value: unknown): { width: number; height: number } | null {
  if (!isRecord(value) || !isNumber(value.width) || !isNumber(value.height)) return null;
  return { width: value.width, height: value.height };
}

function readPoint(value: unknown): { x: number; y: number } | null {
  if (!isRecord(value) || !isNumber(value.x) || !isNumber(value.y)) return null;
  return { x: value.x, y: value.y };
}

function readBlock(value: unknown): ReviewBlock | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null;
  const point = readPoint(value.box);
  const size = readSize(value.box);
  if (!point || !size) return null;
  return {
    id: value.id,
    type: typeof value.type === 'string' ? value.type : '',
    box: { ...point, ...size },
  };
}

/** A command from Preview, or null when it is not one of ours, or malformed. */
export function readReviewCommand(data: unknown): ReviewCommand | null {
  if (!isRecord(data) || data.type !== REVIEW_MESSAGE_TYPE) return null;
  switch (data.action) {
    case 'ping':
      return data.full === true
        ? { type: REVIEW_MESSAGE_TYPE, action: 'ping', full: true }
        : { type: REVIEW_MESSAGE_TYPE, action: 'ping' };
    case 'mode':
      return typeof data.comment === 'boolean'
        ? {
            type: REVIEW_MESSAGE_TYPE,
            action: 'mode',
            comment: data.comment,
            cursor: typeof data.cursor === 'string' ? data.cursor : '',
          }
        : null;
    case 'scrollTo':
      return isNumber(data.top)
        ? { type: REVIEW_MESSAGE_TYPE, action: 'scrollTo', top: data.top }
        : null;
    default:
      return null;
  }
}

/** A page's report, or null when it is not one of ours, or malformed. */
export function readReviewReport(data: unknown): ReviewReport | null {
  if (!isRecord(data) || data.type !== REVIEW_MESSAGE_TYPE) return null;
  switch (data.action) {
    case 'ready': {
      const ready: Extract<ReviewReport, { action: 'ready' }> = {
        type: REVIEW_MESSAGE_TYPE,
        action: 'ready',
      };
      if (Number.isInteger(data.v) && (data.v as number) >= 1) ready.v = data.v as number;
      if (typeof data.path === 'string' && data.path.length <= 2048) ready.path = data.path;
      return ready;
    }
    case 'frame': {
      const viewport = readSize(data.viewport);
      const scroll = readPoint(data.scroll);
      const doc = readSize(data.doc);
      if (!viewport || !scroll || !doc) return null;
      const frame: ReviewFrame = {
        type: REVIEW_MESSAGE_TYPE,
        action: 'frame',
        viewport,
        scroll,
        doc,
      };
      if (Array.isArray(data.blocks)) {
        frame.blocks = data.blocks
          .map(readBlock)
          .filter((block): block is ReviewBlock => block !== null);
      }
      return frame;
    }
    case 'hover':
      return { type: REVIEW_MESSAGE_TYPE, action: 'hover', block: readBlock(data.block) };
    case 'pick':
      return isNumber(data.x) && isNumber(data.y)
        ? {
            type: REVIEW_MESSAGE_TYPE,
            action: 'pick',
            x: data.x,
            y: data.y,
            block: readBlock(data.block),
          }
        : null;
    case 'key':
      return typeof data.key === 'string' && typeof data.code === 'string'
        ? {
            type: REVIEW_MESSAGE_TYPE,
            action: 'key',
            key: data.key,
            code: data.code,
            shiftKey: data.shiftKey === true,
            altKey: data.altKey === true,
            ctrlKey: data.ctrlKey === true,
            metaKey: data.metaKey === true,
          }
        : null;
    default:
      return null;
  }
}

/** The protocol a page speaks, from its `ready`: 1 when it says none. */
export function reviewVersion(ready: Extract<ReviewReport, { action: 'ready' }>): number {
  return ready.v ?? 1;
}

/* -------------------------------------------------------------------------- */
/*                                  LISTENER                                  */
/* -------------------------------------------------------------------------- */

/**
 * The page's side. A page that is not framed never listens; a framed page
 * attaches nothing to its document until its parent, at a trusted origin, has
 * pinged it. Returns the unsubscribe.
 *
 * SELF-CONTAINED: its source is the inline script (`reviewBridgeScript`), so
 * it names nothing from this module or any other. Plain DOM, no types that
 * survive compilation.
 */
export function listenForReview(win: Window, allowed: readonly string[] = []): () => void {
  if (win.parent === win) return () => {};
  const TYPE = 'hl:review';
  /* `REVIEW_PROTOCOL_VERSION`, restated: this body stands alone (a test holds the two together). */
  const VERSION = 1;
  const BLOCK = 'data-hl-block';
  const CURSOR = 'data-hl-review-cursor';
  /* The events a comment click would otherwise hand to the site. */
  const SWALLOWED = [
    'pointerdown',
    'pointerup',
    'mousedown',
    'mouseup',
    'auxclick',
    'dblclick',
    'submit',
  ];
  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$/i;
  /* A DOM change is measured this long after the first one, not on each (ms). */
  const SETTLE = 200;
  const doc = win.document;

  type Rect = { x: number; y: number; width: number; height: number };
  type Found = { id: string; type: string; box: Rect };

  let target: { win: Window; origin: string } | null = null;
  let commenting = false;
  let cursorNow: string | null = null;
  let raf = 0;
  let layoutMoved = true;
  /* The parent asked for the blocks, moved or not. */
  let wantsBlocks = true;
  /* The blocks last sent, to tell a layout that moved from a DOM that only changed. */
  let sentBlocks = '';
  let settling = 0;
  let hoverPoint: { x: number; y: number } | null = null;
  let hovered: string | null = null;
  const cleanups: Array<() => void> = [];

  const isLocal = (origin: string): boolean => {
    try {
      return LOCAL.test(new URL(origin).hostname);
    } catch {
      return false;
    }
  };
  /* The motion bridge's rule (`motionOriginAllowed`), restated: this body stands alone. */
  const trusted = (origin: string): boolean => {
    if (!origin || origin === 'null') return false;
    const self = win.location.origin;
    if (origin === self || allowed.includes(origin)) return true;
    return isLocal(self) && isLocal(origin);
  };

  const scrollOf = () => ({ x: win.scrollX, y: win.scrollY });

  /* Every drawn block in DOCUMENT px; one id drawn twice is the union, one drawn
     nowhere at this width (hidden) is left out. */
  const measure = (scroll: { x: number; y: number }, only?: string): Found[] => {
    const found = new Map<string, Found>();
    for (const element of doc.querySelectorAll(`[${BLOCK}]`)) {
      const id = element.getAttribute(BLOCK);
      if (!id || (only !== undefined && id !== only)) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const box = {
        x: rect.left + scroll.x,
        y: rect.top + scroll.y,
        width: rect.width,
        height: rect.height,
      };
      const seen = found.get(id);
      if (!seen) {
        found.set(id, { id, type: element.getAttribute(`${BLOCK}-type`) ?? '', box });
        continue;
      }
      const x = Math.min(seen.box.x, box.x);
      const y = Math.min(seen.box.y, box.y);
      seen.box = {
        x,
        y,
        width: Math.max(seen.box.x + seen.box.width, box.x + box.width) - x,
        height: Math.max(seen.box.y + seen.box.height, box.y + box.height) - y,
      };
    }
    return [...found.values()];
  };

  /* The innermost block around an element, with its box. */
  const blockAround = (node: EventTarget | null): Found | null => {
    const element = node as Partial<Element> | null;
    if (typeof element?.closest !== 'function') return null;
    const id = (element as Element).closest(`[${BLOCK}]`)?.getAttribute(BLOCK);
    return id ? (measure(scrollOf(), id)[0] ?? null) : null;
  };

  const post = (report: Record<string, unknown>) => {
    target?.win.postMessage({ type: TYPE, ...report }, target.origin);
  };

  const sendFrame = () => {
    const scroll = scrollOf();
    const root = doc.scrollingElement ?? doc.documentElement;
    const frame: Record<string, unknown> = {
      action: 'frame',
      viewport: { width: win.innerWidth, height: win.innerHeight },
      scroll,
      doc: {
        width: Math.max(root?.scrollWidth ?? 0, win.innerWidth),
        height: Math.max(root?.scrollHeight ?? 0, win.innerHeight),
      },
    };
    if (layoutMoved || wantsBlocks) {
      const blocks = measure(scroll);
      const key = JSON.stringify(blocks);
      if (wantsBlocks || key !== sentBlocks) frame.blocks = blocks;
      sentBlocks = key;
      layoutMoved = false;
      wantsBlocks = false;
    }
    post(frame);
    if (hoverPoint && commenting) {
      const under =
        typeof doc.elementFromPoint === 'function'
          ? doc.elementFromPoint(hoverPoint.x, hoverPoint.y)
          : null;
      const block = blockAround(under);
      hoverPoint = null;
      if ((block?.id ?? null) !== hovered) {
        hovered = block?.id ?? null;
        post({ action: 'hover', block });
      }
    }
  };

  /* One frame per animation frame, whatever fired how often. */
  const schedule = (relayout: boolean) => {
    if (relayout) layoutMoved = true;
    if (raf) return;
    raf = win.requestAnimationFrame(() => {
      raf = 0;
      sendFrame();
    });
  };

  /* A DOM change: measure once it has had `SETTLE` to finish, whatever fired since. */
  const settle = () => {
    if (settling) return;
    settling = win.setTimeout(() => {
      settling = 0;
      schedule(true);
    }, SETTLE);
  };

  const listen = (
    on: EventTarget | null | undefined,
    type: string,
    handler: (event: Event) => void,
    options?: AddEventListenerOptions
  ) => {
    if (!on) return;
    on.addEventListener(type, handler, options);
    cleanups.push(() => on.removeEventListener(type, handler, options));
  };

  const setCursor = (cursor: string | null) => {
    doc.head?.querySelector(`style[${CURSOR}]`)?.remove();
    if (!cursor || !doc.head) return;
    const style = doc.createElement('style');
    style.setAttribute(CURSOR, '');
    /* Every element, links included: they set their own `cursor: pointer`. */
    style.textContent = `*, *::before, *::after { cursor: ${cursor} !important; }`;
    doc.head.appendChild(style);
  };

  const typingIn = (node: EventTarget | null): boolean => {
    const element = node as Partial<HTMLElement> | null;
    const tag = typeof element?.tagName === 'string' ? element.tagName : '';
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      Boolean(element?.isContentEditable)
    );
  };

  /* Once, on the first trusted command: the page starts reporting. */
  const attach = () => {
    listen(win, 'scroll', () => schedule(false), { passive: true });
    listen(win, 'resize', () => schedule(true));
    listen(doc, 'load', () => schedule(true), { capture: true });
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => schedule(true));
      observer.observe(doc.documentElement);
      if (doc.body) observer.observe(doc.body);
      cleanups.push(() => observer.disconnect());
    }
    if (typeof MutationObserver === 'function' && doc.body) {
      const observer = new MutationObserver(settle);
      observer.observe(doc.body, { childList: true, subtree: true, attributes: true });
      cleanups.push(() => observer.disconnect());
    }

    const swallow = (event: Event) => {
      if (!commenting) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    for (const type of SWALLOWED) listen(doc, type, swallow, { capture: true });
    listen(
      doc,
      'click',
      (event) => {
        if (!commenting) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        const mouse = event as MouseEvent;
        post({
          action: 'pick',
          x: mouse.clientX,
          y: mouse.clientY,
          block: blockAround(mouse.target),
        });
      },
      { capture: true }
    );
    listen(
      doc,
      'mousemove',
      (event) => {
        if (!commenting) return;
        const mouse = event as MouseEvent;
        hoverPoint = { x: mouse.clientX, y: mouse.clientY };
        schedule(false);
      },
      { passive: true }
    );
    listen(doc.documentElement, 'mouseleave', () => {
      hoverPoint = null;
      if (hovered === null) return;
      hovered = null;
      post({ action: 'hover', block: null });
    });
    /* The page has focus once clicked: its keys would never reach Preview. */
    listen(doc, 'keydown', (event) => {
      const key = event as KeyboardEvent;
      if (key.defaultPrevented || typingIn(key.target)) return;
      post({
        action: 'key',
        key: key.key,
        code: key.code,
        shiftKey: key.shiftKey,
        altKey: key.altKey,
        ctrlKey: key.ctrlKey,
        metaKey: key.metaKey,
      });
    });
  };

  const onMessage = (event: MessageEvent) => {
    if (event.source !== win.parent || !trusted(event.origin)) return;
    const data = event.data as Record<string, unknown> | null;
    if (typeof data !== 'object' || data === null || data.type !== TYPE) return;
    const action = data.action;
    if (action !== 'ping' && action !== 'mode' && action !== 'scrollTo') return;
    const first = !target;
    if (first) attach();
    target = { win: event.source as Window, origin: event.origin };
    if (action === 'ping') {
      const path = win.location.pathname;
      post(
        typeof path === 'string'
          ? { action: 'ready', v: VERSION, path }
          : { action: 'ready', v: VERSION }
      );
      if (!first && data.full !== true) return;
      wantsBlocks = true;
      sendFrame();
    } else if (action === 'mode') {
      const next = data.comment === true;
      const nextCursor =
        next && typeof data.cursor === 'string' && data.cursor ? data.cursor : null;
      /* Preview repeats its mode with every answer: only a change does anything. */
      if (next === commenting && nextCursor === cursorNow) return;
      commenting = next;
      cursorNow = nextCursor;
      setCursor(nextCursor);
      if (!commenting && hovered !== null) {
        hovered = null;
        post({ action: 'hover', block: null });
      }
    } else if (typeof data.top === 'number' && Number.isFinite(data.top)) {
      win.scrollTo({ top: data.top, behavior: 'smooth' });
    }
  };
  win.addEventListener('message', onMessage);

  return () => {
    win.removeEventListener('message', onMessage);
    if (raf) win.cancelAnimationFrame(raf);
    if (settling) win.clearTimeout(settling);
    setCursor(null);
    for (const cleanup of cleanups.splice(0)) cleanup();
  };
}

/**
 * The inline script a rendered page carries: `listenForReview` over its own
 * window, once per document (a client-side navigation re-renders the page,
 * never the listener). `origins` are the control plane's, as the motion
 * island is given them.
 */
export function reviewBridgeScript(origins: readonly string[] = []): string {
  /* `<` escaped: the JSON sits inside a `<script>`. */
  const allowed = JSON.stringify(origins).replace(/</g, '\\u003c');
  return `(function(){if(window.__hlReview)return;window.__hlReview=1;try{(${listenForReview.toString()})(window,${allowed})}catch(e){}})();`;
}
