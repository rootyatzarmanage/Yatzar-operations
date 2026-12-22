import { usePageView } from "@/hooks/usePageQuery";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { listContacts, type Contact } from "@/api/contacts";
import { listLeads, type LeadRecord } from "@/api/leads";
import { listCustomers, type CustomerRecord } from "@/api/customers";
import { getStorageFileUrl } from "@/api/storage";
import { createTask, deleteTask, getTaskReallocationOptions, getTaskReallocationPreview, listTasks, reallocateTasks, updateAssignedTask, updateTask, type TaskApi, type TaskPayload, type TaskReallocationOptions, type TaskReallocationPreview } from "@/api/task";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import { getVisiblePageNumbers } from "@/utils/pagination";
import { FilterMenu, SortableTableHeader, type FilterField, type FilterOption } from "@/components/common/DataTableControls";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { EmbedProps } from "@/components/records/embed";
import WorkspaceAssigneeField, { useWorkspaceMembers } from "@/components/activities/WorkspaceAssigneeField";
import { Link, useLocation, useNavigate } from "react-router";
import { clearRecordActionSearch, recordActionSearch } from "@/utils/recordActionUrl";
import { ArrowRightLeft, CheckCircle2, ClockFading, Columns3, Eye, Pencil, Trash2, UserRound, X } from "lucide-react";
import RecordChartView, { RecordViewSwitch } from "@/components/records/RecordChartView";
import { createPortal } from "react-dom";

type TaskStatus = "Not Started" | "Deferred" | "In Progress" | "Waiting for input" | "Completed";
type TaskPriority = "High" | "Normal" | "Low";
type ContactMode = "name" | "tag";
type ParticipantType = "contact" | "lead" | "customer";
type ParticipantFilter = ParticipantType | "untagged";
type Participant = { id: string; type: ParticipantType; name: string; email: string; tagId: string | null; tagIds: string[] };
const parseContactTags = (value: string, primary = ""): string[] => { try { const parsed: unknown = JSON.parse(value || "[]"); return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []; } catch { return primary ? [primary] : []; } };
type CompletedTaskSortKey = "subject" | "dueDate" | "status" | "priority" | "relatedTo" | "contactName" | "taskOwner" | "assignedTo" | "completedBy";

const participantSourceLabels: Record<ParticipantType, string> = {
  contact: "Contact",
  lead: "Lead",
  customer: "Customer",
};

type Task = {
  id: string;
  subject: string;
  dueDate: string; 
  dueTime: string;
  status: TaskStatus;
  priority: TaskPriority;
  owner: string;
  ownerId: string;
  assignedToId: string;
  assignedTo: string;
  completedById: string;
  completedBy: string;
  contactMode: ContactMode;
  tagId: string;
  contactIds: string[];
  contactLabel: string; 
  reminder: boolean;
  reminderDate: string;
  reminderTime: string;
  reminderNotify: string;
  repeat: boolean;
  description: string;
  reply: string;
  replyBy: string;
  replyAt: string;
};

const statuses: TaskStatus[] = ["Not Started", "Deferred", "In Progress", "Waiting for input", "Completed"];
const boardStatuses: Exclude<TaskStatus, "Completed">[] = ["Not Started", "Deferred", "In Progress", "Waiting for input"];
const priorities: TaskPriority[] = ["High", "Normal", "Low"];
const priorityLabel = (priority: TaskPriority) => priority === "Normal" ? "Medium" : priority;

const inputClass =
  "w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-700 outline-none transition focus:border-brand-300 focus:bg-white focus:ring-2 focus:ring-brand-500/10 dark:border-gray-800 dark:bg-gray-dark dark:text-white/90";

function ReallocationMemberPicker({
  taskId,
  value,
  members,
  disabled,
  onChange,
}: {
  taskId: string;
  value: string;
  members: Array<{ user_id: string; name: string }>;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [popoverPosition, setPopoverPosition] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = members.find((member) => member.user_id === value);
  const filteredMembers = members.filter((member) => member.name.toLowerCase().includes(search.trim().toLowerCase()));
  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const rect = inputRef.current?.getBoundingClientRect();
      if (!rect) return;
      const below = Math.max(0, window.innerHeight - rect.bottom - 12);
      const above = Math.max(0, rect.top - 12);
      const placeAbove = below < 140 && above > below;
      const available = placeAbove ? above : below;
      const width = Math.min(rect.width, window.innerWidth - 16);
      setPopoverPosition({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
        width,
        top: placeAbove ? undefined : rect.bottom + 4,
        bottom: placeAbove ? window.innerHeight - rect.top + 4 : undefined,
        maxHeight: Math.min(224, available),
      });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);
  const choose = (memberId: string) => {
    onChange(memberId);
    setSearch("");
    setOpen(false);
  };

  return <div className="relative min-w-48">
    <input
      ref={inputRef}
      type="search"
      role="combobox"
      aria-label={`Search reallocation recipients for task ${taskId}`}
      aria-expanded={open}
      aria-controls={`reallocation-members-${taskId}`}
      aria-autocomplete="list"
      placeholder="Search workspace members"
      value={open ? search : selected?.name ?? ""}
      disabled={disabled}
      onFocus={() => { setOpen(true); setSearch(""); }}
      onBlur={() => { setOpen(false); setSearch(""); }}
      onChange={(event) => { setSearch(event.target.value); setOpen(true); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") { setOpen(false); setSearch(""); }
        if (event.key === "Enter" && filteredMembers[0]) { event.preventDefault(); choose(filteredMembers[0].user_id); }
      }}
      className={`${inputClass} h-10 py-2 pr-8`}
    />
    {open && popoverPosition && createPortal(<div id={`reallocation-members-${taskId}`} role="listbox" style={{ position: "fixed", zIndex: 100001, left: popoverPosition.left, width: popoverPosition.width, top: popoverPosition.top, bottom: popoverPosition.bottom, maxHeight: popoverPosition.maxHeight }} className="overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 shadow-xl dark:border-gray-700 dark:bg-gray-900">
      <button type="button" role="option" aria-selected={!value} onMouseDown={(event) => event.preventDefault()} onClick={() => choose("")} className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-white/5">Leave unchanged</button>
      {filteredMembers.length ? filteredMembers.map((member) => <button key={member.user_id} type="button" role="option" aria-selected={value === member.user_id} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(member.user_id)} className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-white/5">{member.name}</button>) : <p className="px-3 py-3 text-sm text-gray-500 dark:text-gray-400">No matching workspace members.</p>}
    </div>, document.body)}
  </div>;
}

const labelClass = "mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300";
const boardStatusColor: Record<(typeof boardStatuses)[number], string> = {
  "Not Started": "text-[#707070] dark:text-gray-400",
  Deferred: "text-[#005b87] dark:text-[#70ceff]",
  "In Progress": "text-[#008ed0] dark:text-[#70ceff]",
  "Waiting for input": "text-[#008ed0] dark:text-[#70ceff]",
};
const boardPriorityBadge: Record<TaskPriority, { label: string; color: string }> = {
  High: { label: "High", color: "bg-[#FF9999] text-[#990000] dark:bg-[#4A2020] dark:text-[#FF9999]" },
  Normal: { label: "Medium", color: "bg-[#FFDB99] text-[#996300] dark:bg-[#4A3510] dark:text-[#FFDB99]" },
  Low: { label: "Low", color: "bg-[#E0FBF5] text-[#6A928B] dark:bg-[#21423B] dark:text-[#B1F4E7]" },
};
const priorityBadgeStyle: Record<TaskPriority, string> = {
  High: "bg-[#FF9999] text-[#990000] dark:bg-[#4A2020] dark:text-[#FF9999]",
  Normal: "bg-[#FFDB99] text-[#996300] dark:bg-[#4A3510] dark:text-[#FFDB99]",
  Low: "bg-[#E0FBF5] text-[#6A928B] dark:bg-[#21423B] dark:text-[#B1F4E7]",
};
const taskCardAction = "grid size-6 shrink-0 place-items-center rounded-sm transition-colors hover:bg-black/5 dark:hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-1";
const taskCardDate = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const emptyForm = {
  taskOwner: "",
  subject: "",
  dueDate: "",
  dueTime: "",
  status: "Not Started" as TaskStatus,
  priority: "High" as TaskPriority,
  contactMode: "name" as ContactMode,
  tagId: "",
  contactIds: [] as string[],
  reminder: false,
  reminderDate: "",
  reminderTime: "",
  reminderNotify: "Popup",
  repeat: false,
  description: "",
  assignedTo: "",
};

function formatDate(value: string) {
  if (!value) return "—";
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
}
function formatTime(value: string) {
  if (!value) return "";
  const [h, m] = value.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${suffix}`;
}
function localReminderFields(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    reminderDate: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    reminderTime: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}
function contactFullName(c: Contact) {
  return `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim();
}

function Toggle({
  checked,
  onChange,
  disabled = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${checked ? "bg-brand-500" : "bg-gray-200 dark:bg-gray-700"}`}
    >
      <span
        className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition ${checked ? "translate-x-5" : ""}`}
      />
    </button>
  );
}

export default function Tasks({ embed }: EmbedProps = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canCreate = hasPermission(user, "Tasks", "create");
  const canUpdate = hasPermission(user, "Tasks", "update");
  const canDelete = hasPermission(user, "Tasks", "delete");
  const canReallocate = hasPermission(user, "Tasks", "reallocate");
  const { currentWorkspace } = useWorkspace();
  const workspaceMembers = useWorkspaceMembers();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [activeTaskTab, setActiveTaskTab] = usePageView("tab", canReallocate ? ["board", "completed", "reallocation"] : ["board", "completed"], "board");
  const [displayMode, setDisplayMode] = usePageView("view", ["list", "kanban", "chart"], "kanban");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState<{ subject?: string }>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSelection, setPickerSelection] = useState<string[]>([]);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerSource, setPickerSource] = useState<ParticipantFilter>("contact");
  const [searchTerm, setSearchTerm] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [apiError, setApiError] = useState("");
  const [successNotice, setSuccessNotice] = useState("");
  useAutoDismissMessage(successNotice, setSuccessNotice);
  useAutoDismissMessage(apiError, setApiError, 6000);
  const [detailsTask, setDetailsTask] = useState<Task | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [completeId, setCompleteId] = useState<string | null>(null);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);
  const [entriesPerPage, setEntriesPerPage] = useState(5);
  const [page, setPage] = useState(1);
  const [completedPage, setCompletedPage] = useState(1);
  const [filters, setFilters] = useState({ status: "", priority: "", owner: "", assignedTo: "", fromDate: "", toDate: "" });
  const [completedSort, setCompletedSort] = useState<{ key: CompletedTaskSortKey; direction: "asc" | "desc" }>({ key: "dueDate", direction: "desc" });
  const [completedColumns, setCompletedColumns] = useState([true, true, true, true, true, true, true, true, true]);
  const [reallocationOptions, setReallocationOptions] = useState<TaskReallocationOptions | null>(null);
  const [reallocationFromUserId, setReallocationFromUserId] = useState("");
  const [reallocationPreview, setReallocationPreview] = useState<TaskReallocationPreview | null>(null);
  const [reallocationAssignments, setReallocationAssignments] = useState<Record<string, string>>({});
  const [reallocationLoading, setReallocationLoading] = useState(false);
  const [reallocationSaving, setReallocationSaving] = useState(false);
  const [showReallocationConfirm, setShowReallocationConfirm] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const openedTaskQuery = useRef("");

  const taskOwner = user?.display_name || user?.employee_name || user?.username || "";
  const selectedReallocationTasks = reallocationPreview?.tasks.filter((task) => Boolean(reallocationAssignments[task.id])) ?? [];

  useEffect(() => {
    setTasks([]);
    setContacts([]);
    setLeads([]);
    setCustomers([]);
    void listContacts()
      .then(setContacts)
      .catch((error: unknown) => setApiError(error instanceof Error ? error.message : "Unable to load contacts."));
    void listLeads()
      .then(setLeads)
      .catch((error: unknown) => setApiError(error instanceof Error ? error.message : "Unable to load leads."));
    void listCustomers()
      .then(setCustomers)
      .catch((error: unknown) => setApiError(error instanceof Error ? error.message : "Unable to load customers."));
    void listTasks()
      .then((result) => setTasks(result.map((task) => fromApiTask(task, taskOwner))))
      .catch((error: unknown) => setApiError(error instanceof Error ? error.message : "Unable to load tasks."));
  }, [currentWorkspace?.id, taskOwner, workspaceMembers]);

  useEffect(() => {
    if (activeTaskTab !== "reallocation" || !canReallocate || !currentWorkspace?.id) return;
    let active = true;
    setReallocationLoading(true);
    setReallocationOptions(null);
    setReallocationPreview(null);
    setReallocationAssignments({});
    void getTaskReallocationOptions(currentWorkspace.id)
      .then((options) => {
        if (!active) return;
        setReallocationOptions(options);
        setReallocationFromUserId((current) => options.former_assignees.some((person) => person.user_id === current) ? current : "");
      })
      .catch((error: unknown) => {
        if (active) setApiError(error instanceof Error ? error.message : "Unable to load reallocation options.");
      })
      .finally(() => { if (active) setReallocationLoading(false); });
    return () => { active = false; };
  }, [activeTaskTab, canReallocate, currentWorkspace?.id]);

  const participants = useMemo<Participant[]>(() => [
    ...contacts.map((contact) => ({
      id: contact.id,
      type: "contact" as const,
      name: contactFullName(contact) || contact.email || "Unnamed",
      email: contact.email ?? "",
      tagId: contact.tag_id,
      tagIds: contact.tag_ids?.length ? contact.tag_ids : contact.tag_id ? [contact.tag_id] : [],
    })),
    ...leads.map((lead) => ({
      id: lead.id,
      type: "lead" as const,
      name: `${lead.firstName ?? ""} ${lead.lastName ?? ""}`.trim() || String(lead.email ?? "") || "Unnamed",
      email: String(lead.email ?? ""),
      tagId: lead.tagId || null,
      tagIds: parseContactTags(lead.tagIds, lead.tagId),
    })),
    ...customers.map((customer) => ({
      id: customer.id,
      type: "customer" as const,
      name: `${customer.firstName ?? ""} ${customer.lastName ?? ""}`.trim() || String(customer.email ?? "") || "Unnamed",
      email: String(customer.email ?? ""),
      tagId: customer.tagId || null,
      tagIds: parseContactTags(customer.tagIds, customer.tagId),
    })),
  ], [contacts, leads, customers]);

  const selectionLabel = (_mode: ContactMode, ids: string[]) =>
    participants.filter((person) => ids.includes(person.id)).map((person) => person.name).join(", ");

  const toTaskPayload = (values: typeof emptyForm): TaskPayload => {
    return {
      subject: values.subject.trim(),
      due_date: values.dueDate || null,
      due_time: values.dueDate ? values.dueTime || null : null,
      contact_selection: {
        selection_type: "name",
        tag_id: null,
        contact_ids: values.contactIds,
      },
      status: values.status,
      priority: values.priority,
      reminder_enabled: values.reminder,
      reminder_at: values.reminder && values.reminderDate && values.reminderTime
        ? new Date(`${values.reminderDate}T${values.reminderTime}:00`).toISOString()
        : null,
      reminder_type: values.reminder ? values.reminderNotify : null,
      repeat_enabled: values.reminder && values.repeat,
      description: values.description.trim() || null,
      assigned_to: values.assignedTo || null,
    };
  };

  function fromApiTask(task: TaskApi, owner: string): Task {
    const reminderAt = task.reminder_at ? new Date(task.reminder_at) : null;
    const reminderFields = reminderAt && !Number.isNaN(reminderAt.getTime())
      ? localReminderFields(reminderAt)
      : { reminderDate: "", reminderTime: "" };
    return {
      id: task.id,
      subject: task.subject,
      dueDate: task.due_date ?? "",
      dueTime: task.due_time?.slice(0, 5) ?? "",
      status: task.status as TaskStatus,
      priority: task.priority as TaskPriority,
      owner: task.task_owner_name || (workspaceMembers.find((member) => member.id === task.task_owner_id)?.name ?? (task.task_owner_id === user?.id ? owner : "Former user")),
      ownerId: task.task_owner_id,
      assignedToId: task.assigned_to ?? "",
      assignedTo: task.assigned_to_name ?? workspaceMembers.find((member) => member.id === task.assigned_to)?.name ?? (task.assigned_to === user?.id ? taskOwner : task.assigned_to ? "Former user" : ""),
      completedById: task.completed_by ?? "",
      completedBy: task.completed_by_name ?? "Not recorded",
      contactMode: task.contact_selection.selection_type,
      tagId: task.contact_selection.tag_id ?? "",
      contactIds: task.contact_selection.contact_ids,
      contactLabel: "",
      reminder: task.reminder_enabled,
      ...reminderFields,
      reminderNotify: task.reminder_type ?? "Popup",
      repeat: task.repeat_enabled,
      description: task.description ?? "",
      reply: task.reply ?? "",
      replyBy: task.reply_by_name ?? "",
      replyAt: task.reply_at ?? "",
    };
  }

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const matchingTasks = tasks.filter((task) =>
      task.status !== "Completed" &&
      (!q || [task.subject, selectionLabel(task.contactMode, task.contactIds), task.owner, task.assignedTo, task.status, task.priority, boardPriorityBadge[task.priority]?.label ?? ""].some((value) => value.toLowerCase().includes(q))) &&
      (!filters.status || task.status === filters.status) &&
      (!filters.priority || task.priority === filters.priority) &&
      (!filters.owner || task.owner === filters.owner) &&
      (!filters.assignedTo || (task.assignedToId || "__unassigned") === filters.assignedTo),
    );
    return matchingTasks;
  }, [filters, participants, searchTerm, tasks]);
  const completedTasks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const matching = tasks.filter((task) =>
      task.status === "Completed" &&
      (!filters.priority || task.priority === filters.priority) &&
      (!filters.fromDate || (!!task.dueDate && task.dueDate >= filters.fromDate)) &&
      (!filters.toDate || (!!task.dueDate && task.dueDate <= filters.toDate)) &&
      (!filters.owner || task.owner === filters.owner) &&
      (!filters.assignedTo || (task.assignedToId || "__unassigned") === filters.assignedTo) &&
      (!q || [task.subject, selectionLabel(task.contactMode, task.contactIds), task.owner, task.assignedTo, task.status, task.priority].some((value) => value.toLowerCase().includes(q))),
    );
    const getValue = (task: Task): string => {
      switch (completedSort.key) {
        case "subject": return task.subject;
        case "dueDate": return task.dueDate;
        case "status": return task.status;
        case "priority": return task.priority;
        case "relatedTo": return selectionLabel(task.contactMode, task.contactIds);
        case "contactName": return participants.filter((participant) => task.contactIds.includes(participant.id)).map((participant) => participant.name).join(", ");
        case "taskOwner": return task.owner;
        case "assignedTo": return task.assignedTo;
        case "completedBy": return task.completedBy;
      }
    };
    const direction = completedSort.direction === "asc" ? 1 : -1;
    return matching.sort((a, b) => getValue(a).localeCompare(getValue(b), undefined, { numeric: true, sensitivity: "base" }) * direction);
  }, [completedSort, filters, participants, searchTerm, tasks]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / entriesPerPage));
  const currentPage = Math.min(page, totalPages);
  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages);
  const start = (currentPage - 1) * entriesPerPage;
  const visible = filtered.slice(start, start + entriesPerPage);
  const chartTasks = [...filtered, ...completedTasks];
  const completedTotalPages = Math.max(1, Math.ceil(completedTasks.length / entriesPerPage));
  const currentCompletedPage = Math.min(completedPage, completedTotalPages);
  const completedPageNumbers = getVisiblePageNumbers(currentCompletedPage, completedTotalPages);
  const visibleCompletedTasks = completedTasks.slice(
    (currentCompletedPage - 1) * entriesPerPage,
    currentCompletedPage * entriesPerPage,
  );
  const taskFilterOptions = (values: string[]): FilterOption[] =>
    [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b)).map((value) => ({ value, label: value }));
  const taskFilterFields: FilterField[] = activeTaskTab === "board"
    ? [
        { id: "status", label: "Status", value: filters.status, options: taskFilterOptions(boardStatuses) },
        { id: "priority", label: "Priority", value: filters.priority, options: taskFilterOptions(priorities) },
        { id: "owner", label: "Task owner", value: filters.owner, options: taskFilterOptions(tasks.map((task) => task.owner)) },
        { id: "assignedTo", label: "Assigned to", value: filters.assignedTo, options: [
          { value: "__unassigned", label: "Unassigned" },
          ...[...new Map(tasks.filter((task) => task.assignedToId).map((task) => [task.assignedToId, task.assignedTo])).entries()].map(([value, label]) => ({ value, label })),
        ] },
      ]
    : [
        { id: "priority", label: "Priority", value: filters.priority, options: taskFilterOptions(priorities) },
        { id: "fromDate", label: "Due from", value: filters.fromDate, type: "date", max: filters.toDate || undefined },
        { id: "toDate", label: "Due to", value: filters.toDate, type: "date", min: filters.fromDate || undefined },
        { id: "owner", label: "Task owner", value: filters.owner, options: taskFilterOptions(tasks.map((task) => task.owner)) },
        { id: "assignedTo", label: "Assigned to", value: filters.assignedTo, options: [
          { value: "__unassigned", label: "Unassigned" },
          ...[...new Map(tasks.filter((task) => task.assignedToId).map((task) => [task.assignedToId, task.assignedTo])).entries()].map(([value, label]) => ({ value, label })),
        ] },
      ];
  const toggleCompletedSort = (key: CompletedTaskSortKey) => {
    setCompletedSort((current) => ({ key, direction: current.key === key && current.direction === "asc" ? "desc" : "asc" }));
    setCompletedPage(1);
  };
  const selectionRows = displayMode === "list" ? chartTasks : visible;
  const visibleIds = selectionRows.map((task) => task.id);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
  const partiallySelected = !allSelected && visibleIds.some((id) => selectedIds.includes(id));
  const selectedCount = selectedIds.length;
  const canEditTask = (task: Task) => canUpdate && task.ownerId === user?.id;
  const bulkDelete = async () => {
    if (!canDelete || !selectedIds.length || !window.confirm(`Delete ${selectedIds.length} tasks?`)) return;
    try {
      await Promise.all(selectedIds.map((id) => deleteTask(id)));
      setTasks((current) => current.filter((task) => !selectedIds.includes(task.id)));
      setSelectedIds([]);
    } catch (error: unknown) {
      setApiError(error instanceof Error ? error.message : "Unable to delete tasks.");
    }
  };

  const openAdd = () => {
    if (!canCreate) return;
    setEditingId(null);
    setForm({ ...emptyForm, taskOwner, assignedTo: user?.id ?? "" });
    setErrors({});
    setPickerOpen(false);
    setReminderOpen(false);
    setShowForm(true);
  };

  const openEdit = (task: Task) => {
    if (!canUpdate) return;
    setEditingId(task.id);
    setForm({
      taskOwner: task.owner,
      subject: task.subject,
      dueDate: task.dueDate,
      dueTime: task.dueTime,
      status: task.status,
      priority: task.priority,
      contactMode: task.contactMode,
      contactIds: task.contactIds,
      reminder: task.reminder,
      reminderDate: task.reminderDate,
      reminderTime: task.reminderTime,
      reminderNotify: task.reminderNotify,
      repeat: task.repeat,
      description: task.description,
      tagId: task.tagId,
      assignedTo: task.assignedToId,
    });
    setErrors({});
    setPickerOpen(false);
    setReminderOpen(false);
    setShowForm(true);
  };

  const closeForm = () => {
    if (new URLSearchParams(location.search).has("task_id")) {
      navigate({ pathname: location.pathname, search: clearRecordActionSearch(location.search, "task") }, { replace: true });
    }
    setShowForm(false);
    setEditingId(null);
    setPickerOpen(false);
    setReminderOpen(false);
    embed?.onClose();
  };

  const closeTaskDetails = () => {
    if (new URLSearchParams(location.search).has("task_id")) {
      navigate({ pathname: location.pathname, search: clearRecordActionSearch(location.search, "task") }, { replace: true });
    }
    setDetailsTask(null);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (editingId ? !canUpdate : !canCreate) return;
    if (!form.subject.trim()) {
      setErrors({ subject: "Subject is required." });
      return;
    }

    try {
      setApiError("");
      const saved = editingId
        ? await updateTask(editingId, toTaskPayload(form))
        : await createTask(toTaskPayload(form));
      const task = fromApiTask(saved, taskOwner);
      setTasks((current) =>
        editingId ? current.map((item) => (item.id === editingId ? task : item)) : [task, ...current],
      );
      if (task.status === "Completed") {
        setCompletedPage(1);
        setActiveTaskTab("completed");
      } else setActiveTaskTab("board");
      closeForm();
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Unable to save task.");
    }
  };

  const markComplete = async (id: string) => {
    const current = tasks.find((item) => item.id === id);
    if (!current || (!canEditTask(current) && current.assignedToId !== user?.id)) return;
    try {
      const updated = !canEditTask(current)
        ? (await updateAssignedTask(id, { status: "Completed" })).task
        : await updateTask(id, { status: "Completed" });
      setTasks((current) => current.map((task) => (task.id === id ? fromApiTask(updated, taskOwner) : task)));
      setCompletedPage(1);
      setActiveTaskTab("completed");
      setDetailsTask(null);
      setCompleteId(null);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Unable to complete task.");
    }
  };

  const saveAssigneeUpdate = async () => {
    if (!detailsTask || detailsTask.assignedToId !== user?.id) return;
    try {
      const result = await updateAssignedTask(detailsTask.id, { status: detailsTask.status, ...(replyDraft.trim() ? { reply: replyDraft.trim() } : {}) });
      const updated = fromApiTask(result.task, taskOwner);
      setTasks((current) => current.map((task) => task.id === updated.id ? updated : task));
      if (updated.status === "Completed") {
        setCompletedPage(1);
        setActiveTaskTab("completed");
        setDetailsTask(null);
      } else {
        setActiveTaskTab("board");
        setDetailsTask(updated);
      }
      setReplyDraft("");
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Unable to update task.");
    }
  };

  const openDetails = (task: Task) => {
    setDetailsTask(task);
    setReplyDraft("");
  };

  const loadReallocationPreview = async () => {
    const defaultRecipient = reallocationOptions?.active_members[0];
    if (!currentWorkspace?.id || !reallocationFromUserId || !defaultRecipient) return;
    setReallocationLoading(true);
    setApiError("");
    try {
      const preview = await getTaskReallocationPreview(currentWorkspace.id, reallocationFromUserId, defaultRecipient.user_id);
      setReallocationPreview(preview);
      setReallocationAssignments({});
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Unable to preview task reallocation.");
      setReallocationPreview(null);
      setReallocationAssignments({});
    } finally {
      setReallocationLoading(false);
    }
  };

  const confirmTaskReallocation = async () => {
    if (!currentWorkspace?.id || !reallocationPreview || !selectedReallocationTasks.length) return;
    setReallocationSaving(true);
    setApiError("");
    try {
      const assignments = selectedReallocationTasks.map((task) => ({ task_id: task.id, to_user_id: reallocationAssignments[task.id] }));
      const result = await reallocateTasks({
        workspace_id: currentWorkspace.id,
        from_user_id: reallocationPreview.from_user.user_id,
        assignments,
      });
      const nameById = new Map((reallocationOptions?.active_members ?? []).map((person) => [person.user_id, person.name]));
      const assigneeByTask = new Map(assignments.map((assignment) => [assignment.task_id, assignment.to_user_id]));
      const movedToCounts = new Map<string, number>();
      assignments.forEach(({ to_user_id }) => movedToCounts.set(to_user_id, (movedToCounts.get(to_user_id) ?? 0) + 1));
      const distribution = [...movedToCounts].map(([userId, count]) => `${nameById.get(userId) ?? "Member"}: ${count}`).join(", ");
      setTasks((current) => current.map((task) => {
        const assignedId = assigneeByTask.get(task.id);
        return assignedId ? { ...task, assignedToId: assignedId, assignedTo: nameById.get(assignedId) ?? task.assignedTo } : task;
      }));
      setSuccessNotice(`${result.moved_count} task${result.moved_count === 1 ? "" : "s"} reassigned (${distribution}). ${result.pending_count} pending, ${result.completed_count} completed.`);
      setShowReallocationConfirm(false);
      setReallocationPreview(null);
      setReallocationAssignments({});
      setReallocationFromUserId("");
      const options = await getTaskReallocationOptions(currentWorkspace.id);
      setReallocationOptions(options);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Unable to reassign tasks. Refresh the preview and try again.");
      setShowReallocationConfirm(false);
    } finally {
      setReallocationSaving(false);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const taskId = params.get("task_id");
    const action = params.get("task_action") === "edit" ? "edit" : "view";
    const task = taskId ? tasks.find((item) => item.id === taskId) : null;
    if (!taskId) {
      openedTaskQuery.current = "";
      setDetailsTask(null);
      if (editingId) {
        setEditingId(null);
        setShowForm(false);
      }
      return;
    }
    const actionKey = `${taskId}:${action}`;
    if (task && openedTaskQuery.current !== actionKey) {
      openedTaskQuery.current = actionKey;
      if (action === "edit") {
        setDetailsTask(null);
        openEdit(task);
      }
      else openDetails(task);
    }
  }, [editingId, location.search, tasks]);

  const moveTask = async (id: string, status: TaskStatus) => {
    const task = tasks.find((item) => item.id === id);
    if (!task || task.status === status) return;
    try {
      if (!canEditTask(task) && task.assignedToId !== user?.id) return;
      const updated = !canEditTask(task)
        ? (await updateAssignedTask(id, { status })).task
        : await updateTask(id, { status });
      setTasks((current) => current.map((item) => item.id === id ? fromApiTask(updated, taskOwner) : item));
      if (status === "Completed") {
        setCompletedPage(1);
        setActiveTaskTab("completed");
      }
    } catch (error) { setApiError(error instanceof Error ? error.message : "Unable to move task."); }
  };

  const confirmDelete = async () => {
    if (!canDelete || !deleteId) return;
    try {
      await deleteTask(deleteId);
      setTasks((current) => current.filter((task) => task.id !== deleteId));
      setDeleteId(null);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Unable to delete task.");
    }
  };

  const togglePicked = (id: string) =>
    setPickerSelection((current) =>
      current.includes(id)
        ? current.filter((x) => x !== id)
        : [...current, id],
    );

  const pickerItems = participants.filter((person) =>
    pickerSource === "untagged" ? person.tagIds.length === 0 : person.type === pickerSource,
  );
  const visiblePickerItems = pickerItems.filter((item) => {
    const query = pickerSearch.trim().toLowerCase();
    return !query || item.name.toLowerCase().includes(query) || item.email.toLowerCase().includes(query);
  });
  const allPickerItemsSelected =
    visiblePickerItems.length > 0 &&
    visiblePickerItems.every((item) => pickerSelection.includes(item.id));
  const toggleAllPickerItems = () =>
    setPickerSelection((current) => {
      if (allPickerItemsSelected) {
        return current.filter((id) => !visiblePickerItems.some((item) => item.id === id));
      }
      return [...new Set([...current, ...visiblePickerItems.map((item) => item.id)])];
    });
  const openContactPicker = () => {
    setPickerSelection(form.contactIds);
    setPickerSource("contact");
    setPickerSearch("");
    setPickerOpen(true);
  };
  const applyContactPicker = () => {
    setForm((current) => ({ ...current, contactMode: "name", tagId: "", contactIds: pickerSelection }));
    setPickerOpen(false);
  };

  const embedInit = useRef(false);
  useEffect(() => {
    if (!embed || embedInit.current) return;
    if (!embed.editId) {
      embedInit.current = true;
      openAdd();
      return;
    }
    const target = tasks.find((x) => x.id === embed.editId);
    if (target) {
      embedInit.current = true;
      openEdit(target);
    }
  });

  return (
    <>
      {!embed && <PageMeta title="Task | Yatzar Operations" description="Yatzar Operations tasks" />}
      {!embed && <PageBreadcrumb pageTitle="Task" parent={{ label: "Activities" }} />}
      {apiError && (
        <div role="alert" className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
          {apiError}
        </div>
      )}

      {!showForm && !embed && (
        <section className="overflow-visible rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
          <div className="flex flex-col gap-4 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800">
            <div>
              <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">Task Information</h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Track and manage tasks in one place.
              </p>
            </div>
            {canCreate && <button
              type="button"
              onClick={openAdd}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600"
            >
              <span className="text-lg leading-none">+</span>Create Task
            </button>}
          </div>

          <div className="flex gap-6 border-b border-gray-200 px-5 dark:border-gray-800" role="tablist" aria-label="Task views">
            <button
              type="button"
              role="tab"
              aria-selected={activeTaskTab === "board"}
              onClick={() => setActiveTaskTab("board")}
              className="app-tab"
            >
              <Columns3 size={16} aria-hidden="true" />
              Board
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTaskTab === "completed"}
              onClick={() => setActiveTaskTab("completed")}
              className="app-tab"
            >
              <CheckCircle2 size={16} aria-hidden="true" />
              Completed
            </button>
            {canReallocate && <button
              type="button"
              role="tab"
              aria-selected={activeTaskTab === "reallocation"}
              onClick={() => setActiveTaskTab("reallocation")}
              className="app-tab"
            >
              <ArrowRightLeft size={16} aria-hidden="true" />
              Task Reallocation
            </button>}
          </div>

          {successNotice && activeTaskTab === "reallocation" && <div role="status" className="mx-5 mt-4 rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-300">{successNotice}</div>}

          <div className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 ${activeTaskTab === "reallocation" ? "hidden" : ""}`}>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">Show
                <select value={entriesPerPage} onChange={(e) => { setEntriesPerPage(Number(e.target.value)); setPage(1); setCompletedPage(1); }} className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300">
                  {[5, 10, 25, 50].map((n) => <option key={n} value={n}>{n}</option>)}
                </select> entries
              </label>
              {activeTaskTab === "board" && <RecordViewSwitch value={displayMode} onChange={(mode) => setDisplayMode(mode === "kanban" ? "kanban" : mode === "chart" ? "chart" : "list")} kanban />}
              <div className="hidden w-3 shrink-0 sm:block" aria-hidden="true" />
              <input type="search" value={searchTerm} onChange={(e) => { setSearchTerm(e.target.value); setPage(1); setCompletedPage(1); }} placeholder="Search tasks" className="h-11 w-full rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 outline-none focus:border-brand-300 sm:w-64 sm:shrink-0 dark:border-gray-800 dark:text-white/90" />
              <FilterMenu
                fields={taskFilterFields}
                onChange={(id, value) => {
                  setFilters((current) => ({ ...current, [id]: value }));
                  setPage(1);
                  setCompletedPage(1);
                }}
                onClear={() => {
                  setFilters({ status: "", priority: "", owner: "", assignedTo: "", fromDate: "", toDate: "" });
                  setPage(1);
                  setCompletedPage(1);
                }}
              />
            </div>
            {activeTaskTab === "board" && canDelete && displayMode !== "chart" && (
              <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(element) => { if (element) element.indeterminate = partiallySelected; }}
                  disabled={visibleIds.length === 0}
                  onChange={() => setSelectedIds((current) => allSelected
                    ? current.filter((id) => !visibleIds.includes(id))
                    : [...new Set([...current, ...visibleIds])])}
                  className="size-4 accent-brand-500"
                  aria-label={displayMode === "list" ? "Select all filtered tasks" : "Select all tasks on this page"}
                />
                {displayMode === "list" ? "Select all filtered" : "Select all on page"}
              </label>
            )}
            {activeTaskTab === "completed" && <div className="flex flex-wrap items-center gap-2">
              <details className="relative">
                <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 dark:border-gray-800 dark:text-gray-300"><Columns3 size={15} /> Columns</summary>
                <div className="absolute right-0 z-20 mt-2 w-48 rounded-xl border border-gray-200 bg-white p-3 shadow-xl dark:border-gray-800 dark:bg-gray-dark">
                  {["Subject", "Due Date", "Status", "Priority", "Related To", "Contact Name", "Task Owner", "Assigned To", "Completed By"].map((heading, index) => <label key={heading} className="flex items-center gap-2 py-1.5 text-sm text-gray-700 dark:text-gray-300"><input type="checkbox" checked={completedColumns[index]} onChange={() => setCompletedColumns((current) => current.map((visible, i) => i === index ? !visible : visible))} className="accent-brand-500" />{heading}</label>)}
                </div>
              </details>
            </div>}
          </div>

          {activeTaskTab === "board" && displayMode !== "chart" && canDelete && selectedCount > 0 && <div className="flex items-center justify-between border-b border-gray-200 bg-blue-50 px-5 py-3 text-sm dark:border-gray-800 dark:bg-white/5"><span>{selectedCount} selected</span><div className="flex gap-2"><button type="button" onClick={() => setSelectedIds([])} className="rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-700 dark:bg-transparent">Clear selection</button><button type="button" onClick={() => void bulkDelete()} className="rounded-lg bg-red-600 px-3 py-2 font-medium text-white">Delete {selectedCount}</button></div></div>}

          {activeTaskTab === "board" && displayMode === "chart" && <RecordChartView rows={chartTasks} title="Tasks chart" fields={[
            { label: "Task", get: (task) => task.subject },
            { label: "Due Date", get: (task) => task.dueDate },
            { label: "Status", get: (task) => task.status },
            { label: "Priority", get: (task) => priorityLabel(task.priority) },
            { label: "Related To", get: (task) => selectionLabel(task.contactMode, task.contactIds) },
            { label: "Task Owner", get: (task) => task.owner },
            { label: "Assigned To", get: (task) => task.assignedTo },
            { label: "Completed By", get: (task) => task.completedBy },
          ]} />}

          {activeTaskTab === "board" && displayMode === "list" && <div className="custom-scrollbar max-w-full overflow-x-auto border-t border-gray-200 dark:border-gray-800">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500 dark:bg-white/5 dark:text-gray-400"><tr>{canDelete && <th className="w-10 px-3 py-3"><span className="sr-only">Select task</span></th>}{["Task", "Status", "Due Date", "Priority", "Related To", "Task Owner", "Assigned To"].map((heading) => <th key={heading} className="px-4 py-3 font-medium">{heading}</th>)}<th className="px-4 py-3 text-center font-medium">Actions</th></tr></thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">{chartTasks.map((task) => <tr key={task.id} className="hover:bg-gray-50 dark:hover:bg-white/5">{canDelete && <td className="px-3 py-3"><input type="checkbox" checked={selectedIds.includes(task.id)} onChange={() => setSelectedIds((current) => current.includes(task.id) ? current.filter((id) => id !== task.id) : [...current, task.id])} aria-label={`Select ${task.subject}`} className="size-4 accent-brand-500" /></td>}<td className="px-4 py-3 font-medium text-gray-800 dark:text-gray-200">{task.subject}</td><td className="px-4 py-3 text-gray-600 dark:text-gray-300">{task.status}</td><td className="px-4 py-3 text-gray-600 dark:text-gray-300">{task.dueDate || "—"}</td><td className="px-4 py-3 text-gray-600 dark:text-gray-300">{priorityLabel(task.priority)}</td><td className="px-4 py-3 text-gray-600 dark:text-gray-300">{selectionLabel(task.contactMode, task.contactIds) || "—"}</td><td className="px-4 py-3 text-gray-600 dark:text-gray-300">{task.owner || "—"}</td><td className="px-4 py-3 text-gray-600 dark:text-gray-300">{task.assignedTo || "—"}</td><td className="px-4 py-3"><div className="grid w-36 grid-cols-4 items-center justify-items-center">
                <Link to={{ pathname: location.pathname, search: recordActionSearch(location.search, "task", task.id, "view") }} title="View task" aria-label={`View ${task.subject}`} className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200"><Eye size={16} /></Link>
                {canEditTask(task) ? <Link to={{ pathname: location.pathname, search: recordActionSearch(location.search, "task", task.id, "edit") }} title="Edit task" aria-label={`Edit ${task.subject}`} className="action-icon rounded-md p-1.5"><Pencil size={16} /></Link> : <span aria-hidden="true" />}
                {task.status !== "Completed" && (canEditTask(task) || task.assignedToId === user?.id) ? <button type="button" onClick={() => setCompleteId(task.id)} title="Mark complete" aria-label={`Mark ${task.subject} complete`} className="rounded-md p-1.5 text-green-600 hover:bg-green-50 dark:hover:bg-green-500/10"><CheckCircle2 size={16} /></button> : <span aria-hidden="true" />}
                {canDelete && task.ownerId === user?.id ? <button type="button" onClick={() => setDeleteId(task.id)} title="Delete task" aria-label={`Delete ${task.subject}`} className="rounded-md p-1.5 text-error-500 hover:bg-error-50 dark:hover:bg-error-500/10"><Trash2 size={16} /></button> : <span aria-hidden="true" />}
              </div></td></tr>)}</tbody>
            </table>
            {!chartTasks.length && <p className="py-10 text-center text-sm text-gray-500">No tasks match your search.</p>}
          </div>}

          <div className={activeTaskTab === "board" && displayMode === "kanban" ? "block" : "hidden"}>
          <div className="@container px-5 py-5">
            <div className="grid grid-cols-1 gap-4 @min-[500px]:grid-cols-2 @min-[1040px]:grid-cols-4">
              {boardStatuses.map((status) => {
                const columnTasks = visible.filter((task) => task.status === status);
                return (
                  <section
                    key={status}
                    aria-label={status}
                    onDragOver={(event) => {
                      if (!draggedTaskId) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      setDragOverStatus(status);
                    }}
                    onDragLeave={(event) => {
                      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
                        setDragOverStatus((current) => current === status ? null : current);
                      }
                    }}
                    onDrop={(event) => {
                      if (!draggedTaskId) return;
                      event.preventDefault();
                      void moveTask(draggedTaskId, status);
                      setDraggedTaskId(null);
                      setDragOverStatus(null);
                    }}
                    className={`h-[450px] min-w-0 rounded-xl flex flex-col border p-3 transition-colors dark:bg-white/2 ${dragOverStatus === status ? "border-dashed border-brand-400 bg-brand-50/70 ring-2 ring-brand-200 dark:bg-brand-500/10" : "border-gray-200 bg-gray-50/70 dark:border-gray-800"}`}
                  >
                    <header className="mb-3 flex items-center justify-between rounded-lg bg-[#00a6f4]/10 px-3 py-3 text-sm font-semibold text-[#005b87] dark:bg-[#00a6f4]/15 dark:text-[#70ceff]">
                      <span>{status}</span>
                      <span className="rounded-full bg-[#00a6f4]/20 px-2 py-0.5 text-xs text-[#007db8] dark:bg-[#00a6f4]/20 dark:text-[#70ceff]">{columnTasks.length}</span>
                    </header>
                    <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
                      {columnTasks.map((task) => {
                        const canEdit = canEditTask(task);
                        const canMove = canEdit || task.assignedToId === user?.id;
                        const priority = boardPriorityBadge[task.priority];
                        const assignee = workspaceMembers.find((member) => member.id === task.assignedToId);
                        const assigneeName = assignee?.name || task.assignedTo || "Unknown assignee";
                        const assigneePhoto = assignee?.photo || (task.assignedToId === user?.id ? user.photo : null);
                        const assigneePhotoUrl = assigneePhoto && getStorageFileUrl(assigneePhoto);
                        const dueDate = task.dueDate
                          ? taskCardDate.format(new Date(task.dueDate)).replace(/ (\d{4})$/, ", $1")
                          : "—";
                        return (
                          <article
                            key={task.id}
                            draggable={canMove}
                            onDragStart={(event) => {
                              event.dataTransfer.effectAllowed = "move";
                              event.dataTransfer.setData("text/plain", task.id);
                              setDraggedTaskId(task.id);
                            }}
                            onDragEnd={() => {
                              setDraggedTaskId(null);
                              setDragOverStatus(null);
                            }}
                            className={`min-h-36 rounded-lg border border-[#e5e5e5] bg-white px-3 py-2.5 font-inter text-[11px] leading-4 text-black shadow-sm transition-opacity dark:border-[#303030] dark:bg-[#1a1a1a] dark:text-gray-100 ${canMove ? "cursor-grab active:cursor-grabbing" : ""} ${draggedTaskId === task.id ? "opacity-40" : ""}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <h4 title={task.subject} className="min-w-0 truncate text-lg leading-6 font-medium">{task.subject}</h4>
                              {priority && (
                                <span className={`mt-0.5 inline-flex h-[19px] shrink-0 items-center rounded-[5px] px-2.5 text-[8px] leading-none ${priority.color}`}>
                                  {priority.label}
                                </span>
                              )}
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
                              <span className="inline-flex shrink-0 items-center gap-1.5" title={task.dueTime ? `Due ${dueDate} · ${formatTime(task.dueTime)}` : "Due date"}>
                                <ClockFading size={15} strokeWidth={1.5} aria-hidden="true" />
                                <span className="sr-only">Due date </span>
                                {task.dueDate ? <time dateTime={task.dueDate}>{dueDate}</time> : dueDate}
                              </span>
                              <span className="inline-flex min-w-0 items-center gap-1.5" title={`Owner: ${task.owner}`}>
                                <UserRound size={15} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                                <span className="sr-only">Owner </span>
                                <span className="truncate">{task.owner}</span>
                              </span>
                            </div>

                            <div className="mt-2.5">
                              <p className="text-[#707070] dark:text-gray-400">Assignee</p>
                              <div className="mt-1.5 flex min-h-5 items-center">
                                {task.assignedToId ? (
                                  <span
                                    role="img"
                                    aria-label={assigneeName}
                                    title={assigneeName}
                                    className="relative inline-grid size-5 place-items-center overflow-hidden rounded-full bg-[#182430] text-[8px] font-medium text-white"
                                  >
                                    {(assignee?.name || task.assignedTo).trim().split(/\s+/).slice(0, 2).map((name) => name[0]).join("").toUpperCase() || "?"}
                                    {assigneePhotoUrl && (
                                      <img
                                        key={assigneePhotoUrl}
                                        src={assigneePhotoUrl}
                                        alt=""
                                        draggable={false}
                                        onError={(event) => { event.currentTarget.hidden = true; }}
                                        className="absolute inset-0 size-full object-cover"
                                      />
                                    )}
                                  </span>
                                ) : (
                                  <span className="text-[#707070] dark:text-gray-400">Unassigned</span>
                                )}
                              </div>
                            </div>

                            <div className="mt-1.5 flex min-h-6 flex-wrap items-center justify-between gap-x-1">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className={boardStatusColor[status]}>{status === "Not Started" ? "Not started" : status}</span>
                                {canDelete && (
                                  <input
                                    type="checkbox"
                                    checked={selectedIds.includes(task.id)}
                                    onChange={() => setSelectedIds((current) => current.includes(task.id) ? current.filter((id) => id !== task.id) : [...current, task.id])}
                                    aria-label={`Select ${task.subject}`}
                                    className="size-3 shrink-0 accent-brand-500"
                                  />
                                )}
                              </div>
                              <div className="-mr-1 flex items-center">
                                {canEdit && (
                                  <Link to={{ pathname: location.pathname, search: recordActionSearch(location.search, "task", task.id, "edit") }} aria-label="Edit task" title="Edit" className={`${taskCardAction} action-icon`}>
                                    <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />
                                  </Link>
                                )}
                                <Link to={{ pathname: location.pathname, search: recordActionSearch(location.search, "task", task.id, "view") }} title="View task" aria-label={`View ${task.subject}`} className={`${taskCardAction} text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200`}>
                                  <Eye size={14} strokeWidth={1.5} aria-hidden="true" />
                                </Link>
                                {canMove && (
                                  <button type="button" onClick={() => setCompleteId(task.id)} aria-label="Mark completed" title="Mark complete" className={`${taskCardAction} text-[#00cc00]`}>
                                    <CheckCircle2 size={15} strokeWidth={1.5} aria-hidden="true" />
                                  </button>
                                )}
                                {canDelete && task.ownerId === user?.id && (
                                  <button type="button" onClick={() => setDeleteId(task.id)} aria-label="Delete task" title="Delete" className={`${taskCardAction} text-[#cc0000]`}>
                                    <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                      {draggedTaskId && dragOverStatus === status && (
                        <div className="flex min-h-16 items-center justify-center rounded-lg border-2 border-dashed border-brand-400 bg-brand-50/60 text-sm font-medium text-brand-600 dark:bg-brand-500/10">
                          Drop task here
                        </div>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-gray-200 p-4 text-sm text-gray-500 sm:p-5 dark:border-gray-800 dark:text-gray-400">
            <span>Total Records <b className="text-gray-800 dark:text-white/90">{filtered.length}</b></span>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="size-9 rounded-lg border border-gray-200 disabled:opacity-40 dark:border-gray-800">‹</button>
              {pageNumbers.map((pageNumber) => (
                <button key={pageNumber} type="button" onClick={() => setPage(pageNumber)} aria-current={currentPage === pageNumber ? "page" : undefined} className={`size-9 rounded-lg border text-sm ${currentPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"}`}>
                  {pageNumber}
                </button>
              ))}
              <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="size-9 rounded-lg border border-gray-200 disabled:opacity-40 dark:border-gray-800">›</button>
            </div>
          </div>
          </div>
          {activeTaskTab === "completed" && (
            <div className="overflow-hidden border-t border-gray-200 dark:border-gray-800">
              <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/[0.02]">
                <tr>
                  {([
                    { label: "Subject", key: "subject" },
                    { label: "Due Date", key: "dueDate" },
                    { label: "Status", key: "status" },
                    { label: "Priority", key: "priority" },
                    { label: "Related To", key: "relatedTo" },
                    { label: "Contact Name", key: "contactName" },
                    { label: "Task Owner", key: "taskOwner" },
                    { label: "Assigned To", key: "assignedTo" },
                    { label: "Completed By", key: "completedBy" },
                  ] as const).map(({ label, key }, index) => completedColumns[index] && (
                    <SortableTableHeader
                      key={label}
                      className="whitespace-nowrap px-4 py-3 text-xs font-medium uppercase tracking-wide text-gray-500 sm:px-5 dark:text-gray-400"
                      direction={completedSort.key === key ? completedSort.direction : undefined}
                      onSort={() => toggleCompletedSort(key)}
                    >
                      {label}
                    </SortableTableHeader>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {visibleCompletedTasks.map((task) => {
                  const taskParticipants = participants.filter((participant) => task.contactIds.includes(participant.id));
                  const relatedTypes = [...new Set(taskParticipants.map((participant) => participantSourceLabels[participant.type]))];
                  return (
                    <tr key={task.id} className="hover:bg-gray-50 dark:hover:bg-white/[0.02]">
                      {completedColumns[0] && <td className="max-w-72 px-4 py-3 font-medium text-gray-800 sm:px-5 dark:text-white/90">
                        <button type="button" onClick={() => void openDetails(task)} className="text-left hover:text-brand-600 dark:hover:text-brand-400">
                          {task.subject}
                        </button>
                      </td>}
                      {completedColumns[1] && <td className="whitespace-nowrap px-4 py-3 text-gray-600 sm:px-5 dark:text-gray-300">{formatDate(task.dueDate)}{task.dueTime ? ` · ${formatTime(task.dueTime)}` : ""}</td>}
                      {completedColumns[2] && <td className="px-4 py-3 sm:px-5">
                        <span className="rounded-full px-2.5 py-1 text-xs font-medium text-success-600 dark:bg-success-500/15 dark:text-success-500">Completed</span>
                      </td>}
                      {completedColumns[3] && <td className="px-4 py-3 sm:px-5">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${priorityBadgeStyle[task.priority]}`}>{priorityLabel(task.priority)}</span>
                      </td>}
                      {completedColumns[4] && <td className="px-4 py-3 text-gray-600 sm:px-5 dark:text-gray-300">{relatedTypes.join(", ") || "—"}</td>}
                      {completedColumns[5] && <td className="max-w-64 px-4 py-3 text-gray-600 sm:px-5 dark:text-gray-300">
                        {taskParticipants.map((participant) => participant.name).join(", ") || "—"}
                      </td>}
                      {completedColumns[6] && <td className="px-4 py-3 text-gray-600 sm:px-5 dark:text-gray-300">{task.owner}</td>}
                      {completedColumns[7] && <td className="px-4 py-3 text-gray-600 sm:px-5 dark:text-gray-300">{task.assignedTo || "—"}</td>}
                      {completedColumns[8] && <td className="px-4 py-3 text-gray-600 sm:px-5 dark:text-gray-300">{task.completedBy}</td>}
                    </tr>
                  );
                })}
                {completedTasks.length === 0 && (
                  <tr>
                    <td colSpan={Math.max(1, completedColumns.filter(Boolean).length)} className="px-5 py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                      No completed tasks yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {completedTasks.length > 0 && (
            <div className="flex items-center justify-between border-t border-gray-200 p-4 text-sm text-gray-500 sm:p-5 dark:border-gray-800 dark:text-gray-400">
              <span>Total Records <b className="text-gray-800 dark:text-white/90">{completedTasks.length}</b></span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentCompletedPage === 1}
                  onClick={() => setCompletedPage(currentCompletedPage - 1)}
                  aria-label="Previous completed tasks page"
                  className="size-9 rounded-lg border border-gray-200 disabled:opacity-40 dark:border-gray-800"
                >
                  ‹
                </button>
                {completedPageNumbers.map((pageNumber) => (
                  <button
                    key={pageNumber}
                    type="button"
                    onClick={() => setCompletedPage(pageNumber)}
                    aria-current={currentCompletedPage === pageNumber ? "page" : undefined}
                    className={`size-9 rounded-lg border text-sm ${currentCompletedPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"}`}
                  >
                    {pageNumber}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={currentCompletedPage === completedTotalPages}
                  onClick={() => setCompletedPage(currentCompletedPage + 1)}
                  aria-label="Next completed tasks page"
                  className="size-9 rounded-lg border border-gray-200 disabled:opacity-40 dark:border-gray-800"
                >
                  ›
                </button>
              </div>
            </div>
          )}
            </div>
          )}
          {activeTaskTab === "reallocation" && canReallocate && (
            <div className="space-y-5 border-t border-gray-200 p-5 dark:border-gray-800">
              <h4 className="text-base font-semibold text-gray-800 dark:text-white/90">Reallocate tasks from a former workspace member</h4>
              {!currentWorkspace?.id ? <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">Select a workspace to manage task reallocation.</p>
                : reallocationLoading && !reallocationOptions ? <div className="rounded-xl border border-gray-200 p-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">Loading workspace members and tasks…</div>
                : <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
                  <div className="space-y-4 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Former member<select value={reallocationFromUserId} onChange={(event) => { setReallocationFromUserId(event.target.value); setReallocationPreview(null); setReallocationAssignments({}); }} className={`${inputClass} mt-2`} disabled={!reallocationOptions?.former_assignees.length || reallocationLoading}><option value="">Select a former member</option>{reallocationOptions?.former_assignees.map((person) => <option key={person.user_id} value={person.user_id}>{person.name} · {person.pending_tasks} pending, {person.completed_tasks} completed</option>)}</select></label>
                    <button type="button" onClick={() => void loadReallocationPreview()} disabled={!reallocationFromUserId || !reallocationOptions?.active_members.length || reallocationLoading} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"><Eye size={16} />{reallocationLoading ? "Loading preview…" : "Preview affected tasks"}</button>
                    {reallocationOptions && !reallocationOptions.former_assignees.length && <p className="text-sm text-gray-500 dark:text-gray-400">No former members have assigned tasks in this workspace.</p>}
                    {reallocationOptions && reallocationOptions.former_assignees.length > 0 && !reallocationOptions.active_members.length && <p className="text-sm text-amber-700 dark:text-amber-300">There are no active workspace members available for reassignment.</p>}
                  </div>
                  {reallocationPreview ? <div className="min-w-0 space-y-4">
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm text-brand-800 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-200"><strong>Tasks assigned to {reallocationPreview.from_user.name}</strong><span className="ml-auto">{reallocationPreview.task_count} total · {reallocationPreview.pending_count} pending · {reallocationPreview.completed_count} completed</span></div>
                    {reallocationPreview.tasks.length ? <>
                      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800"><div className="max-h-80 overflow-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="sticky top-0 bg-gray-50 text-xs uppercase tracking-wide text-gray-500 dark:bg-gray-900 dark:text-gray-400"><tr>{["Task", "Status", "Created by", "Completed by", "Reassign to"].map((heading) => <th key={heading} className="px-4 py-3 font-medium">{heading}</th>)}</tr></thead><tbody className="divide-y divide-gray-100 dark:divide-gray-800">{reallocationPreview.tasks.map((task) => <tr key={task.id}><td className="max-w-72 truncate px-4 py-3 font-medium text-gray-800 dark:text-gray-200" title={task.subject}>{task.subject}</td><td className="px-4 py-3 text-gray-600 dark:text-gray-300">{task.status}</td><td className="px-4 py-3 text-gray-600 dark:text-gray-300">{task.task_owner_name}</td><td className="px-4 py-3 text-gray-600 dark:text-gray-300">{task.completed_by_name || "Not recorded"}</td><td className="min-w-56 px-3 py-2"><ReallocationMemberPicker taskId={task.id} value={reallocationAssignments[task.id] ?? ""} members={reallocationOptions?.active_members.filter((person) => person.user_id !== reallocationPreview.from_user.user_id) ?? []} disabled={reallocationSaving} onChange={(userId) => setReallocationAssignments((current) => {
                        const next = { ...current };
                        if (userId) next[task.id] = userId; else delete next[task.id];
                        return next;
                      })} /></td></tr>)}</tbody></table></div></div>
                      <button type="button" onClick={() => setShowReallocationConfirm(true)} disabled={reallocationSaving || !selectedReallocationTasks.length} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-50"><ArrowRightLeft size={16} />Review {selectedReallocationTasks.length} selected assignments</button>
                    </> : <p className="rounded-lg border border-gray-200 p-5 text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">No tasks are currently assigned to this member.</p>}
                  </div> : <div className="flex min-h-44 items-center justify-center rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">Choose a former member and preview their affected tasks. Select recipients only for tasks you want to reassign.</div>}
                </div>}
            </div>
          )}
        </section>
      )}

      {showReallocationConfirm && reallocationPreview && <div className="fixed inset-0 z-[100] grid place-items-center bg-black/50 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !reallocationSaving) setShowReallocationConfirm(false); }}>
        <section role="alertdialog" aria-modal="true" aria-labelledby="reallocation-confirm-title" className="w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-700 dark:bg-gray-dark">
          <h3 id="reallocation-confirm-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">Confirm task reallocation</h3>
          <p className="mt-3 text-sm leading-6 text-gray-600 dark:text-gray-300">Reassign these {selectedReallocationTasks.length} selected task{selectedReallocationTasks.length === 1 ? "" : "s"} from <strong>{reallocationPreview.from_user.name}</strong>? This includes {selectedReallocationTasks.filter((task) => task.status === "Completed").length} completed and {selectedReallocationTasks.filter((task) => task.status !== "Completed").length} pending tasks. Tasks without a selected recipient will stay assigned as they are. Task creators and recorded completion history remain unchanged.</p>
          <div className="mt-4 max-h-48 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 px-3 dark:divide-gray-800 dark:border-gray-700">{selectedReallocationTasks.map((task) => {
            const assigneeId = reallocationAssignments[task.id];
            const assigneeName = reallocationOptions?.active_members.find((person) => person.user_id === assigneeId)?.name ?? "Select a member";
            return <div key={task.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0 truncate text-gray-700 dark:text-gray-300">{task.subject}</span><span className="shrink-0 font-medium text-gray-800 dark:text-white/90">{assigneeName}</span></div>;
          })}</div>
          <div className="mt-6 flex justify-end gap-3"><button type="button" disabled={reallocationSaving} onClick={() => setShowReallocationConfirm(false)} className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 dark:border-gray-700 dark:text-gray-300">Cancel</button><button type="button" disabled={reallocationSaving} onClick={() => void confirmTaskReallocation()} className="h-10 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white disabled:opacity-50">{reallocationSaving ? "Reassigning…" : "Confirm reallocation"}</button></div>
        </section>
      </div>}

      {showForm && (
        <form
          onSubmit={handleSave}
          noValidate
          className="mx-auto w-full max-w-6xl rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark"
        >
          <div className="flex items-center justify-between border-b border-gray-200 p-5 dark:border-gray-800">
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              {editingId ? "Edit task" : "Add task"}
            </h3>
            <div className="flex gap-3">
              <button type="button" onClick={closeForm} className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-gray-dark dark:hover:text-white">
                ← Back to table
              </button>
              {(editingId ? canUpdate : canCreate) && <button type="submit" className="h-10 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600">
                Save task
              </button>}
            </div>
          </div>

          <div className="space-y-6 p-5 sm:p-6">
            <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">Task information</h4>
            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <label htmlFor="task-owner" className={labelClass}>Task owner</label>
                <input id="task-owner" value={form.taskOwner} readOnly className={`${inputClass} cursor-not-allowed`} />
              </div>
              <WorkspaceAssigneeField
                id="task-assigned-to"
                value={form.assignedTo}
                members={workspaceMembers}
                onChange={(assignedTo) => setForm((current) => ({ ...current, assignedTo }))}
              />
              <div>
                <label htmlFor="task-subject" className={labelClass}>Subject</label>
                <input
                  id="task-subject"
                  value={form.subject}
                  onChange={(e) => {
                    setForm({ ...form, subject: e.target.value });
                    setErrors({});
                  }}
                  placeholder="Enter subject"
                  className={`${inputClass}${errors.subject ? " border-red-500" : ""}`}
                />
                {errors.subject && <p className="mt-1 text-xs text-red-600">{errors.subject}</p>}
              </div>
              <div>
                <label htmlFor="task-due" className={labelClass}>Due date and time</label>
                <input
                  id="task-due"
                  type="datetime-local"
                  value={form.dueDate ? `${form.dueDate}T${form.dueTime || "00:00"}` : ""}
                  onChange={(event) => {
                    const [dueDate, dueTime = ""] = event.target.value.split("T");
                    setForm((current) => ({ ...current, dueDate, dueTime }));
                  }}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Participants</label>
              <div className="flex min-h-[44px] items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-1.5 text-sm dark:border-gray-800">
                <div className="flex flex-wrap gap-1.5">
                  {form.contactIds.length === 0 && <span className="text-gray-400">None</span>}
                  {form.contactIds.map((id) => {
                    const person = participants.find((item) => item.id === id);
                    return (
                      <span key={id} title={person ? undefined : "This participant is unavailable in the current workspace"} className="rounded-full bg-brand-50 px-2.5 py-1 text-xs text-brand-600 dark:bg-brand-500/15 dark:text-brand-400">
                        {person?.name ?? "Participant unavailable"}
                      </span>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={openContactPicker}
                  className="rounded-lg border border-gray-200 px-4 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300"
                >
                  Select
                </button>
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <label htmlFor="task-status" className={labelClass}>Status</label>
                <select id="task-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })} className={inputClass}>
                  {statuses.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="task-priority" className={labelClass}>Priority</label>
                <select id="task-priority" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })} className={inputClass}>
                  {priorities.map((p) => <option key={p} value={p}>{priorityLabel(p)}</option>)}
                </select>
              </div>
              <div className="relative">
                <label className={labelClass}>Optional custom reminder</label>
                <div className="flex items-center gap-3">
                  <Toggle
                    checked={form.reminder}
                    onChange={(v) => {
                      setForm({
                        ...form,
                        reminder: v,
                        repeat: v ? form.repeat : false,
                        ...(v ? localReminderFields(new Date()) : { reminderDate: "", reminderTime: "" }),
                      });
                      setReminderOpen(v);
                    }}
                  />
                  {form.reminder && !reminderOpen && (
                    <button
                      type="button"
                      onClick={() => setReminderOpen(true)}
                      className="text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400"
                      title="Edit reminder"
                    >
                      On {formatDate(form.reminderDate)} at {formatTime(form.reminderTime)} · {form.reminderNotify}
                    </button>
                  )}
                </div>
                {reminderOpen && (
                  <div className="absolute left-0 top-full z-20 mt-3 w-[26rem] max-w-[90vw] space-y-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-xl dark:border-gray-800 dark:bg-gray-dark">
                    <div className="flex items-center gap-2 text-sm text-gray-500">
                      On
                      <input type="date" value={form.reminderDate} onChange={(e) => setForm({ ...form, reminderDate: e.target.value })} className={inputClass} />
                      at
                      <input type="time" value={form.reminderTime} onChange={(e) => setForm({ ...form, reminderTime: e.target.value })} className={inputClass} />
                    </div>
                    <div className="flex items-center gap-4 text-sm text-gray-700">
                      Notify
                      <select value={form.reminderNotify} onChange={(e) => setForm({ ...form, reminderNotify: e.target.value })} className={inputClass} aria-label="Reminder delivery"><option>Email</option><option>Popup</option><option>Email and Popup</option></select>
                    </div>
                    <div className="flex justify-end gap-3">
                      <button type="button" onClick={() => { setReminderOpen(false); setForm({ ...form, reminder: false, repeat: false }); }} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-700">Cancel</button>
                      <button type="button" onClick={() => setReminderOpen(false)} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600">Done</button>
                    </div>
                  </div>
                )}
              </div>
              <div>
                <label className={labelClass}>Repeat</label>
                <Toggle
                  checked={form.repeat}
                  disabled={!form.reminder}
                  onChange={(v) => setForm({ ...form, repeat: v })}
                />
              </div>
            </div>

            <h4 className="pt-2 text-sm font-semibold text-gray-800 dark:text-white/90">Description information</h4>
            <div>
              <label htmlFor="task-description" className={labelClass}>Description</label>
              <textarea id="task-description" rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Enter description" className={inputClass} />
            </div>
          </div>
        </form>
      )}

      {pickerOpen && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-contact-picker-title"
            className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl bg-white shadow-xl dark:bg-gray-dark"
          >
            <div className="border-b border-gray-200 p-6 dark:border-gray-800">
              <h3 id="task-contact-picker-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">
                Select participants
              </h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Choose from contacts, leads and customers. Your selections are kept when you switch the list.
              </p>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              <div className="flex gap-3">
                <select
                  aria-label="Filter task participants"
                  value={pickerSource}
                  onChange={(event) => setPickerSource(event.target.value as ParticipantFilter)}
                  className={`${inputClass} !w-40`}
                >
                  {(Object.keys(participantSourceLabels) as ParticipantType[]).map((source) => (
                    <option key={source} value={source}>{participantSourceLabels[source]}</option>
                  ))}
                  <option value="untagged">Untagged</option>
                </select>
                <input
                  type="search"
                  value={pickerSearch}
                  onChange={(event) => setPickerSearch(event.target.value)}
                  placeholder="Search by name or email"
                  className={inputClass}
                />
              </div>
              <div className="flex items-center justify-between text-sm text-gray-600 dark:text-gray-300">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={allPickerItemsSelected}
                    onChange={toggleAllPickerItems}
                    className="size-4 accent-brand-500"
                  />
                  Select all in this list
                </label>
                <span className="text-gray-500">{pickerSelection.length} selected</span>
              </div>
              <div className="custom-scrollbar max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
                {visiblePickerItems.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-gray-500">Nothing to select.</p>
                ) : (
                  visiblePickerItems.map((item) => (
                    <label
                      key={item.id}
                      className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-white/5"
                    >
                      <input
                        type="checkbox"
                        checked={pickerSelection.includes(item.id)}
                        onChange={() => togglePicked(item.id)}
                        className="size-4 accent-brand-500"
                      />
                      <span>
                        <span className="block text-sm font-medium text-gray-800 dark:text-white/90">{item.name}</span>
                        {item.email && <span className="block text-xs text-gray-500">{item.email}</span>}
                      </span>
                    </label>
                  ))
                )}
              </div>
              {pickerSelection.length > 0 && (
                <div>
                  <p className="mb-2 text-xs text-gray-500">Selected</p>
                  <div className="flex flex-wrap gap-2">
                    {pickerSelection.map((id) => {
                      const person = participants.find((item) => item.id === id);
                      return (
                        <span key={id} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs text-brand-600 dark:bg-brand-500/15 dark:text-brand-400">
                          {person?.name ?? "Participant unavailable"}{" "}
                          <span className="text-gray-400">({person ? participantSourceLabels[person.type] : "Participant"})</span>
                          <button
                            type="button"
                            aria-label={`Remove ${person?.name ?? "participant"}`}
                            onClick={() => togglePicked(id)}
                            className="ms-1 text-gray-500 hover:text-gray-800"
                          >
                            ×
                          </button>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-gray-200 p-5 dark:border-gray-800">
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-700 dark:border-gray-800 dark:text-gray-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={applyContactPicker}
                className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {detailsTask && (
        <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-gray-900/45 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="task-details-title" className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-gray-700 dark:bg-[#000]">
            <header className="flex items-center justify-between border-b border-gray-200 p-6 dark:border-gray-700"><div><h3 id="task-details-title" className="text-xl font-semibold text-gray-800 dark:text-white/90">Task details</h3><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{detailsTask.subject}</p></div><button type="button" title="Close" aria-label="Close task details" onClick={closeTaskDetails} className="rounded-lg border border-gray-200 p-2 text-gray-600 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-gray-700 dark:text-gray-300 dark:hover:border-red-500/40 dark:hover:bg-red-500/15 dark:hover:text-red-300"><X size={18} /></button></header>
            <div className="space-y-6 overflow-y-auto p-6">
              <section><h4 className="mb-4 border-b border-gray-200 pb-2 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">Information</h4><div className="grid gap-4 sm:grid-cols-2">
                {[["Subject", detailsTask.subject], ["Status", detailsTask.status], ["Priority", detailsTask.priority], ["Due date", `${formatDate(detailsTask.dueDate)}${detailsTask.dueTime ? ` · ${formatTime(detailsTask.dueTime)}` : ""}`], ["Task owner", detailsTask.owner], ["Assigned to", detailsTask.assignedTo || "—"], ["Account", "—"], ["Reminder", detailsTask.reminder ? "Enabled" : "Disabled"], ["Participants", selectionLabel(detailsTask.contactMode, detailsTask.contactIds) || "—"]].map(([label, value]) => <div key={label}><span className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">{label}</span><div className="min-h-11 break-words rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200">{value}</div></div>)}
                <div className="sm:col-span-2"><span className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">Completed by</span><div className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200">{detailsTask.completedBy}</div></div>
                <div className="sm:col-span-2"><span className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">Calendar date</span><div className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200">{formatDate(detailsTask.dueDate)}</div></div>
                <div className="sm:col-span-2"><span className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">Completed by</span><div className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200">{detailsTask.completedBy}</div></div>
              </div></section>
              <section><h4 className="mb-3 border-b border-gray-200 pb-2 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">Description / notes</h4><div className="min-h-20 whitespace-pre-wrap rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm leading-6 text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200">{detailsTask.description || "—"}</div></section>
              <section><h4 className="mb-3 border-b border-gray-200 pb-2 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">Replies</h4><div className="min-h-14 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 dark:border-gray-700 dark:bg-gray-950">{detailsTask.reply ? <article className="text-sm"><p>{detailsTask.reply}</p><p className="mt-2 text-xs text-gray-500">{detailsTask.replyBy || "Workspace member"}{detailsTask.replyAt ? ` · ${new Date(detailsTask.replyAt).toLocaleString()}` : ""}</p></article> : <p className="text-sm text-gray-500">No reply yet.</p>}</div></section>
              {detailsTask.assignedToId === user?.id && detailsTask.ownerId !== user?.id && <div className="space-y-3"><label className={labelClass}>Update status</label><select value={detailsTask.status} onChange={(event) => setDetailsTask({ ...detailsTask, status: event.target.value as TaskStatus })} className={inputClass}>{statuses.map((status) => <option key={status}>{status}</option>)}</select><label className={labelClass} htmlFor="task-reply">Reply</label><textarea id="task-reply" value={replyDraft} onChange={(event) => setReplyDraft(event.target.value)} maxLength={10000} rows={3} className={inputClass} placeholder="Add a reply for the task owner" /><button type="button" onClick={() => void saveAssigneeUpdate()} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white">Save update</button></div>}
            </div>
            {(canEditTask(detailsTask) ||
              (detailsTask.status !== "Completed" &&
                detailsTask.assignedToId === user?.id)) && (
              <footer className="flex justify-end gap-3 border-t border-gray-200 p-4 dark:border-gray-700">

                {canEditTask(detailsTask) && (
                  <button
                    type="button"
                    onClick={() => {
                      const selected = detailsTask;
                      setDetailsTask(null);
                      openEdit(selected);
                    }}
                    className="rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 dark:border-gray-600 dark:bg-transparent dark:text-white dark:hover:bg-gray-800"
                  >
                    Edit
                  </button>
                )}

                {detailsTask.status !== "Completed" &&
                  (canEditTask(detailsTask) ||
                    detailsTask.assignedToId === user?.id) && (
                    <button
                      type="button"
                      onClick={() => setCompleteId(detailsTask.id)}
                      className="rounded-lg bg-[#00a6f4] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#008ed0]"
                    >
                      Mark as completed
                    </button>
                  )}

              </footer>
            )}
          </div>
        </div>
      )}

      {completeId && (() => {
        const selected = tasks.find((task) => task.id === completeId);
        if (!selected) return null;
        return <div className="fixed inset-0 z-[100002] flex items-center justify-center bg-gray-900/45 p-4"><div role="alertdialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-dark"><h3 className="text-lg font-semibold">Task details</h3><p className="mt-3 text-sm"><b>{selected.subject}</b></p><p className="mt-1 text-sm text-gray-500">Current status: {selected.status}</p><p className="mt-4 text-sm">Are you sure you want to mark this task as completed?</p><div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setCompleteId(null)} className="rounded-lg border border-gray-200 px-4 py-2">Cancel</button><button type="button" onClick={() => void markComplete(completeId)} className="rounded-lg bg-[#00a6f4] px-4 py-2 font-medium text-white">Mark as completed</button></div></div></div>;
      })()}

      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4">
          <div role="alertdialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-dark">
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">Confirm delete</h3>
            <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">This will permanently remove this task.</p>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setDeleteId(null)} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 dark:border-gray-800 dark:text-gray-300">Cancel</button>
              <button type="button" onClick={confirmDelete} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-500">Delete</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
