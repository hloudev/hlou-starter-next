'use client';

/* -------------------------------------------------------------------------- */
/*                                DEPENDENCIES                                */
/* -------------------------------------------------------------------------- */
import { useState, useSyncExternalStore } from 'react';

import type { ReactElement } from 'react';

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

export type PreviewNoticeClientProps = {
  /** The preview build: a dismissal holds for this build, for the session. */
  buildId: string;
  title: string;
  /** The body, the Journeys line appended on a Journeys site. */
  body: string;
  dismiss: string;
};

/* -------------------------------------------------------------------------- */
/*                                   HELPERS                                  */
/* -------------------------------------------------------------------------- */

/** The session key a dismissal is kept under, one per build. */
export function previewNoticeKey(buildId: string): string {
  return `hl-preview-notice:${buildId}`;
}

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Dismissed earlier in this session; a storage that refuses reads as not. */
function dismissedIn(buildId: string): boolean {
  try {
    return window.sessionStorage.getItem(previewNoticeKey(buildId)) === '1';
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/*                                  COMPONENT                                 */
/* -------------------------------------------------------------------------- */

/**
 * The preview build's notice: a pale yellow (sand) stripe over the top of the page
 * (violet is the sandbox's, the data), and a × that hides it on every page of this build until the tab
 * closes. Without script it stays, as the Journeys ribbon does; the e-mails and
 * the blocks' own ribbons keep saying it whatever the visitor dismissed here.
 */
export function PreviewNoticeClient({
  buildId,
  title,
  body,
  dismiss,
}: PreviewNoticeClientProps): ReactElement | null {
  const stored = useSyncExternalStore(
    subscribe,
    () => dismissedIn(buildId),
    () => false
  );
  /* A storage that refuses the write still hides it on this page. */
  const [closed, setClosed] = useState(false);
  if (stored || closed) return null;

  const onDismiss = () => {
    try {
      window.sessionStorage.setItem(previewNoticeKey(buildId), '1');
    } catch {
      /* Private mode: this page only. */
    }
    setClosed(true);
    for (const listener of listeners) listener();
  };

  return (
    <div className="hl-preview-notice" role="note">
      <p className="hl-preview-notice__text">
        <strong>{title}</strong> {body}
      </p>
      <button
        type="button"
        className="hl-preview-notice__close"
        aria-label={dismiss}
        title={dismiss}
        onClick={onDismiss}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
