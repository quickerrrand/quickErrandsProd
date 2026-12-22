import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWakeLock } from "./use-wake-lock";

function mockWakeLock() {
  const sentinels: Array<{ released: boolean; release: ReturnType<typeof vi.fn>; fire: () => void }> = [];
  const request = vi.fn(async () => {
    let onRelease = () => undefined as void;
    const sentinel = {
      released: false,
      release: vi.fn(async () => {
        sentinel.released = true;
        onRelease();
      }),
      addEventListener: (_: string, listener: () => void) => {
        onRelease = listener;
      },
      fire: () => {
        sentinel.released = true;
        onRelease();
      },
    };
    sentinels.push(sentinel);
    return sentinel;
  });
  Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
  return { request, sentinels };
}

let visibility: DocumentVisibilityState = "visible";

describe("useWakeLock", () => {
  beforeEach(() => {
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete (navigator as unknown as { wakeLock?: unknown }).wakeLock;
  });

  it("acquires while enabled, re-acquires after the tab becomes visible again, and releases when disabled", async () => {
    const { request, sentinels } = mockWakeLock();
    const { result, rerender } = renderHook(({ on }) => useWakeLock(on), { initialProps: { on: true } });
    await waitFor(() => expect(result.current.active).toBe(true));
    expect(request).toHaveBeenCalledWith("screen");

    // The browser drops the lock when the screen locks or the tab is hidden.
    act(() => sentinels[0].fire());
    expect(result.current.active).toBe(false);
    visibility = "visible";
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(result.current.active).toBe(true));
    expect(request).toHaveBeenCalledTimes(2);

    rerender({ on: false });
    expect(sentinels[1].release).toHaveBeenCalled();
    expect(result.current.active).toBe(false);
  });

  it("does not request while hidden or disabled, and reports unsupported browsers", async () => {
    const { request } = mockWakeLock();
    visibility = "hidden";
    renderHook(() => useWakeLock(true));
    renderHook(() => useWakeLock(false));
    await Promise.resolve();
    expect(request).not.toHaveBeenCalled();

    delete (navigator as unknown as { wakeLock?: unknown }).wakeLock;
    const { result } = renderHook(() => useWakeLock(true));
    expect(result.current).toEqual({ supported: false, active: false });
  });

  it("stays inactive when the request is denied", async () => {
    const request = vi.fn().mockRejectedValue(new Error("NotAllowedError"));
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
    const { result } = renderHook(() => useWakeLock(true));
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(result.current).toEqual({ supported: true, active: false });
  });
});
