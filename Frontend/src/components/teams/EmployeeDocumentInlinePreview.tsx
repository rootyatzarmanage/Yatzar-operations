import { FileText } from "lucide-react";
import { useEmployeeDocumentPreview } from "@/hooks/useEmployeeDocumentPreview";

export function EmployeeDocumentInlinePreview({
  source,
  label,
}: {
  source: string | File;
  label: string;
}) {
  const preview = useEmployeeDocumentPreview(source);

  if (preview?.url && preview.mimeType === "application/pdf") {
    return (
      <iframe
        src={`${preview.url}#toolbar=0&navpanes=0&view=FitH`}
        title={`${label} preview`}
        className="h-64 w-full max-w-lg rounded-lg border border-gray-200 bg-white dark:border-gray-700"
      />
    );
  }
  if (preview?.url && preview.mimeType?.startsWith("image/")) {
    return (
      <div className="flex h-64 w-full max-w-lg items-center justify-center">
        <img src={preview.url} alt={`${label} preview`} className="max-h-full max-w-full object-contain" />
      </div>
    );
  }

  return (
    <div className="flex min-h-32 max-w-full flex-col items-center justify-center gap-2 text-sm text-gray-500 dark:text-gray-400">
      <FileText className="size-7 text-brand-500" aria-hidden="true" />
      <p role="status">{preview?.error ?? (preview ? "Preview unavailable for this file type." : "Loading preview…")}</p>
    </div>
  );
}
