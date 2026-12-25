import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

const desktopPreferencesSchema = z.object({
  theme: z.enum(["system", "light", "dark"]).default("system"),
  lastDatabasePath: z.string().nullable().default(null),
});

export type DesktopPreferences = z.infer<typeof desktopPreferencesSchema>;

const defaultPreferences: DesktopPreferences = desktopPreferencesSchema.parse({});

export function readDesktopPreferences(prefsPath: string): DesktopPreferences {
  try {
    if (!fs.existsSync(prefsPath)) {
      return { ...defaultPreferences };
    }
    const raw = fs.readFileSync(prefsPath, "utf8");
    return desktopPreferencesSchema.parse(JSON.parse(raw));
  } catch {
    return { ...defaultPreferences };
  }
}

export function writeDesktopPreferences(
  prefsPath: string,
  partial: Partial<DesktopPreferences>,
): DesktopPreferences {
  const current = readDesktopPreferences(prefsPath);
  const next = desktopPreferencesSchema.parse({ ...current, ...partial });
  const directory = path.dirname(prefsPath);
  fs.mkdirSync(directory, { recursive: true });
  const tmpPath = `${prefsPath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    fs.renameSync(tmpPath, prefsPath);
  } catch (error) {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // ignore cleanup error
    }
    throw error;
  }
  return next;
}
