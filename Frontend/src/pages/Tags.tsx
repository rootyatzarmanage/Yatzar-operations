import { createTag, deleteTag, listTags, updateTag, type Tag } from "@/api/tags";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { useWorkspace } from "@/context/WorkspaceContext";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { EditIcon, TrashIcon } from "@/icons";
import { ChevronDown, Eye, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { getVisiblePageNumbers } from "@/utils/pagination";
import { listContacts, updateContact } from "@/api/contacts";
import { listLeads } from "@/api/leads";
import { listCustomers } from "@/api/customers";

type TagMember = { id: string; name: string; email: string; stage: "Contact" | "Lead" | "Customer"; tagId: string | null };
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [members, setMembers] = useState<TagMember[]>([]);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [addMemberId, setAddMemberId] = useState("");
  const [tagPage, setTagPage] = useState(1);
  const [memberPage, setMemberPage] = useState(1);
  const [entriesPerPage, setEntriesPerPage] = useState(5);
  const [memberSearch, setMemberSearch] = useState("");
  const [memberStageFilter, setMemberStageFilter] = useState<MemberStageFilter>("all");
  const [untaggedSearch, setUntaggedSearch] = useState("");
  const [untaggedStageFilter, setUntaggedStageFilter] = useState<MemberStageFilter>("all");
  const [isMemberPickerOpen, setIsMemberPickerOpen] = useState(false);
  const memberPickerRef = useRef<HTMLDivElement>(null);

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
      setTags(await listTags(true));
      const [contacts, leads, customers] = await Promise.all([listContacts(), listLeads(), listCustomers()]);
      setMembers([
        ...contacts.map((item): TagMember => ({ id: item.id, name: `${item.first_name ?? ""} ${item.last_name ?? ""}`.trim() || item.email || "Unnamed", email: item.email ?? "", stage: "Contact", tagId: item.tag_id })),
        ...leads.map((item): TagMember => ({ id: item.id, name: `${item.firstName} ${item.lastName}`.trim() || item.email || "Unnamed", email: item.email, stage: "Lead", tagId: item.tagId || null })),
        ...customers.map((item): TagMember => ({ id: item.id, name: `${item.firstName} ${item.lastName}`.trim() || item.email || "Unnamed", email: item.email, stage: "Customer", tagId: item.tagId || null })),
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
    if (!isMemberPickerOpen) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!memberPickerRef.current?.contains(event.target as Node)) setIsMemberPickerOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMemberPickerOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isMemberPickerOpen]);

  useEffect(() => {
    if (!selectedTagId) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedTagId(null);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [selectedTagId]);

  useEffect(() => {
    const requestedTagId = (location.state as { openTagId?: unknown } | null)?.openTagId;
    if (typeof requestedTagId !== "string" || !tags.some((tag) => tag.id === requestedTagId)) return;
    openTagMembers(requestedTagId);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate, tags]);

  const save = async () => {
    const name = value.trim();
    if (!name || !currentWorkspace?.id) return;
    try {
      if (editingId) await updateTag(editingId, { name });
      else await createTag(name, currentWorkspace.id);
      setValue("");
      setEditingId(null);
      setTagPage(1);
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to save tag.");
    }
  };

  const selectedTag = tags.find((tag) => tag.id === selectedTagId);
  const assignedMembers = members.filter((member) => member.tagId === selectedTagId);
  const untaggedMembers = members.filter((member) => !member.tagId);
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
      await updateContact(memberId, { tag_id: tagId });
      await refresh();
      setAddMemberId("");
      setIsMemberPickerOpen(false);
      setMemberPage(1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to update tag membership."); }
  };

  return (
    <>
      <PageMeta title="Tags | Yatzar Operations" description="Manage workspace tags" />
      <PageBreadcrumb pageTitle="Tags" parent={{ label: "Workspace" }} />
      {error && <p role="alert" className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600">{error}</p>}
      <section className="w-full rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
        <div className="border-b border-gray-200 p-5 dark:border-gray-800">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">Workspace tags</h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Manage tags for {currentWorkspace?.name ?? "this workspace"}.</p>
        </div>
        <div className="p-5">
          {(canCreate || (canUpdate && editingId !== null)) && <form onSubmit={(event) => { event.preventDefault(); void save(); }} className="flex flex-col gap-3 sm:flex-row">
            <input value={value} onChange={(event) => setValue(event.target.value)} className="h-11 min-w-0 flex-1 rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 dark:border-gray-800 dark:text-white/90" placeholder="Enter tag" />
            <button type="submit" className="h-11 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600">{editingId ? "Update" : "Add"}</button>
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
                    <h4 className="truncate text-sm font-semibold text-gray-800 dark:text-white/90">{tag.name}</h4>
                    <div className="mt-2">
                      {canUpdate ? (
                        <button type="button" onClick={() => void updateTag(tag.id, { status: tag.status === 1 ? 0 : 1 }).then(refresh).catch((e: unknown) => setError(e instanceof Error ? e.message : "Unable to update tag."))} className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusClasses}`}>{statusLabel}</button>
                      ) : (
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusClasses}`}>{statusLabel}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 sm:shrink-0">
                    <button type="button" onClick={() => openTagMembers(tag.id)} className="rounded-md p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-white/90" aria-label={`View ${tag.name} members`} title="View members"><Eye className="size-4" /></button>
                    {canUpdate && <button type="button" onClick={() => { setValue(tag.name); setEditingId(tag.id); }} className="rounded-md p-2 text-brand-500 hover:bg-brand-50 dark:hover:bg-brand-500/10" aria-label={`Edit ${tag.name}`} title="Edit"><EditIcon className="size-4" /></button>}
                    {canDelete && <button type="button" onClick={() => void deleteTag(tag.id).then(refresh).catch((e: unknown) => setError(e instanceof Error ? e.message : "Unable to delete tag."))} className="rounded-md p-2 text-error-500 hover:bg-error-50 dark:hover:bg-error-500/10" aria-label={`Delete ${tag.name}`} title="Delete"><TrashIcon className="size-4" /></button>}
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
      {selectedTag && <div role="presentation" onMouseDown={() => setSelectedTagId(null)} className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="tag-members-title" onMouseDown={(event) => event.stopPropagation()} className="flex w-full max-w-6xl flex-col overflow-visible rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-dark">
        <header className="flex items-start justify-between gap-4 border-b border-gray-200 p-5 dark:border-gray-800">
          <div>
            <h3 id="tag-members-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">{selectedTag.name} members</h3>
          </div>
          <button type="button" onClick={() => setSelectedTagId(null)} aria-label="Close tag members" className="rounded-lg border border-transparent p-2 text-gray-500 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:text-gray-400 dark:hover:border-red-500/40 dark:hover:bg-red-500/15 dark:hover:text-red-300"><X size={18} /></button>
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
                  {hasPermission(user, memberRoute[member.stage].permission, "update") && <button type="button" onClick={() => editTaggedMember(member)} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-brand-600 hover:bg-brand-50 dark:border-gray-700 dark:text-brand-400 dark:hover:bg-brand-500/10"><EditIcon className="size-3.5" />Edit</button>}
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
              <div><h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">Add untagged members</h4><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Search by name or email and select someone to add.</p></div>
              <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 dark:bg-white/5 dark:text-gray-300">{untaggedMembers.length}</span>
            </div>
            <div ref={memberPickerRef} className="relative mt-4">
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
                <div role="listbox" aria-label="Untagged members" className="custom-scrollbar mt-2 max-h-60 overflow-y-auto overscroll-contain rounded-lg border border-gray-100 dark:border-gray-800">
                  {filteredUntaggedMembers.map((member) => <button key={member.id} type="button" role="option" aria-selected={addMemberId === member.id} onClick={() => { setAddMemberId(member.id); setIsMemberPickerOpen(false); }} className={`block w-full border-b border-gray-100 px-3 py-2.5 text-left last:border-b-0 hover:bg-brand-50 dark:border-gray-800 dark:hover:bg-white/5 ${addMemberId === member.id ? "bg-brand-50 dark:bg-brand-500/10" : ""}`}>
                    <span className="block truncate text-sm font-medium text-gray-800 dark:text-white/90">{member.name}</span>
                    <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">{member.stage} · {member.email || "No email"}</span>
                  </button>)}
                  {filteredUntaggedMembers.length === 0 && <p className="px-3 py-7 text-center text-sm text-gray-500 dark:text-gray-400">{untaggedMembers.length ? "No untagged members match these filters." : "Everyone already has a tag."}</p>}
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
    </>
  );
}
