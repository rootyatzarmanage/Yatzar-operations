import { useState } from "react";
import { requestBlob } from "@/api/client";

export function EmployeeDocumentDownload({
  employeeId,
  documentType,
  storedPath,
}: {
  employeeId: string;
  documentType: string;
  storedPath: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const download = async () => {
    setLoading(true);
    setError("");
    try {
      const blob = await requestBlob(`/employees/${employeeId}/files/${documentType}`);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const filename = storedPath.split("/").pop() ?? "";
      const extension = filename.match(/\.[a-z0-9]+$/i)?.[0] ?? "";
      link.href = url;
      link.download = `${documentType}${extension}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to download the file.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void download()}
        disabled={loading}
        className="text-sm font-medium text-brand-600 underline disabled:opacity-50 dark:text-brand-400"
      >
        {loading ? "Downloading…" : "Download file"}
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-error-600">{error}</p>}
    </>
  );
}
