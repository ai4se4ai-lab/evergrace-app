import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";

import { site } from "@/content/site";

/** Report files staff can download (ADM-1). */
export type Report = { title: string; note: string; headers: string[]; rows: string[][] };

/**
 * A cell starting with = + - or @ is run as a formula by spreadsheet programs,
 * and names and titles are typed by users, so those are prefixed with a quote.
 */
export function toCsv({ headers, rows }: Pick<Report, "headers" | "rows">): string {
  const cell = (value: string) => {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  // The byte-order mark makes Excel read accented names correctly.
  return `\uFEFF${[headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}

const PAGE = { width: 842, height: 595 }; // A4 landscape, in points
const MARGIN = 40;
const ROW = 20;
const SIZE = 9;

function fit(text: string, font: PDFFont, width: number): string {
  if (font.widthOfTextAtSize(text, SIZE) <= width) return text;
  let end = text.length;
  while (end > 0 && font.widthOfTextAtSize(`${text.slice(0, end)}…`, SIZE) > width) end -= 1;
  return `${text.slice(0, end)}…`;
}

const loadFont = (name: string) => readFile(path.join(process.cwd(), "assets/fonts", name));

export async function toPdf(report: Report, generated = new Date()): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`${site.name}: ${report.title}`);
  pdf.setCreationDate(generated);
  // The built-in PDF fonts cover Western European letters only; members' names
  // are not limited to those.
  const [regular, bold] = await Promise.all([
    pdf.embedFont(await loadFont("DejaVuSans.ttf"), { subset: true }),
    pdf.embedFont(await loadFont("DejaVuSans-Bold.ttf"), { subset: true }),
  ]);

  // Give each column a share of the page in proportion to its longest text.
  const natural = report.headers.map((header, column) =>
    Math.max(
      bold.widthOfTextAtSize(header, SIZE),
      ...report.rows.map((row) => Math.min(220, regular.widthOfTextAtSize(row[column], SIZE))),
    ) + 12,
  );
  const scale = (PAGE.width - MARGIN * 2) / natural.reduce((sum, width) => sum + width, 0);
  const widths = natural.map((width) => width * scale);

  const grey = rgb(0.35, 0.35, 0.35);
  const perPage = Math.floor((PAGE.height - MARGIN * 2 - 90) / ROW);
  const pages = Math.max(1, Math.ceil(report.rows.length / perPage));

  for (let index = 0; index < pages; index += 1) {
    const page = pdf.addPage([PAGE.width, PAGE.height]);
    let y = PAGE.height - MARGIN - 12;
    page.drawText(`${site.name} — ${report.title}`, { x: MARGIN, y, size: 16, font: bold });
    y -= 18;
    const stamp = generated.toLocaleString("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });
    page.drawText(`Generated ${stamp} UTC${report.note}`, { x: MARGIN, y, size: SIZE, font: regular, color: grey });
    y -= 26;

    const line = (cells: string[], font: PDFFont) => {
      let x = MARGIN;
      cells.forEach((cell, column) => {
        page.drawText(fit(cell, font, widths[column] - 8), { x, y, size: SIZE, font });
        x += widths[column];
      });
      page.drawLine({
        start: { x: MARGIN, y: y - 6 },
        end: { x: PAGE.width - MARGIN, y: y - 6 },
        thickness: font === bold ? 1.2 : 0.4,
        color: font === bold ? rgb(0, 0, 0) : rgb(0.75, 0.75, 0.75),
      });
      y -= ROW;
    };
    line(report.headers, bold);
    for (const row of report.rows.slice(index * perPage, (index + 1) * perPage)) line(row, regular);

    page.drawText(site.confidentialityFooter, { x: MARGIN, y: MARGIN - 14, size: 8, font: regular, color: grey });
    const number = `Page ${index + 1} of ${pages}`;
    page.drawText(number, {
      x: PAGE.width - MARGIN - regular.widthOfTextAtSize(number, 8),
      y: MARGIN - 14, size: 8, font: regular, color: grey,
    });
  }
  return pdf.save();
}
