import { useEffect } from "react";
import {
  Database,
  FolderOpen,
  RotateCcw,
  Settings,
  ShieldAlert,
  X,
} from "lucide-react";
import type { AppSettings, StorageInfo } from "../domain/diary";

interface SettingsDialogProps {
  open: boolean;
  settings: AppSettings;
  storageInfo: StorageInfo | null;
  canSwitchDatabase: boolean;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onOpenDatabase: () => void;
  onOpenDefaultDatabase: () => void;
  onClose: () => void;
}

export function SettingsDialog({
  open,
  settings,
  storageInfo,
  canSwitchDatabase,
  onUpdateSettings,
  onOpenDatabase,
  onOpenDefaultDatabase,
  onClose,
}: SettingsDialogProps) {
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
              <h2 id="settings-dialog-title">偏好与存储设置</h2>
              <p>所有偏好直接保存在本地数据库，完全离线运行</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="关闭设置"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="dialog__content settings-body">
          <section className="settings-group">
            <h3>外观与阅读排版</h3>

            <div className="settings-row">
              <div>
                <strong>主题风格</strong>
                <span>支持跟随 Windows 系统深浅色自动切换</span>
              </div>
              <div className="segmented-control" role="group" aria-label="主题">
                {(
                  [
                    ["system", "跟随系统"],
                    ["light", "浅色纸面"],
                    ["dark", "深色松林"],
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
                <strong>正文字体</strong>
                <span>中英混排自动适配清晰系统字体</span>
              </div>
              <div className="segmented-control" role="group" aria-label="字体">
                {(
                  [
                    ["serif", "温润衬线"],
                    ["sans", "现代无衬线"],
                    ["kai", "手账楷体"],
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
                <strong>正文字号（{settings.fontSize} px）</strong>
                <span>调整阅读与书写时的正文文字大小</span>
              </div>
              <div className="settings-range">
                <span>小</span>
                <input
                  type="range"
                  min={14}
                  max={22}
                  step={1}
                  value={settings.fontSize}
                  aria-label="正文字号"
                  onChange={(event) =>
                    onUpdateSettings({ fontSize: Number(event.target.value) })
                  }
                />
                <span>大</span>
              </div>
            </div>

            <div className="settings-row">
              <div>
                <strong>纸面版心宽度</strong>
                <span>控制长文行长，减少眼球换行疲劳</span>
              </div>
              <div
                className="segmented-control"
                role="group"
                aria-label="纸面宽度"
              >
                {(
                  [
                    ["compact", "紧凑"],
                    ["comfortable", "适中"],
                    ["wide", "宽幅"],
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
            <h3>写作与自动备份</h3>

            <label className="settings-row settings-row--toggle">
              <div>
                <strong>新日记首次保存自动附加落笔时间</strong>
                <span>自动在正文末尾补全当前 [HH:mm:ss] 时间戳</span>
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
                <strong>启用每日无感自动备份</strong>
                <span>
                  启动时若数据有更新自动生成验真快照，并保留最近{" "}
                  {settings.autoBackupRetentionDays} 份日快照及历史月归档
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
            <h3>当前数据库与隐私边界</h3>
            {storageInfo && (
              <div className="storage-card">
                <div className="storage-card__path">
                  <Database size={16} />
                  <div>
                    <strong>{storageInfo.databasePath}</strong>
                    <span>
                      Schema v{storageInfo.schemaVersion} ·{" "}
                      {storageInfo.entryCount.toLocaleString("zh-CN")} 篇 ·{" "}
                      {storageInfo.journalMode}
                    </span>
                  </div>
                </div>
                {canSwitchDatabase && (
                  <div className="storage-card__actions">
                    <button
                      type="button"
                      className="secondary-button secondary-button--compact"
                      onClick={onOpenDatabase}
                    >
                      <FolderOpen size={14} />
                      切换数据库
                    </button>
                    {storageInfo.isDefaultDatabase === false && (
                      <button
                        type="button"
                        className="secondary-button secondary-button--compact"
                        onClick={onOpenDefaultDatabase}
                      >
                        <RotateCcw size={14} />
                        切回默认库
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="notice notice--warning">
              <ShieldAlert size={17} />
              <span>
                <strong>安全边界说明：</strong>
                Mori 完全离线运行、零联网上传；当前 SQLite
                数据库为本地明文文件，拥有本机系统账户或磁盘访问权限的人可直接读取{" "}
                <code>data/mori.db</code>。请结合系统账户锁屏、BitLocker
                全盘加密与定期异地备份保护隐私。
              </span>
            </div>
          </section>
        </div>
      </section>
    </div>
  );
}
