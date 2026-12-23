import { ArrowUpRight, Check, ChevronRight, Eye, Minus, Search, ShieldCheck, UsersRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { getStorageFileUrl } from "@/api/storage";
import {
  addWorkspaceTeamMember, getWorkspaceTeam, removeWorkspaceTeamMember, updateWorkspaceTeamPermissions,
  type WorkspaceTeam as TeamData, type WorkspaceTeamMember, type WorkspaceTeamPermissionChanges,
} from "@/api/workspaces";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { useWorkspace } from "@/context/WorkspaceContext";

const panelClass = "min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-theme-xs dark:border-gray-800 dark:bg-gray-900";
const headerClass = "border-b border-gray-200 px-4 py-4 sm:px-5 dark:border-gray-800";
const inputClass = "h-9 w-full rounded-lg border border-gray-200 bg-white ps-9 pe-3 text-sm text-gray-800 outline-none placeholder:text-gray-500 focus:border-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder:text-gray-400";

const buttonClass = "rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:hover:bg-white/5";
const primaryClass = "rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50";

const actions = [
  { key: "view", label: "View" },
  { key: "create", label: "Create" },
  { key: "update", label: "Update" },
  { key: "delete", label: "Delete" },
] as const;

const visibilityLabels = {
  individual: "Individual visibility",
  all: "All records visible",
  other: "Selected members’ records visible",
};

function TeamSearch({ label, value, onChange, disabled = false }: {
  label: string; value: string; onChange: (value: string) => void; disabled?: boolean;
}) {
  return <div className="relative w-full">
    <Search size={15} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
    <input type="search" aria-label={label} placeholder={label} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className={inputClass} />
  </div>;
}

function MemberAvatar({ member }: { member: WorkspaceTeamMember }) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const initials = member.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-sky-100 text-xs font-semibold text-sky-800 dark:bg-sky-500/20 dark:text-sky-200">
    {member.photo && member.photo !== failedPhoto
      ? <img src={getStorageFileUrl(member.photo)} alt="" className="size-full object-cover" onError={() => setFailedPhoto(member.photo)} />
      : <span aria-hidden="true">{initials}</span>}
  </span>;
}

function TeamDirectory({ workspaceId }: { workspaceId: string }) {
  const { user } = useAuth();
  const [data, setData] = useState<TeamData>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [memberSearch, setMemberSearch] = useState("");
  const [moduleSearch, setModuleSearch] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const permissionPanel = useRef<HTMLElement>(null);
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState("");
  const [removingId, setRemovingId] = useState("");
  const [changes, setChanges] = useState<WorkspaceTeamPermissionChanges | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const canAdd = hasPermission(user, "Workspace Team", "create");
  const canRemove = hasPermission(user, "Workspace Team", "delete");
  const canInspectTeam = hasPermission(user, "Workspace Team", "update") && hasPermission(user, "App Permission");

  const runAction = async (action: () => Promise<null>, onSuccess: () => void) => {
    setSaving(true);
    setActionError("");
    try {
      await action();
      onSuccess();
      setData(undefined);
      setRetry((value) => value + 1);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Unable to update the workspace team.");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void getWorkspaceTeam(workspaceId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load the workspace team.");
      });
    return () => controller.abort();
  }, [workspaceId, retry]);

  if (error) return <section className={`${panelClass} flex flex-wrap items-center justify-between gap-3 p-4`}>
    <p role="alert" className="text-sm text-error-700 dark:text-error-300">{error}</p>
    <button type="button" onClick={() => { setError(""); setRetry((value) => value + 1); }}
      className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-medium hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-white/5">Retry</button>
  </section>;

  if (!data) return <p role="status" className={`${panelClass} p-4 text-sm text-gray-600 dark:text-gray-400`}>Loading workspace team…</p>;

  const roles = new Map(data.roles.map((role) => [role.id, role]));
  const query = memberSearch.trim().toLowerCase();
  const members = data.members.filter((member) => {
    const role = member.role_id ? roles.get(member.role_id) : undefined;
    const status = member.employment_status?.trim() || (member.is_active ? "Active" : "Inactive");
    return [member.name, member.email, role?.name ?? "No role", status].some((value) => value.toLowerCase().includes(query));
  });
  const inactiveCount = data.members.filter((item) =>
    !item.is_active || Boolean(item.employment_status && item.employment_status.trim().toLowerCase() !== "active"),
  ).length;
  const member = canInspectTeam
    ? members.find(({ user_id }) => user_id === selectedId) ?? members[0]
    : members.find(({ user_id }) => user_id === user?.id);
  const role = member?.role_id ? roles.get(member.role_id) : undefined;
  const modules = (role?.permissions ?? []).filter(({ menu }) => menu.toLowerCase().includes(moduleSearch.trim().toLowerCase()));

  const canInspectMember = member && (canInspectTeam || member.user_id === user?.id);
  const editing = changes !== null && Boolean(role?.editable);

  return <div className="space-y-4">
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-sky-100 bg-gradient-to-r from-sky-50 via-white to-white px-4 py-4 shadow-theme-xs sm:px-5 dark:border-sky-500/20 dark:from-sky-500/10 dark:via-gray-900 dark:to-gray-900">
      <div>
        <p className="text-sm font-semibold text-gray-900 dark:text-white">Workspace directory</p>
        <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">Members and their access for this workspace</p>
      </div>
      <div className="flex items-center gap-2 text-xs">
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">{data.members.length - inactiveCount} active</span>
        {inactiveCount > 0 && <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">{inactiveCount} inactive</span>}
      </div>
    </section>
    <div className={`grid items-start gap-4 xl:gap-5 ${canInspectMember ? "xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]" : ""}`}>
    {actionError && <p role="alert" className="rounded-lg bg-error-50 px-4 py-3 text-sm text-error-700 xl:col-span-full dark:bg-error-500/10 dark:text-error-300">{actionError}</p>}
    <section aria-labelledby="workspace-members-title" className={panelClass}>
      <header className={`${headerClass} space-y-3`}>
        <div className="flex items-center justify-between gap-2">
          <h3 id="workspace-members-title" className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
            <UsersRound size={17} aria-hidden="true" className="text-sky-700 dark:text-sky-300" /> Workspace members
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs tabular-nums text-gray-600 dark:text-gray-400">
              {query ? `${members.length} of ${data.members.length}` : data.members.length} {data.members.length === 1 ? "member" : "members"}
            </span>
            {canAdd && <button type="button" className={primaryClass} disabled={saving || editing || adding}
              onClick={() => { setAdding(true); setActionError(""); }}>Add member</button>}
          </div>
        </div>
        {data.members.length > 0 && <TeamSearch label="Search members" value={memberSearch} disabled={editing} onChange={setMemberSearch} />}
        {adding && <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault();
          void runAction(() => addWorkspaceTeamMember(workspaceId, email.trim()), () => {
            setAdding(false);
            setEmail("");
          });
        }}>
          <label className="min-w-40 flex-1 text-xs font-medium">Account sign-in email
            <input type="email" required autoFocus value={email} onChange={(event) => setEmail(event.target.value)}
              className="mt-1 block h-9 w-full rounded-lg border border-gray-200 px-3 text-sm dark:border-gray-700" />
          </label>
          <button type="submit" className={primaryClass} disabled={saving}>Add</button>
          <button type="button" className={buttonClass} disabled={saving} onClick={() => { setAdding(false); setActionError(""); }}>Cancel</button>
        </form>}
      </header>

      {members.length ? <div className="max-h-[min(34rem,65dvh)] overflow-auto">
        <table className="w-full text-start text-sm">
          <thead className="sticky top-0 z-10 bg-gray-50 text-start text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">
            <tr>
              <th scope="col" className="px-4 py-2.5 text-start font-medium sm:px-5">Member</th>
              <th scope="col" className="px-3 py-2.5 text-start font-medium sm:pe-5">Role</th>
              <th scope="col" className="px-2 py-2.5 text-start font-medium">Status</th>
              {canRemove && <th scope="col" className="px-3 py-2.5 text-end font-medium">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {members.map((item) => {
              const canSelect = canInspectTeam || item.user_id === user?.id;
              const active = canSelect && item.user_id === member?.user_id;
              const memberRole = item.role_id ? roles.get(item.role_id) : undefined;
              const employed = item.employment_status?.trim().toLowerCase() === "active";
              const isMemberActive = item.is_active && (!item.employment_status || employed);
              return <tr key={item.user_id} className={active ? "bg-sky-50/80 dark:bg-sky-500/10" : "hover:bg-gray-50 dark:hover:bg-white/5"}>
                <td className="min-w-0 p-0">
                  <button type="button" aria-pressed={canSelect ? active : undefined}
                    aria-label={canSelect ? `View permissions for ${item.name}` : undefined}
                    disabled={!canSelect || saving || editing}
                    onClick={() => {
                      setSelectedId(item.user_id);
                      setModuleSearch("");
                      if (!window.matchMedia("(min-width: 80rem)").matches) {
                        permissionPanel.current?.focus({ preventScroll: true });
                        permissionPanel.current?.scrollIntoView({ block: "start" });
                      }
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-3 text-start focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 sm:px-5">
                    <MemberAvatar member={item} />
                    <span className="min-w-0">
                      <span className="block break-words font-medium text-gray-900 dark:text-white">
                        {item.name}{item.user_id === user?.id && <span className="ms-2 text-xs font-normal text-sky-700 dark:text-sky-300">You</span>}
                      </span>
                      <span className="block text-xs break-all text-gray-600 dark:text-gray-400">{item.email}</span>
                    </span>
                  </button>
                </td>
                <td className="px-3 py-3 text-xs text-gray-700 dark:text-gray-300 sm:pe-5">
                  <div className="flex items-center justify-between gap-1 sm:gap-2">
                    <span className="min-w-0 break-words">{canSelect ? memberRole?.name ?? "No role" : "—"}</span>
                    {active && <ChevronRight size={14} aria-hidden="true" className="hidden shrink-0 text-sky-700 sm:block dark:text-sky-300" />}
                  </div>
                </td>
                <td className="px-2 py-3">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium ${isMemberActive
                    ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300"
                    : "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"}`}>
                    <span className={`size-1.5 rounded-full ${isMemberActive ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden="true" />
                    {isMemberActive ? "Active" : "Inactive"}
                  </span>
                </td>
                {canRemove && <td className="px-3 py-3 text-end">
                  {item.user_id !== user?.id && (removingId === item.user_id
                    ? <div className="flex flex-wrap justify-end gap-1">
                      <button type="button" className={`${buttonClass} text-error-700`} disabled={saving}
                        onClick={() => void runAction(() => removeWorkspaceTeamMember(workspaceId, item.user_id), () => setRemovingId(""))}>
                        Confirm removal
                      </button>
                      <button type="button" className={buttonClass} disabled={saving} onClick={() => setRemovingId("")}>Cancel</button>
                    </div>
                    : <button type="button" className={`${buttonClass} text-error-700`} disabled={saving || editing}
                      aria-label={`Remove ${item.name} from workspace`} onClick={() => { setRemovingId(item.user_id); setActionError(""); }}>
                      Remove
                    </button>)}
                </td>}
              </tr>;
            })}
          </tbody>
        </table>
      </div> : <p role="status" className="px-4 py-6 text-sm text-gray-600 sm:px-5 dark:text-gray-400">
        {data.members.length ? "No members match your search." : "There are no active members assigned to this workspace."}
      </p>}
    </section>

    {canInspectMember && <section ref={permissionPanel} tabIndex={-1} aria-labelledby="workspace-permissions-title" className={`${panelClass} scroll-mt-24`}>
      <header className={`${headerClass} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
              <ShieldCheck size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 id="workspace-permissions-title" className="text-sm font-semibold text-gray-900 dark:text-white">Role permissions</h3>
              <p className="text-xs wrap-anywhere text-gray-600 dark:text-gray-400">{member.name} · {role?.name ?? "No role"}</p>
            </div>
          </div>
          {role?.editable && !editing && <button type="button" className={primaryClass} disabled={saving}
            onClick={() => { setChanges({}); setAdding(false); setRemovingId(""); setActionError(""); }}>Edit permissions</button>}
          {role && !editing && hasPermission(user, "App Permission") && <Link
            to={{ pathname: "/app-permission", search: new URLSearchParams({ role_id: role.id, role_action: "view" }).toString() }}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5">
            App Permission <ArrowUpRight size={13} aria-hidden="true" />
          </Link>}
        </div>
        {editing && role && changes && <div className="space-y-2">
          <p className="text-xs text-gray-600 dark:text-gray-400">Changes apply to everyone assigned the {role.name} role across workspaces.</p>
          <div className="flex gap-2">
            <button type="button" className={primaryClass} disabled={saving || Object.keys(changes).length === 0}
              onClick={() => void runAction(
                () => updateWorkspaceTeamPermissions(workspaceId, member.user_id, role.id, changes),
                () => { setChanges(null); window.dispatchEvent(new Event("auth:permissions-updated")); },
              )}>
              {saving ? "Saving…" : "Save permissions"}
            </button>
            <button type="button" className={buttonClass} disabled={saving}
              onClick={() => { setChanges(null); setActionError(""); }}>Cancel</button>
          </div>
        </div>}
        {role && <TeamSearch label="Filter modules" value={moduleSearch} onChange={setModuleSearch} />}
      </header>
      {modules.length ? <div className="max-h-[min(34rem,65dvh)] overflow-auto">
        <table className="w-full text-sm" aria-label={`Workspace permissions for ${member.name}`}>
          <thead className="sticky top-0 z-10 bg-gray-50 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
            <tr>
              <th scope="col" className="px-3 py-2.5 text-start font-medium sm:px-5">Module</th>
              {actions.map(({ key, label }) => <th key={key} scope="col" className="w-[14%] px-1 py-2.5 text-center font-medium sm:px-2">{label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {modules.map((permission) => <tr key={permission.menu}>
              <th scope="row" className="px-3 py-3 text-start font-medium text-gray-900 sm:px-5 dark:text-gray-100">
                {permission.menu}
                {permission.visibility && <span className="mt-0.5 flex items-center gap-1 text-xs font-normal text-gray-600 dark:text-gray-400">
                  <Eye size={12} aria-hidden="true" className="shrink-0" /> {visibilityLabels[permission.visibility]}
                </span>}
                {permission.menu === "Tasks" && permission.can_reallocate && <span className="mt-0.5 block text-xs font-normal text-gray-600 dark:text-gray-400">
                  Can reallocate tasks
                </span>}
              </th>
              {actions.map(({ key, label }) => {
                const granted = permission[key];
                return <td key={key} className="px-1 py-2 text-center sm:px-2">
                  {editing ? <input type="checkbox" disabled={saving}
                    aria-label={`${label} ${permission.menu}`}
                    checked={changes?.[permission.menu]?.[key] ?? granted}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setChanges((current) => ({
                        ...current, [permission.menu]: { ...current?.[permission.menu], [key]: checked },
                      }));
                    }}
                    className="size-4 accent-brand-500" />
                    : <span title={granted ? `${label} allowed` : `${label} unavailable`}
                    className={`inline-grid size-6 place-items-center rounded-md ${granted
                      ? "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200"
                      : "text-gray-400 dark:text-gray-500"}`}>
                    {granted ? <Check size={14} aria-hidden="true" /> : <Minus size={13} aria-hidden="true" />}
                    <span className="sr-only">{granted ? "Allowed" : "Unavailable"}</span>
                  </span>}
                </td>;
              })}
            </tr>)}
          </tbody>
        </table>
      </div> : <p role="status" className="px-4 py-6 text-sm text-gray-600 sm:px-5 dark:text-gray-400">
        {!role ? "This member has no assigned role." : moduleSearch.trim() ? "No modules match your search." : "This role has no workspace permissions."}
      </p>}
    </section>}
    </div>
  </div>;
}

export default function WorkspaceTeam() {
  const { currentWorkspace } = useWorkspace();
  if (!currentWorkspace) return null;

  return <>
    <PageMeta title="Team | Yatzar Operations" description="Workspace members and role permissions" />
    <PageBreadcrumb pageTitle="Team" parent={{ label: "Overview" }} />
    <TeamDirectory key={currentWorkspace.id} workspaceId={currentWorkspace.id} />
  </>;
}
