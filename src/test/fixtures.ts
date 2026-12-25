import type { DiaryEntry } from "../domain/diary";
import { todayKey } from "../lib/dates";
import { createId } from "../lib/ids";

export function buildSampleEntries(): DiaryEntry[] {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = [
    yesterday.getFullYear(),
    String(yesterday.getMonth() + 1).padStart(2, "0"),
    String(yesterday.getDate()).padStart(2, "0"),
  ].join("-");
  const timestamp = now.toISOString();

  return [
    {
      id: createId(),
      entryDate: todayKey(),
      writtenAt: null,
      title: "给今天留一点空白",
      bodyMd:
        "这是一个本地测试条目。\n\n你可以直接修改这段文字，停笔片刻后它会自动保存。",
      isFavorite: true,
      tags: ["日常", "测试"],
      createdAt: timestamp,
      updatedAt: timestamp,
      deletedAt: null,
      importFingerprint: null,
    },
    {
      id: createId(),
      entryDate: yesterdayKey,
      writtenAt: null,
      title: "傍晚散步",
      bodyMd:
        "风比白天凉了一点。路边的灯刚亮，城市忽然安静下来。\n\n有些念头不必马上得到答案。",
      isFavorite: false,
      tags: ["散步"],
      createdAt: timestamp,
      updatedAt: timestamp,
      deletedAt: null,
      importFingerprint: null,
    },
  ];
}
