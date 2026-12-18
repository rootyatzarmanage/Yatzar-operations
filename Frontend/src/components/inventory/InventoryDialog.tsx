import { createPortal } from "react-dom";
import { useEffect, useRef, type ReactNode } from "react";

export default function InventoryDialog({ title, children, onClose, wide = false, flush = false }: {
  title: string; children: ReactNode; onClose: () => void; wide?: boolean; flush?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return createPortal(<dialog ref={dialog} aria-label={title} onCancel={(event) => { event.preventDefault(); onClose(); }}
    className={`fixed inset-0 mx-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl border border-gray-200 bg-white text-gray-800 shadow-xl backdrop:bg-black/45 dark:border-gray-700 dark:bg-gray-dark dark:text-gray-200 ${wide ? "max-w-5xl" : "max-w-lg"} ${flush ? "mt-[5dvh] mb-auto p-0" : "my-auto p-5"}`}>
    {children}
  </dialog>, document.body);
}
