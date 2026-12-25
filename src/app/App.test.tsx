import "../test/setup";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "./App";
import type { DiaryEntry } from "../domain/diary";
import { todayKey } from "../lib/dates";
import { buildSampleEntries } from "../test/fixtures";
import { InMemoryTestRepository } from "../test/inMemoryRepository";

function renderApp(
  entries = buildSampleEntries(),
  configure?: (repo: InMemoryTestRepository) => void,
) {
  const repository = new InMemoryTestRepository(entries);
  configure?.(repository);
  render(<App repository={repository} />);
  return repository;
}

describe("App core flows & data safety regressions", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders entries in safe Markdown browse mode, omits mood controls, and filters with search", async () => {
    renderApp();

    expect(
      await screen.findByRole("heading", { name: "给今天留一点空白" }),
    ).toBeVisible();
    expect(screen.queryByLabelText("日记标题")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("按心情筛选")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("搜索日记"), {
      target: { value: "傍晚散步" },
    });

    expect(await screen.findByText("傍晚散步")).toBeVisible();
    await waitFor(() => {
      expect(
        within(screen.getByTestId("entry-list")).queryByText(
          "给今天留一点空白",
        ),
      ).not.toBeInTheDocument();
    });
  });

  it("does NOT persist an empty ghost entry when clicking New without writing", async () => {
    const repository = renderApp([]);
    await screen.findByText("选择一篇日记");

    fireEvent.click(screen.getByTestId("new-entry"));
    expect(await screen.findByLabelText("日记正文")).toBeVisible();
    expect(screen.queryByLabelText("选择心情")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "浏览" }));
    await waitFor(async () => {
      expect(await repository.list()).toHaveLength(0);
    });
  });

  it("creates and auto-saves a new entry once content is entered", async () => {
    const repository = renderApp([]);
    await screen.findByText("选择一篇日记");

    fireEvent.click(screen.getByTestId("new-entry"));
    const title = await screen.findByLabelText("日记标题");
    fireEvent.change(title, { target: { value: "自动保存测试" } });
    fireEvent.change(screen.getByLabelText("日记正文"), {
      target: { value: "这是一段虚构的自动保存测试内容。" },
    });

    expect(screen.getByText("未保存")).toBeVisible();

    await waitFor(
      async () => {
        const entries = await repository.list();
        expect(
          entries.some(
            (entry) =>
              entry.title === "自动保存测试" &&
              entry.bodyMd === "这是一段虚构的自动保存测试内容。",
          ),
        ).toBe(true);
      },
      { timeout: 5000 },
    );

    expect(screen.getByText(/已保存/)).toBeVisible();
  });

  it("NEVER overwrites continued typing while an async save request is in flight", async () => {
    const entries = buildSampleEntries();
    const repository = renderApp(entries, (repo) => {
      repo.saveDelayMs = 150;
    });

    await screen.findByRole("heading", { name: "给今天留一点空白" });
    fireEvent.click(screen.getByRole("button", { name: "编辑" }));

    const textarea = await screen.findByLabelText("日记正文");
    fireEvent.change(textarea, { target: { value: "第一段文字" } });
    fireEvent.click(screen.getByRole("button", { name: "立即保存" }));

    await new Promise((r) => setTimeout(r, 30));
    fireEvent.change(textarea, {
      target: { value: "第一段文字，接着继续打字不丢字！" },
    });

    await waitFor(
      async () => {
        const stored = await repository.getById(entries[0].id);
        expect(stored.bodyMd).toBe("第一段文字，接着继续打字不丢字！");
      },
      { timeout: 4000 },
    );
    expect(textarea).toHaveValue("第一段文字，接着继续打字不丢字！");
  });

  it("flushes unsaved edits cleanly via window.__moriFlushBeforeClose", async () => {
    const entries = buildSampleEntries();
    const repository = renderApp(entries);

    await screen.findByRole("heading", { name: "给今天留一点空白" });
    fireEvent.click(screen.getByRole("button", { name: "编辑" }));

    const textarea = await screen.findByLabelText("日记正文");
    fireEvent.change(textarea, {
      target: { value: "关窗前最后 0.5 秒敲下的内容" },
    });

    await window.__moriFlushBeforeClose?.();

    const stored = await repository.getById(entries[0].id);
    expect(stored.bodyMd).toBe("关窗前最后 0.5 秒敲下的内容");
  });

  it("defers auto-save during IME composition until composition ends", async () => {
    const entries = buildSampleEntries();
    const repository = renderApp(entries);

    await screen.findByRole("heading", { name: "给今天留一点空白" });
    fireEvent.click(screen.getByRole("button", { name: "编辑" }));

    const textarea = await screen.findByLabelText("日记正文");
    fireEvent.compositionStart(textarea);
    fireEvent.change(textarea, { target: { value: "pinyin" } });
    fireEvent.compositionEnd(textarea);
    fireEvent.change(textarea, { target: { value: "中文组词完成" } });

    await window.__moriFlushBeforeClose?.();
    const stored = await repository.getById(entries[0].id);
    expect(stored.bodyMd).toBe("中文组词完成");
  });

  it("opens today's entry instead of creating a duplicate", async () => {
    const repository = renderApp();
    await screen.findByRole("heading", { name: "给今天留一点空白" });
    const initialCount = (await repository.list()).length;

    fireEvent.click(screen.getByTestId("new-entry"));

    expect(
      await screen.findByText("今天已经有一篇日记，已打开现有日记。"),
    ).toBeVisible();
    await waitFor(async () => {
      expect(await repository.list()).toHaveLength(initialCount);
    });
    expect(await screen.findByDisplayValue("给今天留一点空白")).toBeVisible();
  });

  it("rejects changing an entry date to a date that already has an entry", async () => {
    const entries = buildSampleEntries();
    renderApp(entries);
    await screen.findByRole("heading", { name: "给今天留一点空白" });

    fireEvent.click(screen.getByTestId(`entry-${entries[1].id}`));
    expect(
      await screen.findByRole("heading", { name: "傍晚散步" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "编辑" }));

    const dateInput = await screen.findByLabelText("日记日期");
    fireEvent.change(dateInput, { target: { value: entries[0].entryDate } });

    expect(
      await screen.findByText("这一天已经有一篇日记，不能重复选择。"),
    ).toBeVisible();
    expect(dateInput).toHaveValue(entries[1].entryDate);
  });

  it("supports double-click to edit, trash, restore, and custom confirm dialog delete", async () => {
    renderApp();
    const readingPane = await screen.findByLabelText("日记正文");

    fireEvent.doubleClick(readingPane);
    expect(await screen.findByLabelText("日记标题")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "移到回收站" }));
    expect(await screen.findByText("已移到回收站")).toBeVisible();

    const navigation = screen.getByRole("navigation", { name: "日记分类" });
    fireEvent.click(within(navigation).getByRole("button", { name: /回收站/ }));
    expect(
      await screen.findByRole("heading", { name: "给今天留一点空白" }),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "永久删除" }));
    expect(await screen.findByRole("alertdialog")).toBeVisible();
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "永久删除",
      }),
    );
    expect(await screen.findByText("日记已永久删除")).toBeVisible();
  });

  it("exports single entry PDF and book PDF without JSON backup clutter", async () => {
    const entries = buildSampleEntries();
    const repository = renderApp(entries);
    await screen.findByRole("heading", { name: "给今天留一点空白" });

    // Single entry PDF export via Editor menu
    fireEvent.click(screen.getByRole("button", { name: "导出当前日记" }));
    fireEvent.click(
      await screen.findByRole("menuitem", { name: /导出 PDF/ }),
    );
    await waitFor(() => {
      expect(repository.pdfRequests).toEqual([{ entryId: entries[0].id }]);
    });

    // Backup center shows PDF book export and NO JSON backup buttons
    fireEvent.click(screen.getByRole("button", { name: /备份与导出/ }));
    expect(await screen.findByText("导出 PDF 日记本（合订本）")).toBeVisible();
    expect(screen.queryByText(/JSON/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "导出 PDF" }));
    await waitFor(() => {
      expect(repository.pdfRequests).toHaveLength(2);
    });
  });

  it("displays On This Day memories from previous years", async () => {
    const today = todayKey();
    const lastYearDate = `${Number(today.slice(0, 4)) - 2}${today.slice(4)}`;
    const pastEntry: DiaryEntry = {
      ...buildSampleEntries()[0],
      id: "past-memory",
      entryDate: lastYearDate,
      title: "",
      bodyMd: "两年前的今天写下的一段回忆。",
    };
    renderApp([pastEntry]);
    await screen.findByLabelText("日记正文");

    const navigation = screen.getByRole("navigation", { name: "日记分类" });
    fireEvent.click(within(navigation).getByRole("button", { name: /那年今日/ }));

    expect(await screen.findByText("2 年前")).toBeVisible();
    expect(screen.getByText(/两年前的今天写下的一段回忆/)).toBeVisible();
  });

  it("imports TXT entries with an empty stored title", async () => {
    const repository = renderApp([]);
    const content =
      "2026-06-01 星期一\n\n正文开头作为列表摘要。\n[03:43:06]";
    const bytes = new TextEncoder().encode(content);
    const file = {
      name: "2026-06-01.txt",
      size: bytes.byteLength,
      lastModified: Date.now(),
      webkitRelativePath: "2026-6/2026-06-01.txt",
      arrayBuffer: async () => bytes.buffer,
    } as File;

    fireEvent.change(screen.getByLabelText("选择日记目录"), {
      target: { files: [file] },
    });

    expect(
      await screen.findByText("正文开头作为列表摘要。"),
    ).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "导入选中的 1 篇" }),
    );

    await waitFor(async () => {
      expect(await repository.list()).toEqual([
        expect.objectContaining({
          title: "",
          bodyMd: "正文开头作为列表摘要。\n[03:43:06]",
        }),
      ]);
    });
  });

  it("opens the revision history drawer and restores an earlier revision", async () => {
    const entries = buildSampleEntries();
    const repository = renderApp(entries);

    await screen.findByRole("heading", { name: "给今天留一点空白" });
    fireEvent.click(screen.getByRole("button", { name: "编辑" }));
    const textarea = await screen.findByLabelText("日记正文");
    fireEvent.change(textarea, { target: { value: "修改后的新内容版本" } });
    fireEvent.click(screen.getByRole("button", { name: "立即保存" }));

    await waitFor(async () => {
      expect((await repository.getById(entries[0].id)).bodyMd).toBe(
        "修改后的新内容版本",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "编辑历史" }));
    expect(await screen.findByText("编辑历史")).toBeVisible();

    fireEvent.click(await screen.findByRole("button", { name: "恢复此版本" }));
    expect(await screen.findByRole("alertdialog")).toBeVisible();
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "确认恢复",
      }),
    );

    await waitFor(async () => {
      expect((await repository.getById(entries[0].id)).bodyMd).toContain(
        "这是一个本地测试条目",
      );
    });
  });

  it("switches UI language live between Simplified Chinese and English and persists setting", async () => {
    const repository = new InMemoryTestRepository(buildSampleEntries());
    render(<App repository={repository} />);

    expect(await screen.findByText("写一篇日记")).toBeVisible();
    expect(document.documentElement.lang).toBe("zh-CN");

    fireEvent.click(screen.getByTestId("locale-toggle"));

    expect(await screen.findByText("New Entry")).toBeVisible();
    expect(screen.getByText("On This Day")).toBeVisible();
    expect(screen.getByText("Statistics")).toBeVisible();
    expect(document.documentElement.lang).toBe("en");
    expect(document.title).toBe("Mori Diary");
    expect((await repository.getSettings()).locale).toBe("en");

    // Switch back via SettingsDialog
    fireEvent.click(screen.getByText("Preferences & Storage"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "简体中文" }));

    expect(await screen.findByText("写一篇日记")).toBeVisible();
    expect(document.documentElement.lang).toBe("zh-CN");
    expect((await repository.getSettings()).locale).toBe("zh-CN");
  });
});
