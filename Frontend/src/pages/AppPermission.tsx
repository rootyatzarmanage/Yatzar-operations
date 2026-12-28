import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import {
  createRole,
  deleteRole,
  listRoles,
  updateRole,
  getRoleActivityVisibility,
  updateRoleActivityVisibility,
  type PermissionValues,
  type RoleRecord,
  type ActivityVisibilityMenu,
  type ActivityVisibilitySetting,
  type ActivityVisibilityGroup,
} from "@/api/roles";
import { listWorkspaces, type Workspace } from "@/api/workspaces";
import {
  EditIcon,
  EyeIcon,
  ShieldIcon,
  TrashIcon,
} from "@/icons";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import { getVisiblePageNumbers } from "@/utils/pagination";
import { menuIcons } from "@/layout/menuIcons";

type Permission = "create" | "view" | "update" | "delete";
type PermissionMap = Record<string, PermissionValues>;

type Role = {
  id: string | number;
  name: string;
  isSystem: boolean;
  permissions: PermissionMap;
};

type MenuItem = {
  name: string;
  icon: React.FC<React.SVGProps<SVGSVGElement>>;
};

const activityMenuFor = (menuName: string): ActivityVisibilityMenu | null => {
  const key = menuName.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (key === "task" || key === "tasks") return "tasks";
  if (key === "call" || key === "calls") return "calls";
  if (key === "meeting" || key === "meetings") return "meetings";
  return null;
};

const emptyActivityVisibility = (): Record<ActivityVisibilityMenu, ActivityVisibilitySetting> => ({
  tasks: { visibility: "individual", created_by_user_ids: [], assigned_to_user_ids: [], groups: [] },
  calls: { visibility: "individual", created_by_user_ids: [], assigned_to_user_ids: [], groups: [] },
  meetings: { visibility: "individual", created_by_user_ids: [], assigned_to_user_ids: [], groups: [] },
});

const operations: { key: Permission; label: string }[] = [
  { key: "create", label: "Create" },
  { key: "view", label: "View" },
  { key: "update", label: "Update" },
  { key: "delete", label: "Delete" },
];

const knownMenuItems: MenuItem[] = Object.entries(menuIcons).map(([name, icon]) => ({ name, icon }));

const createPermissions = (
  enabled = false,
  items: MenuItem[] = knownMenuItems,
): PermissionMap =>
  Object.fromEntries(
    items.map(({ name }) => [
      name,
      {
        ...operations.reduce(
          (permissions, operation) => ({ ...permissions, [operation.key]: enabled }),
          {} as Record<Permission, boolean>,
        ),
        task_visibility: "individual",
        can_reallocate: false,
      },
    ]),
  );

const tableInputClass =
  "h-11 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 text-base text-gray-800 shadow-theme-xs outline-none transition focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 sm:text-sm dark:border-gray-800 dark:bg-gray-dark dark:text-white/90 dark:focus:border-brand-800";

export default function AppPermission() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user } = useAuth();
  const { currentWorkspace } = useWorkspace();
  const canCreateRole = hasPermission(user, "App Permission", "create");
  const canUpdateRole = hasPermission(user, "App Permission", "update");
  const canDeleteRole = hasPermission(user, "App Permission", "delete");
  const [roles, setRoles] = useState<Role[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>(knownMenuItems);
  const [menuPage, setMenuPage] = useState(1);
  const [menuItemsPerPage, setMenuItemsPerPage] = useState(5);
  const [apiError, setApiError] = useState("");
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [editingRoleId, setEditingRoleId] = useState<string | number | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<Role | null>(null);
  const [roleName, setRoleName] = useState("");
  const [roleSearch, setRoleSearch] = useState("");
  const [rolesPage, setRolesPage] = useState(1);
  const [rolesPerPage, setRolesPerPage] = useState(5);
  const [permissions, setPermissions] =
    useState<PermissionMap>(createPermissions());
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [visibilityWorkspaceId, setVisibilityWorkspaceId] = useState("");
  const [activityVisibility, setActivityVisibility] = useState(emptyActivityVisibility);
  const [visibilityMembers, setVisibilityMembers] = useState<Array<{ user_id: string; name: string }>>([]);
  const [visibilityLoading, setVisibilityLoading] = useState(false);
  const [visibilitySaving, setVisibilitySaving] = useState(false);
  const [visibilityDirty, setVisibilityDirty] = useState(false);
  const [visibilityNotice, setVisibilityNotice] = useState("");
  useAutoDismissMessage(visibilityNotice, setVisibilityNotice);
  useAutoDismissMessage(apiError, setApiError, 6000);
  const [visibilityDialogMenu, setVisibilityDialogMenu] = useState<ActivityVisibilityMenu | null>(null);
  const handledRoleAction = useRef<string | null>(null);
  const editingRole = roles.find((role) => role.id === editingRoleId);
  const menuTotalPages = Math.max(1, Math.ceil(menuItems.length / menuItemsPerPage));
  const currentMenuPage = Math.min(menuPage, menuTotalPages);
  const menuPageNumbers = getVisiblePageNumbers(currentMenuPage, menuTotalPages);
  const menuStartIndex = (currentMenuPage - 1) * menuItemsPerPage;
  const permissionTotal = menuItems.reduce((total, { name }) =>
    total + operations.length + Number(activityMenuFor(name) === "tasks"), 0);
  const visibleMenuItems = menuItems.slice(
    menuStartIndex,
    menuStartIndex + menuItemsPerPage,
  );

  const roleFromApi = (record: RoleRecord, menuCatalog: MenuItem[]): Role => {
    const mappedPermissions = createPermissions(false, menuCatalog);
    for (const permission of record.permissions) {
      mappedPermissions[permission.menu] = {
        create: permission.create,
        view: permission.view,
        update: permission.update,
        delete: permission.delete,
        task_visibility: permission.task_visibility ?? "individual",
        can_reallocate: permission.can_reallocate ?? false,
      };
    }

    return {
      id: record.id,
      name: record.name,
      isSystem: record.is_system,
      permissions: mappedPermissions,
    };
  };

  const refreshPermissionData = async () => {
    try {
      const roleRecords = await listRoles();
      const names = new Set(
        [
          ...(user?.permissions ?? []).map(({ menu }) => menu),
          ...roleRecords.flatMap((role) => role.permissions.map(({ menu }) => menu)),
        ],
      );
      const iconByName = new Map<string, MenuItem["icon"]>(
        knownMenuItems.map(({ name, icon }) => [
          name.toLowerCase().replace(/[^a-z0-9]/g, ""),
          icon,
        ] as const),
      );
      const menuNames = [...names];
      const menuCatalog = menuNames
        .sort((first, second) => first.localeCompare(second))
        .map((name) => ({
          name,
          icon:
            iconByName.get(name.toLowerCase().replace(/[^a-z0-9]/g, "")) ??
            ShieldIcon,
        }));
      setMenuItems(menuCatalog);
      setRoles(roleRecords.map((role) => roleFromApi(role, menuCatalog)));
      setApiError("");
    } catch (error) {
      setApiError(
        error instanceof Error ? error.message : "Unable to load permissions.",
      );
    }
  };

  useEffect(() => {
    void refreshPermissionData();
  }, []);

  useEffect(() => {
    let active = true;
    void listWorkspaces().then((items) => {
      if (!active) return;
      const enabledWorkspaces = items.filter((workspace) => workspace.status === "Enabled");
      setWorkspaces(enabledWorkspaces);
      const currentId = currentWorkspace?.id;
      setVisibilityWorkspaceId((selected) =>
        enabledWorkspaces.some((workspace) => workspace.id === selected) ? selected
          : enabledWorkspaces.some((workspace) => workspace.id === currentId) ? currentId! : enabledWorkspaces[0]?.id ?? "",
      );
    }).catch((error: unknown) => {
      if (active) setApiError(error instanceof Error ? error.message : "Unable to load workspaces.");
    });
    return () => { active = false; };
  }, [currentWorkspace?.id]);

  useEffect(() => {
    if (!isEditorOpen || visibilityDialogMenu === null || editingRoleId === null || !visibilityWorkspaceId) {
      setVisibilityLoading(false);
      setVisibilityMembers([]);
      setActivityVisibility(emptyActivityVisibility());
      setVisibilityDirty(false);
      return;
    }
    let active = true;
    setVisibilityLoading(true);
    setVisibilityNotice("");
    void getRoleActivityVisibility(String(editingRoleId), visibilityWorkspaceId).then((result) => {
      if (!active) return;
      setVisibilityMembers(result.members);
      setActivityVisibility(result.settings);
      setVisibilityDirty(false);
    }).catch((error: unknown) => {
      if (!active) return;
      setApiError(error instanceof Error ? error.message : "Unable to load workspace visibility settings.");
      setActivityVisibility(emptyActivityVisibility());
      setVisibilityMembers([]);
    }).finally(() => { if (active) setVisibilityLoading(false); });
    return () => { active = false; };
  }, [isEditorOpen, visibilityDialogMenu, editingRoleId, visibilityWorkspaceId]);

  useEffect(() => {
    const showRoleGrid = () => {
      setIsEditorOpen(false);
      clearRoleActionUrl();
    };
    window.addEventListener("app-permission:navigate-view", showRoleGrid);
    return () =>
      window.removeEventListener("app-permission:navigate-view", showRoleGrid);
  }, [location.pathname, location.search, navigate]);

  const openCreate = () => {
    setIsReadOnly(false);
    setEditingRoleId(null);
    setRoleName("");
    setPermissions(createPermissions(false, menuItems));
    setIsEditorOpen(true);
  };

  const openEdit = (role: Role) => {
    setIsReadOnly(false);
    setEditingRoleId(role.id);
    setRoleName(role.name);
    setPermissions(role.permissions);
    setIsEditorOpen(true);
  };

  const openView = (role: Role) => {
    setIsReadOnly(true);
    setEditingRoleId(role.id);
    setRoleName(role.name);
    setPermissions(role.permissions);
    setIsEditorOpen(true);
  };

  const clearRoleActionUrl = () => {
    const params = new URLSearchParams(location.search);
    params.delete("role_id");
    params.delete("role_action");
    navigate({ pathname: location.pathname, search: params.toString() ? `?${params}` : "" }, { replace: true });
  };

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const roleId = params.get("role_id");
    const action = params.get("role_action");
    if (!roleId || (action !== "view" && action !== "edit")) {
      handledRoleAction.current = null;
      return;
    }
    const actionKey = `${roleId}:${action}`;
    if (handledRoleAction.current === actionKey) return;
    const role = roles.find((item) => String(item.id) === roleId);
    if (!role) return;
    handledRoleAction.current = actionKey;
    if (action === "edit") openEdit(role);
    else openView(role);
  }, [location.search, roles]);

  const togglePermission = (menuName: string, operation: Permission) => {
    setPermissions((current) => ({
      ...current,
      [menuName]: {
        ...(current[menuName] ?? {
          create: false,
          view: false,
          update: false,
          delete: false,
          task_visibility: "individual",
          can_reallocate: false,
        }),
        [operation]: !(current[menuName]?.[operation] ?? false),
      },
    }));
  };

  const updateTaskPermission = (menuName: string, value: boolean) => {
    setPermissions((current) => ({
      ...current,
      [menuName]: {
        ...(current[menuName] ?? { create: false, view: false, update: false, delete: false, task_visibility: "individual", can_reallocate: false }),
        can_reallocate: value,
      },
    }));
  };

  const updateActivityVisibility = (menu: ActivityVisibilityMenu, patch: Partial<ActivityVisibilitySetting>) => {
    setActivityVisibility((current) => ({ ...current, [menu]: { ...current[menu], ...patch } }));
    setVisibilityDirty(true);
    setVisibilityNotice("");
    setApiError("");
  };

  const saveActivityVisibility = async () => {
    if (editingRoleId === null || !visibilityWorkspaceId || isReadOnly || !canUpdateRole) return;
    setVisibilitySaving(true);
    setApiError("");
    try {
      const saved = await updateRoleActivityVisibility(String(editingRoleId), visibilityWorkspaceId, activityVisibility);
      setActivityVisibility(saved.settings);
      setVisibilityMembers(saved.members);
      setVisibilityDirty(false);
      setVisibilityNotice("Workspace visibility saved.");
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Unable to save workspace visibility.");
    } finally {
      setVisibilitySaving(false);
    }
  };

  const closeRoleEditor = () => {
    if (visibilityDirty && !window.confirm("Discard unsaved workspace visibility changes?")) return;
    setIsEditorOpen(false);
    clearRoleActionUrl();
  };

  const closeVisibilityDialog = () => {
    if (visibilityDirty && !window.confirm("Discard unsaved visibility changes?")) return;
    setVisibilityDialogMenu(null);
  };

  const saveRole = async () => {
    if (visibilityDirty) {
      setApiError("Save workspace visibility before saving or closing this role.");
      return;
    }
    if (editingRoleId === null ? !canCreateRole : !canUpdateRole) return;
    const trimmedName = roleName.trim();
    if (!trimmedName) return;

    try {
      const payload = {
        name: trimmedName,
        permissions: Object.fromEntries(
          menuItems.map(({ name }) => [
            name,
            permissions[name] ?? {
              create: false,
              view: false,
              update: false,
              delete: false,
            },
          ]),
        ) as Record<string, PermissionValues>,
      };
      if (editingRoleId === null) {
        await createRole(payload);
      } else {
        await updateRole(String(editingRoleId), payload);
      }
      await refreshPermissionData();
      window.dispatchEvent(new Event("auth:permissions-updated"));
      setIsEditorOpen(false);
      clearRoleActionUrl();
    } catch (error) {
      setApiError(
        error instanceof Error ? error.message : "Unable to save role.",
      );
    }
  };

  const filteredRoles = roles
    .filter((role) => role.name.toLowerCase().includes(roleSearch.toLowerCase()))
    .sort((first, second) => first.name.localeCompare(second.name));
  const rolesTotalPages = Math.max(1, Math.ceil(filteredRoles.length / rolesPerPage));
  const currentRolesPage = Math.min(rolesPage, rolesTotalPages);
  const rolePageNumbers = getVisiblePageNumbers(currentRolesPage, rolesTotalPages);
  const rolesStartIndex = (currentRolesPage - 1) * rolesPerPage;
  const visibleRoles = filteredRoles.slice(
    rolesStartIndex,
    rolesStartIndex + rolesPerPage,
  );

  return (
    <>
      <PageMeta
        title="App Permission | Yatzar Operations"
        description="Yatzar Operations app permissions"
      />
      <PageBreadcrumb pageTitle={t("sidebar.items.appPermission")} />
      {apiError && (
        <p className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600">
          {apiError}
        </p>
      )}
      <div className="space-y-6">
        {isEditorOpen && (
          <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-xs dark:border-gray-800 dark:bg-white/[0.03]">
            <div className="border-b border-gray-200 px-5 py-5 sm:px-6 dark:border-gray-800">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <input
                  value={roleName}
                  onChange={(event) => setRoleName(event.target.value)}
                  readOnly={isReadOnly || Boolean(editingRole?.isSystem)}
                  placeholder="Role name"
                  aria-label="Role name"
                  className={`h-11 w-full max-w-sm border-0 bg-transparent px-0 text-xl font-semibold outline-none placeholder:text-gray-400 focus:ring-0 dark:text-white/90 dark:placeholder:text-gray-500 ${isReadOnly ? "cursor-default text-gray-500 dark:text-gray-400" : "border-b border-gray-300 text-gray-800 focus:border-brand-500 dark:border-gray-700"}`}
                />
                <div className="flex gap-3">
                  {isReadOnly ? (
                    <button
                      type="button"
                      onClick={closeRoleEditor}
                      className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                    >
                      Back
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={closeRoleEditor}
                        className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={saveRole}
                        disabled={!roleName.trim() || visibilityDirty}
                        className="rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {editingRoleId === null ? "Create role" : "Update role"}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
            {editingRoleId === null && <p className="border-b border-gray-200 bg-blue-50 px-5 py-3 text-sm text-blue-800 dark:border-gray-800 dark:bg-blue-500/10 dark:text-blue-200">Create the role first, then edit it to configure workspace-specific visibility.</p>}
            <div className="flex items-center border-b border-gray-200 px-5 py-4 dark:border-gray-800">
              <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                Show
                <select
                  value={menuItemsPerPage}
                  onChange={(event) => {
                    setMenuItemsPerPage(Number(event.target.value));
                    setMenuPage(1);
                  }}
                  className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-sm text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300"
                >
                  {[5, 10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
                entries
              </label>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1200px] table-fixed text-start">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/[0.02]">
                    <th className="w-[30%] px-5 py-3.5 text-start text-xs font-semibold tracking-wider text-gray-500 uppercase sm:px-6">
                      Menu
                    </th>
                    {operations.map((operation) => (
                      <th
                        key={operation.key}
                        className="w-[12.5%] px-2 py-3.5 text-center text-xs font-semibold tracking-wider text-gray-500 uppercase"
                      >
                        {operation.label}
                      </th>
                    ))}
                    <th className="w-[12%] px-2 py-3.5 text-center text-xs font-semibold tracking-wider text-gray-500 uppercase">Visibility</th>
                    <th className="w-[8%] px-1.5 py-3.5 text-center text-xs font-semibold tracking-wider text-gray-500 uppercase">Reallocate</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMenuItems.map(({ name, icon: Icon }) => {
                    const activityMenu = activityMenuFor(name);
                    const visibility = activityMenu ? activityVisibility[activityMenu] : null;
                    return <tr key={name} className="border-b border-gray-100 last:border-0 dark:border-gray-800/80">
                      <td className="px-5 py-4 sm:px-6">
                        <div className="flex items-center gap-3">
                          <span className="flex size-9 items-center justify-center rounded-lg bg-brand-50 text-brand-500 dark:bg-brand-500/10 dark:text-brand-400">
                            <Icon className="size-4" />
                          </span>
                          <span className="text-sm font-medium text-gray-800 dark:text-white/90">
                            {name}
                          </span>
                        </div>
                      </td>
                      {operations.map((operation) => (
                        <td
                          key={operation.key}
                          className="px-2 py-4 text-center"
                        >
                          {name === "Attendance" && operation.key === "delete" ? (
                            <span className="text-gray-400" aria-label="Attendance deletion is unavailable">—</span>
                          ) : <input
                            type="checkbox"
                            checked={permissions[name]?.[operation.key] ?? false}
                            disabled={isReadOnly}
                            onChange={() =>
                              togglePermission(name, operation.key)
                            }
                            aria-label={`${operation.label} ${name}`}
                            title={name === "Attendance" ? {
                              view: "Open Attendance",
                              create: "Submit attendance requests",
                              update: "Review other employees’ attendance requests",
                              delete: undefined,
                            }[operation.key] : undefined}
                            className="size-4 rounded border-gray-300 text-brand-500 accent-brand-500 focus:ring-brand-500 dark:border-gray-700"
                          />}
                        </td>
                      ))}
                      <td className="w-[12%] px-2 py-4 align-top">
                        {activityMenu && visibility ? <div className="flex min-h-10 items-center justify-center">
                          <button type="button" onClick={() => setVisibilityDialogMenu(activityMenu)} disabled={isReadOnly || !canUpdateRole || editingRoleId === null} aria-label={`Configure ${name} visibility`} title={`Configure ${name} visibility`} className="inline-flex size-10 items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:border-brand-500 dark:hover:bg-brand-500/10 dark:hover:text-brand-400">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h9m4 0h3M4 12h3m4 0h9M4 18h9m4 0h3"/><circle cx="15" cy="6" r="2" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="2" fill="currentColor" stroke="none"/></svg>
                          </button>
                          <span className="sr-only">{visibility.visibility} visibility{visibility.visibility === "other" ? `, ${new Set([...visibility.created_by_user_ids, ...visibility.assigned_to_user_ids]).size} members selected` : ""}</span>
                        </div> : <span className="flex min-h-10 items-center justify-center text-gray-400">—</span>}
                      </td>
                      <td className="w-[8%] px-1.5 py-4 text-center">
                        {activityMenu === "tasks" ? <input
                          type="checkbox"
                          checked={permissions[name]?.can_reallocate ?? false}
                          disabled={isReadOnly}
                          onChange={(event) => updateTaskPermission(name, event.target.checked)}
                          aria-label="Reallocate Tasks"
                          className="size-4 rounded border-gray-300 text-brand-500 accent-brand-500 focus:ring-brand-500 dark:border-gray-700"
                        /> : <span className="text-gray-400">—</span>}
                      </td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-5 py-4 text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">
              <span>
                Showing {menuItems.length ? menuStartIndex + 1 : 0} to {Math.min(menuStartIndex + menuItemsPerPage, menuItems.length)} of {menuItems.length} menu items
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={currentMenuPage === 1} onClick={() => setMenuPage(currentMenuPage - 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm disabled:opacity-40 dark:border-gray-800">Previous</button>
                {menuPageNumbers.map((pageNumber) => (
                  <button key={pageNumber} type="button" onClick={() => setMenuPage(pageNumber)} aria-current={currentMenuPage === pageNumber ? "page" : undefined} className={`size-9 rounded-lg border text-sm ${currentMenuPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"}`}>
                    {pageNumber}
                  </button>
                ))}
                <button type="button" disabled={currentMenuPage === menuTotalPages} onClick={() => setMenuPage(currentMenuPage + 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm disabled:opacity-40 dark:border-gray-800">Next</button>
              </div>
            </footer>
          </section>
        )}

        {visibilityDialogMenu && (() => {
          const dialogSetting = activityVisibility[visibilityDialogMenu];
          const dialogTitle = visibilityDialogMenu[0].toUpperCase() + visibilityDialogMenu.slice(1);
          const selectedWorkspace = workspaces.find((workspace) => workspace.id === visibilityWorkspaceId);
          return <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) closeVisibilityDialog(); }}>
            <section role="dialog" aria-modal="true" aria-labelledby="activity-visibility-dialog-title" className="max-h-[min(85vh,48rem)] w-full max-w-3xl overflow-y-auto rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-gray-700 dark:bg-gray-dark">
              <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-gray-200 bg-white px-5 py-4 dark:border-gray-700 dark:bg-gray-dark sm:px-6">
                <div className="min-w-0 flex-1">
                  <h2 id="activity-visibility-dialog-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">{dialogTitle} visibility</h2>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Choose workspace and visibility for the {editingRole?.name ?? "selected role"} role.</p>
                </div>
                <button type="button" onClick={closeVisibilityDialog} aria-label="Close member visibility settings" className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5">Close</button>
              </header>
              <div className="space-y-5 p-5 sm:p-6">
                <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Workspace
                    <select value={visibilityWorkspaceId} disabled={!workspaces.length || visibilityLoading || visibilitySaving} onChange={(event) => {
                      if (visibilityDirty && !window.confirm("Discard unsaved visibility changes for this workspace?")) return;
                      setVisibilityDirty(false);
                      setVisibilityNotice("");
                      setVisibilityWorkspaceId(event.target.value);
                    }} className="mt-1.5 h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-dark dark:text-gray-200">
                      <option value="">Select a workspace</option>
                      {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
                    </select>
                  </label>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Visibility
                    <select value={dialogSetting.visibility} disabled={isReadOnly || !canUpdateRole || editingRoleId === null || !visibilityWorkspaceId || visibilityLoading || visibilitySaving} onChange={(event) => updateActivityVisibility(visibilityDialogMenu, {
                      visibility: event.target.value as ActivityVisibilitySetting["visibility"],
                      created_by_user_ids: [],
                      assigned_to_user_ids: [],
                      groups: event.target.value === "other" ? [{ name: "Group 1", user_ids: [] }] : [],
                    })} className="mt-1.5 h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-dark dark:text-gray-200">
                      <option value="individual">Individual</option>
                      <option value="all">All {visibilityDialogMenu} in this workspace</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                </div>
                {dialogSetting.visibility === "other" && <div className="space-y-3">
                  {dialogSetting.groups.map((group, groupIndex) => <fieldset key={`${group.name}-${groupIndex}`} className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <label className="min-w-0 flex-1 text-xs font-medium text-gray-500 dark:text-gray-400">Group name
                        <input value={group.name} maxLength={60} disabled={isReadOnly || !canUpdateRole || visibilitySaving} onChange={(event) => {
                          const groups = dialogSetting.groups.map((item, index) => index === groupIndex ? { ...item, name: event.target.value } : item);
                          updateActivityVisibility(visibilityDialogMenu, { groups });
                        }} className="mt-1 h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90" />
                      </label>
                      {dialogSetting.groups.length > 1 && <button type="button" disabled={isReadOnly || !canUpdateRole || visibilitySaving} onClick={() => updateActivityVisibility(visibilityDialogMenu, { groups: dialogSetting.groups.filter((_, index) => index !== groupIndex) })} className="mt-4 rounded-lg px-3 py-2 text-xs font-medium text-error-600 hover:bg-error-50 disabled:opacity-50 dark:text-error-400 dark:hover:bg-error-500/10">Remove group</button>}
                    </div>
                    <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">Selected members’ records are visible whether they created them or are assigned to them.</p>
                    <div className="max-h-52 space-y-1 overflow-y-auto">
                      {visibilityLoading ? <p className="px-3 py-5 text-center text-sm text-gray-500 dark:text-gray-400">Loading workspace members…</p> : visibilityMembers.length ? visibilityMembers.map((member) => <label key={member.user_id} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5">
                        <input type="checkbox" checked={group.user_ids.includes(member.user_id)} disabled={isReadOnly || !canUpdateRole || visibilitySaving} onChange={(event) => {
                          const groups = dialogSetting.groups.map((item, index) => index === groupIndex ? { ...item, user_ids: event.target.checked ? [...item.user_ids, member.user_id] : item.user_ids.filter((id) => id !== member.user_id) } : item);
                          const groupIds = [...new Set(groups.flatMap((item) => item.user_ids))];
                          updateActivityVisibility(visibilityDialogMenu, { groups, created_by_user_ids: groupIds, assigned_to_user_ids: groupIds });
                        }} className="size-4 shrink-0 accent-brand-500" />
                        <span className="min-w-0 flex-1 truncate">{member.name}</span>
                        <span className="shrink-0 text-xs text-gray-400">{selectedWorkspace?.name ?? "Workspace member"}</span>
                      </label>) : <p className="px-3 py-5 text-center text-sm text-gray-500 dark:text-gray-400">{visibilityWorkspaceId ? "No active members in this workspace." : "Choose a workspace to list its active members."}</p>}
                    </div>
                    <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{group.user_ids.length} members selected</p>
                  </fieldset>)}
                  <button type="button" disabled={isReadOnly || !canUpdateRole || visibilitySaving} onClick={() => {
                    let suffix = 1;
                    while (dialogSetting.groups.some((group) => group.name.trim().toLowerCase() === `group ${suffix}`.toLowerCase())) suffix += 1;
                    const nextGroup: ActivityVisibilityGroup = { name: `Group ${suffix}`, user_ids: [] };
                    updateActivityVisibility(visibilityDialogMenu, { groups: [...dialogSetting.groups, nextGroup] });
                  }} className="h-10 w-full rounded-lg border border-dashed border-brand-400 px-4 text-sm font-medium text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:text-brand-400 dark:hover:bg-brand-500/10">+ Add group</button>
                </div>}
              </div>
              <footer className="flex flex-col-reverse justify-between gap-3 border-t border-gray-200 px-5 py-4 dark:border-gray-700 sm:flex-row sm:items-center sm:px-6">
                <div className="min-w-0">
                  {visibilityNotice && <p role="status" className="text-xs text-success-600 dark:text-success-400">{visibilityNotice}</p>}
                  {visibilityDirty && <p className="text-xs text-amber-700 dark:text-amber-300">Unsaved changes for {selectedWorkspace?.name ?? "this workspace"}</p>}
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{dialogSetting.visibility === "all" ? `All ${visibilityDialogMenu} in ${selectedWorkspace?.name ?? "this workspace"} are visible.` : dialogSetting.visibility === "other" ? "Selected members’ created and assigned records are visible." : "Only individual activities are visible."}</p>
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={closeVisibilityDialog} className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5">Done</button>
                  <button type="button" onClick={() => void saveActivityVisibility()} disabled={!visibilityDirty || visibilitySaving || visibilityLoading || isReadOnly || !canUpdateRole || !visibilityWorkspaceId} className="h-10 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50">{visibilitySaving ? "Saving…" : "Save visibility"}</button>
                </div>
              </footer>
            </section>
          </div>;
        })()}

        {!isEditorOpen && (
          <section className="max-w-full overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
            <div className="flex flex-col gap-4 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800">
              <div>
                <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                  Role permissions
                </h3>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  Permissions are configured on roles. Each account inherits the permissions of its assigned role.
                </p>
              </div>
              {canCreateRole && <button
                type="button"
                onClick={openCreate}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white shadow-theme-xs transition hover:bg-brand-600"
              >
                <span className="text-lg leading-none">+</span>
                Create role
              </button>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
              <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                Show
                <select
                  value={rolesPerPage}
                  onChange={(event) => { setRolesPerPage(Number(event.target.value)); setRolesPage(1); }}
                  className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-sm text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300"
                >
                  {[5, 10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
                entries
              </label>
              <input
                value={roleSearch}
                onChange={(event) => { setRoleSearch(event.target.value); setRolesPage(1); }}
                className={`${tableInputClass} max-w-md`}
                placeholder="Search roles"
                aria-label="Search roles"
              />
            </div>
            <div className="custom-scrollbar max-w-full overflow-x-auto">
              <table className="w-full min-w-[680px] text-start">
                <thead className="border-y border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/2">
                  <tr>
                    <th className="px-5 py-3 text-xs font-medium tracking-wide text-gray-500 uppercase dark:text-gray-400">Role</th>
                    <th className="px-5 py-3 text-xs font-medium tracking-wide text-gray-500 uppercase dark:text-gray-400">Permissions</th>
                    <th className="px-5 py-3 text-end text-xs font-medium tracking-wide text-gray-500 uppercase dark:text-gray-400">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {visibleRoles.map((role) => {
                    const enabled = menuItems.reduce((total, { name }) => {
                      const values = role.permissions[name];
                      const actions = operations.filter(({ key }) => values?.[key]);
                      return total + actions.length + Number(activityMenuFor(name) === "tasks" && Boolean(values?.can_reallocate));
                    }, 0);
                    return (
                      <tr key={role.id} className="hover:bg-gray-50 dark:hover:bg-white/2">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <span className="flex size-9 items-center justify-center rounded-lg bg-brand-50 text-brand-500 dark:bg-brand-500/10 dark:text-brand-400">
                              <ShieldIcon className="size-4" />
                            </span>
                            <span className="font-semibold text-gray-800 dark:text-white/90">{role.name}</span>
                          </div>
                        </td>
                        <td className="px-5 py-4 text-sm text-gray-600 dark:text-gray-300">
                          {enabled} of {permissionTotal} permissions enabled
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex justify-end gap-1">
                            <Link to={{ pathname: location.pathname, search: `?role_id=${encodeURIComponent(String(role.id))}&role_action=view` }} aria-label={`View ${role.name} permissions`} title="View" className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200">
                              <EyeIcon className="size-4" />
                            </Link>
                            {canUpdateRole && <Link to={{ pathname: location.pathname, search: `?role_id=${encodeURIComponent(String(role.id))}&role_action=edit` }} aria-label={`Edit ${role.name} permissions`} title="Edit" className="action-icon rounded-lg p-2">
                              <EditIcon className="size-4" />
                            </Link>}
                            {canDeleteRole && <button type="button" onClick={() => setDeleteTarget(role)} disabled={role.isSystem} aria-label={`Delete ${role.name}`} title={role.isSystem ? "System roles cannot be deleted" : "Delete role"} className="rounded-lg p-2 text-gray-400 hover:bg-error-50 hover:text-error-500 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-error-500/10">
                              <TrashIcon className="size-4" />
                            </button>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredRoles.length === 0 && (
                    <tr><td colSpan={3} className="px-5 py-10 text-center text-sm text-gray-500 dark:text-gray-400">No roles found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-4 py-4 text-sm text-gray-500 sm:px-5 dark:border-gray-800 dark:text-gray-400">
              <span>
                Showing {filteredRoles.length ? rolesStartIndex + 1 : 0} to {Math.min(rolesStartIndex + rolesPerPage, filteredRoles.length)} of {filteredRoles.length} roles
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={currentRolesPage === 1} onClick={() => setRolesPage(currentRolesPage - 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm disabled:opacity-40 dark:border-gray-800">Previous</button>
                {rolePageNumbers.map((pageNumber) => (
                  <button key={pageNumber} type="button" onClick={() => setRolesPage(pageNumber)} aria-current={currentRolesPage === pageNumber ? "page" : undefined} className={`size-9 rounded-lg border text-sm ${currentRolesPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"}`}>
                    {pageNumber}
                  </button>
                ))}
                <button type="button" disabled={currentRolesPage === rolesTotalPages} onClick={() => setRolesPage(currentRolesPage + 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm disabled:opacity-40 dark:border-gray-800">Next</button>
              </div>
            </footer>
          </section>
        )}
      </div>
      {deleteTarget && (
        <div
          className="fixed inset-0 z-9999 flex items-center justify-center bg-gray-950/40 p-4"
          role="presentation"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-theme-xl dark:border-gray-800 dark:bg-gray-dark"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-role-title"
          >
            <h3
              id="delete-role-title"
              className="text-lg font-semibold text-gray-800 dark:text-white/90"
            >
              Delete role?
            </h3>
            <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
              This will remove {deleteTarget.name} and its permission settings.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    if (!canDeleteRole) return;
                    try {
                      await deleteRole(String(deleteTarget.id));
                      await refreshPermissionData();
                      window.dispatchEvent(new Event("auth:permissions-updated"));
                      setDeleteTarget(null);
                    } catch (error) {
                      setApiError(
                        error instanceof Error
                          ? error.message
                          : "Unable to delete role.",
                      );
                    }
                  })();
                }}
                className="h-10 rounded-lg bg-error-500 px-4 text-sm font-medium text-white hover:bg-error-600"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

