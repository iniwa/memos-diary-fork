import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Mock the hook's context dependencies BEFORE importing it.
const mockFilters = vi.fn();
const mockIncludeComments = vi.fn(() => false);
vi.mock("@/hooks/useDevicePreferences", () => ({ useDevicePreferences: () => ({ includeComments: mockIncludeComments() }) }));
vi.mock("@/hooks/useCurrentUser", () => ({ default: () => ({ name: "users/test" }) }));
vi.mock("@/hooks/useUserQueries", () => ({ useMemoViews: () => ({ data: [] }) }));
vi.mock("@/contexts/ViewContext", () => ({ useView: () => ({ timeBasis: "create_time" }) }));
vi.mock("@/contexts/MemoFilterContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/MemoFilterContext")>("@/contexts/MemoFilterContext");
  return {
    ...actual,
    useMemoFilterContext: () => ({ filters: mockFilters(), memoView: undefined }),
  };
});

import { buildMemoFilter, useMemoFilters } from "@/hooks/useMemoFilters";
import { getLocalMonthTimestampRange } from "@/lib/calendar-utils";

describe("getLocalMonthTimestampRange", () => {
  it("returns correct local-time second boundaries for 2026-05", () => {
    const range = getLocalMonthTimestampRange("2026-05");
    expect(range).toBeDefined();
    const start = new Date(range!.startTimestamp * 1000);
    const end = new Date(range!.endTimestamp * 1000);
    // start must be local 2026-05-01 00:00:00
    expect(start.getFullYear()).toBe(2026);
    expect(start.getMonth()).toBe(4); // May (0-indexed)
    expect(start.getDate()).toBe(1);
    expect(start.getHours()).toBe(0);
    expect(start.getMinutes()).toBe(0);
    expect(start.getSeconds()).toBe(0);
    // end must be local 2026-06-01 00:00:00
    expect(end.getFullYear()).toBe(2026);
    expect(end.getMonth()).toBe(5); // June
    expect(end.getDate()).toBe(1);
    expect(end.getHours()).toBe(0);
    expect(end.getMinutes()).toBe(0);
    expect(end.getSeconds()).toBe(0);
  });

  it("handles December correctly (rolls into next year)", () => {
    const range = getLocalMonthTimestampRange("2025-12");
    expect(range).toBeDefined();
    const end = new Date(range!.endTimestamp * 1000);
    expect(end.getFullYear()).toBe(2026);
    expect(end.getMonth()).toBe(0); // January
    expect(end.getDate()).toBe(1);
  });

  it("returns whole seconds", () => {
    const range = getLocalMonthTimestampRange("2026-05")!;
    expect(Number.isInteger(range.startTimestamp)).toBe(true);
    expect(Number.isInteger(range.endTimestamp)).toBe(true);
  });

  it("returns undefined for empty string", () => {
    expect(getLocalMonthTimestampRange("")).toBeUndefined();
  });

  it("returns undefined for single-digit month (2026-5)", () => {
    expect(getLocalMonthTimestampRange("2026-5")).toBeUndefined();
  });

  it("returns undefined for month 00", () => {
    expect(getLocalMonthTimestampRange("2026-00")).toBeUndefined();
  });

  it("returns undefined for month 13", () => {
    expect(getLocalMonthTimestampRange("2026-13")).toBeUndefined();
  });

  it("returns undefined for non-month strings", () => {
    expect(getLocalMonthTimestampRange("not-a-month")).toBeUndefined();
    expect(getLocalMonthTimestampRange("2026-05-12")).toBeUndefined();
    expect(getLocalMonthTimestampRange("2026")).toBeUndefined();
  });
});

describe("useMemoFilters with a displayMonth filter", () => {
  it("emits a timestamp() range covering the local month", () => {
    mockFilters.mockReturnValue([{ factor: "displayMonth", value: "2026-05" }]);
    const { result } = renderHook(() => useMemoFilters());

    const range = getLocalMonthTimestampRange("2026-05")!;
    expect(result.current).toBe(
      `(parent == null) && (created_ts >= timestamp(${range.startTimestamp}) && created_ts < timestamp(${range.endTimestamp}))`,
    );
  });

  it("uses the calendar's last-updated basis and keeps the photo filter across a year boundary", () => {
    const start = new Date(2025, 11, 1).getTime() / 1000;
    const end = new Date(2026, 0, 1).getTime() / 1000;
    const filter = buildMemoFilter({
      filters: [
        { factor: "displayMonth", value: "2025-12" },
        { factor: "attachment.hasImage", value: "true" },
      ],
      includePinned: false,
      timeBasis: "update_time",
    });

    expect(filter).toBe(`(updated_ts >= timestamp(${start}) && updated_ts < timestamp(${end})) && (has_image_attachment)`);
  });

  it("wraps the epoch seconds in timestamp() — bare integers no longer type-check under CEL", () => {
    mockFilters.mockReturnValue([{ factor: "displayMonth", value: "2026-05" }]);
    const { result } = renderHook(() => useMemoFilters());

    expect(result.current).not.toMatch(/created_ts\s*[<>=]+\s*\d/);
  });

  it("emits no condition for a malformed month value", () => {
    mockFilters.mockReturnValue([{ factor: "displayMonth", value: "2026-13" }]);
    const { result } = renderHook(() => useMemoFilters());

    expect(result.current).toBe("(parent == null)");
  });

  it("retains image attachment filtering", () => {
    mockFilters.mockReturnValue([{ factor: "attachment.hasImage", value: "true" }]);
    const { result } = renderHook(() => useMemoFilters());
    expect(result.current).toBe("(parent == null) && (has_image_attachment)");
  });

  it("retains the photo filter when the viewer includes comments", () => {
    mockIncludeComments.mockReturnValueOnce(true);
    mockFilters.mockReturnValue([{ factor: "attachment.hasImage", value: "true" }]);
    const { result } = renderHook(() => useMemoFilters());
    expect(result.current).toBe("(has_image_attachment)");
  });

  it("combines with other filters", () => {
    mockFilters.mockReturnValue([
      { factor: "tagSearch", value: "diary" },
      { factor: "displayMonth", value: "2026-05" },
    ]);
    const { result } = renderHook(() => useMemoFilters());

    const range = getLocalMonthTimestampRange("2026-05")!;
    expect(result.current).toBe(
      `(parent == null) && (tag in ["diary"]) && (created_ts >= timestamp(${range.startTimestamp}) && created_ts < timestamp(${range.endTimestamp}))`,
    );
  });
});
