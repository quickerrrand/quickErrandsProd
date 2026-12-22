import { describe, expect, it, vi, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { nextPollDelay, usePolling } from "./use-polling";

afterEach(() => vi.useRealTimers());

describe("usePolling", () => {
  it("backs off on failure and resets on success", () => {
    expect(nextPollDelay(5000, false, 5000, 60000)).toBe(10000);
    expect(nextPollDelay(40000, false, 5000, 60000)).toBe(60000);
    expect(nextPollDelay(60000, true, 5000, 60000)).toBe(5000);
  });

  it("does not poll while the document is hidden", async () => {
    vi.useFakeTimers();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const task = vi.fn().mockResolvedValue(undefined);
    renderHook(() => usePolling(task, { baseMs: 1000 }));
    await vi.advanceTimersByTimeAsync(5000);
    expect(task).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("does nothing when disabled", async () => {
    vi.useFakeTimers();
    const task = vi.fn().mockResolvedValue(undefined);
    renderHook(() => usePolling(task, { enabled: false }));
    await vi.advanceTimersByTimeAsync(10000);
    expect(task).not.toHaveBeenCalled();
  });
});
