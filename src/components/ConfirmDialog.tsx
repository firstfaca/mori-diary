import { useEffect, useRef, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { useI18n } from "../i18n";

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  inputInitialValue?: string;
  inputPlaceholder?: string;
  onConfirm: (inputValue?: string) => void | Promise<void>;
}

interface ConfirmDialogProps {
  state: ConfirmDialogState | null;
  onClose: () => void;
}

export function ConfirmDialog({ state, onClose }: ConfirmDialogProps) {
  const { t } = useI18n();
  const [inputValue, setInputValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!state) {
      return;
    }
    setInputValue(state.inputInitialValue ?? "");
    setSubmitting(false);
    const timer = window.setTimeout(() => {
      if (state.inputInitialValue !== undefined) {
        inputRef.current?.focus();
        inputRef.current?.select();
      } else {
        confirmRef.current?.focus();
      }
    }, 10);
    return () => window.clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    if (!state) {
      return;
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) {
        event.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [state, submitting, onClose]);

  if (!state) {
    return null;
  }

  const isPrompt = state.inputInitialValue !== undefined;

  async function handleConfirm() {
    if (!state || submitting) {
      return;
    }
    if (isPrompt && !inputValue.trim()) {
      return;
    }
    setSubmitting(true);
    try {
      await state.onConfirm(isPrompt ? inputValue.trim() : undefined);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <section
        className="dialog dialog--confirm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
      >
        <header className="dialog__header">
          <div>
            <span
              className={`dialog__icon ${state.danger ? "dialog__icon--danger" : ""}`}
            >
              <AlertTriangle size={19} />
            </span>
            <div>
              <h2 id="confirm-dialog-title">{state.title}</h2>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={t.confirm.closeAria}
            disabled={submitting}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="dialog__content">
          <p className="confirm-message">{state.message}</p>
          {isPrompt && (
            <input
              ref={inputRef}
              className="dialog-input"
              value={inputValue}
              placeholder={state.inputPlaceholder}
              onChange={(event) => setInputValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void handleConfirm();
                }
              }}
            />
          )}
        </div>

        <footer className="dialog__footer">
          <button
            type="button"
            className="secondary-button"
            disabled={submitting}
            onClick={onClose}
          >
            {state.cancelLabel ?? t.confirm.cancel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={
              state.danger ? "danger-button" : "primary-button"
            }
            disabled={submitting || (isPrompt && !inputValue.trim())}
            onClick={() => void handleConfirm()}
          >
            {submitting ? t.confirm.submitting : state.confirmLabel}
          </button>
        </footer>
      </section>
    </div>
  );
}
