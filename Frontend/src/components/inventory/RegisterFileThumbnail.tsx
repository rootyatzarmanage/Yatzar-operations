import { useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";
import { fetchInventoryFile, type InventoryFile } from "@/api/inventory";

const imageTypes = new Set(["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp", "image/bmp"]);

export default function RegisterFileThumbnail({ file, workspace, record }: {
  file: InventoryFile;
  workspace: string;
  record: string;
}) {
  const element = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<string>();
  const { id, content_type: contentType } = file;

  useEffect(() => {
    const target = element.current;
    if (!target || !imageTypes.has(contentType)) return;

    const controller = new AbortController();
    let objectUrl: string | undefined;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void fetchInventoryFile(workspace, record, id, controller.signal).then((blob) => {
        if (controller.signal.aborted || !imageTypes.has(blob.type)) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      }).catch(() => {
        // Keep the file icon if the image is unavailable.
      });
    }, { rootMargin: "200px" });
    observer.observe(target);

    return () => {
      observer.disconnect();
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [workspace, record, id, contentType]);

  return (
    <div ref={element} className="grid h-36 place-items-center border-b border-gray-100 bg-gray-50 text-brand-500 dark:border-gray-800 dark:bg-white/5">
      {source
        ? <img src={source} alt="" className="h-36 w-full object-contain" onError={() => setSource(undefined)} />
        : <FileText size={36} strokeWidth={1.5} aria-hidden="true" />}
    </div>
  );
}
