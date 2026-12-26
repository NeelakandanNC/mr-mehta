import { describe, expect, it } from "vitest";
import { addDays, friendlyDate, isRealDate, periodRange, todayIST, printedDate } from "@/lib/date";

it("uses the Indian day, not the UTC day", () => {
  expect(todayIST(new Date("2026-12-24T18:29:00Z"))).toBe("2026-12-24");
  expect(todayIST(new Date("2026-12-24T18:30:00Z"))).toBe("2026-12-25");
});

it("works out periods", () => {
  expect(periodRange("last_month", "2027-01-15")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  expect(periodRange("last_7_days", "2026-12-25")).toEqual({ from: "2026-12-19", to: "2026-12-25" });
  expect(periodRange("this_tax_year", "2027-03-31").from).toBe("2026-04-01");
  expect(periodRange("this_tax_year", "2027-04-01").from).toBe("2027-04-01");
});

it("checks and labels dates", () => {
  expect(isRealDate("2026-02-29")).toBe(false);
  expect(isRealDate("2028-02-29")).toBe(true);
  expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  expect(friendlyDate("2026-12-24", "2026-12-25")).toBe("Yesterday");
});

describe("dates as documents print them", () => {
  it.each([
    ["2026-12-05", "2026-12-05"],
    ["05/12/2026", "2026-12-05"],
    ["5-12-26", "2026-12-05"],
    ["20 Dec 2026, 7:42 pm", "2026-12-20"],
    ["01-Jan-2027", "2027-01-01"],
    ["3rd September 2026", "2026-09-03"],
    ["Dec 20, 2026", "2026-12-20"],
  ])("reads %s", (text, date) => expect(printedDate(text)).toBe(date));
  it.each(["31/02/2026", "13/13/2026", "yesterday", ""])("refuses %j", (text) => expect(printedDate(text)).toBeNull());
});
