import { createTag, deleteTag, listTags, updateTag, type Tag } from "@/api/tags";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { useWorkspace } from "@/context/WorkspaceContext";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { EditIcon, TrashIcon } from "@/icons";
import { useEffect, useState } from "react";
import { getVisiblePageNumbers } from "@/utils/pagination";
import { listContacts, updateContact } from "@/api/contacts";
import { listLeads } from "@/api/leads";
import { listCustomers } from "@/api/customers";

type TagMember = { id: string; name: string; email: string; stage: string; tagId: string | null };

export default function Tags() {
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

  const refresh = async () => {
    if (!currentWorkspace?.id) {
      setTags([]);
      return;
    }
    try {
      setTags(await listTags(true));
      const [contacts, leads, customers] = await Promise.all([listContacts(), listLeads(), listCustomers()]);
      setMembers([
        ...contacts.map((item) => ({ id: item.id, name: `${item.first_name ?? ""} ${item.last_name ?? ""}`.trim() || item.email || "Unnamed", email: item.email ?? "", stage: "Contact", tagId: item.tag_id })),
        ...leads.map((item) => ({ id: item.id, name: `${item.firstName} ${item.lastName}`.trim() || item.email || "Unnamed", email: item.email, stage: "Lead", tagId: item.tagId || null })),
        ...customers.map((item) => ({ id: item.id, name: `${item.firstName} ${item.lastName}`.trim() || item.email || "Unnamed", email: item.email, stage: "Customer", tagId: item.tagId || null })),
      ]);
      setError("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load tags.");
    }
  };

  useEffect(() => {
    void refresh();
  }, [currentWorkspace?.id]);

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
  const tagTotalPages = Math.max(1, Math.ceil(tags.length / entriesPerPage));
  const currentTagPage = Math.min(tagPage, tagTotalPages);
  const visibleTags = tags.slice((currentTagPage - 1) * entriesPerPage, currentTagPage * entriesPerPage);
  const tagPageNumbers = getVisiblePageNumbers(currentTagPage, tagTotalPages);
  const memberTotalPages = Math.max(1, Math.ceil(assignedMembers.length / entriesPerPage));
  const currentMemberPage = Math.min(memberPage, memberTotalPages);
  const visibleAssignedMembers = assignedMembers.slice((currentMemberPage - 1) * entriesPerPage, currentMemberPage * entriesPerPage);
  const memberPageNumbers = getVisiblePageNumbers(currentMemberPage, memberTotalPages);
  const updateMemberTag = async (memberId: string, tagId: string | null) => {
    try {
      await updateContact(memberId, { tag_id: tagId });
      await refresh();
      setAddMemberId("");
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
          <div className="mt-5 divide-y divide-gray-100 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
            {visibleTags.map((tag) => <div key={tag.id} className={`flex items-center justify-between gap-3 px-4 py-3 ${selectedTagId === tag.id ? "bg-brand-50 dark:bg-brand-500/10" : ""}`}>
              <button type="button" onClick={() => { setSelectedTagId(tag.id); setMemberPage(1); }} className="text-left text-sm text-gray-700 dark:text-gray-300">{tag.name}</button>
              <div className="flex items-center gap-1">
                {canUpdate && <button type="button" onClick={() => void updateTag(tag.id, { status: tag.status === 1 ? 0 : 1 }).then(refresh).catch((e: unknown) => setError(e instanceof Error ? e.message : "Unable to update tag."))} className={`mr-2 rounded-full px-2.5 py-1 text-xs ${tag.status === 1 ? "bg-success-50 text-success-600" : "bg-gray-100 text-gray-500"}`}>{tag.status === 1 ? "Active" : "Inactive"}</button>}
                {canUpdate && <button type="button" onClick={() => { setValue(tag.name); setEditingId(tag.id); }} className="rounded-md p-1.5 text-brand-500" aria-label={`Edit ${tag.name}`}><EditIcon className="size-4" /></button>}
                {canDelete && <button type="button" onClick={() => void deleteTag(tag.id).then(refresh).catch((e: unknown) => setError(e instanceof Error ? e.message : "Unable to delete tag."))} className="rounded-md p-1.5 text-error-500" aria-label={`Delete ${tag.name}`}><TrashIcon className="size-4" /></button>}
              </div>
            </div>)}
          </div>
          {tags.length > 0 && (
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm text-gray-500 dark:text-gray-400">
                Total Records <b className="text-gray-800 dark:text-white/90">{tags.length}</b>
              </span>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                  Show
                  <select
                    value={entriesPerPage}
                    onChange={(event) => {
                      setEntriesPerPage(Number(event.target.value));
                      setTagPage(1);
                      setMemberPage(1);
                    }}
                    className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-gray-700 dark:border-gray-800 dark:text-gray-300"
                  >
                    {[5, 10, 25].map((size) => <option key={size} value={size}>{size}</option>)}
                  </select>
                  entries
                </label>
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
      {selectedTag && <section className="mt-5 rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
        <header className="border-b border-gray-200 p-5 dark:border-gray-800"><h3 className="text-lg font-semibold">{selectedTag.name} members</h3><p className="mt-1 text-sm text-gray-500">Contacts, leads, and customers currently assigned to this workspace tag.</p></header>
        <div className="flex flex-col gap-3 p-5 sm:flex-row"><select value={addMemberId} onChange={(event) => setAddMemberId(event.target.value)} className="h-11 flex-1 rounded-lg border border-gray-200 bg-transparent px-3 text-sm"><option value="">Add an untagged person</option>{untaggedMembers.map((member) => <option key={member.id} value={member.id}>{member.name} · {member.stage}</option>)}</select><button type="button" disabled={!addMemberId} onClick={() => void updateMemberTag(addMemberId, selectedTag.id)} className="h-11 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white disabled:opacity-50">Add</button></div>
        <div className="mx-5 mb-5 divide-y divide-gray-100 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">{visibleAssignedMembers.map((member) => <div key={member.id} className="flex items-center justify-between gap-4 px-4 py-3"><span><b className="block text-sm">{member.name}</b><span className="text-xs text-gray-500">{member.stage} · {member.email}</span></span><button type="button" onClick={() => void updateMemberTag(member.id, null)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-red-600">Remove</button></div>)}{assignedMembers.length === 0 && <p className="px-4 py-5 text-sm text-gray-500">No people assigned to this tag.</p>}</div>
        {assignedMembers.length > 0 && (
          <div className="mx-5 mb-5 flex flex-wrap items-center justify-end gap-2">
            <span className="me-auto text-sm text-gray-500 dark:text-gray-400">
              Total Records <b className="text-gray-800 dark:text-white/90">{assignedMembers.length}</b>
            </span>
            <button type="button" disabled={currentMemberPage === 1} onClick={() => setMemberPage(currentMemberPage - 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:opacity-40 dark:border-gray-800 dark:text-gray-300">Previous</button>
            {memberPageNumbers.map((pageNumber) => (
              <button key={pageNumber} type="button" onClick={() => setMemberPage(pageNumber)} aria-current={currentMemberPage === pageNumber ? "page" : undefined} className={`size-9 rounded-lg border text-sm ${currentMemberPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"}`}>
                {pageNumber}
              </button>
            ))}
            <button type="button" disabled={currentMemberPage === memberTotalPages} onClick={() => setMemberPage(currentMemberPage + 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:opacity-40 dark:border-gray-800 dark:text-gray-300">Next</button>
          </div>
        )}
      </section>}
    </>
  );
}
