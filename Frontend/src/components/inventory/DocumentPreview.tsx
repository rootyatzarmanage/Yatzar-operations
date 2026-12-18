import DOMPurify from "dompurify";
import { Component, createRef } from "react";
import { DOC_CSS } from "./documentEngine";

export const safeDocument = (html: string) => DOMPurify.sanitize(html, {
  FORBID_TAGS: ["style", "form", "input", "iframe", "img"], FORBID_ATTR: ["style", "target"],
});
const emailCss = `@font-face{font-family:Inter;src:url("${import.meta.env.BASE_URL}fonts/inter-latin.woff2") format("woff2");font-weight:100 900;font-display:swap}
.doc{font-family:Inter,sans-serif;font-size:14px;line-height:1.6;color:#1d2939}.doc a{color:#007eae}`;
const paper = (html: string, appearance?: "email") => `<!doctype html><html><head><meta charset="utf-8">
<style>${DOC_CSS}body{margin:24px;background:white} @page{size:A4;margin:16mm} @media print{body{margin:0}}${appearance === "email" ? emailCss : ""}</style>
</head><body><div class="doc">${safeDocument(html)}</div></body></html>`;

type DocumentPreviewProps = { html: string; title: string; appearance?: "email" };

export class DocumentPreview extends Component<DocumentPreviewProps, {}, number> {
  private frame = createRef<HTMLIFrameElement>();
  private scrollTop = 0;

  getSnapshotBeforeUpdate(): number {
    try { return this.frame.current?.contentWindow?.scrollY ?? 0; }
    catch { return 0; }
  }

  componentDidUpdate(_previousProps: Readonly<DocumentPreviewProps>, _previousState: Readonly<{}>, scrollTop: number) {
    this.scrollTop = scrollTop;
  }

  private restoreScroll = () => {
    try { this.frame.current?.contentWindow?.scrollTo(0, this.scrollTop); }
    catch { /* The isolated preview may not expose its scroll position. */ }
  };

  render() {
    const { html, title, appearance } = this.props;
    return <iframe ref={this.frame} title={title} className="h-[32rem] w-full rounded-lg border border-gray-200 bg-white dark:border-gray-700"
      sandbox="allow-same-origin" srcDoc={paper(html, appearance)} onLoad={this.restoreScroll} />;
  }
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
