import "../test/setup";
import { describe, expect, it } from "vitest";
import {
  parseDiaryText,
  previewDiaryFiles,
  selectDiaryTextFiles,
} from "./txtImporter";

describe("parseDiaryText", () => {
  it("extracts matching header date and trailing time", () => {
    const result = parseDiaryText(
      "2026-06-01.txt",
      "2026-06-01 星期一\r\n\r\n今天写了一段测试日记。\r\n[03:43:06]\r\n",
    );

    expect(result.entryDate).toBe("2026-06-01");
    expect(result.writtenAt).toMatch(/^2026-06-01T03:43:06[+-]\d{2}:\d{2}$/);
    expect(result.bodyMd).toBe("今天写了一段测试日记。\n[03:43:06]");
    expect(result.suggestedTitle).toBe("今天写了一段测试日记。");
    expect(result.warnings).toEqual([]);
  });

  it("warns when file and header dates conflict", () => {
    const result = parseDiaryText(
      "2026-06-02.txt",
      "2026-06-01 星期一\n\n虚构测试内容",
    );

    expect(result.entryDate).toBe("2026-06-02");
    expect(result.warnings[0]).toContain("不一致");
  });

  it("keeps a long body while shortening the suggested title", () => {
    const content = "这是一段专门用于测试标题截断逻辑的虚构文字，它应该足够长但不会泄露任何真实日记内容。";
    const result = parseDiaryText("2026-06-03.txt", content);

    expect(result.bodyMd).toBe(content);
    expect(result.suggestedTitle.endsWith("…")).toBe(true);
  });

  it("keeps txt diaries while ignoring project and hidden directories", () => {
    function fileAt(path: string) {
      const file = new File(["虚构内容"], path.split("/").at(-1) ?? path, {
        type: "text/plain",
      });
      Object.defineProperty(file, "webkitRelativePath", { value: path });
      return file;
    }

    const selected = selectDiaryTextFiles([
      fileAt("日记/2026-6/2026-06-01.txt"),
      fileAt("日记/node_modules/package/LICENSE.txt"),
      fileAt("日记/.private/secret.txt"),
      fileAt("日记/2026-6/image.png"),
    ]);

    expect(selected.map((file) => file.webkitRelativePath)).toEqual([
      "日记/2026-6/2026-06-01.txt",
    ]);
  });

  it("marks matching files in one import batch as duplicates", async () => {
    const content = "2026-06-01 星期一\n\n虚构批量导入内容\n[08:30:00]";
    function readableFile(name: string): File {
      const bytes = new TextEncoder().encode(content);
      return {
        name,
        size: bytes.byteLength,
        webkitRelativePath: "",
        arrayBuffer: async () => bytes.buffer,
      } as File;
    }

    const result = await previewDiaryFiles(
      [readableFile("2026-06-01.txt"), readableFile("copy-2026-06-01.txt")],
      [],
    );

    expect(result.failures).toEqual([]);
    expect(result.previews).toHaveLength(2);
    expect(result.previews[0].duplicateEntryId).toBeNull();
    expect(result.previews[1].duplicateEntryId).toBe("same-import-batch");
  });

  it("marks duplicate entry dates in one import batch as duplicates", async () => {
    function readableFile(name: string, content: string): File {
      const bytes = new TextEncoder().encode(content);
      return {
        name,
        size: bytes.byteLength,
        webkitRelativePath: "",
        arrayBuffer: async () => bytes.buffer,
      } as File;
    }

    const result = await previewDiaryFiles(
      [
        readableFile("2026-06-01.txt", "第一篇虚构内容\n[08:30:00]"),
        readableFile("copy-2026-06-01.txt", "第二篇虚构内容\n[09:30:00]"),
      ],
      [],
    );

    expect(result.failures).toEqual([]);
    expect(result.previews).toHaveLength(2);
    expect(result.previews[0].duplicateEntryId).toBeNull();
    expect(result.previews[1].duplicateEntryId).toBe("same-date-batch");
  });
});
