import { useCallback, useEffect, useState } from "react";
import type { AppRepository } from "../data/apiRepository";
import {
  appSettingsSchema,
  defaultAppSettings,
  type AppSettings,
} from "../domain/diary";

const SETTINGS_CACHE_KEY = "mori-diary.settings.v2";

function readCachedSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
    if (raw) {
      return appSettingsSchema.parse(JSON.parse(raw));
    }
  } catch {
    // ignore corrupted cache
  }
  return { ...defaultAppSettings };
}

function resolveEffectiveTheme(theme: AppSettings["theme"]): "light" | "dark" {
  if (theme === "light" || theme === "dark") {
    return theme;
  }
  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  ) {
    return "dark";
  }
  return "light";
}

function applySettingsToDocument(settings: AppSettings) {
  const root = document.documentElement;
  root.lang = settings.locale;
  root.dataset.theme = resolveEffectiveTheme(settings.theme);
  root.dataset.fontFamily = settings.fontFamily;
  root.dataset.editorWidth = settings.editorWidth;
  root.style.setProperty("--editor-font-size", `${settings.fontSize}px`);
  if (typeof document !== "undefined") {
    document.title = settings.locale === "en" ? "Mori Diary" : "Mori 日记";
  }
}

export function useThemeAndSettings(repository: AppRepository) {
  const [settings, setSettings] = useState<AppSettings>(() => {
    const initial = readCachedSettings();
    applySettingsToDocument(initial);
    return initial;
  });

  const hydrateFromServer = useCallback(async () => {
    try {
      const serverSettings = await repository.getSettings();
      setSettings(serverSettings);
      localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(serverSettings));
      applySettingsToDocument(serverSettings);
    } catch {
      // keep cached settings if endpoint unavailable
    }
  }, [repository]);

  useEffect(() => {
    applySettingsToDocument(settings);
    try {
      localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota
    }
  }, [settings]);

  useEffect(() => {
    if (
      settings.theme !== "system" ||
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => applySettingsToDocument(settings);
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, [settings]);

  const updateSettings = useCallback(
    async (partial: Partial<AppSettings>) => {
      const optimistic = appSettingsSchema.parse({ ...settings, ...partial });
      setSettings(optimistic);
      try {
        const persisted = await repository.updateSettings(partial);
        setSettings(persisted);
      } catch {
        // local cache still keeps preference even if offline
      }
    },
    [repository, settings],
  );

  const cycleTheme = useCallback(() => {
    const effective = resolveEffectiveTheme(settings.theme);
    void updateSettings({ theme: effective === "light" ? "dark" : "light" });
  }, [settings.theme, updateSettings]);

  const toggleLocale = useCallback(() => {
    void updateSettings({
      locale: settings.locale === "zh-CN" ? "en" : "zh-CN",
    });
  }, [settings.locale, updateSettings]);

  return {
    settings,
    effectiveTheme: resolveEffectiveTheme(settings.theme),
    hydrateFromServer,
    updateSettings,
    cycleTheme,
    toggleLocale,
  };
}
