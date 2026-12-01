"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Protects typed input from being lost (spec edge case "expired session").
 * While `isDirty` is true:
 * - reloading, closing the tab or leaving the site shows the browser's own
 *   "leave this page?" warning;
 * - following a link inside the app asks `message` first;
 * - `leave(url)` (for example to sign in again after the session ended) asks
 *   `message` first, then goes there.
 */
export function useUnsavedChanges(isDirty: boolean, message: string) {
  const dirty = useRef(isDirty);
  useEffect(() => {
    dirty.current = isDirty;
  }, [isDirty]);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      // Off once the person has already agreed to leave (see `leave`).
      if (dirty.current) event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if (!isInAppNavigation(link, event, window.location)) return;
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
      } else {
        dirty.current = false;
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [isDirty, message]);

  /**
   * Goes to `url`, asking first if there's unsaved input (with `question`,
   * or the general message). False if the person stays.
   */
  const leave = useCallback(
    (url: string, question: string = message): boolean => {
      if (dirty.current && !window.confirm(question)) return false;
      dirty.current = false;
      window.location.assign(url);
      return true;
    },
    [message],
  );

  return { leave };
}

/**
 * True for a plain click on a link to another page of this site, opened in
 * the same tab: the kind of navigation that would lose the form. New tabs,
 * downloads, other sites and links to the same page are left alone.
 */
export function isInAppNavigation(
  link: { href: string; target: string; hasAttribute(name: string): boolean },
  event: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean },
  location: { origin: string; pathname: string; search: string },
): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return false;
  if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return false;
  let url: URL;
  try {
    url = new URL(link.href, location.origin);
  } catch {
    return false;
  }
  if (url.origin !== location.origin) return false;
  return url.pathname !== location.pathname || url.search !== location.search;
}
