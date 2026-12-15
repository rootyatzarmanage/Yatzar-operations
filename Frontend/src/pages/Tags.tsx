import { createTag, deleteTag, listTags, updateTag, type Tag } from "@/api/tags";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import TagBadge from "@/components/common/TagBadge";
import { useWorkspace } from "@/context/WorkspaceContext";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { EditIcon, TrashIcon } from "@/icons";
import { Check, ChevronDown, Eye, Palette, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { clearRecordActionSearch, recordActionSearch } from "@/utils/recordActionUrl";
import { getVisiblePageNumbers } from "@/utils/pagination";
import { listContacts, updateContact } from "@/api/contacts";
import { listLeads } from "@/api/leads";
import { listCustomers } from "@/api/customers";

type TagMember = { id: string; name: string; email: string; stage: "Contact" | "Lead" | "Customer"; tagIds: string[] };
const parseIds = (value: string, fallback = ""): string[] => { try { const parsed: unknown = JSON.parse(value || "[]"); return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []; } catch { return fallback ? [fallback] : []; } };
type MemberStageFilter = "all" | TagMember["stage"];
const memberRoute: Record<TagMember["stage"], { path: string; permission: "Contacts" | "Leads" | "Customers" }> = {
  Contact: { path: "contacts", permission: "Contacts" },
  Lead: { path: "leads", permission: "Leads" },
  Customer: { path: "customers", permission: "Customers" },
};
const memberStageFilters: { value: MemberStageFilter; label: string }[] = [
  { value: "all", label: "All types" },
  { value: "Lead", label: "Leads" },
  { value: "Customer", label: "Customers" },
  { value: "Contact", label: "Contacts" },
];
const defaultTagColor = "#3B82F6";
const tagColorOptions = [
  { name: "Blue", color: "#3B82F6" },
  { name: "Red", color: "#EF4444" },
  { name: "Green", color: "#22C55E" },
  { name: "Amber", color: "#F59E0B" },
  { name: "Purple", color: "#A855F7" },
  { name: "Pink", color: "#EC4899" },
  { name: "Cyan", color: "#06B6D4" },
  { name: "Orange", color: "#F97316" },
  { name: "Lime", color: "#84CC16" },
  { name: "Indigo", color: "#6366F1" },
  { name: "Teal", color: "#14B8A6" },
  { name: "Slate", color: "#64748B" },
  { name: "Rose", color: "#F43F5E" },
  { name: "Violet", color: "#8B5CF6" },
  { name: "Fuchsia", color: "#D946EF" },
  { name: "Sky", color: "#0EA5E9" },
  { name: "Emerald", color: "#10B981" },
  { name: "Yellow", color: "#EAB308" },
  { name: "Brown", color: "#A16207" },
  { name: "Coral", color: "#FB7185" },
  { name: "Navy", color: "#1D4ED8" },
  { name: "Mint", color: "#34D399" },
  { name: "Lavender", color: "#C084FC" },
  { name: "Peach", color: "#FDBA74" },
  { name: "Forest", color: "#15803D" },
  { name: "Maroon", color: "#9F1239" },
  { name: "Turquoise", color: "#2DD4BF" },
  { name: "Gold", color: "#CA8A04" },
  { name: "Gray", color: "#6B7280" },
  { name: "Charcoal", color: "#374151" },
  { name: "Periwinkle", color: "#818CF8" },
  { name: "Chartreuse", color: "#A3E635" },
];

function getAvailableTagColor(tags: Tag[], excludeTagId: string | null = null) {
  const usedColors = new Set(
    tags
      .filter((tag) => tag.id !== excludeTagId)
      .map((tag) => tag.color.toUpperCase()),
  );
  const preset = tagColorOptions.find((option) => !usedColors.has(option.color));
  if (preset) return preset.color;

  for (let value = 0x336699; value <= 0xffffff; value += 1) {
    const candidate = `#${value.toString(16).padStart(6, "0").toUpperCase()}`;
    if (!usedColors.has(candidate)) return candidate;
  }
  return defaultTagColor;
}

const normalizeTagName = (name: string) => name.trim().replace(/\s+/g, "").toLowerCase();

export default function Tags() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { currentWorkspace } = useWorkspace();
  const canCreate = hasPermission(user, "Tags", "create");
  const canUpdate = hasPermission(user, "Tags", "update");
  const canDelete = hasPermission(user, "Tags", "delete");
  const [tags, setTags] = useState<Tag[]>([]);
  const [value, setValue] = useState("");
  const [color, setColor] = useState(defaultTagColor);
  const [isColorPickerOpen, setIsColorPickerOpen] = useState(false);
  const colorPickerRef = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [members, setMembers] = useState<TagMember[]>([]);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const handledRecordAction = useRef("");
  const [addMemberId, setAddMemberId] = useState("");
  const [tagPage, setTagPage] = useState(1);
  const [memberPage, setMemberPage] = useState(1);
  const [entriesPerPage, setEntriesPerPage] = useState(5);
  const [memberSearch, setMemberSearch] = useState("");
  const [memberStageFilter, setMemberStageFilter] = useState<MemberStageFilter>("all");
  const [untaggedSearch, setUntaggedSearch] = useState("");
  const [untaggedStageFilter, setUntaggedStageFilter] = useState<MemberStageFilter>("all");
  const [isMemberPickerOpen, setIsMemberPickerOpen] = useState(false);
  const [deleteTagTarget, setDeleteTagTarget] = useState<Tag | null>(null);
  const [selectedDeleteMemberIds, setSelectedDeleteMemberIds] = useState<string[]>([]);
  const [isRemovingTagMembers, setIsRemovingTagMembers] = useState(false);

  const openTagMembers = (tagId: string) => {
    setSelectedTagId(tagId);
    setMemberPage(1);
    setMemberSearch("");
    setMemberStageFilter("all");
    setUntaggedSearch("");
    setUntaggedStageFilter("all");
    setAddMemberId("");
    setIsMemberPickerOpen(false);
  };

  const editTaggedMember = (member: TagMember) => {
    if (!currentWorkspace?.id) return;
    const route = memberRoute[member.stage];
    navigate(`/workspace/${currentWorkspace.id}/${route.path}`, {
      state: { tagMemberEditId: member.id, returnTagId: selectedTagId },
    });
  };

  const refresh = async () => {
    if (!currentWorkspace?.id) {
      setTags([]);
      return;
    }
    try {
      const loadedTags = await listTags(true);
      setTags(loadedTags);
      setColor((current) =>
        loadedTags.some((tag) =>
          tag.id !== editingId && tag.color.toUpperCase() === current.toUpperCase(),
        )
          ? getAvailableTagColor(loadedTags, editingId)
          : current,
      );
      const [contacts, leads, customers] = await Promise.all([listContacts(), listLeads(), listCustomers()]);
      setMembers([
        ...contacts.map((item): TagMember => ({ id: item.id, name: `${item.first_name ?? ""} ${item.last_name ?? ""}`.trim() || item.email || "Unnamed", email: item.email ?? "", stage: "Contact", tagIds: item.tag_ids?.length ? item.tag_ids : item.tag_id ? [item.tag_id] : [] })),
        ...leads.map((item): TagMember => ({ id: item.id, name: `${item.firstName} ${item.lastName}`.trim() || item.email || "Unnamed", email: item.email, stage: "Lead", tagIds: parseIds(item.tagIds, item.tagId) })),
        ...customers.map((item): TagMember => ({ id: item.id, name: `${item.firstName} ${item.lastName}`.trim() || item.email || "Unnamed", email: item.email, stage: "Customer", tagIds: parseIds(item.tagIds, item.tagId) })),
      ]);
      setError("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load tags.");
    }
  };

  useEffect(() => {
    void refresh();
  }, [currentWorkspace?.id]);

  useEffect(() => {
    if (editingId || !tags.some((tag) => tag.color?.toUpperCase() === color.toUpperCase())) return;
    setColor(getAvailableTagColor(tags));
  }, [tags, editingId, color]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const id = params.get("tag_record_id");
    const action = params.get("tag_record_action");
    if (!id || (action !== "view" && action !== "edit")) {
      if (handledRecordAction.current) {
        handledRecordAction.current = "";
        setSelectedTagId(null);
        setEditingId(null);
        setValue("");
        setColor(getAvailableTagColor(tags));
      }
      return;
    }
    const tag = tags.find((item) => item.id === id);
    if (!tag) return;
    const actionKey = `${id}:${action}`;
    if (handledRecordAction.current === actionKey) return;
    handledRecordAction.current = actionKey;
    if (action === "view") openTagMembers(id);
    else {
      setValue(tag.name);
      setColor(tag.color);
      setEditingId(tag.id);
      setIsColorPickerOpen(false);
      setError("");
    }
  }, [location.search, tags]);

  const clearTagRecordAction = () => {
    navigate({ pathname: location.pathname, search: clearRecordActionSearch(location.search, "tag_record") }, { replace: true });
    setSelectedTagId(null);
    setEditingId(null);
    setValue("");
    setColor(getAvailableTagColor(tags));
  };

  useEffect(() => {
    if (!isColorPickerOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !colorPickerRef.current?.contains(event.target)) {
        setIsColorPickerOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsColorPickerOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isColorPickerOpen]);

  useEffect(() => {
    const requestedTagId = (location.state as { openTagId?: unknown } | null)?.openTagId;
    if (typeof requestedTagId !== "string" || !tags.some((tag) => tag.id === requestedTagId)) return;
    openTagMembers(requestedTagId);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate, tags]);

  const save = async () => {
    const name = value.trim();
    if (!name) return;
    if (!currentWorkspace?.id) {
      setError("Select a workspace before adding a tag.");
      return;
    }
    const duplicateName = tags.find((tag) =>
      tag.id !== editingId && normalizeTagName(tag.name) === normalizeTagName(name),
    );
    if (duplicateName) {
      setError(`A tag named "${duplicateName.name}" already exists in this workspace.`);
      return;
    }
    const requestedColor = color.toUpperCase();
    const colorConflict = tags.find((tag) =>
      tag.id !== editingId && tag.color?.toUpperCase() === requestedColor,
    );
    const normalizedColor = colorConflict
      ? getAvailableTagColor(tags, editingId)
      : requestedColor;
    try {
      setIsSaving(true);
      setError("");
      const savedTag = editingId
        ? await updateTag(editingId, { name, color: normalizedColor })
        : await createTag(name, currentWorkspace.id, normalizedColor);
      setTags((current) => [
        ...current.filter((tag) => tag.id !== savedTag.id),
        savedTag,
      ].sort((first, second) => first.name.localeCompare(second.name)));
      setValue("");
      setColor(getAvailableTagColor([...tags, savedTag]));
      setIsColorPickerOpen(false);
      setEditingId(null);
      setTagPage(1);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to save tag.");
    } finally {
      setIsSaving(false);
    }
  };

  const deleteTagRecord = async (tag: Tag) => {
    try {
      setDeletingId(tag.id);
      setError("");
      await deleteTag(tag.id);
      setTags((current) => current.filter((item) => item.id !== tag.id));
      if (editingId === tag.id) {
        setEditingId(null);
        setValue("");
        setColor(getAvailableTagColor(tags.filter((item) => item.id !== tag.id)));
      }
      if (selectedTagId === tag.id) setSelectedTagId(null);
      setDeleteTagTarget(null);
      setSelectedDeleteMemberIds([]);
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to delete tag.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteTag = async (tag: Tag) => {
    const attachedMembers = members.filter((member) => member.tagIds.includes(tag.id));
    if (attachedMembers.length) {
      setDeleteTagTarget(tag);
      setSelectedDeleteMemberIds([]);
      setError("");
      return;
    }
    await deleteTagRecord(tag);
  };

  const selectedTag = tags.find((tag) => tag.id === selectedTagId);
  const assignedMembers = members.filter((member) => selectedTagId && member.tagIds.includes(selectedTagId));
  const untaggedMembers = members.filter((member) => !selectedTagId || !member.tagIds.includes(selectedTagId));
  const normalizedMemberSearch = memberSearch.trim().toLowerCase();
  const filteredAssignedMembers = assignedMembers.filter((member) =>
    (memberStageFilter === "all" || member.stage === memberStageFilter) &&
    (!normalizedMemberSearch || `${member.name} ${member.email}`.toLowerCase().includes(normalizedMemberSearch)),
  );
  const normalizedUntaggedSearch = untaggedSearch.trim().toLowerCase();
  const filteredUntaggedMembers = untaggedMembers.filter((member) =>
    (untaggedStageFilter === "all" || member.stage === untaggedStageFilter) &&
    (!normalizedUntaggedSearch || `${member.name} ${member.email}`.toLowerCase().includes(normalizedUntaggedSearch)),
  );
  const selectedAddMember = untaggedMembers.find((member) => member.id === addMemberId);
  const deleteTagMembers = deleteTagTarget
    ? members.filter((member) => member.tagIds.includes(deleteTagTarget.id))
    : [];
  const allDeleteMembersSelected = deleteTagMembers.length > 0 &&
    deleteTagMembers.every((member) => selectedDeleteMemberIds.includes(member.id));
  const colorConflict = tags.find((tag) =>
    tag.id !== editingId && tag.color?.toUpperCase() === color.toUpperCase(),
  );
  const nameConflict = value.trim()
    ? tags.find((tag) => tag.id !== editingId && normalizeTagName(tag.name) === normalizeTagName(value))
    : undefined;
  const tagTotalPages = Math.max(1, Math.ceil(tags.length / entriesPerPage));
  const currentTagPage = Math.min(tagPage, tagTotalPages);
  const visibleTags = tags.slice((currentTagPage - 1) * entriesPerPage, currentTagPage * entriesPerPage);
  const tagPageNumbers = getVisiblePageNumbers(currentTagPage, tagTotalPages);
  const memberTotalPages = Math.max(1, Math.ceil(filteredAssignedMembers.length / entriesPerPage));
  const currentMemberPage = Math.min(memberPage, memberTotalPages);
  const visibleAssignedMembers = filteredAssignedMembers.slice((currentMemberPage - 1) * entriesPerPage, currentMemberPage * entriesPerPage);
  const memberPageNumbers = getVisiblePageNumbers(currentMemberPage, memberTotalPages);
  const updateMemberTag = async (memberId: string, tagId: string | null) => {
    try {
      const member = members.find((item) => item.id === memberId);
      const activeTagIds = new Set(tags.filter((tag) => tag.status === 1).map((tag) => tag.id));
      const current = (member?.tagIds ?? []).filter((id) => activeTagIds.has(id));
      const next = tagId ? [...new Set([...current, tagId])] : current.filter((id) => id !== selectedTagId);
      await updateContact(memberId, { tag_ids: next, tag_id: next[0] ?? null });
      await refresh();
      setAddMemberId("");
      setIsMemberPickerOpen(false);
      setMemberPage(1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to update tag membership."); }
  };

  const removeSelectedDeleteMembers = async () => {
    if (!deleteTagTarget || selectedDeleteMemberIds.length === 0) return;
    const activeTagIds = new Set(tags.filter((tag) => tag.status === 1).map((tag) => tag.id));
    const selectedIds = new Set(selectedDeleteMemberIds);
    try {
      setIsRemovingTagMembers(true);
      setError("");
      for (const member of members.filter((item) => selectedIds.has(item.id) && item.tagIds.includes(deleteTagTarget.id))) {
        const nextTagIds = member.tagIds.filter((id) => id !== deleteTagTarget.id && activeTagIds.has(id));
        await updateContact(member.id, { tag_ids: nextTagIds, tag_id: nextTagIds[0] ?? null });
      }
      await refresh();
      setSelectedDeleteMemberIds([]);
    } catch (reason) {
      await refresh();
      setError(reason instanceof Error ? reason.message : "Unable to remove selected members.");
    } finally {
      setIsRemovingTagMembers(false);
    }
  };

  return (
    <>
      <PageMeta title="Tags | Yatzar Operations" description="Manage workspace tags" />
      <PageBreadcrumb pageTitle="Tags" parent={{ label: "Workspace" }} />
      {error && <p role="alert" className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600">{error}</p>}
      <section className="w-full rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
        <div className="border-b border-gray-200 p-5 dark:border-gray-800">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">Workspace Tags</h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Manage tags for {currentWorkspace?.name ?? "this workspace"}.</p>
        </div>
        <div className="p-5">
          {(canCreate || (canUpdate && editingId !== null)) && <form onSubmit={(event) => { event.preventDefault(); void save(); }} className="flex flex-col gap-2">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input value={value} onChange={(event) => setValue(event.target.value)} className="h-11 min-w-0 flex-1 rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 dark:border-gray-800 dark:text-white/90" placeholder="Enter tag" />
              <div className="flex shrink-0 items-center justify-end gap-2">
                <div ref={colorPickerRef} className="relative">
                  <button
                    type="button"
                    aria-label="Choose tag color"
                    aria-haspopup="dialog"
                    aria-expanded={isColorPickerOpen}
                    onClick={() => setIsColorPickerOpen((open) => !open)}
                    className="flex h-11 items-center gap-2 rounded-lg border border-gray-200 px-2.5 text-sm text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/5"
                  >
                    <span className="size-5 rounded-full border border-black/10 dark:border-white/20" style={{ backgroundColor: color }} />
                    <ChevronDown size={16} aria-hidden="true" />
                  </button>
                  {isColorPickerOpen && (
                    <div
                      role="dialog"
                      aria-label="Choose a tag color"
                      className="absolute end-0 top-full z-30 mt-2 w-64 rounded-lg border border-gray-200 bg-white p-3 shadow-xl dark:border-gray-700 dark:bg-gray-900"
                    >
                      <div className="grid grid-cols-8 gap-2">
                        {tagColorOptions.map((option) => {
                          const unavailable = tags.some((tag) =>
                            tag.id !== editingId && tag.color?.toUpperCase() === option.color,
                          );
                          const selected = color.toUpperCase() === option.color;
                          return (
                            <button
                              key={option.color}
                              type="button"
                              aria-label={`${option.name}${unavailable ? " (already used)" : ""}`}
                              aria-pressed={selected}
                              title={unavailable ? `${option.name} is already in use` : option.name}
                              disabled={unavailable}
                              onClick={() => {
                                setColor(option.color);
                                setIsColorPickerOpen(false);
                              }}
                              className="grid size-5 place-items-center rounded-full border border-black/10 transition enabled:hover:scale-110 enabled:focus-visible:outline-2 enabled:focus-visible:outline-offset-2 enabled:focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-30 dark:border-white/20"
                              style={{ backgroundColor: option.color }}
                            >
                              {unavailable
                                ? <X size={13} className="text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]" aria-hidden="true" />
                                : selected && <Check size={12} className="text-white drop-shadow" aria-hidden="true" />}
                            </button>
                          );
                        })}
                      </div>
                      <label className="relative mt-3 flex cursor-pointer items-center gap-2 border-t border-gray-200 pt-3 text-sm text-gray-700 dark:border-gray-700 dark:text-gray-200">
                        <Palette size={16} className="text-brand-500" aria-hidden="true" />
                        <span>More colors</span>
                        <input
                          type="color"
                          value={color}
                          onChange={(event) => {
                            setColor(event.target.value.toUpperCase());
                            setIsColorPickerOpen(false);
                          }}
                          aria-label="Choose a custom tag color"
                          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                      </label>
                    </div>
                  )}
                </div>
                {editingId && (
                    <button
                      type="button"
                      onClick={clearTagRecordAction}
                    className="h-11 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 dark:border-gray-800 dark:text-gray-300"
                  >
                    Cancel
                    </button>
                )}
                <button
                  type="submit"
                  disabled={!value.trim() || Boolean(nameConflict) || isSaving}
                  className="h-11 shrink-0 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSaving ? "Saving…" : editingId ? "Update" : "Add"}
                </button>
              </div>
            </div>
            {nameConflict && (
              <span role="alert" className="text-xs text-error-600 dark:text-error-400">
                A tag named "{nameConflict.name}" already exists in this workspace.
              </span>
            )}
            {value.trim() && colorConflict && !nameConflict && (
              <span role="alert" className="text-xs text-error-600 dark:text-error-400">
                This color is already used by "{colorConflict.name}". Saving will choose an available color.
              </span>
            )}
          </form>}
          <div className="mt-5 flex items-center justify-between border-b border-gray-100 pb-3 dark:border-gray-800">
            <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">Show
              <select value={entriesPerPage} onChange={(event) => { setEntriesPerPage(Number(event.target.value)); setTagPage(1); setMemberPage(1); }} className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300">
                {[5, 10, 25].map((size) => <option key={size} value={size}>{size}</option>)}
              </select> entries
            </label>
          </div>
          <div role="list" aria-label="Workspace tags" className="space-y-3">
            {visibleTags.map((tag) => {
              const statusLabel = tag.status === 1 ? "Active" : "Inactive";
              const statusClasses = tag.status === 1
                ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400"
                : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300";
              return (
                <article key={tag.id} role="listitem" className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800 dark:bg-[#000]">
                  <div className="min-w-0">
                    <h4 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-gray-800 dark:text-white/90">
                      <TagBadge name={tag.name} color={tag.color} />
                    </h4>
                    <div className="mt-2">
                      {canUpdate ? (
                        <button type="button" onClick={() => void updateTag(tag.id, { status: tag.status === 1 ? 0 : 1 }).then(refresh).catch((e: unknown) => setError(e instanceof Error ? e.message : "Unable to update tag."))} className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusClasses}`}>{statusLabel}</button>
                      ) : (
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusClasses}`}>{statusLabel}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 sm:shrink-0">
                    <Link to={{ pathname: location.pathname, search: recordActionSearch(location.search, "tag_record", tag.id, "view") }} className="rounded-md p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200" aria-label={`View ${tag.name} members`} title="View members"><Eye className="size-4" /></Link>
                    {canUpdate && <Link to={{ pathname: location.pathname, search: recordActionSearch(location.search, "tag_record", tag.id, "edit") }} className="action-icon rounded-md p-2" aria-label={`Edit ${tag.name}`} title="Edit"><EditIcon className="size-4" /></Link>}
                    {canDelete && <button type="button" onClick={() => void handleDeleteTag(tag)} disabled={deletingId === tag.id} className="rounded-md p-2 text-error-500 hover:bg-error-50 disabled:cursor-wait disabled:opacity-50 dark:hover:bg-error-500/10" aria-label={`Delete ${tag.name}`} title={deletingId === tag.id ? "Deleting…" : "Delete"}><TrashIcon className="size-4" /></button>}
                  </div>
                </article>
              );
            })}
            {!visibleTags.length && <p className="rounded-xl border border-gray-200 px-4 py-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">No tags found.</p>}
          </div>
          {tags.length > 0 && (
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm text-gray-500 dark:text-gray-400">
                Total Records <b className="text-gray-800 dark:text-white/90">{tags.length}</b>
              </span>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button type="button" disabled={currentTagPage === 1} onClick={() => setTagPage(currentTagPage - 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:opacity-40 dark:border-gray-800 dark:text-gray-300">Previous</button>
                {tagPageNumbers.map((pageNumber) => (
                  <button key={pageNumber} type="button" onClick={() => setTagPage(pageNumber)} aria-current={currentTagPage === pageNumber ? "page" : undefined} className={`size-9 rounded-lg border text-sm ${currentTagPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"}`}>
                    {pageNumber}
                  </button>
                ))}
                <button type="button" disabled={currentTagPage === tagTotalPages} onClick={() => setTagPage(currentTagPage + 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:opacity-40 dark:border-gray-800 dark:text-gray-300">Next</button>
              </div>
            </div>
          )}
        </div>
      </section>
      {selectedTag && <div role="presentation" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="tag-members-title" className="flex w-full max-w-6xl flex-col overflow-visible rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-dark">
        <header className="flex items-start justify-between gap-4 border-b border-gray-200 p-5 dark:border-gray-800">
          <div>
            <h3 id="tag-members-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">{selectedTag.name} members</h3>
          </div>
          <button type="button" onClick={clearTagRecordAction} aria-label="Close tag members" className="rounded-lg border border-transparent p-2 text-gray-500 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:text-gray-400 dark:hover:border-red-500/40 dark:hover:bg-red-500/15 dark:hover:text-red-300"><X size={18} /></button>
        </header>
        <div className="p-5">
        <div className="grid gap-5 xl:grid-cols-2">
          <section className="min-w-0 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
            <div className="flex items-start justify-between gap-3">
              <div><h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">Tagged members</h4><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{filteredAssignedMembers.length} of {assignedMembers.length} members</p></div>
              <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-600 dark:bg-brand-500/10 dark:text-brand-400">{assignedMembers.length}</span>
            </div>
            <label className="mt-3 flex w-fit items-center gap-2 text-sm text-gray-500 dark:text-gray-400">Show
              <select value={entriesPerPage} onChange={(event) => { setEntriesPerPage(Number(event.target.value)); setMemberPage(1); setTagPage(1); }} className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300">
                {[5, 10, 25].map((size) => <option key={size} value={size}>{size}</option>)}
              </select> entries
            </label>
            <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <label className="relative block">
                <span className="sr-only">Search tagged members</span>
                <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input value={memberSearch} onChange={(event) => { setMemberSearch(event.target.value); setMemberPage(1); }} placeholder="Search name or email" className="h-10 w-full rounded-lg border border-gray-200 bg-transparent ps-9 pe-3 text-sm text-gray-800 outline-none focus:border-brand-300 dark:border-gray-700 dark:text-white/90" />
              </label>
              <label className="sr-only" htmlFor="tagged-member-stage">Filter tagged members by type</label>
              <select id="tagged-member-stage" value={memberStageFilter} onChange={(event) => { setMemberStageFilter(event.target.value as MemberStageFilter); setMemberPage(1); }} className="h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 dark:border-gray-700 dark:bg-[#000] dark:text-gray-300">
                {memberStageFilters.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}
              </select>
            </div>
            <div className="custom-scrollbar mt-4 max-h-80 overflow-y-auto overscroll-contain rounded-lg border border-gray-200 dark:border-gray-800">
              {visibleAssignedMembers.map((member) => <div key={member.id} className="flex items-center justify-between gap-3 border-b border-gray-100 px-3 py-3 last:border-b-0 dark:border-gray-800">
                <span className="min-w-0"><b className="block truncate text-sm text-gray-800 dark:text-white/90">{member.name}</b><span className="block truncate text-xs text-gray-500 dark:text-gray-400">{member.stage} · {member.email || "No email"}</span></span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {hasPermission(user, memberRoute[member.stage].permission, "update") && <button type="button" onClick={() => editTaggedMember(member)} className="action-icon inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs dark:border-gray-700"><EditIcon className="size-3.5" />Edit</button>}
                  <button type="button" onClick={() => void updateMemberTag(member.id, null)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 dark:border-gray-700 dark:hover:bg-red-500/10">Remove</button>
                </div>
              </div>)}
              {filteredAssignedMembers.length === 0 && <p className="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">{assignedMembers.length ? "No tagged members match these filters." : "No people are assigned to this tag yet."}</p>}
            </div>
            {filteredAssignedMembers.length > 0 && <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <span className="me-auto text-sm text-gray-500 dark:text-gray-400">Showing {visibleAssignedMembers.length} of {filteredAssignedMembers.length} members</span>
              <button type="button" disabled={currentMemberPage === 1} onClick={() => setMemberPage(currentMemberPage - 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:opacity-40 dark:border-gray-800 dark:text-gray-300">Previous</button>
              {memberPageNumbers.map((pageNumber) => <button key={pageNumber} type="button" onClick={() => setMemberPage(pageNumber)} aria-current={currentMemberPage === pageNumber ? "page" : undefined} className={`size-9 rounded-lg border text-sm ${currentMemberPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"}`}>{pageNumber}</button>)}
              <button type="button" disabled={currentMemberPage === memberTotalPages} onClick={() => setMemberPage(currentMemberPage + 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:opacity-40 dark:border-gray-800 dark:text-gray-300">Next</button>
            </div>}
          </section>

          <section className="min-w-0 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
            <div className="flex items-start justify-between gap-3">
              <div><h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">Add members</h4><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Search by name or email. Members can belong to multiple tags.</p></div>
              <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 dark:bg-white/5 dark:text-gray-300">{untaggedMembers.length}</span>
            </div>
            <div className="relative mt-4">
              <button type="button" aria-haspopup="dialog" aria-expanded={isMemberPickerOpen} aria-controls="untagged-member-picker" onClick={() => setIsMemberPickerOpen((open) => !open)} className="flex h-11 w-full items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 text-left text-sm text-gray-700 hover:border-brand-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-gray-700 dark:bg-[#000] dark:text-gray-300">
                <span className={selectedAddMember ? "truncate text-gray-800 dark:text-white/90" : "text-gray-500"}>{selectedAddMember ? `${selectedAddMember.name} · ${selectedAddMember.stage}` : "Select an untagged member"}</span>
                <ChevronDown size={16} className={`shrink-0 transition-transform ${isMemberPickerOpen ? "rotate-180" : ""}`} />
              </button>
              {isMemberPickerOpen && <div id="untagged-member-picker" role="dialog" aria-label="Search untagged members" className="absolute inset-x-0 top-full z-[60] mt-2 max-h-[min(24rem,calc(90vh-18rem))] overflow-y-auto rounded-xl border border-gray-200 bg-white p-3 shadow-xl dark:border-gray-700 dark:bg-[#000]">
                <label className="relative block">
                  <span className="sr-only">Search untagged members</span>
                  <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input autoFocus value={untaggedSearch} onChange={(event) => setUntaggedSearch(event.target.value)} placeholder="Search name or email" className="h-10 w-full rounded-lg border border-gray-200 bg-transparent ps-9 pe-3 text-sm text-gray-800 outline-none focus:border-brand-300 dark:border-gray-700 dark:text-white/90" />
                </label>
                <label className="sr-only" htmlFor="untagged-member-stage">Filter untagged members by type</label>
                <select id="untagged-member-stage" value={untaggedStageFilter} onChange={(event) => setUntaggedStageFilter(event.target.value as MemberStageFilter)} className="mt-2 h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 dark:border-gray-700 dark:bg-[#000] dark:text-gray-300">
                  {memberStageFilters.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}
                </select>
                <div role="listbox" aria-label="Available members" className="custom-scrollbar mt-2 max-h-60 overflow-y-auto overscroll-contain rounded-lg border border-gray-100 dark:border-gray-800">
                  {filteredUntaggedMembers.map((member) => <button key={member.id} type="button" role="option" aria-selected={addMemberId === member.id} onClick={() => { setAddMemberId(member.id); setIsMemberPickerOpen(false); }} className={`block w-full border-b border-gray-100 px-3 py-2.5 text-left last:border-b-0 hover:bg-brand-50 dark:border-gray-800 dark:hover:bg-white/5 ${addMemberId === member.id ? "bg-brand-50 dark:bg-brand-500/10" : ""}`}>
                    <span className="block truncate text-sm font-medium text-gray-800 dark:text-white/90">{member.name}</span>
                    <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">{member.stage} · {member.email || "No email"}</span>
                  </button>)}
                  {filteredUntaggedMembers.length === 0 && <p className="px-3 py-7 text-center text-sm text-gray-500 dark:text-gray-400">{untaggedMembers.length ? "No available members match these filters." : "Everyone already has this tag."}</p>}
                </div>
              </div>}
            </div>
            <button type="button" disabled={!addMemberId} onClick={() => void updateMemberTag(addMemberId, selectedTag.id)} className="mt-3 h-11 w-full rounded-lg bg-brand-500 px-5 text-sm font-medium text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50">{selectedAddMember ? `Add ${selectedAddMember.name}` : "Add member"}</button>
            <p className="mt-3 text-xs leading-5 text-gray-500 dark:text-gray-400">Choose a lead, customer, or contact that does not currently have a tag.</p>
          </section>
        </div>
        </div>
        </section>
      </div>}
      {deleteTagTarget && <div role="presentation" className="fixed inset-0 z-[70] grid place-items-center bg-black/50 p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="delete-tag-title" className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-dark">
          <header className="flex items-start justify-between gap-4 border-b border-gray-200 p-5 dark:border-gray-800">
            <div>
              <h3 id="delete-tag-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">Delete {deleteTagTarget.name}</h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Remove all assigned people before deleting this tag.</p>
            </div>
            <button type="button" onClick={() => setDeleteTagTarget(null)} aria-label="Close delete tag dialog" className="rounded-lg border border-transparent p-2 text-gray-500 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:text-gray-400 dark:hover:border-red-500/40 dark:hover:bg-red-500/15 dark:hover:text-red-300"><X size={18} /></button>
          </header>
          {error && <p role="alert" className="mx-5 mt-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600">{error}</p>}
          <div className="min-h-0 overflow-y-auto p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{deleteTagMembers.length} attached {deleteTagMembers.length === 1 ? "person" : "people"}</p>
              {deleteTagMembers.length > 0 && <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                <input type="checkbox" checked={allDeleteMembersSelected} onChange={(event) => setSelectedDeleteMemberIds(event.target.checked ? deleteTagMembers.map((member) => member.id) : [])} className="size-4 rounded border-gray-300 text-brand-500 focus:ring-brand-500" />
                Select all
              </label>}
            </div>
            <div className="max-h-72 overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-800">
              {deleteTagMembers.map((member) => <label key={member.id} className="flex cursor-pointer items-center gap-3 border-b border-gray-100 px-3 py-3 last:border-b-0 dark:border-gray-800">
                <input type="checkbox" checked={selectedDeleteMemberIds.includes(member.id)} onChange={(event) => setSelectedDeleteMemberIds((current) => event.target.checked ? [...new Set([...current, member.id])] : current.filter((id) => id !== member.id))} className="size-4 shrink-0 rounded border-gray-300 text-brand-500 focus:ring-brand-500" />
                <span className="min-w-0"><b className="block truncate text-sm text-gray-800 dark:text-white/90">{member.name}</b><span className="block truncate text-xs text-gray-500 dark:text-gray-400">{member.stage} · {member.email || "No email"}</span></span>
              </label>)}
              {deleteTagMembers.length === 0 && <p className="px-4 py-6 text-center text-sm text-gray-500 dark:text-gray-400">All people have been removed. You can delete this tag now.</p>}
            </div>
          </div>
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 p-5 dark:border-gray-800">
            <button type="button" onClick={() => void removeSelectedDeleteMembers()} disabled={selectedDeleteMemberIds.length === 0 || isRemovingTagMembers} className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5">{isRemovingTagMembers ? "Removing…" : `Remove selected${selectedDeleteMemberIds.length ? ` (${selectedDeleteMemberIds.length})` : ""}`}</button>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setDeleteTagTarget(null)} className="h-10 rounded-lg border border-gray-200 px-4 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300">Cancel</button>
              <button type="button" onClick={() => void deleteTagRecord(deleteTagTarget)} disabled={deleteTagMembers.length > 0 || deletingId === deleteTagTarget.id} className="h-10 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50">Delete tag</button>
            </div>
          </footer>
        </section>
      </div>}
    </>
  );
}
