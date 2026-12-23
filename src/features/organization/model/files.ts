import type { OrgData } from "../types/org";
import { cellText, decodeBytes, parseText, PEOPLE_HEADER, TEAMS_HEADER, toCsv, toRows } from "./sheet";
import type { Grid, SheetTab } from "./sheet";

const MAX_BYTES = 20 * 1024 * 1024;

/** Reads .xlsx, .csv, .tsv and .txt. Errors are written to be shown as they are. */
export async function readFile(file: File): Promise<SheetTab[]> {
  if (file.size === 0) throw new Error("This file is empty.");
  if (file.size > MAX_BYTES) throw new Error("This file is larger than 20 MB. Remove columns you don't need and try again.");
  const type = file.name.toLowerCase().split(".").pop();
  if (type === "xlsx" || type === "xlsm") {
    const { default: readXlsx } = await import("read-excel-file/browser");
    let sheets;
    try {
      sheets = await readXlsx(file);
    } catch {
      throw new Error("This Excel file couldn't be read. If it has a password, remove it, save a copy and try again.");
    }
    return sheets.map((s) => ({ name: s.sheet, rows: s.data.map((r) => r.map(cellText)) }));
  }
  if (type === "csv" || type === "tsv" || type === "txt") {
    return [{ name: file.name, rows: parseText(decodeBytes(new Uint8Array(await file.arrayBuffer()))) }];
  }
  if (type === "xls") throw new Error("This is the old Excel format. In Excel, choose Save As and pick Excel Workbook (.xlsx).");
  throw new Error("Use an Excel (.xlsx) or CSV file.");
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const today = () => new Date().toISOString().slice(0, 10);

const HELP: Grid = [
  ["Column", "What to enter"],
  ["Employee ID", "Any unique ID, such as 1042. Leave the column out and email or name is used instead."],
  ["Full name", "Required."],
  ["Email", "Optional, but each person needs their own."],
  ["Job title, Department, Location", "Optional. New departments are created for you."],
  ["Manager ID", "The Employee ID, email or full name of the person they report to. Leave empty for the person at the top."],
  ["Dotted-line manager IDs", "Optional second managers. Separate several with ;"],
  ["Teams", "Team names. Separate several with ; The first one is the main team."],
  ["Status", "Active, On leave, Open position or Left."],
  ["Phone", "Optional."],
  ["Start date", "Optional. Write it as 2024-03-01."],
  ["", ""],
  ["A manager with several teams", "On the Teams sheet, add one row per team and repeat the same Manager ID."],
  ["Updating an existing chart", "Empty cells keep the current value. Enter - to clear one."],
];

async function workbook(people: Grid, teams: Grid) {
  const { default: writeXlsx } = await import("write-excel-file/browser");
  const sheet = (name: string, header: string[], rows: Grid, widths: number[]) => ({
    sheet: name,
    stickyRowsCount: 1,
    columns: widths.map((width) => ({ width })),
    data: [
      header.map((value) => ({ value, type: String, fontWeight: "bold" as const, backgroundColor: "#dce6f2" })),
      // IDs stay text, so 007 isn't turned into 7.
      ...rows.map((r) => r.map((value) => (value ? { value, type: String } : null))),
    ],
  });
  return writeXlsx([
    sheet("People", PEOPLE_HEADER, people, [14, 26, 34, 32, 20, 16, 14, 24, 24, 32, 14, 18, 14]),
    sheet("Teams", TEAMS_HEADER, teams, [12, 28, 14, 24, 20, 44, 10]),
    sheet("How to fill", HELP[0], HELP.slice(1), [34, 100]),
  ]).toBlob();
}

export async function exportExcel(data: OrgData) {
  const { people, teams } = toRows(data);
  download(await workbook(people, teams), `org-chart-${today()}.xlsx`);
}

export async function exportTemplate() {
  download(await workbook([], []), "org-chart-template.xlsx");
}

export function exportCsv(data: OrgData) {
  download(new Blob([toCsv(PEOPLE_HEADER, toRows(data).people)], { type: "text/csv" }), `org-chart-${today()}.csv`);
}

/** Large charts are scaled down to what browsers can draw. */
export async function svgToPng(svg: string, width: number, height: number): Promise<Blob> {
  const scale = Math.min(2, 12_000 / width, 12_000 / height, Math.sqrt(80_000_000 / (width * height)));
  const image = new Image();
  image.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The image is too large."))), "image/png"));
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

const PHOTO = 160;

/** Cuts a picture square and shrinks it to what the chart shows, which also drops location data the camera stored. */
export async function readPhoto(file: File): Promise<string> {
  const picture = await createImageBitmap(file).catch(() => { throw new Error("This picture can't be read. Try a JPEG or PNG."); });
  const side = Math.min(picture.width, picture.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PHOTO;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, PHOTO, PHOTO);
  pen.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, PHOTO, PHOTO);
  picture.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

/** Opens the print window with the chart alone on one page. "Save as PDF" is one of the printers there. */
export function printSvg(svg: string, title: string, wide: boolean) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  frame.title = "Print";
  document.body.append(frame);
  const page = frame.contentDocument!;
  const style = page.createElement("style");
  style.textContent = `@page{size:${wide ? "landscape" : "portrait"};margin:10mm}html,body{margin:0;height:100%}svg{display:block;width:100%;height:100%}`;
  page.head.append(style);
  page.title = title;
  const drawing = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  if (!drawing.hasAttribute("viewBox")) drawing.setAttribute("viewBox", `0 0 ${drawing.getAttribute("width")} ${drawing.getAttribute("height")}`);
  page.body.append(page.importNode(drawing, true));
  frame.contentWindow!.addEventListener("afterprint", () => frame.remove());
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
}
