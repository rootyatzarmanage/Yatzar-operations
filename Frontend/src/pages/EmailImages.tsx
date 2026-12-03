import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Image as ImageIcon, Trash2, Upload } from "lucide-react";
import { deleteEmailImage, listEmailImages, uploadEmailImage, type EmailImage } from "@/api/emailMarketing";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";

export default function EmailImages() {
  const { user } = useAuth();
  const canUpload = hasPermission(user, "Email Marketing", "create");
  const canDelete = canUpload || hasPermission(user, "Email Marketing", "delete");
  const inputRef = useRef<HTMLInputElement>(null);
  const [images, setImages] = useState<EmailImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAutoDismissMessage(notice, setNotice);
  const [deleteCandidate, setDeleteCandidate] = useState<EmailImage | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setImages(await listEmailImages());
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load images.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const upload = async (file?: File) => {
    if (!file || !canUpload) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose a JPG, PNG, GIF, or WEBP image.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await uploadEmailImage(file);
      setNotice("Image uploaded. Copy its URL to use it in an email.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to upload image.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Image URL copied.");
      setError("");
    } catch {
      setError("Unable to copy the URL. Open the image and copy its address.");
    }
  };

  const remove = async () => {
    if (!canDelete || !deleteCandidate) return;
    setBusy(true);
    setError("");
    try {
      await deleteEmailImage(deleteCandidate.filename);
      setImages((current) => current.filter((item) => item.filename !== deleteCandidate.filename));
      setDeleteCandidate(null);
      setNotice("Image deleted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to delete image.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageMeta title="Image Upload | Yatzar Operations" description="Manage images for email campaigns" />
      <PageBreadcrumb pageTitle="Image Upload" />
      <section className="w-full rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 p-5 dark:border-gray-800">
          <div>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">Email images</h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Upload an image, then copy its URL into an email campaign.</p>
          </div>
          {canUpload && <>
            <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" onChange={(event) => void upload(event.target.files?.[0])} />
            <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60">
              <Upload size={16} /> {busy ? "Uploading..." : "Upload image"}
            </button>
          </>}
        </div>
        <div className="p-5">
          {error && <p role="alert" className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600">{error}</p>}
          {notice && <p role="status" className="mb-4 rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-600">{notice}</p>}
          {loading ? <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">Loading images...</p>
            : images.length === 0 ? <div className="flex flex-col items-center py-12 text-center">
              <ImageIcon className="size-10 text-gray-400" />
              <p className="mt-3 text-sm font-medium text-gray-700 dark:text-gray-300">No images uploaded yet</p>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">JPG, PNG, GIF, or WEBP, up to 5 MB.</p>
            </div> : <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {images.map((image) => <article key={image.filename} className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
                <div className="flex h-44 items-center justify-center bg-gray-50 p-3 dark:bg-white/[0.03]"><img src={image.url} alt={image.filename} className="max-h-full max-w-full object-contain" /></div>
                <div className="p-3">
                  <p className="truncate text-xs text-gray-500 dark:text-gray-400" title={image.filename}>{image.filename}</p>
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => void copyUrl(image.url)} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.03]"><Copy size={14} /> Copy URL</button>
                    {canDelete && <button type="button" disabled={busy} onClick={() => setDeleteCandidate(image)} aria-label={`Delete ${image.filename}`} title="Delete" className="inline-flex h-9 items-center justify-center rounded-lg border border-error-200 px-3 text-error-500 hover:bg-error-50 disabled:opacity-50 dark:border-error-500/30 dark:hover:bg-error-500/10"><Trash2 size={15} /></button>}
                  </div>
                </div>
              </article>)}
            </div>}
        </div>
      </section>
      {deleteCandidate && <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setDeleteCandidate(null); }}>
        <section role="alertdialog" aria-modal="true" aria-labelledby="delete-email-image-title" className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 shadow-xl dark:border-gray-700 dark:bg-gray-900">
          <h2 id="delete-email-image-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">Delete this image?</h2>
          <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">Emails that use this image will no longer display it.</p>
          <p className="mt-3 truncate text-xs text-gray-500 dark:text-gray-400">{deleteCandidate.filename}</p>
          {error && <p role="alert" className="mt-3 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-sm text-error-600">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" disabled={busy} onClick={() => setDeleteCandidate(null)} className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">Cancel</button>
            <button type="button" disabled={busy} onClick={() => void remove()} className="h-10 rounded-lg bg-error-500 px-4 text-sm font-medium text-white hover:bg-error-600 disabled:opacity-60">{busy ? "Deleting..." : "Delete image"}</button>
          </div>
        </section>
      </div>}
    </>
  );
}
