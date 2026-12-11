import { useEffect, useId, useRef } from "react";
import { nextFocusable } from "./dialogFocus.js";

const focusableSelector = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

function focusableElements(element) {
  return [...element.querySelectorAll(focusableSelector)].filter((item) => !item.hidden && item.getAttribute("aria-hidden") !== "true");
}

export default function Dialog({ title, eyebrow, description, initialFocusSelector, busy = false, onClose, children, className = "" }) {
  const dialogRef = useRef(null);
  const openerRef = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    openerRef.current = document.activeElement;
    const focusInitial = () => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      const initial = initialFocusSelector ? dialog.querySelector(initialFocusSelector) : focusableElements(dialog)[0];
      (initial || dialog).focus();
    };
    const frame = requestAnimationFrame(focusInitial);
    return () => {
      cancelAnimationFrame(frame);
      if (openerRef.current?.isConnected) openerRef.current.focus();
    };
  }, [initialFocusSelector]);

  function handleKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      if (!busy) onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const elements = focusableElements(dialogRef.current);
    if (!elements.length) {
      event.preventDefault();
      dialogRef.current.focus();
      return;
    }
    const activeIndex = elements.indexOf(document.activeElement);
    const currentIndex = activeIndex < 0 ? (event.shiftKey ? 0 : elements.length - 1) : activeIndex;
    const targetIndex = nextFocusable(elements.length, currentIndex, event.shiftKey);
    const atBoundary = event.shiftKey ? currentIndex === 0 : currentIndex === elements.length - 1;
    if (activeIndex < 0 || atBoundary) {
      event.preventDefault();
      elements[targetIndex].focus();
    }
  }

  return <div className={`modal-backdrop ${className ? `${className}-backdrop` : ""}`}><section ref={dialogRef} className={`modal-sheet ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined} tabIndex={-1} onKeyDown={handleKeyDown}><div className="modal-heading"><div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h2 id={titleId}>{title}</h2>{description && <p id={descriptionId} className="muted">{description}</p>}</div><button type="button" className="plain-button" disabled={busy} onClick={onClose}>Đóng</button></div>{children}</section></div>;
}
