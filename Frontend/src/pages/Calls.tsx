import { usePageView } from "@/hooks/usePageQuery";
import { listContactStage, type Contact, type ContactStage } from "@/api/contacts";
import {
  createCall,
  deleteCall,
  getCall,
  listCalls,
  updateCall,
  type CallApi,
  type CallPayload,
} from "@/api/calls";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import { getVisiblePageNumbers } from "@/utils/pagination";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import type { EmbedProps } from "@/components/records/embed";
import WorkspaceAssigneeField, { useWorkspaceMembers } from "@/components/activities/WorkspaceAssigneeField";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { FilterMenu, SortableTableHeader, type FilterField, type FilterOption } from "@/components/common/DataTableControls";
import { ChevronDown, Eye, X } from "lucide-react";
import { clearRecordActionSearch, recordActionSearch } from "@/utils/recordActionUrl";
import RecordChartView, { RecordViewSwitch } from "@/components/records/RecordChartView";

type CallType = "Outbound" | "Inbound" | "Missed";
type CallStatus = "Completed" | "Scheduled" | "Missed";
type CallKind = "log" | "schedule";
type View = "list" | CallKind;
type CallSortKey = "subject" | "callType" | "startTime" | "duration" | "account" | "contactName" | "owner" | "assignedTo" | "status";

type Call = {
  id: string;
  kind: CallKind;
  subject: string;
  callType: CallType;
  status: CallStatus;
  startTime: string; // yyyy-mm-ddThh:mm (local)
  durationSeconds: number | null;
  account: string;
  contactId: string;
  contactName: string;
  contactStage: ContactStage | null;
  owner: string;
  assignedToId: string;
  assignedTo: string;
  createdBy?: string | null;
  voiceRecording: string;
  reminder: string;
  purpose: string;
  agenda: string;
  description: string;
  followUpAt: string;
};

const callTypes: CallType[] = ["Outbound", "Inbound", "Missed"];
const loggedStatuses: CallStatus[] = ["Completed", "Missed"];
const reminders = ["None", "At time of call", "5 minutes before", "15 minutes before", "30 minutes before", "1 hour before", "1 day before"];
const purposes = ["-None-", "Prospecting", "Administrative", "Negotiation", "Demo", "Appointment", "Project", "Desk", "Other"];

const callStages = { contact: "Contacts", lead: "Leads", customer: "Customers" } as const;
type CallPersonFilter = ContactStage | "all" | "untagged";

const inputClass =
  "w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-700 outline-none transition focus:border-brand-300 focus:bg-white focus:ring-2 focus:ring-brand-500/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-800 dark:bg-gray-dark dark:text-white/90";
const labelClass = "mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300";
const thClass =
  "px-3 py-3 text-start text-xs font-medium tracking-wide whitespace-nowrap text-gray-500 uppercase sm:px-5 dark:text-gray-400";

const statusBadge: Record<CallStatus, string> = {
  Completed: "bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500",
  Scheduled: "bg-blue-light-50 text-blue-light-600 dark:bg-blue-light-500/15 dark:text-blue-light-400",
  Missed: "bg-gray-100 text-gray-600 dark:bg-white/5 dark:text-gray-400",
};

// ---------- helpers ----------
const pad = (n: number) => String(n).padStart(2, "0");

/** Current local time in the format <input type="datetime-local"> expects. */
function nowLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toLocalDateTime(value: string) {
  if (!value) return "";
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return value.slice(0, 16);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 16);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toApiDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

function formatDateTime(value: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours() % 12 || 12)}:${pad(date.getMinutes())} ${date.getHours() >= 12 ? "PM" : "AM"}`;
}

function formatDuration(seconds: number | null) {
  if (seconds === null) return "—";
  if (seconds >= 3600) return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds % 3600 / 60))}:${pad(seconds % 60)}`;
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
}

function contactFullName(c: Contact) {
  return `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() || c.email || "Unnamed";
}

function defaultSubject(kind: CallKind, callType: CallType, name: string) {
  const who = name || "Unknown";
  if (kind === "schedule") return `Call scheduled with ${who}`;
  if (callType === "Inbound") return `Incoming call from ${who}`;
  if (callType === "Missed") return `Missed call from ${who}`;
  return `Outgoing call to ${who}`;
}

const emptyForm = {
  contactId: "",
  account: "",
  callType: "Outbound" as CallType,
  status: "Completed" as CallStatus,
  startTime: "",
  hours: "",
  minutes: "",
  seconds: "",
  subject: "",
  subjectEdited: false,
  voiceRecording: "",
  reminder: "None",
  purpose: "-None-",
  agenda: "",
  description: "",
  followUpAt: "",
  otherPurpose: "",
  assignedTo: "",
};

type FormErrors = { contactId?: string; startTime?: string; duration?: string };

export default function Calls({ embed }: EmbedProps = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canCreate = hasPermission(user, "Calls", "create");
  const canUpdate = hasPermission(user, "Calls", "update");
  const canDelete = hasPermission(user, "Calls", "delete");
  const { currentWorkspace } = useWorkspace();
  const workspaceMembers = useWorkspaceMembers();
  const callOwner = user?.display_name || user?.employee_name || user?.username || "";

  const [calls, setCalls] = useState<Call[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [callForOpen, setCallForOpen] = useState(false);
  const [callForSearch, setCallForSearch] = useState("");
  const [callForFilter, setCallForFilter] = useState<CallPersonFilter>("all");
  const callForButtonRef = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState<View>("list");
  const [displayMode, setDisplayMode] = usePageView("view", ["list", "chart"], "list");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterValues, setFilterValues] = useState({ status: "", callType: "", owner: "", assignedTo: "" });
  const [sortState, setSortState] = useState<{ key: CallSortKey; direction: "asc" | "desc" } | null>(null);
  const [entriesPerPage, setEntriesPerPage] = useState(5);
  const [page, setPage] = useState(1);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [apiError, setApiError] = useState("");
  const [reminderCall, setReminderCall] = useState<Call | null>(null);
  const [selectedCall, setSelectedCall] = useState<Call | null>(null);
  const handledRecordAction = useRef("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  useAutoDismissMessage(apiError, setApiError);

  useEffect(() => {
    setCalls([]);
    setContacts([]);
    let active = true;
    const people = Promise.all(
      (Object.keys(callStages) as ContactStage[]).map((stage) =>
        listContactStage(stage).catch((error: unknown) => {
          if (active) setApiError(error instanceof Error ? error.message : `Unable to load ${callStages[stage].toLowerCase()}.`);
          return [];
        }),
      ),
    ).then((groups) => groups.flat());
    if (!currentWorkspace?.id) return () => { active = false; };
    void Promise.all([people, listCalls({ page: 1, perPage: 100, workspaceId: currentWorkspace.id })])
      .then(([contactItems, callResult]) => {
        if (!active) return;
        setContacts(contactItems);
        setCalls(callResult.items.map((call) => fromApiCall(call, contactItems)));
      })
      .catch((error: unknown) => {
        if (active) setApiError(error instanceof Error ? error.message : "Unable to load calls.");
      });
    return () => { active = false; };
  }, [currentWorkspace?.id, workspaceMembers]);

  function fromApiCall(call: CallApi, availableContacts: Contact[]): Call {
    const contact = availableContacts.find((item) => item.id === call.contact_id);
    const durationSeconds =
      call.duration_minutes === null && call.duration_seconds === null
        ? null
        : (call.duration_minutes ?? 0) * 60 + (call.duration_seconds ?? 0);
    return {
      id: call.id,
      kind: call.call_status === "Scheduled" ? "schedule" : "log",
      subject: call.subject,
      callType: call.call_type,
      status: call.call_status,
      startTime: toLocalDateTime(call.call_start_time),
      durationSeconds,
      account: call.related_to ?? "",
      contactId: call.contact_id,
      contactName: contact ? contactFullName(contact) : "",
      contactStage: contact?.stage ?? null,
      owner: workspaceMembers.find((member) => member.id === call.created_by)?.name ?? (call.created_by === user?.id ? callOwner : call.created_by ? "Unknown user" : callOwner),
      assignedToId: call.assigned_to ?? "",
      assignedTo: workspaceMembers.find((member) => member.id === call.assigned_to)?.name ?? (call.assigned_to === user?.id ? callOwner : ""),
      createdBy: call.created_by,
      voiceRecording: call.voice_recording ?? "",
      reminder: call.reminder ?? "None",
      purpose: call.call_purpose?.startsWith("Other: ") ? "Other" : call.call_purpose ?? "-None-",
      agenda: call.call_agenda ?? "",
      description: call.follow_up ?? "",
      followUpAt: call.follow_up_at ? toLocalDateTime(call.follow_up_at) : "",
    };
  }

  useEffect(() => {
    const callId = new URLSearchParams(location.search).get("call_id");
    if (!callId || !currentWorkspace?.id) {
      setReminderCall(null);
      return;
    }
    let active = true;
    getCall(callId)
      .then((call) => { if (active) setReminderCall(fromApiCall(call, contacts)); })
      .catch((error: unknown) => { if (active) setApiError(error instanceof Error ? error.message : "Unable to open call reminder."); });
    return () => { active = false; };
  }, [location.search, currentWorkspace?.id, contacts, workspaceMembers]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const id = params.get("call_record_id");
    const action = params.get("call_record_action");
    if (!id || (action !== "view" && action !== "edit")) {
      if (handledRecordAction.current) {
        handledRecordAction.current = "";
        setSelectedCall(null);
        if (editingId) closeForm();
      }
      return;
    }
    if (!currentWorkspace?.id) return;
    const actionKey = `${id}:${action}`;
    if (handledRecordAction.current === actionKey) return;
    handledRecordAction.current = actionKey;
    const openRecord = (call: Call) => {
      if (action === "view") setSelectedCall(call);
      else {
        setSelectedCall(null);
        openEdit(call);
      }
    };
    const call = calls.find((item) => item.id === id);
    if (call) openRecord(call);
    else void getCall(id).then((result) => openRecord(fromApiCall(result, contacts))).catch((error: unknown) => setApiError(error instanceof Error ? error.message : "Unable to open call."));
  }, [calls, contacts, currentWorkspace?.id, editingId, location.search]);

  const closeCallRecordAction = () => {
    if (new URLSearchParams(location.search).has("call_record_id")) {
      navigate({ pathname: location.pathname, search: clearRecordActionSearch(location.search, "call_record") }, { replace: true });
    }
    setSelectedCall(null);
  };

  const isSchedule = view === "schedule";
  const isOutbound = isSchedule || form.callType === "Outbound";
  const selectedContact = contacts.find((c) => c.id === form.contactId);
  const canEditCall = (call: Call) => canUpdate && call.createdBy === user?.id;
  const canDeleteCall = (call: Call) => canDelete && call.createdBy === user?.id;
  const callForQuery = callForSearch.trim().toLowerCase();
  const callForPeople = contacts.filter((person) => {
    const matchesFilter = callForFilter === "untagged"
      ? !(person.tag_ids?.length || person.tag_id)
      : callForFilter === "all" || person.stage === callForFilter;
    return matchesFilter && `${contactFullName(person)} ${person.email ?? ""}`.toLowerCase().includes(callForQuery);
  });
  const selectedName = selectedContact ? contactFullName(selectedContact) : "";
  const subjectValue = form.subjectEdited
    ? form.subject
    : defaultSubject(isSchedule ? "schedule" : "log", form.callType, selectedName);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const matches = calls.filter((call) =>
      (!q || [call.subject, call.callType, call.status, call.account, call.contactName, call.owner || callOwner, call.assignedTo].some((value) => value.toLowerCase().includes(q))) &&
      (!filterValues.status || call.status === filterValues.status) &&
      (!filterValues.callType || call.callType === filterValues.callType) &&
      (!filterValues.owner || (call.owner || callOwner) === filterValues.owner) &&
      (!filterValues.assignedTo || (call.assignedTo || "Unassigned") === filterValues.assignedTo),
    );
    if (!sortState) return matches;
    const direction = sortState.direction === "asc" ? 1 : -1;
    return [...matches].sort((a, b) => {
      if (sortState.key === "duration") {
        return ((a.durationSeconds ?? -1) - (b.durationSeconds ?? -1)) * direction;
      }
      const getValue = (call: Call): string => {
        switch (sortState.key) {
          case "subject": return call.subject;
          case "callType": return call.callType;
          case "startTime": return call.startTime;
          case "account": return call.account;
          case "contactName": return call.contactName;
          case "owner": return call.owner || callOwner;
          case "assignedTo": return call.assignedTo;
          case "status": return call.status;
          default: throw new Error(`Unsupported call sort key: ${sortState.key}`);
        }
      };
      return getValue(a).localeCompare(getValue(b), undefined, { numeric: true, sensitivity: "base" }) * direction;
    });
  }, [calls, callOwner, filterValues, searchTerm, sortState]);
  const callFilterOptions = (values: string[]): FilterOption[] =>
    [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b)).map((value) => ({ value, label: value }));
  const callFilterFields: FilterField[] = [
    { id: "status", label: "Status", value: filterValues.status, options: callFilterOptions(["Completed", "Scheduled", "Missed"]) },
    { id: "callType", label: "Call type", value: filterValues.callType, options: callFilterOptions(callTypes) },
    { id: "owner", label: "Call owner", value: filterValues.owner, options: callFilterOptions(calls.map((call) => call.owner || callOwner)) },
    { id: "assignedTo", label: "Assigned to", value: filterValues.assignedTo, options: callFilterOptions(["Unassigned", ...calls.map((call) => call.assignedTo)]) },
  ];
  const toggleSort = (key: CallSortKey) => {
    setSortState((current) => ({ key, direction: current?.key === key && current.direction === "asc" ? "desc" : "asc" }));
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filtered.length / entriesPerPage));
  const currentPage = Math.min(page, totalPages);
  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages);
  const start = (currentPage - 1) * entriesPerPage;
  const visible = filtered.slice(start, start + entriesPerPage);
  const visibleIds = visible.filter(canDeleteCall).map((call) => call.id);
  const allSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
  const bulkDelete = async () => {
    const idsToDelete = selectedIds.filter((id) => calls.some((call) => call.id === id && canDeleteCall(call)));
    if (!idsToDelete.length || !window.confirm(`Delete ${idsToDelete.length} calls?`)) return;
    try {
      await Promise.all(idsToDelete.map((id) => deleteCall(id)));
      setCalls((current) => current.filter((call) => !idsToDelete.includes(call.id)));
      setSelectedIds([]);
    } catch (error: unknown) {
      setApiError(error instanceof Error ? error.message : "Unable to delete calls.");
    }
  };

  // ---------- actions ----------
  const openAdd = (kind: CallKind) => {
    if (!canCreate) return;
    setMenuOpen(false);
    setEditingId(null);
    setCallForOpen(false);
    setCallForFilter("all");
    setErrors({});
    setForm({
      ...emptyForm,
      startTime: nowLocal(),
      status: kind === "schedule" ? "Scheduled" : "Completed",
      assignedTo: user?.id ?? "",
    });
    setView(kind);
  };

  const openEdit = (call: Call) => {
    if (!canEditCall(call)) return;
    const secs = call.durationSeconds === null ? "" : String(call.durationSeconds % 60);
    setEditingId(call.id);
    setCallForOpen(false);
    setCallForFilter("all");
    setErrors({});
    setForm({
      contactId: call.contactId,
      account: call.account,
      callType: call.callType,
      status: call.status,
      startTime: call.startTime,
      hours: String(Math.floor((call.durationSeconds ?? 0) / 3600)),
      minutes: String(Math.floor((call.durationSeconds ?? 0) % 3600 / 60)),
      seconds: secs,
      subject: call.subject,
      subjectEdited: true,
      voiceRecording: call.voiceRecording,
      reminder: call.reminder,
      purpose: call.purpose,
      otherPurpose: call.purpose.startsWith("Other: ") ? call.purpose.slice(7) : "",
      agenda: call.agenda,
      description: call.description,
      followUpAt: call.followUpAt,
      assignedTo: call.assignedToId,
    });
    setView(call.kind);
  };

  const closeForm = () => {
    if (new URLSearchParams(location.search).has("call_record_id")) {
      navigate({ pathname: location.pathname, search: clearRecordActionSearch(location.search, "call_record") }, { replace: true });
    }
    setView("list");
    setEditingId(null);
    setErrors({});
    embed?.onClose();
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (editingId ? !canUpdate : !canCreate) return;
    const next: FormErrors = {};

    let durationSeconds: number | null = null;
    if (!isSchedule && form.callType !== "Missed") {
      if (form.hours !== "" || form.minutes !== "" || form.seconds !== "") {
        const h = Number(form.hours || 0);
        const m = Number(form.minutes || 0);
        const s = Number(form.seconds || 0);

        if (
          h < 0 || m < 0 ||
          s < 0 ||
          s > 59 ||
          !Number.isInteger(h) || !Number.isInteger(m) ||
          !Number.isInteger(s)
        ) {
          next.duration =
            "Enter whole minutes and seconds (0–59).";
        } else {
          durationSeconds = h * 3600 + m * 60 + s;
        }
      }
    }

    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }

    try {
      setApiError("");
      const payload: CallPayload = {
        contact_id: form.contactId,
        assigned_to: form.assignedTo || null,
        subject: subjectValue.trim() || defaultSubject(isSchedule ? "schedule" : "log", form.callType, selectedName),
        call_type: isSchedule ? "Outbound" : form.callType,
        call_status: isSchedule ? "Scheduled" : form.status,
        call_start_time: toApiDateTime(form.startTime),
        duration_minutes: durationSeconds === null ? null : Math.floor(durationSeconds / 60),
        duration_seconds: durationSeconds === null ? null : durationSeconds % 60,
        related_to: form.account.trim() || null,
        voice_recording: isSchedule ? null : form.voiceRecording.trim() || null,
        call_purpose: isOutbound ? (form.purpose === "Other" ? `Other: ${form.otherPurpose.trim()}` : form.purpose) : "-None-",
        call_agenda: isOutbound ? form.agenda.trim() || null : null,
        follow_up: form.description.trim() || null,
        follow_up_at: form.followUpAt ? toApiDateTime(form.followUpAt) : null,
        reminder: isSchedule ? form.reminder : "None",
      };
      const savedApi = editingId
        ? await updateCall(editingId, payload)
        : await createCall(payload);
      const saved = fromApiCall(savedApi, contacts);
      setCalls((current) =>
        editingId ? current.map((c) => (c.id === editingId ? saved : c)) : [saved, ...current],
      );
      setPage(1);
      closeForm();
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Unable to save call.");
    }
  };

  const confirmDelete = async () => {
    if (!canDelete || !deleteId) return;
    try {
      setApiError("");
      await deleteCall(deleteId);
      setCalls((current) => current.filter((c) => c.id !== deleteId));
      setDeleteId(null);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Unable to delete call.");
    }
  };

  const showForm = view !== "list";
  const formTitle = isSchedule ? (editingId ? "Edit scheduled call" : "Schedule a call") : editingId ? "Edit call log" : "Log a call";
  const submitLabel = isSchedule ? (editingId ? "Save" : "Schedule") : "Save";

  const embedInit = useRef(false);
  useEffect(() => {
    if (!embed || embedInit.current) return;
    if (!embed.editId) {
      embedInit.current = true;
      openAdd("schedule");
      return;
    }
    const target = calls.find((x) => x.id === embed.editId);
    if (target) {
      embedInit.current = true;
      openEdit(target);
    }
  });

  return (
    <>
      {!embed && <PageMeta title="Calls | Yatzar Operations" description="Yatzar Operations calls" />}
      {!embed && <PageBreadcrumb pageTitle="Calls" parent={{ label: "Activities" }} />}
      {apiError && (
        <div role="alert" className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
          {apiError}
        </div>
      )}

      {/* ---------------- LIST ---------------- */}
      {!showForm && !embed && (
        <section className="rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
          <div className="flex flex-col gap-4 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800">
            <div>
              <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">Call Information</h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Log, schedule and track calls in one place.</p>
            </div>

            {canCreate && <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600"
              >
                <span className="text-lg leading-none">+</span>Create Call
                <svg viewBox="0 0 24 24" className={`size-4 transition ${menuOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>
              </button>
              {menuOpen && (
                <div role="menu" className="absolute right-0 top-full z-20 mt-2 w-48 rounded-xl border border-gray-200 bg-white p-2 shadow-xl dark:border-gray-800 dark:bg-gray-dark">
                  <button type="button" role="menuitem" onClick={() => openAdd("log")} className="block w-full rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5">
                    Log a call
                  </button>
                  <button type="button" role="menuitem" onClick={() => openAdd("schedule")} className="block w-full rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5">
                    Schedule a call
                  </button>
                </div>
              )}
            </div>}
          </div>

          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
              Show
              <select
                value={entriesPerPage}
                onChange={(e) => {
                  setEntriesPerPage(Number(e.target.value));
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300"
              >
                {[5, 10, 25, 50].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              entries
            </label>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-nowrap sm:items-center">
              <RecordViewSwitch value={displayMode} onChange={(mode) => setDisplayMode(mode === "chart" ? "chart" : "list")} />
              <div className="hidden w-3 shrink-0 sm:block" aria-hidden="true" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="Search calls"
                className="h-11 w-full rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 outline-none focus:border-brand-300 sm:w-64 sm:shrink-0 dark:border-gray-800 dark:text-white/90"
              />
              <FilterMenu
                fields={callFilterFields}
                onChange={(id, value) => {
                  setFilterValues((current) => ({ ...current, [id]: value }));
                  setPage(1);
                }}
                onClear={() => {
                  setFilterValues({ status: "", callType: "", owner: "", assignedTo: "" });
                  setPage(1);
                }}
              />
            </div>
          </div>

          {displayMode === "list" && canDelete && selectedIds.length > 0 && (
            <div className="flex items-center justify-between border-b border-gray-200 bg-blue-50 px-5 py-3 text-sm dark:border-gray-800 dark:bg-white/5">
              <span>{selectedIds.length} selected</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setSelectedIds([])} className="rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-700 dark:bg-transparent">Clear selection</button>
                <button type="button" onClick={() => void bulkDelete()} className="rounded-lg bg-red-600 px-3 py-2 font-medium text-white">Delete {selectedIds.length}</button>
              </div>
            </div>
          )}

          {displayMode === "chart" && <RecordChartView rows={filtered} title="Calls chart" fields={[
            { label: "Subject", get: (call) => call.subject },
            { label: "Call type", get: (call) => call.callType },
            { label: "Call start time", get: (call) => call.startTime },
            { label: "Call duration", get: (call) => call.durationSeconds === null ? "Not recorded" : formatDuration(call.durationSeconds) },
            { label: "Related to", get: (call) => call.account },
            { label: "Call for", get: (call) => call.contactName },
            { label: "Call owner", get: (call) => call.owner },
            { label: "Assigned to", get: (call) => call.assignedTo },
            { label: "Status", get: (call) => call.status },
          ]} />}
          <div className={`custom-scrollbar overflow-x-auto ${displayMode === "chart" ? "hidden" : ""}`}>
            <table className="w-full min-w-[1000px] text-start">
              <thead className="border-y border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/2">
                <tr>
                  {canDelete && <th className="w-12 px-5 py-3"><input type="checkbox" checked={allSelected} onChange={() => setSelectedIds((current) => allSelected ? current.filter((id) => !visibleIds.includes(id)) : [...new Set([...current, ...visibleIds])])} className="size-4 accent-brand-500" aria-label="Select all owned calls" /></th>}
                  <SortableTableHeader className={thClass} direction={sortState?.key === "subject" ? sortState.direction : undefined} onSort={() => toggleSort("subject")}>Subject</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "callType" ? sortState.direction : undefined} onSort={() => toggleSort("callType")}>Call type</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "startTime" ? sortState.direction : undefined} onSort={() => toggleSort("startTime")}>Call start time</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "duration" ? sortState.direction : undefined} onSort={() => toggleSort("duration")}>Call duration</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "account" ? sortState.direction : undefined} onSort={() => toggleSort("account")}>Related to</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "contactName" ? sortState.direction : undefined} onSort={() => toggleSort("contactName")}>Call for</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "owner" ? sortState.direction : undefined} onSort={() => toggleSort("owner")}>Call owner</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "assignedTo" ? sortState.direction : undefined} onSort={() => toggleSort("assignedTo")}>Assigned to</SortableTableHeader>
                  <th className={thClass}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {visible.map((call) => (
                  <tr key={call.id} className="transition hover:bg-gray-50 dark:hover:bg-white/2">
                    {canDelete && <td className="px-5 py-4">{canDeleteCall(call) && <input type="checkbox" checked={selectedIds.includes(call.id)} onChange={() => setSelectedIds((current) => current.includes(call.id) ? current.filter((id) => id !== call.id) : [...current, call.id])} className="size-4 accent-brand-500" aria-label={`Select ${call.subject}`} />}</td>}
                    <td className="px-3 py-4 text-sm font-medium whitespace-nowrap text-gray-800 sm:px-5 dark:text-white/90">
                      {call.subject}
                      <span className={`ml-3 rounded-full px-2.5 py-1 text-xs font-normal ${statusBadge[call.status]}`}>{call.status}</span>
                    </td>
                    <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">{call.callType}</td>
                    <td className="px-3 py-4 text-sm whitespace-nowrap text-gray-600 sm:px-5 dark:text-gray-300">{formatDateTime(call.startTime)}</td>
                    <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">{formatDuration(call.durationSeconds)}</td>
                    <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">{call.account || "—"}</td>
                    <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">{call.contactName && call.contactId && call.contactStage
                      ? <Link to={`/workspace/${currentWorkspace?.id}/${call.contactStage === "contact" ? "contacts" : `${call.contactStage}s`}/${call.contactId}`} className="font-medium text-gray-600 hover:text-gray-900 hover:underline dark:text-gray-300 dark:hover:text-white">{call.contactName}</Link>
                      : call.contactName || "—"}</td>
                    <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">{call.owner || callOwner}</td>
                    <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">{call.assignedTo || "—"}</td>
                    <td className="px-3 py-4 sm:px-5">
                      <div className="flex items-center gap-1">
                        <Link to={{ pathname: location.pathname, search: recordActionSearch(location.search, "call_record", call.id, "view") }} title="View call" aria-label={`View ${call.subject}`} className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200">
                          <Eye size={16} />
                        </Link>
                        {canEditCall(call) && <Link to={{ pathname: location.pathname, search: recordActionSearch(location.search, "call_record", call.id, "edit") }} title="Edit" aria-label="Edit" className="action-icon rounded-md p-1.5">
                          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17l-1 3Z" /><path d="m13.5 6.5 4 4" /></svg>
                        </Link>}
                        {canDeleteCall(call) && <button type="button" onClick={() => setDeleteId(call.id)} title="Delete" aria-label="Delete" className="rounded-md p-1.5 text-error-500 transition-colors hover:bg-error-50 dark:hover:bg-red-500/15 dark:hover:text-red-300">
                          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M7 7l1 12h8l1-12" /><path d="M10 11v5M14 11v5" /></svg>
                        </button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {displayMode === "list" && filtered.length === 0 && (
            <div className="mx-5 my-5 rounded-xl border border-dashed border-gray-200 bg-gray-50 py-10 text-center text-sm text-gray-500 dark:border-gray-700 dark:bg-white/2 dark:text-gray-400">
              {calls.length === 0 ? "No calls yet. Select Create Call to log or schedule one." : "No calls match your search."}
            </div>
          )}

          <div className={`flex items-center justify-between border-t border-gray-200 p-4 text-sm text-gray-500 sm:p-5 dark:border-gray-800 dark:text-gray-400 ${displayMode === "chart" ? "hidden" : ""}`}>
            <span>Total Records <b className="text-gray-800 dark:text-white/90">{filtered.length}</b></span>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" aria-label="Previous page" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="size-9 rounded-lg border border-gray-200 disabled:opacity-40 dark:border-gray-800">‹</button>
              {pageNumbers.map((pageNumber) => (
                <button key={pageNumber} type="button" onClick={() => setPage(pageNumber)} aria-current={currentPage === pageNumber ? "page" : undefined} className={`size-9 rounded-lg border text-sm ${currentPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"}`}>
                  {pageNumber}
                </button>
              ))}
              <span>{filtered.length === 0 ? 0 : start + 1} to {Math.min(start + entriesPerPage, filtered.length)}</span>
              <button type="button" aria-label="Next page" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="size-9 rounded-lg border border-gray-200 disabled:opacity-40 dark:border-gray-800">›</button>
            </div>
          </div>
        </section>
      )}

      {/* ---------------- FORM (Log a call / Schedule a call) ---------------- */}
      {showForm && (
        <form
          onSubmit={handleSave}
          noValidate
          className="w-full rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark"
        >
          <div className="flex items-center justify-between border-b border-gray-200 p-5 dark:border-gray-800">
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">{formTitle}</h3>
            <div className="flex gap-3">
              <button type="button" onClick={closeForm} className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-gray-dark dark:hover:text-white">
                ← Back to table
              </button>
              {(editingId ? canUpdate : canCreate) && <button type="submit" className="h-10 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600">
                {submitLabel}
              </button>}
            </div>
          </div>

          <div className="space-y-6 p-5 sm:p-6">
            <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">Call information</h4>
            <div className="grid gap-5 md:grid-cols-2">
              {/* Call for */}
              <div className="relative">
                <label htmlFor="call-for" className={labelClass}>Call for</label>
                <button id="call-for" ref={callForButtonRef} type="button"
                  aria-expanded={callForOpen} aria-invalid={Boolean(errors.contactId)}
                  onClick={() => { setCallForSearch(""); setCallForOpen(!callForOpen); }}
                  className={`${inputClass} flex items-center justify-between gap-2 text-left${errors.contactId ? " border-red-500" : ""}`}>
                  <span className="truncate">{selectedName || "Select a person"}</span>
                  <ChevronDown size={16} className="shrink-0" aria-hidden="true" />
                </button>
                {callForOpen && (
                  <div className="absolute inset-x-0 top-full z-20 mt-2 space-y-3 rounded-xl border border-gray-200 bg-white p-3 shadow-xl dark:border-gray-700 dark:bg-gray-900">
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input autoFocus type="search" aria-label="Search people" placeholder="Search name or email" value={callForSearch} onChange={(event) => setCallForSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} className={inputClass} />
                      <select aria-label="Filter people" value={callForFilter} onChange={(event) => setCallForFilter(event.target.value as CallPersonFilter)} className={`${inputClass} sm:w-auto`}>
                        <option value="all">All types</option>
                        {Object.entries(callStages).map(([stage, label]) => <option key={stage} value={stage}>{label}</option>)}
                        <option value="untagged">Untagged</option>
                      </select>
                    </div>
                    <div className="max-h-56 overflow-y-auto">
                      {callForPeople.map((person) => (
                        <button key={person.id} type="button" aria-pressed={form.contactId === person.id}
                          onClick={() => {
                            setForm((current) => ({ ...current, contactId: person.id }));
                            setErrors((current) => ({ ...current, contactId: undefined }));
                            setCallForOpen(false);
                            callForButtonRef.current?.focus();
                          }} className="block w-full rounded-lg px-3 py-2 text-left text-sm text-gray-800 hover:bg-brand-50 dark:text-gray-200 dark:hover:bg-white/10">
                          <span className="block truncate font-medium">{contactFullName(person)}</span>
                          <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{callStages[person.stage]}{person.email ? ` · ${person.email}` : ""}</span>
                        </button>
                      ))}
                      {callForPeople.length === 0 && <p className="px-3 py-3 text-sm text-gray-500">No matching people.</p>}
                    </div>
                  </div>
                )}
                {errors.contactId && <p className="mt-1 text-xs text-red-600">{errors.contactId}</p>}
              </div>

              <WorkspaceAssigneeField
                id="call-assigned-to"
                value={form.assignedTo}
                members={workspaceMembers}
                onChange={(assignedTo) => setForm((current) => ({ ...current, assignedTo }))}
              />

              {/* Related to */}
              <div>
                <label htmlFor="call-account" className={labelClass}>Related to</label>
                <input id="call-account" value={form.account} onChange={(e) => setForm({ ...form, account: e.target.value })} placeholder="Search account" className={inputClass} />
              </div>

              {/* Call type */}
              <div>
                <label htmlFor="call-type" className={labelClass}>Call type</label>
                <select
                  id="call-type"
                  value={isSchedule ? "Outbound" : form.callType}
                  disabled={isSchedule}
                  onChange={(e) => setForm({ ...form, callType: e.target.value as CallType })}
                  className={inputClass}
                >
                  {callTypes.map((t) => <option key={t}>{t}</option>)}
                </select>
              </div>

              {/* Outgoing call status */}
              <div>
                <label htmlFor="call-status" className={labelClass}>Outgoing call status</label>
                {isSchedule ? (
                  <select id="call-status" value="Scheduled" disabled className={inputClass}>
                    <option>Scheduled</option>
                  </select>
                ) : (
                  <select
                    id="call-status"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as CallStatus })}
                    className={inputClass}
                  >
                    {loggedStatuses.map((s) => <option key={s}>{s}</option>)}
                  </select>
                )}
              </div>

              {/* Call start time */}
              <div>
                <label htmlFor="call-start" className={labelClass}>Call start time </label>
                <input
                  id="call-start"
                  type="datetime-local"
                  value={form.startTime}
                  onChange={(e) => {
                    setForm({ ...form, startTime: e.target.value });
                    setErrors((cur) => ({ ...cur, startTime: undefined }));
                  }}
                  className={`${inputClass}${errors.startTime ? " border-red-500" : ""}`}
                />
                {errors.startTime && <p className="mt-1 text-xs text-red-600">{errors.startTime}</p>}
              </div>

              {/* Duration (log) / Subject (schedule) */}
              {!isSchedule ? (
                <div>
                  <label className={labelClass}>
                    Call duration
                  </label>
                  <div className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                    <input type="number" min={0} inputMode="numeric" aria-label="Hours" placeholder="00" value={form.hours} disabled={form.callType === "Missed"} onChange={(e) => setForm({ ...form, hours: e.target.value })} className={`${inputClass} w-20!`} />
                    hours
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      aria-label="Minutes"
                      placeholder="00"
                      value={form.minutes}
                      disabled={form.callType === "Missed"}
                      onChange={(e) => {
                        setForm({ ...form, minutes: e.target.value });
                        setErrors((cur) => ({ ...cur, duration: undefined }));
                      }}
                      className={`${inputClass} w-20!${errors.duration ? " border-red-500" : ""}`}
                    />
                    minutes
                    <input
                      type="number"
                      min={0}
                      max={59}
                      inputMode="numeric"
                      aria-label="Seconds"
                      placeholder="00"
                      value={form.seconds}
                      disabled={form.callType === "Missed"}
                      onChange={(e) => {
                        setForm({ ...form, seconds: e.target.value });
                        setErrors((cur) => ({ ...cur, duration: undefined }));
                      }}
                      className={`${inputClass} w-20!${errors.duration ? " border-red-500" : ""}`}
                    />
                    seconds
                  </div>
                  {errors.duration && <p className="mt-1 text-xs text-red-600">{errors.duration}</p>}
                </div>
              ) : (
                <div>
                  <label htmlFor="call-subject" className={labelClass}>Subject</label>
                  <input
                    id="call-subject"
                    value={subjectValue}
                    onChange={(e) => setForm({ ...form, subject: e.target.value, subjectEdited: true })}
                    className={inputClass}
                  />
                </div>
              )}

              {/* Subject (log) + Voice recording */}
              {!isSchedule && (
                <>
                  <div>
                    <label htmlFor="call-subject" className={labelClass}>Subject</label>
                    <input
                      id="call-subject"
                      value={subjectValue}
                      onChange={(e) => setForm({ ...form, subject: e.target.value, subjectEdited: true })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="call-recording" className={labelClass}>Voice recording</label>
                    <input
                      id="call-recording"
                      type="url"
                      value={form.voiceRecording}
                      onChange={(e) => setForm({ ...form, voiceRecording: e.target.value })}
                      placeholder="Recording link"
                      className={inputClass}
                    />
                  </div>
                </>
              )}

              {/* Reminder (schedule only) */}
              {isSchedule && (
                <div>
                  <label htmlFor="call-reminder" className={labelClass}>Reminder</label>
                  <select id="call-reminder" value={form.reminder} onChange={(e) => setForm({ ...form, reminder: e.target.value })} className={inputClass}>
                    {reminders.map((r) => <option key={r}>{r}</option>)}
                  </select>
                </div>
              )}
            </div>

            {/* Purpose of outgoing call */}
            {isOutbound && (
              <>
                <h4 className="pt-2 text-sm font-semibold text-gray-800 dark:text-white/90">Purpose of outgoing call</h4>
                <div className="grid gap-5 md:grid-cols-2">
                  <div>
                    <label htmlFor="call-purpose" className={labelClass}>Call purpose</label>
                    <select id="call-purpose" value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} className={inputClass}>
                      {purposes.map((p) => <option key={p}>{p}</option>)}
                    </select>
                  </div>
                  {form.purpose === "Other" && <div><label htmlFor="call-purpose-other" className={labelClass}>Specify purpose</label><input id="call-purpose-other" value={form.otherPurpose} onChange={(e) => setForm({ ...form, otherPurpose: e.target.value })} placeholder="Enter call purpose" className={inputClass} /></div>}
                  <div>
                    <label htmlFor="call-agenda" className={labelClass}>Call agenda</label>
                    <input id="call-agenda" value={form.agenda} onChange={(e) => setForm({ ...form, agenda: e.target.value })} placeholder="Enter agenda" className={inputClass} />
                  </div>
                </div>
              </>
            )}
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              <div><label htmlFor="call-description" className={labelClass}>Description</label><textarea id="call-description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Add call details" className={inputClass} rows={3} /></div>
              <div><label htmlFor="call-follow-up" className={labelClass}>Follow up</label><input id="call-follow-up" type="datetime-local" value={form.followUpAt} onChange={(e) => setForm({ ...form, followUpAt: e.target.value })} className={inputClass} /></div>
            </div>
          </div>
        </form>
      )}

      {/* ---------------- DELETE CONFIRM ---------------- */}
      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4">
          <div role="alertdialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-dark">
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">Confirm delete</h3>
            <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">This will permanently remove this call.</p>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setDeleteId(null)} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 dark:border-gray-800 dark:text-gray-300">Cancel</button>
              <button type="button" onClick={confirmDelete} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-500">Delete</button>
            </div>
          </div>
        </div>
      )}

      {selectedCall && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/45 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="call-details-title" className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-[#292929] dark:bg-[#000]">
            <header className="flex items-center justify-between border-b border-gray-200 p-6 dark:border-gray-700"><div><h2 id="call-details-title" className="text-xl font-semibold text-gray-800 dark:text-white/90">Call details</h2><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{selectedCall.subject}</p></div><button type="button" aria-label="Close call details" title="Close" onClick={closeCallRecordAction} className="rounded-lg border border-gray-200 p-2 text-gray-600 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-gray-700 dark:text-gray-300 dark:hover:border-red-500/40 dark:hover:bg-red-500/15 dark:hover:text-red-300"><X size={18} /></button></header>
            <div className="space-y-6 overflow-y-auto p-6"><section><h3 className="mb-4 border-b border-gray-200 pb-2 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">Information</h3><div className="grid gap-4 sm:grid-cols-2">
              {[["Subject", selectedCall.subject], ["Call type", selectedCall.callType], ["Status", selectedCall.status], ["Call time", formatDateTime(selectedCall.startTime)], ["Duration", formatDuration(selectedCall.durationSeconds)], ["Contact", selectedCall.contactName || "—"], ["Purpose", selectedCall.purpose], ["Follow-up time", selectedCall.followUpAt ? formatDateTime(selectedCall.followUpAt) : "—"], ["Account", selectedCall.account || "—"], ["Call owner", selectedCall.owner || "—"], ["Assigned to", selectedCall.assignedTo || "—"]].map(([label, value]) => <div key={label}><span className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">{label}</span><div className="min-h-11 break-words rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200">{value}</div></div>)}
              <div><span className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">Calendar date</span><div className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200">{formatDateTime(selectedCall.startTime)}</div></div>
            </div></section>
            <section><h3 className="mb-3 border-b border-gray-200 pb-2 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">Description / notes</h3><div className="min-h-20 whitespace-pre-wrap rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm leading-6 text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200">{selectedCall.agenda ? `${selectedCall.agenda}\n\n` : ""}{selectedCall.description || "—"}</div></section>
            {selectedCall.voiceRecording && <section><h3 className="mb-3 border-b border-gray-200 pb-2 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">Recording</h3><div className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-950"><a href={selectedCall.voiceRecording} target="_blank" rel="noreferrer" className="text-brand-500 underline">Open recording</a></div></section>}
            </div>
            {canEditCall(selectedCall) && <footer className="flex justify-end border-t border-gray-200 p-4 dark:border-gray-700"><Link to={{ pathname: location.pathname, search: recordActionSearch(location.search, "call_record", selectedCall.id, "edit") }} className="rounded-lg bg-[#00a6f4] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#008ecf]">Edit</Link></footer>}
          </section>
        </div>
      )}

      {reminderCall && <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-gray-900/45 p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="call-reminder-title" className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-8 shadow-xl dark:bg-gray-dark">
          <div className="flex items-start justify-between gap-4"><div><h2 id="call-reminder-title" className="text-xl font-semibold text-gray-800 dark:text-white/90">{reminderCall.subject}</h2><p className="mt-2 text-sm text-gray-500">{currentWorkspace?.name} · {formatDateTime(reminderCall.startTime)}</p></div><button type="button" aria-label="Close call details" onClick={() => { const query = new URLSearchParams(location.search); query.delete("call_id"); navigate({ pathname: location.pathname, search: query.toString() ? `?${query}` : "" }, { replace: true }); }} className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-300">×</button></div>
          <div className="mt-6 grid gap-x-8 gap-y-4 rounded-xl bg-gray-50 p-6 text-sm leading-6 dark:bg-white/5 sm:grid-cols-2"><p><b>Status:</b> {reminderCall.status}</p><p><b>Call type:</b> {reminderCall.callType}</p><p><b>Contact:</b> {reminderCall.contactName || "—"}</p><p><b>Task owner:</b> {reminderCall.owner || "—"}</p><p><b>Assigned to:</b> {reminderCall.assignedTo || "—"}</p><p><b>Duration:</b> {formatDuration(reminderCall.durationSeconds)}</p><p><b>Related to:</b> {reminderCall.account || "—"}</p><p><b>Reminder:</b> {reminderCall.reminder}</p><p><b>Purpose:</b> {reminderCall.purpose}</p><p><b>Follow-up:</b> {reminderCall.followUpAt ? formatDateTime(reminderCall.followUpAt) : "—"}</p><p className="sm:col-span-2"><b>Agenda:</b> {reminderCall.agenda || "—"}</p><p className="sm:col-span-2"><b>Description:</b> {reminderCall.description || "—"}</p>{reminderCall.voiceRecording && <p className="sm:col-span-2"><b>Recording:</b> <a href={reminderCall.voiceRecording} target="_blank" rel="noreferrer" className="text-brand-500 underline">Open recording</a></p>}</div>
          <div className="mt-8 flex justify-end"><button type="button" onClick={() => { const query = new URLSearchParams(location.search); query.delete("call_id"); navigate({ pathname: location.pathname, search: query.toString() ? `?${query}` : "" }, { replace: true }); }} className="rounded-lg border border-gray-200 px-5 py-2.5 text-sm dark:border-gray-700">Close</button></div>
        </section>
      </div>}
    </>
  );
}
