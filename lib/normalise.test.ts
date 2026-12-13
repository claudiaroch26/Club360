import { describe, it, expect } from "vitest";
import { normaliseEmail, normalisePhone, normaliseText, nameKey, parseDate, tidyName } from "./normalise";

describe("normaliseEmail", () => {
  it("trims spaces and lowercases", () => {
    expect(normaliseEmail("  Ana.Garcia@Gmail.COM ")).toBe("ana.garcia@gmail.com");
  });
  it("does not strip gmail dots or +tags (that would be a guess)", () => {
    expect(normaliseEmail("ana.g+club@gmail.com")).toBe("ana.g+club@gmail.com");
  });
  it("returns null for empty, missing or broken emails", () => {
    expect(normaliseEmail("")).toBeNull();
    expect(normaliseEmail("   ")).toBeNull();
    expect(normaliseEmail(null)).toBeNull();
    expect(normaliseEmail(undefined)).toBeNull();
    expect(normaliseEmail("ana@@gmail.com")).toBeNull();
    expect(normaliseEmail("ana gmail.com")).toBeNull();
    expect(normaliseEmail("ana@gmail")).toBeNull();
  });
});

describe("normalisePhone", () => {
  it("converts every Spanish format to the same value", () => {
    const expected = "+34612345678";
    expect(normalisePhone("612345678")).toBe(expected);
    expect(normalisePhone("612 34 56 78")).toBe(expected);
    expect(normalisePhone("612-345-678")).toBe(expected);
    expect(normalisePhone("+34 612 345 678")).toBe(expected);
    expect(normalisePhone("0034 612345678")).toBe(expected);
    expect(normalisePhone("34612345678")).toBe(expected);
    expect(normalisePhone("+34 (612) 345-678")).toBe(expected);
  });
  it("accepts other countries only when the prefix is explicit", () => {
    expect(normalisePhone("+44 7700 900123")).toBe("+447700900123");
    expect(normalisePhone("0044 7700 900123")).toBe("+447700900123");
  });
  it("returns null instead of guessing", () => {
    expect(normalisePhone("")).toBeNull();
    expect(normalisePhone(null)).toBeNull();
    expect(normalisePhone("call me")).toBeNull();
    expect(normalisePhone("12345")).toBeNull(); // too short
    expect(normalisePhone("5551234567")).toBeNull(); // 10 digits, no prefix: unknown country
    expect(normalisePhone("+34 512345678")).toBeNull(); // Spanish numbers start 6-9
    expect(normalisePhone("+34 6123456789")).toBeNull(); // too long for Spain
  });
});

describe("normaliseText and nameKey", () => {
  it("removes accents, extra spaces and case", () => {
    expect(normaliseText("  MARÍA   López ")).toBe("maria lopez");
    expect(normaliseText("Muñoz")).toBe("munoz");
  });
  it("returns null for empty values", () => {
    expect(normaliseText("   ")).toBeNull();
    expect(normaliseText(null)).toBeNull();
  });
  it("builds the same name key for differently written names", () => {
    expect(nameKey("María", "LÓPEZ")).toBe(nameKey("maria ", " lopez"));
  });
  it("returns null if first or last name is missing", () => {
    expect(nameKey("Maria", null)).toBeNull();
    expect(nameKey("", "Lopez")).toBeNull();
  });
});

describe("parseDate", () => {
  it("reads both supported formats into yyyy-mm-dd", () => {
    expect(parseDate("2025-03-09")).toBe("2025-03-09");
    expect(parseDate("09/03/2025")).toBe("2025-03-09");
    expect(parseDate("  31/12/2024 ")).toBe("2024-12-31");
  });
  it("is day-first for dd/mm/yyyy (Spanish convention)", () => {
    expect(parseDate("03/09/2025")).toBe("2025-09-03");
  });
  it("returns null for impossible or unknown formats", () => {
    expect(parseDate("31/02/2025")).toBeNull();
    expect(parseDate("2025-13-01")).toBeNull();
    expect(parseDate("9 March 2025")).toBeNull();
    expect(parseDate("2025/03/09")).toBeNull();
    expect(parseDate("")).toBeNull();
    expect(parseDate(null)).toBeNull();
  });
});

describe("tidyName", () => {
  it("fixes ALL CAPS, lowercase and padding but keeps accents", () => {
    expect(tidyName("  MARÍA   LÓPEZ ")).toBe("María López");
    expect(tidyName("ana de la cruz")).toBe("Ana De La Cruz");
  });
  it("leaves normally written names alone", () => {
    expect(tidyName("María López")).toBe("María López");
    expect(tidyName("Íñigo McBride")).toBe("Íñigo McBride");
  });
  it("returns null for empty values", () => {
    expect(tidyName("  ")).toBeNull();
    expect(tidyName(null)).toBeNull();
  });
});
