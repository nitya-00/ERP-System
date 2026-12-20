/**
 * Report shaping and CSV writing kept pure so export rules can be tested
 * without a database. Every report builds rows first, then serializes them —
 * the same path a test exercises.
 */
export type ReportRow = Record<string, unknown>;

export type ReportColumn = {
  /** Header text shown in the file. */
  header: string;
  /** Key to read from each row. */
  key: string;
};

/**
 * RFC 4180 escaping: quotes, commas, newlines, and leading =/+/-/@ (which
 * spreadsheet apps would otherwise treat as a formula) are all neutralized.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = value instanceof Date ? value.toISOString().slice(0, 10) : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(columns: ReportColumn[], rows: ReportRow[]): string {
  const header = columns.map(({ header }) => csvCell(header)).join(",");
  const body = rows.map((row) => columns.map(({ key }) => csvCell(row[key])).join(","));
  return [header, ...body].join("\r\n");
}

/** A safe download filename: report name plus the date it was run. */
export function reportFilename(name: string, now: Date = new Date()): string {
  const date = now.toISOString().slice(0, 10);
  return `${name}-${date}.csv`;
}

/* ------------------------------ report maths ------------------------------ */

export type DefaulterRow = {
  invoiceNumber: string;
  studentName: string;
  admissionNumber: string;
  dueDate: Date;
  total: number;
  paid: number;
  balance: number;
  daysOverdue: number;
};

/**
 * Defaulters are invoices past their due date with a balance — derived, never
 * stored, and sorted worst-first so the follow-up list starts where it should.
 */
export function defaulters(
  invoices: Array<{
    invoiceNumber: string;
    studentName: string;
    admissionNumber: string;
    dueDate: Date;
    total: number;
    paid: number;
  }>,
  now: Date = new Date(),
): DefaulterRow[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return invoices
    .map((invoice) => {
      const balance = Math.max(0, Math.round((invoice.total - invoice.paid) * 100) / 100);
      const due = Date.UTC(
        invoice.dueDate.getUTCFullYear(),
        invoice.dueDate.getUTCMonth(),
        invoice.dueDate.getUTCDate(),
      );
      return {
        ...invoice,
        balance,
        daysOverdue: balance > 0 && today > due ? Math.round((today - due) / 86_400_000) : 0,
      };
    })
    .filter(({ daysOverdue }) => daysOverdue > 0)
    .sort((a, b) => b.daysOverdue - a.daysOverdue || b.balance - a.balance);
}
