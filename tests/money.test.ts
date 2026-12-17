import { describe, expect, it } from "vitest";
import { formatINR, formatINRCompact, splitByPercent, toPaise } from "@/lib/money";
import { rupeesInWords } from "@/lib/words";
import { financialYear } from "@/data/common";
import { addDays } from "@/lib/format";

describe("money", () => {
  it("converts to paise without float drift", () => {
    expect(toPaise(0.1 + 0.2)).toBe(30);
    expect(toPaise("12,50,000")).toBe(125_000_000);
  });
  it("formats with Indian digit grouping", () => {
    expect(formatINR(125_000_000)).toBe("₹12,50,000");
    expect(formatINRCompact(1_250_000_000)).toBe("₹1.25 Cr");
    expect(formatINRCompact(125_000_000)).toBe("₹12.5 L");
  });
  it("splits by percent preserving every paisa", () => {
    const parts = splitByPercent(9_900_001, [30, 30, 40]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(9_900_001);
    expect(() => splitByPercent(100, [50, 40])).toThrow();
  });
});

describe("words & dates", () => {
  it("writes amounts in Indian words", () => {
    expect(rupeesInWords(125_000_000)).toBe("Twelve Lakh Fifty Thousand Rupees Only");
    expect(rupeesInWords(10_000_000_000)).toBe("Ten Crore Rupees Only");
    expect(rupeesInWords(10_050)).toBe("One Hundred Rupees and Fifty Paise Only");
  });
  it("derives the Indian financial year", () => {
    expect(financialYear(new Date("2026-03-31T10:00:00Z"))).toBe("2025-26");
    expect(financialYear(new Date("2026-04-01T10:00:00Z"))).toBe("2026-27");
  });
  it("adds days across month ends", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
  });
});
