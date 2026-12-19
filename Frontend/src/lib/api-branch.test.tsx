import { afterEach, expect, test, vi } from "vitest";
import { apiFetch, setActiveBranchId } from "./api";

afterEach(() => {
  setActiveBranchId("");
  localStorage.clear();
  vi.unstubAllGlobals();
});

test("a branch switch does not reuse an in-flight finance response for the previous branch", async () => {
  let releaseNorth!: () => void;
  const northReady = new Promise<void>((resolve) => {
    releaseNorth = resolve;
  });
  const fetcher = vi.fn(async (_url: string, options: RequestInit) => {
    const branch = new Headers(options.headers).get("X-Branch");
    if (branch === "north") await northReady;
    return Response.json({ branch });
  });
  vi.stubGlobal("fetch", fetcher);

  setActiveBranchId("north");
  const north = apiFetch("/payments?paginated=1");
  setActiveBranchId("south");
  const south = apiFetch("/payments?paginated=1");
  releaseNorth();

  expect(await (await south).json()).toEqual({ branch: "south" });
  expect(await (await north).json()).toEqual({ branch: "north" });
  expect(fetcher).toHaveBeenCalledTimes(2);
});
