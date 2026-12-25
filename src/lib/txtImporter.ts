import type {
  DiaryEntrySummary,
  ImportFailure,
  ImportPreview,
} from "../domain/diary";
import { parseDiaryText } from "../domain/diaryText";
import {
  IGNORED_IMPORT_DIRECTORIES,
  MAX_IMPORT_FILE_BYTES,
} from "../domain/importerConfig";
import { sha256 } from "./ids";

type ExistingEntryLike = Pick<
  DiaryEntrySummary,
  "id" | "entryDate" | "deletedAt" | "importFingerprint"
>;

function decodeFile(buffer: ArrayBuffer): {
  text: string;
  encoding: ImportPreview["encoding"];
} {
  const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

  try {
    return { text: utf8Decoder.decode(buffer), encoding: "UTF-8" };
  } catch {
    return {
      text: new TextDecoder("gb18030", { fatal: true }).decode(buffer),
      encoding: "GB18030",
    };
  }
}

export { parseDiaryText } from "../domain/diaryText";

export async function previewDiaryFile(
  file: File,
  entries: ExistingEntryLike[],
): Promise<ImportPreview> {
  const buffer = await file.arrayBuffer();
  const fingerprint = await sha256(buffer);
  const { text, encoding } = decodeFile(buffer);
  const parsed = parseDiaryText(file.name, text);
  const duplicate = entries.find(
    (entry) => entry.importFingerprint === fingerprint,
  );

  return {
    ...parsed,
    relativePath: file.webkitRelativePath || file.name,
    fingerprint,
    encoding,
    byteLength: file.size,
    modifiedAt:
      Number.isFinite(file.lastModified) && file.lastModified > 0
        ? new Date(file.lastModified).toISOString()
        : null,
    duplicateEntryId: duplicate?.id ?? null,
  };
}

export function selectDiaryTextFiles(files: File[]): File[] {
  return files
    .filter((file) => file.name.toLocaleLowerCase().endsWith(".txt"))
    .filter((file) => {
      const pathParts = (file.webkitRelativePath || file.name)
        .split(/[\\/]/)
        .slice(0, -1)
        .map((part) => part.toLocaleLowerCase());
      return !pathParts.some(
        (part) => part.startsWith(".") || IGNORED_IMPORT_DIRECTORIES.has(part),
      );
    })
    .sort((a, b) =>
      (a.webkitRelativePath || a.name).localeCompare(
        b.webkitRelativePath || b.name,
        "zh-CN",
      ),
    );
}

export async function previewDiaryFiles(
  files: File[],
  entries: ExistingEntryLike[],
): Promise<{ previews: ImportPreview[]; failures: ImportFailure[] }> {
  const candidates = selectDiaryTextFiles(files);
  const previews: ImportPreview[] = [];
  const failures: ImportFailure[] = [];
  const knownFingerprints = new Set(
    entries
      .map((entry) => entry.importFingerprint)
      .filter((fingerprint): fingerprint is string => Boolean(fingerprint)),
  );
  const knownEntryDates = new Map(
    entries
      .filter((entry) => !entry.deletedAt)
      .map((entry) => [entry.entryDate, entry.id]),
  );
  const batchEntryDates = new Set<string>();

  for (const file of candidates) {
    const relativePath = file.webkitRelativePath || file.name;
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      failures.push({
        fileName: relativePath,
        message: "文件超过 10 MB，已跳过。",
      });
      continue;
    }

    try {
      const preview = await previewDiaryFile(file, entries);
      if (
        !preview.duplicateEntryId &&
        knownFingerprints.has(preview.fingerprint)
      ) {
        preview.duplicateEntryId = "same-import-batch";
      }
      if (
        !preview.duplicateEntryId &&
        knownEntryDates.has(preview.entryDate)
      ) {
        preview.duplicateEntryId =
          knownEntryDates.get(preview.entryDate) ?? null;
      }
      if (
        !preview.duplicateEntryId &&
        batchEntryDates.has(preview.entryDate)
      ) {
        preview.duplicateEntryId = "same-date-batch";
      }
      knownFingerprints.add(preview.fingerprint);
      if (!preview.duplicateEntryId) {
        batchEntryDates.add(preview.entryDate);
      }
      previews.push(preview);
    } catch {
      failures.push({
        fileName: relativePath,
        message: "无法按 UTF-8 或 GB18030 解码。",
      });
    }
  }

  return { previews, failures };
}
