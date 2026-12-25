import { useEffect, useRef } from "react";

interface ShortcutHandlers {
  onNew: () => void;
  onSave: () => void;
  onFocusSearch: () => void;
  onToggleEdit: () => void;
  onToggleFocusMode: () => void;
  onInsertTimestamp: () => void;
  onPrevEntry: () => void;
  onNextEntry: () => void;
  onEscape: () => void;
}

export function useKeyboardShortcuts(handlers: ShortcutHandlers) {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.isComposing) {
        return;
      }

      if (event.key === "Escape") {
        ref.current.onEscape();
        return;
      }

      if (event.altKey && !event.ctrlKey && !event.metaKey) {
        if (event.key === "ArrowUp") {
          event.preventDefault();
          ref.current.onPrevEntry();
          return;
        }
        if (event.key === "ArrowDown") {
          event.preventDefault();
          ref.current.onNextEntry();
          return;
        }
      }

      if (!event.ctrlKey && !event.metaKey) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "n" && !event.shiftKey) {
        event.preventDefault();
        ref.current.onNew();
      } else if (key === "s" && !event.shiftKey) {
        event.preventDefault();
        ref.current.onSave();
      } else if (key === "f" && !event.shiftKey) {
        event.preventDefault();
        ref.current.onFocusSearch();
      } else if (key === "e" && !event.shiftKey) {
        event.preventDefault();
        ref.current.onToggleEdit();
      } else if (key === "\\" && !event.shiftKey) {
        event.preventDefault();
        ref.current.onToggleFocusMode();
      } else if (key === "t" && event.shiftKey) {
        event.preventDefault();
        ref.current.onInsertTimestamp();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
