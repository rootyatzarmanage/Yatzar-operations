import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { requestBlob } from "@/api/client";
import { employeeDocumentTypes, employeeDocumentsFields } from "@/components/teams/employeeFormConfig";
import PageMeta from "@/components/common/PageMeta";

async function previewContentType(file: Blob) {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const text = String.fromCharCode(...header);
  if (text.startsWith("%PDF-")) return "application/pdf";
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) return "image/jpeg";
  if (text.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (text.startsWith("GIF87a") || text.startsWith("GIF89a")) return "image/gif";
  if (text.startsWith("RIFF") && text.slice(8) === "WEBP") return "image/webp";
  return undefined;
}

export default function EmployeeDocumentPreview() {
  const { employeeId, documentType } = useParams();
  const [search] = useSearchParams();
  const extension = (search.get("ext") ?? "").toLowerCase().match(/^[a-z0-9]{1,14}$/)?.[0] ?? "";
  const field = employeeDocumentsFields.find((item) => employeeDocumentTypes[item.name] === documentType);
  const title = field?.label ?? "Employee document";
  const requestKey = `${employeeId}/${documentType}/${extension}`;
  const [document, setDocument] = useState<{ key: string; url?: string; mimeType?: string; error?: string }>();

  useEffect(() => {
    if (!employeeId || !documentType || !field) return;
    const controller = new AbortController();
    let url: string | undefined;
    requestBlob(`/employees/${encodeURIComponent(employeeId)}/files/${encodeURIComponent(documentType)}`, controller.signal)
      .then(async (blob) => {
        const mimeType = await previewContentType(blob);
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(mimeType ? blob.slice(0, blob.size, mimeType) : blob);
        setDocument({ key: requestKey, url, mimeType });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setDocument({ key: requestKey, error: error instanceof Error ? error.message : "Unable to open document." });
        }
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [employeeId, documentType, field, requestKey]);

  const current = document?.key === requestKey ? document : undefined;
  const downloadName = `${documentType ?? "document"}${extension ? `.${extension}` : ""}`;

  return (
    <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-dark">
      <PageMeta title={title} description="Employee document preview" />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/profile" className="text-sm text-brand-600 dark:text-brand-400">Profile</Link>
          <h1 className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">{title}</h1>
        </div>
        {current?.url && (
          <a href={current.url} download={downloadName} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white">
            Download file
          </a>
        )}
      </header>
      {!field || current?.error ? (
        <p role="alert" className="text-sm text-error-600">{current?.error ?? "Document not found."}</p>
      ) : !current?.url ? (
        <p role="status" className="text-sm text-gray-500">Loading document…</p>
      ) : current.mimeType === "application/pdf" ? (
        <iframe src={current.url} title={title} className="h-[72vh] w-full rounded-lg border border-gray-200 dark:border-gray-800" />
      ) : current.mimeType?.startsWith("image/") ? (
        <img src={current.url} alt={title} className="mx-auto max-h-[75vh] w-auto max-w-full object-contain" />
      ) : (
        <p className="text-sm text-gray-500">Download this file to open it.</p>
      )}
    </section>
  );
}
