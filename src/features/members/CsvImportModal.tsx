import { useState, type ChangeEvent } from "react";
import { AlertTriangle, CheckCircle2, Download, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  downloadMemberCsvTemplate,
  parseAndValidateMemberCsv,
  type ParsedCsvMemberRow,
} from "@/lib/csv";
import { formatInrFromPaise } from "@/lib/currency";
import {
  importMembersCsvBatch,
  type MembersRepositoryContext,
} from "./membersRepository";

interface CsvImportModalProps {
  repoCtx: MembersRepositoryContext;
  existingPhones: Set<string>;
  onClose: () => void;
  onImported: () => void;
}

export function CsvImportModal({
  repoCtx,
  existingPhones,
  onClose,
  onImported,
}: CsvImportModalProps) {
  const [rows, setRows] = useState<ParsedCsvMemberRow[]>([]);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setFatalError(null);
    setImportResult(null);
    if (!file) return;

    const res = await parseAndValidateMemberCsv(file, existingPhones);
    if (res.fatalError) {
      setFatalError(res.fatalError);
      setRows([]);
      return;
    }
    setRows(res.rows);
  };

  const validRows = rows.filter((r) => r.errors.length === 0);
  const errorRowCount = rows.length - validRows.length;
  const duplicateCount = rows.filter((r) => r.duplicateWarning !== null).length;

  const handleConfirmImport = async () => {
    if (validRows.length === 0) return;
    setImporting(true);
    setFatalError(null);

    const payload = validRows.map((r) => ({
      full_name: r.full_name,
      phone_e164: r.phone_e164,
      email: r.email,
      plan_name: r.plan_name,
      agreed_price_paise: r.agreed_price_paise,
      start_date: r.start_date,
      end_date: r.end_date,
      notes: r.notes,
      verification_status: r.verification_status,
    }));

    const { insertedCount, error } = await importMembersCsvBatch(
      repoCtx,
      payload
    );

    setImporting(false);
    if (error) {
      setFatalError(error);
      return;
    }

    setImportResult(`Imported ${insertedCount} member(s) successfully.`);
    onImported();
    window.setTimeout(() => {
      onClose();
    }, 900);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import members from CSV"
    >
      <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-hairline bg-surface p-5 shadow-2xl sm:rounded-xl">
        <div className="flex items-start justify-between gap-3 border-b border-hairline pb-3">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              Import members from CSV
            </h2>
            <p className="text-xs text-ink-muted">
              Incomplete legacy rows are preserved with blank dates/fees and
              marked To verify.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-elevated text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={downloadMemberCsvTemplate}
            >
              <Download className="h-3.5 w-3.5" />
              Download CSV template
            </Button>

            <label className="inline-flex items-center gap-2 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-accent-ink cursor-pointer hover:brightness-95">
              <Upload className="h-3.5 w-3.5" />
              <span>Choose CSV file</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          {fatalError && (
            <div
              role="alert"
              className="rounded-lg bg-status-error/12 px-3.5 py-2.5 text-xs text-status-error"
            >
              {fatalError}
            </div>
          )}

          {importResult && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg bg-status-success/12 px-3.5 py-2.5 text-xs text-status-success"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{importResult}</span>
            </div>
          )}

          {rows.length > 0 && (
            <>
              <div className="flex flex-wrap gap-3 rounded-lg bg-surface-elevated p-3 text-xs">
                <span>
                  Total rows: <strong>{rows.length}</strong>
                </span>
                <span className="text-status-success">
                  Valid: <strong>{validRows.length}</strong>
                </span>
                {errorRowCount > 0 && (
                  <span className="text-status-error">
                    With errors (skipped): <strong>{errorRowCount}</strong>
                  </span>
                )}
                {duplicateCount > 0 && (
                  <span className="text-status-warning">
                    Duplicate phone warnings: <strong>{duplicateCount}</strong>
                  </span>
                )}
              </div>

              <div className="max-h-60 overflow-y-auto rounded-lg border border-hairline">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-elevated text-ink-muted">
                    <tr>
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Phone</th>
                      <th className="px-3 py-2">Plan / Fee</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {rows.slice(0, 50).map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="px-3 py-2 tabular-nums">{r.rowNumber}</td>
                        <td className="px-3 py-2 font-medium text-ink">
                          {r.full_name || "—"}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-ink-muted">
                          {r.phone_e164 ?? "—"}
                          {r.duplicateWarning && (
                            <span className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] text-status-warning">
                              <AlertTriangle className="h-3 w-3" />
                              {r.duplicateWarning}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-ink-muted">
                          {r.plan_name ?? "—"}{" "}
                          {r.agreed_price_paise !== null
                            ? `· ${formatInrFromPaise(r.agreed_price_paise)}`
                            : ""}
                        </td>
                        <td className="px-3 py-2">
                          {r.errors.length > 0 ? (
                            <span className="text-status-error">
                              {r.errors.join(", ")}
                            </span>
                          ) : (
                            <span className="text-ink-muted">
                              {r.verification_status}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>
                  Close
                </Button>
                <Button
                  type="button"
                  disabled={importing || validRows.length === 0}
                  onClick={handleConfirmImport}
                >
                  {importing
                    ? "Importing..."
                    : `Confirm import (${validRows.length} rows)`}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
