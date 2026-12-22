import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useResource } from "./use-resource";

describe("useResource", () => {
  it("moves from loading to error and recovers on retry", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(["ok"]);
    const { result } = renderHook(() => useResource(load));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    act(() => result.current.retry());
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(["ok"]));
    expect(result.current.error).toBeUndefined();
  });

  it("skips when the loader is null", () => {
    const { result } = renderHook(() => useResource(null));
    expect(result.current.loading).toBe(false);
  });
});
