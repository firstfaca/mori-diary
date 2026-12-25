import "../test/setup";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiDiaryRepository } from "./apiRepository";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ApiDiaryRepository", () => {
  it("retries a temporary empty response while the service restarts", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response("", {
          status: 502,
          headers: { "Content-Type": "text/plain" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ entries: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const repository = new ApiDiaryRepository();

    await expect(repository.list()).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports an invalid non-JSON response without leaking JSON parser errors", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("<html>proxy error</html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      }),
    );

    const repository = new ApiDiaryRepository();

    await expect(repository.list()).rejects.toThrow(
      "本机存储服务正在启动或重启，请稍候",
    );
  });
});
