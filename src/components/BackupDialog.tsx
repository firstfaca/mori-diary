import { useEffect, useState } from "react";
import {
  DatabaseBackup,
  FileDown,
  FileText,
  FolderOutput,
  HardDrive,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import type { BackupInfo, PdfExportRequest, StorageInfo } from "../domain/diary";
import { useI18n } from "../i18n";
import { formatFullDateTime } from "../lib/dates";
import { formatBytes } from "../lib/text";

interface BackupDialogProps {
  open: boolean;
  backups: BackupInfo[];
  availableYears: number[];
  isLoading: boolean;
  isBusy: boolean;
  storageInfo: StorageInfo | null;
  canExportDirectory: boolean;
  canRestoreSnapshot: boolean;
  onCreateSnapshot: () => void;
  onRestoreSnapshot: (backup: BackupInfo) => void;
  onExportDirectory: (format: "md" | "txt") => void;
  onExportPdfBook: (request: Partial<PdfExportRequest>) => void;
  onClose: () => void;
}

type PdfScope = "all" | "year" | "range";

export function BackupDialog({
  open,
  backups,
  availableYears,
  isLoading,
  isBusy,
  storageInfo,
  canExportDirectory,
  canRestoreSnapshot,
  onCreateSnapshot,
  onRestoreSnapshot,
  onExportDirectory,
  onExportPdfBook,
  onClose,
}: BackupDialogProps) {
  const { t } = useI18n();
  const [pdfScope, setPdfScope] = useState<PdfScope>("year");
  const [pdfYear, setPdfYear] = useState<number>(
    () => availableYears[0] ?? new Date().getFullYear(),
  );
  const [pdfStartDate, setPdfStartDate] = useState("");
  const [pdfEndDate, setPdfEndDate] = useState("");
  const [pdfOrder, setPdfOrder] = useState<"asc" | "desc">("asc");

  useEffect(() => {
    if (availableYears.length > 0 && !availableYears.includes(pdfYear)) {
      setPdfYear(availableYears[0]);
    }
  }, [availableYears, pdfYear]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !isBusy) {
        event.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, isBusy, onClose]);

  if (!open) {
    return null;
  }

  function handleTriggerPdfExport() {
    if (pdfScope === "year") {
      onExportPdfBook({ year: pdfYear, order: pdfOrder });
      return;
    }
    if (pdfScope === "range") {
      onExportPdfBook({
        startDate: pdfStartDate || null,
        endDate: pdfEndDate || null,
        order: pdfOrder,
      });
      return;
    }
    onExportPdfBook({ order: pdfOrder });
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <section
        className="dialog dialog--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-dialog-title"
      >
        <header className="dialog__header">
          <div>
            <span className="dialog__icon">
              <HardDrive size={20} />
            </span>
            <div>
              <h2 id="backup-dialog-title">{t.backup.title}</h2>
              <p>
                {storageInfo
                  ? t.backup.subtitleWithPath(storageInfo.backupDirectory)
                  : t.backup.subtitleDefault}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={t.backup.closeAria}
            disabled={isBusy}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="dialog__content backup-center">
          <div className="backup-actions-grid backup-actions-grid--three">
            <button
              type="button"
              className="action-tile action-tile--primary"
              disabled={isBusy}
              onClick={onCreateSnapshot}
            >
              <DatabaseBackup size={18} />
              <div>
                <strong>{t.backup.createSnapshotTitle}</strong>
                <span>{t.backup.createSnapshotDesc}</span>
              </div>
            </button>

            {canExportDirectory && (
              <>
                <button
                  type="button"
                  className="action-tile"
                  disabled={isBusy}
                  onClick={() => onExportDirectory("md")}
                >
                  <FolderOutput size={18} />
                  <div>
                    <strong>{t.backup.exportMdTitle}</strong>
                    <span>{t.backup.exportMdDesc}</span>
                  </div>
                </button>
                <button
                  type="button"
                  className="action-tile"
                  disabled={isBusy}
                  onClick={() => onExportDirectory("txt")}
                >
                  <FileText size={18} />
                  <div>
                    <strong>{t.backup.exportTxtTitle}</strong>
                    <span>{t.backup.exportTxtDesc}</span>
                  </div>
                </button>
              </>
            )}
          </div>

          <section
            className="pdf-export-card"
            aria-label={t.backup.pdfSectionAria}
          >
            <div className="pdf-export-card__header">
              <div>
                <FileDown size={17} />
                <div>
                  <h3>{t.backup.pdfTitle}</h3>
                  <p>{t.backup.pdfDesc}</p>
                </div>
              </div>
              <button
                type="button"
                className="primary-button primary-button--compact"
                disabled={isBusy}
                onClick={handleTriggerPdfExport}
              >
                <FileDown size={14} />
                {isBusy ? t.backup.pdfExportBusy : t.backup.pdfExportAction}
              </button>
            </div>

            <div className="pdf-export-card__controls">
              <div
                className="segmented-control"
                role="group"
                aria-label={t.backup.pdfScopeAria}
              >
                <button
                  type="button"
                  className={pdfScope === "year" ? "is-active" : ""}
                  onClick={() => setPdfScope("year")}
                >
                  {t.backup.pdfScopeYear}
                </button>
                <button
                  type="button"
                  className={pdfScope === "range" ? "is-active" : ""}
                  onClick={() => setPdfScope("range")}
                >
                  {t.backup.pdfScopeRange}
                </button>
                <button
                  type="button"
                  className={pdfScope === "all" ? "is-active" : ""}
                  onClick={() => setPdfScope("all")}
                >
                  {t.backup.pdfScopeAll}
                </button>
              </div>

              {pdfScope === "year" && (
                <select
                  aria-label={t.backup.pdfYearAria}
                  className="pdf-select"
                  value={pdfYear}
                  onChange={(event) => setPdfYear(Number(event.target.value))}
                >
                  {(availableYears.length > 0
                    ? availableYears
                    : [new Date().getFullYear()]
                  ).map((year) => (
                    <option key={year} value={year}>
                      {t.backup.pdfYearOption(year)}
                    </option>
                  ))}
                </select>
              )}

              {pdfScope === "range" && (
                <div className="pdf-range-inputs">
                  <input
                    type="date"
                    aria-label={t.backup.pdfStartAria}
                    value={pdfStartDate}
                    onChange={(event) => setPdfStartDate(event.target.value)}
                  />
                  <span>{t.backup.pdfRangeTo}</span>
                  <input
                    type="date"
                    aria-label={t.backup.pdfEndAria}
                    value={pdfEndDate}
                    onChange={(event) => setPdfEndDate(event.target.value)}
                  />
                </div>
              )}

              <select
                aria-label={t.backup.pdfOrderAria}
                className="pdf-select"
                value={pdfOrder}
                onChange={(event) =>
                  setPdfOrder(event.target.value as "asc" | "desc")
                }
              >
                <option value="asc">{t.backup.pdfOrderAsc}</option>
                <option value="desc">{t.backup.pdfOrderDesc}</option>
              </select>
            </div>
          </section>

          <div className="backup-list-section">
            <div className="backup-list-section__title">
              <ShieldCheck size={15} />
              <h3>{t.backup.snapshotsHeading(backups.length)}</h3>
            </div>
            {isLoading ? (
              <p className="backup-empty">{t.backup.snapshotsLoading}</p>
            ) : backups.length === 0 ? (
              <p className="backup-empty">{t.backup.snapshotsEmpty}</p>
            ) : (
              <div className="backup-list">
                {backups.map((backup) => (
                  <div className="backup-row" key={backup.fileName}>
                    <div className="backup-row__info">
                      <strong>{backup.fileName}</strong>
                      <span>
                        {t.backup.reasons[backup.reason] ?? backup.reason} ·{" "}
                        {formatFullDateTime(backup.createdAt)} ·{" "}
                        {formatBytes(backup.sizeBytes)}
                      </span>
                    </div>
                    {canRestoreSnapshot && (
                      <button
                        type="button"
                        className="secondary-button secondary-button--compact"
                        disabled={isBusy}
                        onClick={() => onRestoreSnapshot(backup)}
                      >
                        <RotateCcw size={14} />
                        {t.backup.restoreAction}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
