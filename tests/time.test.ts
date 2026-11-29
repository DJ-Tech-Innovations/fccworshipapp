import { describe, expect, it } from "vitest";
import { allSundaysOfYear, formatHeaderDate, monthBannerLabel, nowManilaIso, sundayOrdinal, todayManila } from "@/lib/time";

describe("time (Asia/Manila)", () => {
  it("uses Manila's date, not UTC", () => {
    // 2026-11-28 17:30 UTC is 2026-11-29 01:30 in Manila
    expect(todayManila(new Date("2026-11-28T17:30:00Z"))).toBe("2026-11-29");
    expect(nowManilaIso(new Date("2026-11-28T17:30:05Z"))).toBe("2026-11-29T01:30:05+08:00");
  });

  it("formats header dates and banners", () => {
    expect(formatHeaderDate("2026-12-16")).toBe("Wed, December 16, 2026");
    expect(monthBannerLabel("2027-01-03")).toBe("JANUARY 2027");
  });

  it("counts Sundays", () => {
    expect(allSundaysOfYear(2027)).toHaveLength(52);
    expect(allSundaysOfYear(2027)[0]).toBe("2027-01-03");
    expect(sundayOrdinal("2027-03-21")).toBe(12);
  });
});
