import { usePageQuery } from "@/hooks/usePageQuery";
import { useRef, useState } from "react";
import { ChevronLeft, Clock3, Download, FileText, Folder, FolderInput, FolderPlus, Heart, LayoutGrid, List, Pencil, Plus, Search, Trash2, UserRound } from "lucide-react";
import type { InventoryFile, InventoryFolder } from "@/api/inventory";
import InventoryDialog from "./InventoryDialog";
import RegisterFileThumbnail from "./RegisterFileThumbnail";
import { buttonClass, inputClass, inventoryCard, primaryClass } from "./InventoryFields";

type RecordRegisterProps = {
  workspace: string;
  record: string;
  files: InventoryFile[];
  folders: InventoryFolder[];
  busy: boolean;
  canUpload: boolean;
  canDelete: boolean;
  onUpload: (file: File, folderId?: string) => void;
  onCreateFolder: (name: string, parentId?: string) => void;
  onRename: (file: InventoryFile, name: string) => void;
  onFavourite: (file: InventoryFile) => void;
  onMove: (file: InventoryFile, folderId: string | null) => void;
  onDownload: (file: InventoryFile) => void;
  onDelete: (file: InventoryFile) => void;
};

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", hour12: true,
});
const formatSize = (size: number) => size < 1024 ? `${size} B` : `${(size / 1024).toFixed(1)} KB`;
const actionClass = "inline-flex size-8 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-white/10";

export default function RecordRegister({
  workspace, record, files, folders, busy, canUpload, canDelete,
  onCreateFolder, onMove, onRename, onFavourite, onUpload, onDownload, onDelete,
}: RecordRegisterProps) {
  const [pageQuery, updateQuery] = usePageQuery();
  const view = pageQuery.get("registerView") === "grid" ? "grid" : "list";
  const scopeParam = pageQuery.get("registerFiles");
  const scope = scopeParam === "all" || scopeParam === "favourites" ? scopeParam : "folder";
  const [rename, setRename] = useState<{ file: InventoryFile; name: string }>();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("newest");
  const [deleteCandidate, setDeleteCandidate] = useState<InventoryFile>();
  const folderId = pageQuery.get("registerFolder");
  const [newFolderName, setNewFolderName] = useState<string>();
  const [move, setMove] = useState<{ file: InventoryFile; target: string }>();
  const fileInput = useRef<HTMLInputElement>(null);
  const foldersById = new Map(folders.map((folder) => [folder.id, folder]));
  const activeFolder = folderId ? foldersById.get(folderId) : undefined;
  const childFolders = folders.filter((folder) => (folder.parent_id ?? undefined) === activeFolder?.id)
    .sort((left, right) => left.name.localeCompare(right.name));
  const destinations = move ? folders.map((folder) => {
    const names = [folder.name];
    let parentId = folder.parent_id;
    while (parentId) {
      const parent = foldersById.get(parentId);
      if (!parent) break;
      names.unshift(parent.name);
      parentId = parent.parent_id;
    }
    return { id: folder.id, path: names.join(" / ") };
  }).sort((left, right) => left.path.localeCompare(right.path)) : [];
  const fileCounts = new Map<string, number>();
  for (const file of files) {
    if (file.folder_id) fileCounts.set(file.folder_id, (fileCounts.get(file.folder_id) ?? 0) + 1);
  }
  const favouriteFiles = files.filter((file) => file.favourite);
  const locationFiles = files.filter((file) => (file.folder_id ?? undefined) === activeFolder?.id);
  const displayedFiles = scope === "all" ? files : scope === "favourites" ? favouriteFiles : locationFiles;
  const fileHeading = scope === "all" ? "All Record Files" : scope === "favourites" ? "Favourites"
    : activeFolder ? `Files in ${activeFolder.name}` : "All Files";
  const emptyMessage = scope === "favourites" ? "No favourite files yet."
    : scope === "folder" && activeFolder ? "This folder is empty." : "No files in Register.";
  const changeScope = (value: typeof scope) => {
    updateQuery({ registerFiles: value === "folder" ? null : value });
    setQuery("");
  };
  const openFolder = (id?: string) => {
    updateQuery({ registerFolder: id ?? null, registerFiles: null });
    setQuery("");
  };
  const search = query.trim().toLowerCase();
  const visible = displayedFiles
    .filter((file) => file.name.toLowerCase().includes(search) || file.content_type.toLowerCase().includes(search))
    .sort((left, right) => {
      if (sort === "name") return left.name.localeCompare(right.name);
      const difference = Date.parse(right.uploaded_at) - Date.parse(left.uploaded_at);
      return sort === "oldest" ? -difference : difference;
    });

  const renameAction = (file: InventoryFile) => canDelete && (
    <button type="button" className={`${actionClass} shrink-0 hover:text-brand-600 dark:hover:text-brand-400`}
      disabled={busy} aria-label={`Rename ${file.name}`} title="Rename"
      onClick={() => setRename({ file, name: file.name })}>
      <Pencil size={14} aria-hidden="true" />
    </button>
  );

  const actions = (file: InventoryFile) => (
    <div className="flex items-center gap-1">
      <button type="button" className={`${actionClass} hover:text-error-500 dark:hover:text-error-400`}
        disabled={busy} aria-pressed={Boolean(file.favourite)} aria-label={`Favourite ${file.name}`}
        title={file.favourite ? "Remove from favourites" : "Add to favourites"} onClick={() => onFavourite(file)}>
        <Heart size={15} className={file.favourite ? "fill-current text-error-500 dark:text-error-400" : undefined}
          aria-hidden="true" />
      </button>
      <button type="button" className={`${actionClass} hover:text-brand-600 dark:hover:text-brand-400`} disabled={busy}
        aria-label={`Download ${file.name}`} title="Download" onClick={() => onDownload(file)}>
        <Download size={15} aria-hidden="true" />
      </button>
      {canDelete && folders.length > 0 && (
        <button type="button" className={`${actionClass} hover:text-brand-600 dark:hover:text-brand-400`} disabled={busy}
          aria-label={`Move ${file.name}`} title="Move to folder" onClick={() => setMove({ file, target: file.folder_id ?? "" })}>
          <FolderInput size={15} aria-hidden="true" />
        </button>
      )}
      {canDelete && <button type="button" className={`${actionClass} hover:text-error-500 dark:hover:text-error-400`} disabled={busy}
        aria-label={`Delete ${file.name}`} title="Delete" onClick={() => setDeleteCandidate(file)}>
        <Trash2 size={15} aria-hidden="true" />
      </button>}
    </div>
  );

  return (
    <div className="space-y-4">
      <section className={`${inventoryCard} shadow-theme-xs`} aria-labelledby="register-folders-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {(activeFolder || scope !== "folder") && (
              <button type="button" className={`${buttonClass} shrink-0`}
                onClick={() => scope !== "folder" ? changeScope("folder") : openFolder(activeFolder?.parent_id ?? undefined)}>
                <ChevronLeft size={15} aria-hidden="true" />Back
              </button>
            )}
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-500 dark:bg-brand-500/10">
              <Folder size={15} aria-hidden="true" />
            </span>
            <h2 id="register-folders-title" className="min-w-0 break-words">
              {scope === "folder"
                ? `${activeFolder?.name ?? "All Folders"} (${childFolders.length})`
                : `${scope === "all" ? "All Files" : "Favourites"} (${displayedFiles.length})`}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={`${buttonClass} aria-pressed:border-brand-300 aria-pressed:bg-brand-50 aria-pressed:text-brand-700 dark:aria-pressed:bg-brand-500/15 dark:aria-pressed:text-brand-400`}
              aria-controls="register-files" aria-pressed={scope === "all"} onClick={() => changeScope("all")}>
              <FileText size={15} aria-hidden="true" />All files
            </button>
            <button type="button" className={`${buttonClass} aria-pressed:border-brand-300 aria-pressed:bg-brand-50 aria-pressed:text-brand-700 dark:aria-pressed:bg-brand-500/15 dark:aria-pressed:text-brand-400`}
              aria-controls="register-files" aria-pressed={scope === "favourites"} onClick={() => changeScope("favourites")}>
              <Heart size={15} aria-hidden="true" />Favourites
            </button>
            {canDelete && scope === "folder" && (
              <button type="button" className={buttonClass} disabled={busy} onClick={() => setNewFolderName("")}>
                <FolderPlus size={16} aria-hidden="true" />New folder
              </button>
            )}
          </div>
        </div>
        {scope === "folder" && (childFolders.length > 0 ? (
          <ul aria-label="Register folders" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-3.5">
            {childFolders.map((folder) => {
              const count = fileCounts.get(folder.id) ?? 0;
              return <li key={folder.id} className="min-w-0">
                <button type="button"
                  className="flex w-full items-center gap-3 rounded-xl border border-gray-200 p-3 text-start shadow-theme-xs transition-colors hover:border-brand-300 dark:border-gray-800"
                  onClick={() => openFolder(folder.id)}>
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400">
                    <Folder size={16} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold" title={folder.name}>{folder.name}</span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">{count} {count === 1 ? "file" : "files"}</span>
                  </span>
                </button>
              </li>;
            })}
          </ul>
        ) : (
          <div className="grid justify-items-center gap-2 rounded-xl bg-gray-50 px-4 py-8 text-sm text-gray-500 dark:bg-white/5 dark:text-gray-400">
            <span className="grid size-9 place-items-center rounded-lg bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400">
              <Folder size={16} aria-hidden="true" />
            </span>
            <p>{activeFolder ? "No subfolders in this location." : "No folders yet."}</p>
          </div>
        ))}
      </section>

      <section id="register-files" className={`${inventoryCard} shadow-theme-xs`} aria-labelledby="register-files-title">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-500 dark:bg-brand-500/10">
              <FileText size={15} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="register-files-title" className="break-words">
                {fileHeading} ({displayedFiles.length})
              </h2>
              <p>Up to 25 MB per file.</p>
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
            <label className="relative min-w-40 flex-1 sm:w-60">
              <Search size={15} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-gray-500" />
              <input type="search" aria-label="Search uploaded files" placeholder="Search files…" className={`${inputClass} pl-9`}
                value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <div className="w-36 shrink-0">
              <select aria-label="Sort uploaded files" className={inputClass}
                value={sort} onChange={(event) => setSort(event.target.value)}>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="name">Name A–Z</option>
              </select>
            </div>
            <div role="group" aria-label="File view" className="inline-flex items-center gap-0.5 rounded-lg border border-gray-200 p-0.5 dark:border-gray-700">
              {([{ value: "grid", label: "Grid", Icon: LayoutGrid }, { value: "list", label: "List", Icon: List }] as const)
                .map(({ value, label, Icon }) => (
                  <button key={value} type="button" aria-pressed={view === value} onClick={() => updateQuery({ registerView: value === "list" ? null : value }, true)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold ${view === value
                      ? "bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-400"
                      : "text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"}`}>
                    <Icon size={14} aria-hidden="true" />{label}
                  </button>
                ))}
            </div>
            {canUpload && <>
              <button type="button" className={primaryClass} disabled={busy} onClick={() => fileInput.current?.click()}>
                <Plus size={16} aria-hidden="true" />Upload file
              </button>
              <input ref={fileInput} type="file" hidden disabled={busy} onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) onUpload(file, scope === "folder" ? activeFolder?.id : undefined);
              }} />
            </>}
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 px-4 py-10 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
            {search ? "No files match your search." : emptyMessage}
          </p>
        ) : view === "grid" ? (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-3.5">
            {visible.map((file) => (
              <li key={file.id} className="min-w-0 overflow-hidden rounded-xl border border-gray-200 transition-colors hover:border-brand-300 dark:border-gray-800">
                <RegisterFileThumbnail file={file} workspace={workspace} record={record} />
                <div className="space-y-2 p-3">
                  <div className="flex min-w-0 items-center justify-between gap-1">
                    <p className="truncate text-sm font-medium" title={file.name}>{file.name}</p>
                    {renameAction(file)}
                  </div>
                  <div className="space-y-1.5 text-xs text-gray-500 dark:text-gray-400">
                    {file.uploader_name && <p className="flex items-center gap-2">
                      <UserRound size={14} className="shrink-0" aria-hidden="true" />
                      <span className="truncate" title={file.uploader_name}>{file.uploader_name}</span>
                    </p>}
                    <p className="flex items-center gap-2"><Clock3 size={14} aria-hidden="true" />{dateFormat.format(new Date(file.uploaded_at))}</p>
                    <p className="flex items-center gap-2"><FileText size={14} className="shrink-0" aria-hidden="true" />
                      <span className="truncate" title={file.content_type}>{file.content_type}</span>
                      <span className="shrink-0">· {formatSize(file.size)}</span>
                    </p>
                  </div>
                  <div className="-ml-1">{actions(file)}</div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="custom-scrollbar overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
            <table className="min-w-[660px] text-start">
              <thead>
                <tr>
                  <th scope="col" className="w-full text-start">Name</th>
                  <th scope="col" className="text-start">Type</th>
                  <th scope="col" className="whitespace-nowrap text-start">Uploaded</th>
                  <th scope="col" className="text-start">Size</th>
                  <th scope="col" className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((file) => (
                  <tr key={file.id} className="transition-colors hover:bg-gray-50 dark:hover:bg-white/5">
                    <td>
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-500 dark:bg-brand-500/10">
                          <FileText size={14} aria-hidden="true" />
                        </span>
                        <span className="min-w-0 font-semibold break-all">{file.name}</span>
                      </div>
                    </td>
                    <td><span className="block max-w-48 truncate text-gray-500 dark:text-gray-400" title={file.content_type}>{file.content_type}</span></td>
                    <td className="whitespace-nowrap"><span className="text-gray-500 dark:text-gray-400">{dateFormat.format(new Date(file.uploaded_at))}</span></td>
                    <td className="whitespace-nowrap"><span className="text-gray-500 dark:text-gray-400">{formatSize(file.size)}</span></td>
                    <td><div className="flex justify-end gap-1">{renameAction(file)}{actions(file)}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

      </section>

      {canDelete && rename && (
        <InventoryDialog title="Rename file" onClose={() => setRename(undefined)}>
          <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault();
            const name = rename.name.trim();
            if (busy || !name || name === rename.file.name) return;
            setRename(undefined);
            onRename(rename.file, name);
          }}>
            <h2 className="text-base font-semibold">Rename file</h2>
            <label className="block space-y-1 text-sm font-medium">
              <span>File name</span>
              <input autoFocus required maxLength={255} className={inputClass} value={rename.name}
                onChange={(event) => setRename({ ...rename, name: event.target.value })} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonClass} onClick={() => setRename(undefined)}>Cancel</button>
              <button type="submit" className={primaryClass}
                disabled={busy || !rename.name.trim() || rename.name.trim() === rename.file.name}>Save name</button>
            </div>
          </form>
        </InventoryDialog>
      )}

      {canDelete && newFolderName !== undefined && (
        <InventoryDialog title="New folder" onClose={() => setNewFolderName(undefined)}>
          <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault();
            const name = newFolderName.trim();
            if (busy || !name) return;
            setNewFolderName(undefined);
            onCreateFolder(name, activeFolder?.id);
          }}>
            <h2 className="text-base font-semibold">New folder</h2>
            <label className="block space-y-1 text-sm font-medium">
              <span>Folder name</span>
              <input autoFocus required maxLength={100} className={inputClass} value={newFolderName}
                onChange={(event) => setNewFolderName(event.target.value)} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonClass} onClick={() => setNewFolderName(undefined)}>Cancel</button>
              <button type="submit" className={primaryClass} disabled={busy || !newFolderName.trim()}>Create folder</button>
            </div>
          </form>
        </InventoryDialog>
      )}

      {canDelete && move && (
        <InventoryDialog title="Move file" onClose={() => setMove(undefined)}>
          <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault();
            if (busy || move.target === (move.file.folder_id ?? "")) return;
            setMove(undefined);
            onMove(move.file, move.target || null);
          }}>
            <div>
              <h2 className="text-base font-semibold">Move file</h2>
              <p className="mt-1 break-words">{move.file.name}</p>
            </div>
            <label className="block space-y-1 text-sm font-medium">
              <span>Destination</span>
              <select autoFocus className={inputClass} value={move.target}
                onChange={(event) => setMove({ ...move, target: event.target.value })}>
                <option value="">Register (top level)</option>
                {destinations.map(({ id, path }) => <option key={id} value={id}>{path}</option>)}
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonClass} onClick={() => setMove(undefined)}>Cancel</button>
              <button type="submit" className={primaryClass}
                disabled={busy || move.target === (move.file.folder_id ?? "")}>Move file</button>
            </div>
          </form>
        </InventoryDialog>
      )}

      {canDelete && deleteCandidate && (
        <InventoryDialog title="Delete file" onClose={() => setDeleteCandidate(undefined)}>
          <h2 className="text-base font-semibold">Delete file?</h2>
          <p className="mt-2 break-words text-sm text-gray-600 dark:text-gray-300">Delete {deleteCandidate.name} from this record?</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={buttonClass} onClick={() => setDeleteCandidate(undefined)}>Cancel</button>
            <button type="button" className="rounded-lg bg-error-600 px-3 py-2 text-sm font-medium text-white hover:bg-error-500 disabled:opacity-50"
              disabled={busy} onClick={() => {
                setDeleteCandidate(undefined);
                onDelete(deleteCandidate);
              }}>Delete file</button>
          </div>
        </InventoryDialog>
      )}
    </div>
  );
}
