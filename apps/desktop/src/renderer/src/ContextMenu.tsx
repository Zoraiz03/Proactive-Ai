// A small themed menu: arrow keys, Home/End, Enter, Escape and outside-click dismissal,
// positioned so it always stays inside the window.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { wrappedFocusIndex } from "./dialog-focus";

export type ContextMenuItem = { label: string; onSelect: () => void; danger?: boolean } | "separator";

interface ContextMenuProps {
  label: string;
  x: number;
  y: number;
  items: ContextMenuItem[];
  /** Called for every way of closing, before a chosen item runs. */
  onClose: () => void;
}

const MARGIN = 6;

export default function ContextMenu({ label, x, y, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const { width, height } = menu.getBoundingClientRect();
    setPosition({
      left: Math.max(MARGIN, Math.min(x, window.innerWidth - width - MARGIN)),
      // Open upwards when there is no room below the pointer.
      top: Math.max(MARGIN, y + height + MARGIN > window.innerHeight ? y - height : y),
    });
    menu.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [x, y, items.length]);

  useEffect(() => {
    const dismiss = () => closeRef.current();
    const outside = (event: Event) => { if (!menuRef.current?.contains(event.target as Node)) dismiss(); };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("scroll", outside, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
    };
  }, []);

  const handleKeyDown = (event: ReactKeyboardEvent) => {
    const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next: number | null = null;
    if (event.key === "ArrowDown") next = wrappedFocusIndex(current, buttons.length, false);
    else if (event.key === "ArrowUp") next = wrappedFocusIndex(current, buttons.length, true);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = buttons.length - 1;
    else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    } else return;
    event.preventDefault();
    event.stopPropagation();
    buttons[next]?.focus();
  };

  return createPortal(
    <div ref={menuRef} className="context-menu" role="menu" aria-label={label} style={position} onKeyDown={handleKeyDown} onContextMenu={(event) => event.preventDefault()}>
      {items.map((item, index) => item === "separator" ? (
        <div key={`separator-${index}`} className="context-menu-separator" role="separator" />
      ) : (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          tabIndex={-1}
          className={item.danger ? "danger" : undefined}
          onPointerMove={(event) => event.currentTarget.focus({ preventScroll: true })}
          onClick={() => { onClose(); item.onSelect(); }}
        >
          {item.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}
