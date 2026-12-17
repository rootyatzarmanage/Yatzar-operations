import DOMPurify from "dompurify";
import { DOC_CSS } from "./documentEngine";

export const safeDocument = (html: string) => DOMPurify.sanitize(html, {
  FORBID_TAGS: ["style", "form", "input", "iframe", "img"], FORBID_ATTR: ["style", "target"],
});
const paper = (html: string) => `<!doctype html><html><head><meta charset="utf-8">
<style>${DOC_CSS}body{margin:24px;background:white} @page{size:A4;margin:16mm} @media print{body{margin:0}}</style>
</head><body><div class="doc">${safeDocument(html)}</div></body></html>`;

export function DocumentPreview({ html, title }: { html: string; title: string }) {
  return <iframe title={title} className="h-[32rem] w-full rounded-lg border border-gray-200 bg-white dark:border-gray-700"
    sandbox="" srcDoc={paper(html)} />;
}

export function downloadFile(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadWord(html: string, filename: string) {
  downloadFile(paper(html), `${filename}.doc`, "application/msword");
}

export function printDocument(html: string) {
  const target = window.open("", "_blank");
  if (!target) throw new Error("Allow pop-ups to open the print preview.");
  target.opener = null;
  target.document.open();
  target.document.write(paper(html));
  target.document.close();
  target.focus();
  target.print();
}

export function downloadCsv(rows: (string | number)[][], filename: string) {
  const format = (value: string | number) => {
    const text = typeof value === "string" && /^\s*[=+@-]/.test(value) ? `'${value}` : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  };
  downloadFile("\uFEFF" + rows.map((row) => row.map(format).join(",")).join("\r\n"), `${filename}.csv`, "text/csv;charset=utf-8");
}
