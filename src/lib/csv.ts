import Papa from "papaparse";
import { addCalendarDuration, type DurationUnit } from "./dates";
import { normalizeIndianPhone } from "./phone";

function inferDurationFromPlanName(planName: string | null): { value: number; unit: DurationUnit } | null {
  if (!planName) return null;
  const p = planName.toLowerCase();
  if (p.includes("annual") || p.includes("year")) return { value: 1, unit: "years" };
  if (p.includes("half") || p.includes("6 month")) return { value: 6, unit: "months" };
  if (p.includes("quarter") || p.includes("3 month")) return { value: 3, unit: "months" };
  if (p.includes("month")) return { value: 1, unit: "months" };
  return null;
}

export interface ParsedCsvMemberRow {
  rowNumber: number;
  full_name: string;
  phone_e164: string | null;
  email: string | null;
  plan_name: string | null;
  agreed_price_paise: number | null;
  start_date: string | null;
  end_date: string | null;
  notes: string | null;
  verification_status: "verified" | "unverified";
  errors: string[];
  duplicateWarning: string | null;
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DMY_DATE_RE = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/;

function normalizeCsvDate(raw: string): { iso: string | null; invalid: boolean } {
  const s = raw.trim();
  if (!s) return { iso: null, invalid: false };
  if (ISO_DATE_RE.test(s)) return { iso: s, invalid: false };
  const m = s.match(DMY_DATE_RE);
  if (m) {
    const day = m[1]!.padStart(2, "0");
    const month = m[2]!.padStart(2, "0");
    const year = m[3]!;
    return { iso: `${year}-${month}-${day}`, invalid: false };
  }
  return { iso: null, invalid: true };
}

/**
 * Prevents CSV formula injection when opening exported files in Excel/Sheets.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  const safe = FORMULA_PREFIX_RE.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function downloadCsvFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadMemberCsvTemplate(): void {
  const header =
    "full_name,phone,email,plan_name,agreed_price_inr,start_date,end_date,notes";
  const sample =
    "Aarav Nair,9876543210,aarav@example.com,Quarterly Strength,6500,2026-12-01,2027-03-01,Legacy register";
  downloadCsvFile("gym-os-members-template.csv", `${header}\n${sample}\n`);
}

export async function parseAndValidateMemberCsv(
  file: File,
  existingPhones: Set<string>
): Promise<{ rows: ParsedCsvMemberRow[]; fatalError: string | null }> {
  if (file.size > 2 * 1024 * 1024) {
    return { rows: [], fatalError: "CSV file must be 2 MB or smaller." };
  }

  return new Promise((resolve) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.replace(/^\uFEFF/, "").trim().toLowerCase(),
      complete: (result) => {
        const fields = result.meta.fields ?? [];
        if (!fields.includes("full_name")) {
          resolve({
            rows: [],
            fatalError: 'CSV must include a "full_name" column.',
          });
          return;
        }
        if (result.data.length > 1000) {
          resolve({
            rows: [],
            fatalError: "Maximum 1,000 rows per CSV import.",
          });
          return;
        }

        const seenInFile = new Set<string>();
        const parsed: ParsedCsvMemberRow[] = result.data.map((raw, idx) => {
          const errors: string[] = [];
          const fullName = (raw.full_name ?? "").trim();
          if (!fullName) {
            errors.push("Missing full_name");
          }

          const phoneRes = normalizeIndianPhone(raw.phone ?? raw.phone_e164 ?? "");
          if (phoneRes.error) {
            errors.push(phoneRes.error);
          }

          let duplicateWarning: string | null = null;
          if (phoneRes.e164) {
            if (existingPhones.has(phoneRes.e164)) {
              duplicateWarning = "Phone already exists in gym";
            } else if (seenInFile.has(phoneRes.e164)) {
              duplicateWarning = "Duplicate phone in CSV";
            }
            seenInFile.add(phoneRes.e164);
          }

          const rawPrice = (raw.agreed_price_inr ?? raw.price ?? "")
            .replace(/[₹,\s]/g, "")
            .trim();
          let agreedPricePaise: number | null = null;
          if (rawPrice) {
            const num = Number(rawPrice);
            if (!Number.isFinite(num) || num < 0) {
              errors.push("Invalid agreed_price_inr");
            } else {
              agreedPricePaise = Math.round(num * 100);
            }
          }

          const startRes = normalizeCsvDate(raw.start_date ?? "");
          const endRes = normalizeCsvDate(raw.end_date ?? "");
          if (startRes.invalid) {
            errors.push("Invalid start_date (use YYYY-MM-DD or DD/MM/YYYY)");
          }
          if (endRes.invalid) {
            errors.push("Invalid end_date (use YYYY-MM-DD or DD/MM/YYYY)");
          }
          const startDate = startRes.iso;
          let endDate = endRes.iso;
          const planName = (raw.plan_name ?? raw.plan ?? "").trim() || null;
          if (startDate && !endDate && planName) {
            const dur = inferDurationFromPlanName(planName);
            if (dur) {
              endDate = addCalendarDuration(startDate, dur.value, dur.unit);
            }
          }
          if (startDate && endDate && endDate < startDate) {
            errors.push("end_date cannot precede start_date");
          }

          const isIncomplete =
            agreedPricePaise === null || startDate === null || endDate === null;

          return {
            rowNumber: idx + 2,
            full_name: fullName,
            phone_e164: phoneRes.e164,
            email: (raw.email ?? "").trim() || null,
            plan_name: planName,
            agreed_price_paise: agreedPricePaise,
            start_date: startDate,
            end_date: endDate,
            notes: (raw.notes ?? "").trim() || null,
            verification_status: isIncomplete ? "unverified" : "verified",
            errors,
            duplicateWarning,
          };
        });

        resolve({ rows: parsed, fatalError: null });
      },
      error: (err) => {
        resolve({ rows: [], fatalError: err.message });
      },
    });
  });
}
