"use client";

import { useEffect, useRef } from "react";

const dialogs: HTMLElement[] = [];
const backgroundState = new Map<HTMLElement, boolean>();
let scrollLocks = 0;
let originalOverflow = "";

function isolateTopDialog() {
  for (const [element, inert] of backgroundState) element.inert = inert;
  backgroundState.clear();
  let branch = dialogs.at(-1);
  while (branch?.parentElement) {
    for (const sibling of branch.parentElement.children) {
      if (sibling instanceof HTMLElement && sibling !== branch) {
        backgroundState.set(sibling, sibling.inert);
        sibling.inert = true;
      }
    }
    branch = branch.parentElement;
    if (branch === document.body) break;
  }
}

function focusableElements(dialog: HTMLElement) {
  return Array.from(dialog.querySelectorAll<HTMLElement>(
    'a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]',
  )).filter((element) => element.tabIndex >= 0 && !element.matches(':disabled')
    && !element.closest('[inert]') && element.getClientRects().length > 0
    && getComputedStyle(element).visibility !== 'hidden');
}

/**
 * Attaches Escape-key dismissal, optional body scroll locking, and focus
 * restoration, focus containment and background isolation for stacked dialogs.
 */
export function useModalDialog(
  isOpen: boolean,
  onClose: () => void,
  options?: { disabled?: boolean; lockScroll?: boolean },
) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const disabledRef = useRef(options?.disabled ?? false);
  disabledRef.current = options?.disabled ?? false;
  const lockScroll = options?.lockScroll ?? false;

  useEffect(() => {
    if (!isOpen) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    let dialog: HTMLDivElement | null = null;
    const frame = requestAnimationFrame(() => {
      dialog = dialogRef.current;
      if (!dialog) return;
      dialogs.push(dialog);
      isolateTopDialog();
      (focusableElements(dialog)[0] ?? dialog).focus({ preventScroll: true });
    });
    if (lockScroll) {
      if (scrollLocks++ === 0) originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!dialog || dialogs.at(-1) !== dialog) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!disabledRef.current) closeRef.current();
      }
      if (event.key === "Tab") {
        const elements = focusableElements(dialog);
        const first = elements[0];
        const last = elements.at(-1);
        if (!first || !last) { event.preventDefault(); dialog.focus(); return; }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) {
          event.preventDefault(); first.focus();
        }
      }
    };
    const containFocus = (event: FocusEvent) => {
      if (dialog && dialogs.at(-1) === dialog && event.target instanceof Node && !dialog.contains(event.target)) {
        (focusableElements(dialog)[0] ?? dialog).focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("focusin", containFocus);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("focusin", containFocus);
      if (dialog) {
        const index = dialogs.indexOf(dialog);
        if (index >= 0) dialogs.splice(index, 1);
        isolateTopDialog();
      }
      if (lockScroll && --scrollLocks === 0) document.body.style.overflow = originalOverflow;
      if (previousFocus?.isConnected && !previousFocus.closest('[inert]')) previousFocus.focus();
    };
  }, [isOpen, lockScroll]);

  return dialogRef;
}
