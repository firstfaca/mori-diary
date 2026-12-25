import { useEffect } from "react";
import {
  ArrowDownToLine,
  Database,
  ExternalLink,
  FolderInput,
  FolderOpen,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import type { AppSettings, StorageInfo, UpdateStatus } from "../domain/diary";
import { useI18n } from "../i18n";

interface SettingsDialogProps {
  open: boolean;
  settings: AppSettings;
  storageInfo: StorageInfo | null;
  updateStatus: UpdateStatus | null;
  canManageStorage: boolean;
  canCheckUpdates: boolean;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onOpenDataFolder: () => void;
  onChangeDataDirectory: () => void;
  onOpenDatabase: () => void;
  onOpenDefaultDatabase: () => void;
  onCheckUpdates: () => void;
  onDownloadUpdate: () => void;
  onInstallUpdate: () => void;
  onOpenReleases: () => void;
  onClose: () => void;
}

export function SettingsDialog({
  open,
  settings,
  storageInfo,
  updateStatus,
  canManageStorage,
  canCheckUpdates,
  onUpdateSettings,
  onOpenDataFolder,
  onChangeDataDirectory,
  onOpenDatabase,
  onOpenDefaultDatabase,
  onCheckUpdates,
  onDownloadUpdate,
  onInstallUpdate,
  onOpenReleases,
  onClose,
}: SettingsDialogProps) {
  const { t } = useI18n();

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="dialog dialog--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
      >
        <header className="dialog__header">
          <div>
            <span className="dialog__icon">
              <Settings size={20} />
            </span>
            <div>
              <h2 id="settings-dialog-title">{t.settings.title}</h2>
              <p>{t.settings.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={t.settings.closeAria}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="dialog__content settings-body">
          <section className="settings-group">
            <h3>{t.settings.groupAppearance}</h3>

            <div className="settings-row">
              <div>
                <strong>{t.settings.languageTitle}</strong>
                <span>{t.settings.languageDesc}</span>
              </div>
              <div
                className="segmented-control"
                role="group"
                aria-label={t.settings.languageAria}
              >
                {(
                  [
                    ["zh-CN", "简体中文"],
                    ["en", "English"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    className={settings.locale === value ? "is-active" : ""}
                    onClick={() => onUpdateSettings({ locale: value })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-row">
              <div>
                <strong>{t.settings.themeTitle}</strong>
                <span>{t.settings.themeDesc}</span>
              </div>
              <div
                className="segmented-control"
                role="group"
                aria-label={t.settings.themeAria}
              >
                {(
                  [
                    ["system", t.settings.themeSystem],
                    ["light", t.settings.themeLight],
                    ["dark", t.settings.themeDark],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    className={settings.theme === value ? "is-active" : ""}
                    onClick={() => onUpdateSettings({ theme: value })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-row">
              <div>
                <strong>{t.settings.fontTitle}</strong>
                <span>{t.settings.fontDesc}</span>
              </div>
              <div
                className="segmented-control"
                role="group"
                aria-label={t.settings.fontAria}
              >
                {(
                  [
                    ["serif", t.settings.fontSerif],
                    ["sans", t.settings.fontSans],
                    ["kai", t.settings.fontKai],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    className={settings.fontFamily === value ? "is-active" : ""}
                    onClick={() => onUpdateSettings({ fontFamily: value })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-row">
              <div>
                <strong>{t.settings.fontSizeTitle(settings.fontSize)}</strong>
                <span>{t.settings.fontSizeDesc}</span>
              </div>
              <div className="settings-range">
                <span>{t.settings.fontSizeSmall}</span>
                <input
                  type="range"
                  min={14}
                  max={22}
                  step={1}
                  value={settings.fontSize}
                  aria-label={t.settings.fontSizeAria}
                  onChange={(event) =>
                    onUpdateSettings({ fontSize: Number(event.target.value) })
                  }
                />
                <span>{t.settings.fontSizeLarge}</span>
              </div>
            </div>

            <div className="settings-row">
              <div>
                <strong>{t.settings.widthTitle}</strong>
                <span>{t.settings.widthDesc}</span>
              </div>
              <div
                className="segmented-control"
                role="group"
                aria-label={t.settings.widthAria}
              >
                {(
                  [
                    ["compact", t.settings.widthCompact],
                    ["comfortable", t.settings.widthComfortable],
                    ["wide", t.settings.widthWide],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    className={
                      settings.editorWidth === value ? "is-active" : ""
                    }
                    onClick={() => onUpdateSettings({ editorWidth: value })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="settings-group">
            <h3>{t.settings.groupWriting}</h3>

            <label className="settings-row settings-row--toggle">
              <div>
                <strong>{t.settings.autoTimestampTitle}</strong>
                <span>{t.settings.autoTimestampDesc}</span>
              </div>
              <input
                type="checkbox"
                checked={settings.autoAppendTimestamp}
                onChange={(event) =>
                  onUpdateSettings({
                    autoAppendTimestamp: event.target.checked,
                  })
                }
              />
            </label>

            <label className="settings-row settings-row--toggle">
              <div>
                <strong>{t.settings.autoBackupTitle}</strong>
                <span>
                  {t.settings.autoBackupDesc(settings.autoBackupRetentionDays)}
                </span>
              </div>
              <input
                type="checkbox"
                checked={settings.autoBackupEnabled}
                onChange={(event) =>
                  onUpdateSettings({ autoBackupEnabled: event.target.checked })
                }
              />
            </label>
          </section>

          <section className="settings-group">
            <h3>{t.settings.groupDatabase}</h3>
            {storageInfo && (
              <div className="storage-card">
                <div className="storage-card__path">
                  <Database size={16} />
                  <div>
                    <strong>{storageInfo.databasePath}</strong>
                    <span>
                      {t.settings.dbMeta(
                        storageInfo.schemaVersion,
                        storageInfo.entryCount,
                        storageInfo.journalMode,
                      )}
                    </span>
                  </div>
                </div>
                {canManageStorage && (
                  <div className="storage-card__actions">
                    <button
                      type="button"
                      className="secondary-button secondary-button--compact"
                      onClick={onOpenDataFolder}
                    >
                      <FolderOpen size={14} />
                      {t.settings.openDataFolder}
                    </button>
                    <button
                      type="button"
                      className="secondary-button secondary-button--compact"
                      onClick={onChangeDataDirectory}
                    >
                      <FolderInput size={14} />
                      {t.settings.changeDataFolder}
                    </button>
                    <button
                      type="button"
                      className="secondary-button secondary-button--compact"
                      onClick={onOpenDatabase}
                    >
                      <Database size={14} />
                      {t.settings.switchDb}
                    </button>
                    {storageInfo.isDefaultDatabase === false && (
                      <button
                        type="button"
                        className="secondary-button secondary-button--compact"
                        onClick={onOpenDefaultDatabase}
                      >
                        <RotateCcw size={14} />
                        {t.settings.backToDefaultDb}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="notice notice--warning">
              <ShieldAlert size={17} />
              <span>
                <strong>{t.settings.privacyLead}</strong>
                {t.settings.privacyBodyBeforeCode}
                <code>data/mori.db</code>
                {t.settings.privacyBodyAfterCode}
              </span>
            </div>
          </section>

          {canCheckUpdates && (
            <section className="settings-group">
              <h3>{t.settings.groupUpdates}</h3>

              <label className="settings-row settings-row--toggle">
                <div>
                  <strong>{t.settings.autoCheckUpdatesTitle}</strong>
                  <span>{t.settings.autoCheckUpdatesDesc}</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoCheckUpdates}
                  onChange={(event) =>
                    onUpdateSettings({
                      autoCheckUpdates: event.target.checked,
                    })
                  }
                />
              </label>

              <div className="update-card">
                <div className="update-card__info">
                  <strong>
                    {updateStatus
                      ? t.settings.currentVersionLabel(
                          updateStatus.currentVersion,
                          updateStatus.edition,
                        )
                      : "MoriDiary"}
                  </strong>
                  <span>
                    {!updateStatus || updateStatus.state === "idle"
                      ? t.settings.updateIdle
                      : updateStatus.state === "checking"
                        ? t.settings.updateChecking
                        : updateStatus.state === "up-to-date"
                          ? t.settings.updateUpToDate(
                              updateStatus.latestVersion ??
                                updateStatus.currentVersion,
                            )
                          : updateStatus.state === "available"
                            ? t.settings.updateAvailable(
                                updateStatus.latestVersion ?? "",
                              )
                            : updateStatus.state === "downloading"
                              ? t.settings.updateDownloading(
                                  updateStatus.downloadPercent,
                                )
                              : updateStatus.state === "downloaded"
                                ? updateStatus.edition === "portable"
                                  ? t.settings.updateDownloadedPortable(
                                      updateStatus.latestVersion ?? "",
                                    )
                                  : t.settings.updateDownloadedInstaller(
                                      updateStatus.latestVersion ?? "",
                                    )
                                : t.settings.updateError(
                                    updateStatus.error ?? "UNKNOWN",
                                  )}
                  </span>
                  {updateStatus?.state === "downloading" && (
                    <div
                      className="update-progress"
                      role="progressbar"
                      aria-valuenow={updateStatus.downloadPercent ?? 0}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className="update-progress__bar"
                        style={{
                          width: `${updateStatus.downloadPercent ?? 0}%`,
                        }}
                      />
                    </div>
                  )}
                </div>

                <div className="update-card__actions">
                  {updateStatus?.state === "available" &&
                    updateStatus.edition !== "web" && (
                      <button
                        type="button"
                        className="primary-button primary-button--compact"
                        onClick={onDownloadUpdate}
                      >
                        <ArrowDownToLine size={14} />
                        {t.settings.downloadUpdateBtn}
                      </button>
                    )}

                  {updateStatus?.state === "downloaded" && (
                    <button
                      type="button"
                      className="primary-button primary-button--compact"
                      onClick={onInstallUpdate}
                    >
                      <Sparkles size={14} />
                      {updateStatus.edition === "portable"
                        ? t.settings.revealPortableBtn
                        : t.settings.installUpdateBtn}
                    </button>
                  )}

                  <button
                    type="button"
                    className="secondary-button secondary-button--compact"
                    disabled={
                      updateStatus?.state === "checking" ||
                      updateStatus?.state === "downloading"
                    }
                    onClick={onCheckUpdates}
                  >
                    <RefreshCw size={14} />
                    {updateStatus?.state === "checking"
                      ? t.settings.checkingUpdatesBtn
                      : t.settings.checkUpdatesBtn}
                  </button>

                  <button
                    type="button"
                    className="secondary-button secondary-button--compact"
                    onClick={onOpenReleases}
                  >
                    <ExternalLink size={14} />
                    {t.settings.openReleasesBtn}
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      </section>
    </div>
  );
}
