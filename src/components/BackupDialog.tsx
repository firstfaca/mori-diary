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

const reasonLabels: Record<string, string> = {
  manual: "手动备份",
  "auto-daily": "每日自动备份",
  "pre-upgrade": "升级前归档",
  "before-snapshot-restore": "快照恢复前保险",
  "before-v4-schema-upgrade": "结构升级前保险",
};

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
              <h2 id="backup-dialog-title">备份与开放导出中心</h2>
              <p>
                {storageInfo
                  ? `快照目录：${storageInfo.backupDirectory}`
                  : "所有快照均经过 SQLite 完整性校验"}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="关闭备份中心"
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
                <strong>立即创建 SQLite 快照</strong>
                <span>完整保留正文、标签与修订历史</span>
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
                    <strong>导出 Markdown 文件夹</strong>
                    <span>按年份目录生成 .md（含元数据头）</span>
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
                    <strong>导出纯文本 TXT 文件夹</strong>
                    <span>按 YYYY-M 目录生成纯文本归档</span>
                  </div>
                </button>
              </>
            )}
          </div>

          <section className="pdf-export-card" aria-label="导出 PDF 日记本">
            <div className="pdf-export-card__header">
              <div>
                <FileDown size={17} />
                <div>
                  <h3>导出 PDF 日记本（合订本）</h3>
                  <p>
                    生成原生矢量排版 A4 PDF，带封面摘要、年份分隔与页码；单篇导出可在编辑器右上角菜单触发
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="primary-button primary-button--compact"
                disabled={isBusy}
                onClick={handleTriggerPdfExport}
              >
                <FileDown size={14} />
                {isBusy ? "正在生成…" : "导出 PDF"}
              </button>
            </div>

            <div className="pdf-export-card__controls">
              <div className="segmented-control" role="group" aria-label="PDF 导出范围">
                <button
                  type="button"
                  className={pdfScope === "year" ? "is-active" : ""}
                  onClick={() => setPdfScope("year")}
                >
                  按年份
                </button>
                <button
                  type="button"
                  className={pdfScope === "range" ? "is-active" : ""}
                  onClick={() => setPdfScope("range")}
                >
                  自定义范围
                </button>
                <button
                  type="button"
                  className={pdfScope === "all" ? "is-active" : ""}
                  onClick={() => setPdfScope("all")}
                >
                  全部日记
                </button>
              </div>

              {pdfScope === "year" && (
                <select
                  aria-label="选择导出年份"
                  className="pdf-select"
                  value={pdfYear}
                  onChange={(event) => setPdfYear(Number(event.target.value))}
                >
                  {(availableYears.length > 0
                    ? availableYears
                    : [new Date().getFullYear()]
                  ).map((year) => (
                    <option key={year} value={year}>
                      {year} 年
                    </option>
                  ))}
                </select>
              )}

              {pdfScope === "range" && (
                <div className="pdf-range-inputs">
                  <input
                    type="date"
                    aria-label="PDF 开始日期"
                    value={pdfStartDate}
                    onChange={(event) => setPdfStartDate(event.target.value)}
                  />
                  <span>至</span>
                  <input
                    type="date"
                    aria-label="PDF 结束日期"
                    value={pdfEndDate}
                    onChange={(event) => setPdfEndDate(event.target.value)}
                  />
                </div>
              )}

              <select
                aria-label="PDF 排序方式"
                className="pdf-select"
                value={pdfOrder}
                onChange={(event) =>
                  setPdfOrder(event.target.value as "asc" | "desc")
                }
              >
                <option value="asc">正序（从早到晚，适合成书阅读）</option>
                <option value="desc">倒序（最新日期在前）</option>
              </select>
            </div>
          </section>

          <div className="backup-list-section">
            <div className="backup-list-section__title">
              <ShieldCheck size={15} />
              <h3>本地 SQLite 完整快照（{backups.length} 份）</h3>
            </div>
            {isLoading ? (
              <p className="backup-empty">正在读取本地备份列表…</p>
            ) : backups.length === 0 ? (
              <p className="backup-empty">
                还没有数据库快照。点击上方「立即创建 SQLite 快照」为日记加上双保险。
              </p>
            ) : (
              <div className="backup-list">
                {backups.map((backup) => (
                  <div className="backup-row" key={backup.fileName}>
                    <div className="backup-row__info">
                      <strong>{backup.fileName}</strong>
                      <span>
                        {reasonLabels[backup.reason] ?? backup.reason} ·{" "}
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
                        从此快照恢复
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
