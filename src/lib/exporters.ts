import * as XLSX from "xlsx";
import jsPDF from "jspdf";

/** Download one or more sheets as a single .xlsx workbook. */
export function downloadXlsx(filename: string, sheets: { name: string; rows: (string | number)[][] }[]) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

interface PdfTableOptions {
  title: string;
  subtitle?: string;
  columns: string[];
  rows: (string | number)[][];
  /** 0-based column indexes to right-align (numbers/currency). */
  rightAlign?: number[];
}

/** Generate a simple branded PDF table and trigger download. */
export function downloadTablePdf(filename: string, opts: PdfTableOptions) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  let y = 18;

  // Header band
  doc.setFillColor(31, 77, 58);
  doc.rect(0, 0, pageW, 26, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("Espaço Lamoniê", margin, 12);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(opts.title, margin, 20);
  if (opts.subtitle) {
    doc.setFontSize(8);
    doc.text(opts.subtitle, pageW - margin, 20, { align: "right" });
  }

  y = 36;
  const cols = opts.columns;
  const usableW = pageW - margin * 2;
  const colW = usableW / cols.length;
  const right = new Set(opts.rightAlign || []);

  // Column headers
  doc.setTextColor(80, 80, 80);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  cols.forEach((c, i) => {
    const x = right.has(i) ? margin + colW * (i + 1) - 2 : margin + colW * i + 1;
    doc.text(c, x, y, { align: right.has(i) ? "right" : "left" });
  });
  y += 2;
  doc.setDrawColor(220, 220, 220);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // Rows
  doc.setFont("helvetica", "normal");
  doc.setTextColor(40, 40, 40);
  doc.setFontSize(8.5);
  for (const row of opts.rows) {
    if (y > doc.internal.pageSize.getHeight() - 16) {
      doc.addPage();
      y = 20;
    }
    row.forEach((cell, i) => {
      const x = right.has(i) ? margin + colW * (i + 1) - 2 : margin + colW * i + 1;
      const text = String(cell);
      doc.text(text.length > 38 && !right.has(i) ? text.slice(0, 37) + "…" : text, x, y, { align: right.has(i) ? "right" : "left" });
    });
    y += 6;
  }

  // Footer
  doc.setFontSize(7);
  doc.setTextColor(150, 150, 150);
  doc.text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, margin, doc.internal.pageSize.getHeight() - 8);

  doc.save(filename);
}

export const brlNum = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
