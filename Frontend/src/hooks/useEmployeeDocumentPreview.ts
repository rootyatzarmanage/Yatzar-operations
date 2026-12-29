import { useEffect, useState } from "react";
import { requestBlob } from "@/api/client";

export function employeeDocumentFilePath(employeeId: string, documentType: string) {
  return `/employees/${encodeURIComponent(employeeId)}/files/${encodeURIComponent(documentType)}`;
}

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

type Preview = {
  source: string | File;
  url?: string;
  mimeType?: string;
  error?: string;
};

export function useEmployeeDocumentPreview(source: string | File | undefined) {
  const [preview, setPreview] = useState<Preview>();

  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    let url: string | undefined;
    const file = typeof source === "string" ? requestBlob(source, controller.signal) : Promise.resolve(source);

    file.then(async (blob) => {
      const mimeType = await previewContentType(blob);
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(mimeType ? blob.slice(0, blob.size, mimeType) : blob);
      setPreview({ source, url, mimeType });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setPreview({ source, error: error instanceof Error ? error.message : "Unable to open document." });
      }
    });

    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [source]);

  return preview?.source === source ? preview : undefined;
}
