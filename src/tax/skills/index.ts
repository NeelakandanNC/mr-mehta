import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

/** The model always sees this index and loads the full text when it needs it. */
export const TAX_SKILLS = [
  { name: "regime-choice", about: "New or old regime, rebate, rates, marginal relief, how to switch" },
  { name: "salary-and-hra", about: "Salary, standard deduction, HRA, professional tax" },
  { name: "deductions-old-regime", about: "Section 123 (formerly 80C), NPS, health insurance and other deductions" },
  { name: "capital-gains-equity", about: "Tax on selling shares: short and long term, losses" },
  { name: "mutual-funds", about: "Tax on equity and debt mutual funds, SIP lots" },
  { name: "fd-and-interest", about: "Tax and TDS on FD and savings interest" },
  { name: "bonds", about: "Tax on bond interest and on selling bonds" },
  { name: "house-property", about: "Rent received and home loan interest" },
  { name: "tds-and-advance-tax", about: "TDS, advance tax dates, refunds" },
];

export async function loadTaxSkill(name: string): Promise<string> {
  if (!TAX_SKILLS.some((s) => s.name === name)) throw new Error("Unknown tax skill");
  return readFile(path.join(process.cwd(), "src/tax/skills", name, "SKILL.md"), "utf8");
}
