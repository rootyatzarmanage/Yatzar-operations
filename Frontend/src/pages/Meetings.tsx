import { usePageView } from "@/hooks/usePageQuery";

import { listContacts } from "@/api/contacts";
import { listCustomers } from "@/api/customers";
import { listLeads } from "@/api/leads";
import { listTags, type Tag } from "@/api/tags";
import {
  createMeeting,
  deleteMeeting,
  getMeeting,
  listMeetings,
  updateMeeting,
  type MeetingApi,
  type MeetingPayload,
  type MeetingProvider,
} from "@/api/meetings";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import { getVisiblePageNumbers } from "@/utils/pagination";
import { FilterMenu, SortableTableHeader, type FilterField, type FilterOption } from "@/components/common/DataTableControls";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import type { EmbedProps } from "@/components/records/embed";
import WorkspaceAssigneeField, { useWorkspaceMembers } from "@/components/activities/WorkspaceAssigneeField";
import SearchableTagPicker from "@/components/records/SearchableTagPicker";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { Eye, X } from "lucide-react";
import RecordChartView, { RecordViewSwitch } from "@/components/records/RecordChartView";
import { beginTeamsConnection, createTeamsMeetingDraft, disconnectTeams, getTeamsConnection, type TeamsConnectionStatus } from "@/api/meetingProviders";
import { clearRecordActionSearch, recordActionSearch } from "@/utils/recordActionUrl";

type ParticipantType = "contact" | "lead" | "customer" | "team";
const parseContactTags = (value: string, primary = ""): string[] => { try { const parsed: unknown = JSON.parse(value || "[]"); return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []; } catch { return primary ? [primary] : []; } };
type MeetingSortKey = "title" | "from" | "to" | "platform" | "venue" | "contactName" | "relatedTo" | "assignedTo";

type Person = {
  key: string;
  type: ParticipantType;
  name: string;
  email: string;
  tagId?: string | null;
  tagIds?: string[];
};

type Meeting = {
  id: string;
  title: string;
  venue: string;
  location: string;
  meetingProvider: MeetingProvider | "";
  meetingLink: string;
  allDay: boolean;
  from: string;
  to: string;
  participants: Person[];
  relatedTo: string;
  repeat: string;
  participantsReminder: string;
  participantsReminderTime: string;
  reminder: string;
  description: string;
  assignedTo: string;
  createdBy?: string | null;
};

const sourceLabels: Record<ParticipantType, string> = {
  contact: "Contact",
  lead: "Lead",
  customer: "Customer",
  team: "Team member",
};

const venues = ["Client location", "In-office", "Online"];
const meetingProviders: MeetingProvider[] = ["Microsoft Teams"];
const repeats = ["None", "Daily", "Weekly", "Monthly", "Yearly"];
const participantReminders = ["None", "Email"];
const reminders = [
  "None",
  "At time of meeting",
  "5 minutes before",
  "10 minutes before",
  "15 minutes before",
  "30 minutes before",
  "1 hour before",
  "1 day before",
];

const inputClass =
  "w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-700 outline-none transition focus:border-brand-300 focus:bg-white focus:ring-2 focus:ring-brand-500/10 dark:border-gray-800 dark:bg-gray-dark dark:text-white/90";
const labelClass =
  "mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300";
const thClass =
  "px-3 py-3 text-start text-xs font-medium tracking-wide whitespace-nowrap text-gray-500 uppercase sm:px-5 dark:text-gray-400";

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function defaultRange() {
  const now = new Date();
  const start = new Date(now);
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const end = new Date(start);
  end.setHours(end.getHours() + 1);
  const localDateTime = (date: Date) =>
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return { from: localDateTime(start), to: localDateTime(end) };
}

function makeEmptyForm() {
  const { from, to } = defaultRange();
  return {
    title: "New Meeting",
    venue: "Client location",
    location: "",
    meetingProvider: "",
    meetingLink: "",
    allDay: false,
    from,
    to,
    participants: [] as Person[],
    relatedTo: "",
    repeat: "None",
    participantsReminder: "Email",
    participantsReminderTime: "None",
    reminder: "15 minutes before",
    description: "",
    assignedTo: "",
  };
}

function formatDateTime(value: string) {
  if (!value) return "—";
  const [date, time] = value.split("T");
  const [y, m, d] = date.split("-");
  if (!time) return `${d}/${m}/${y}`;
  const [h, min] = time.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  return `${d}/${m}/${y} ${h % 12 || 12}:${pad(min)} ${suffix}`;
}

function toFormDateTime(value: string) {
  if (!value) return "";
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return value.slice(0, 16);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 16);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toApiDateTime(value: string, allDay: boolean) {
  const localDateTime = allDay ? `${value.slice(0, 10)}T00:00` : value;
  const date = new Date(localDateTime);
  return Number.isNaN(date.getTime()) ? localDateTime : date.toISOString();
}

export default function Meetings({ embed }: EmbedProps = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canCreate = hasPermission(user, "Meetings", "create");
  const canUpdate = hasPermission(user, "Meetings", "update");
  const canDelete = hasPermission(user, "Meetings", "delete");
  const { currentWorkspace } = useWorkspace();
  const workspaceMembers = useWorkspaceMembers();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(makeEmptyForm);
  const [searchTerm, setSearchTerm] = useState("");
  const [displayMode, setDisplayMode] = usePageView("view", ["list", "chart"], "list");
  const [filterValues, setFilterValues] = useState({ platform: "", venue: "", relatedTo: "", assignedTo: "" });
  const [sortState, setSortState] = useState<{ key: MeetingSortKey; direction: "asc" | "desc" } | null>(null);
  const [entriesPerPage, setEntriesPerPage] = useState(5);
  const [page, setPage] = useState(1);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [apiError, setApiError] = useState("");
  useAutoDismissMessage(apiError, setApiError, 6000);
  const [notice, setNotice] = useState("");
  const [reminderMeeting, setReminderMeeting] = useState<Meeting | null>(null);
  const [selectedMeeting, setSelectedMeeting] = useState<Meeting | null>(null);
  const handledRecordAction = useRef("");
  const [teamsConnection, setTeamsConnection] = useState<TeamsConnectionStatus>({ connected: false, account: null });
  const [connectingTeams, setConnectingTeams] = useState(false);
  const [generatingTeamsLink, setGeneratingTeamsLink] = useState(false);
  const [teamsDraftId, setTeamsDraftId] = useState<string | null>(null);
  const formRef = useRef(form);
  formRef.current = form;
  useAutoDismissMessage(notice, setNotice);

  const generateTeamsLink = async (draftForm = formRef.current) => {
    if (teamsDraftId) return;
    if (!draftForm.title.trim() || !draftForm.from || !draftForm.to) {
      setApiError("Enter a title and meeting start and end times before creating the Teams link.");
      return;
    }
    setGeneratingTeamsLink(true);
    setApiError("");
    try {
      const draft = await createTeamsMeetingDraft({
        title: draftForm.title.trim(),
        starts_at: toApiDateTime(draftForm.from, draftForm.allDay),
        ends_at: toApiDateTime(draftForm.to, draftForm.allDay),
      });
      setTeamsDraftId(draft.meeting_provider_id);
      setForm((current) => ({ ...current, venue: "Online", meetingProvider: "Microsoft Teams", meetingLink: draft.meeting_link }));
      setNotice("Teams meeting link created.");
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Unable to create the Teams meeting link.");
    } finally {
      setGeneratingTeamsLink(false);
    }
  };

  useEffect(() => {
    let active = true;
    void getTeamsConnection().then((status) => { if (active) setTeamsConnection(status); }).catch(() => {
      if (active) setTeamsConnection({ connected: false, account: null });
    });
    return () => { active = false; };
  }, []);

  const startTeamsConnection = async () => {
    const popup = window.open("about:blank", "yatzar-teams-oauth", "popup,width=620,height=720");
    if (!popup) {
      setApiError("Allow popups to connect your Microsoft Teams account.");
      return;
    }
    setConnectingTeams(true);
    try {
      const { authorization_url } = await beginTeamsConnection();
      popup.location.href = authorization_url;
      const startedAt = Date.now();
      const watcher = window.setInterval(async () => {
        try {
          const status = await getTeamsConnection();
          if (status.connected) {
            window.clearInterval(watcher);
            setConnectingTeams(false);
            setTeamsConnection(status);
            setForm((current) => ({ ...current, venue: "Online", meetingProvider: "Microsoft Teams", meetingLink: "" }));
            void generateTeamsLink(formRef.current);
            return;
          }
        } catch {
          // Keep polling through temporary API or network errors.
        }
        if (Date.now() - startedAt >= 120_000) {
          window.clearInterval(watcher);
          setConnectingTeams(false);
          setApiError("Microsoft sign-in was not completed. Finish the sign-in window and try again.");
        }
      }, 1500);
    } catch (error) {
      popup.close();
      setConnectingTeams(false);
      setApiError(error instanceof Error ? error.message : "Unable to connect Microsoft Teams.");
    }
  };

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  // Participants picker
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSource, setPickerSource] =
    useState<ParticipantType>("contact");
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerSelection, setPickerSelection] = useState<Person[]>([]);
  const [pickerMode, setPickerMode] = useState<"engagement" | "teams" | "tags" | "untagged">("engagement");
  const [pickerTagId, setPickerTagId] = useState("");

  useEffect(() => {
    let active = true;
    setPeople([]);
    setMeetings([]);
    const fail =
      (label: string) =>
      (error: unknown) =>
        setApiError(
          error instanceof Error ? error.message : `Unable to load ${label}.`,
        );

    const peoplePromise = Promise.all([
      listContacts().catch((error: unknown) => { fail("contacts")(error); return []; }),
      listLeads().catch((error: unknown) => { fail("leads")(error); return []; }),
      listCustomers().catch((error: unknown) => { fail("customers")(error); return []; }),
    ]).then(([contacts, leads, customers]) => [
      ...contacts.map<Person>((c) => ({
          key: `contact:${c.id}`,
          type: "contact",
          name:
            `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() ||
            c.email ||
            "Unnamed",
          email: c.email ?? "",
          tagId: c.tag_id,
          tagIds: c.tag_ids?.length ? c.tag_ids : c.tag_id ? [c.tag_id] : [],
        })),
      ...leads.map<Person>((r) => ({
          key: `lead:${r.id}`,
          type: "lead",
          name:
            `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() ||
            String(r.email ?? "") ||
            "Unnamed",
          email: String(r.email ?? ""),
          tagId: String(r.tagId ?? "") || null,
          tagIds: parseContactTags(r.tagIds, r.tagId),
        })),
      ...customers.map<Person>((r) => ({
          key: `customer:${r.id}`,
          type: "customer",
          name:
            `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() ||
            String(r.email ?? "") ||
            "Unnamed",
          email: String(r.email ?? ""),
          tagId: String(r.tagId ?? "") || null,
          tagIds: parseContactTags(r.tagIds, r.tagId),
        })),
      ...workspaceMembers.map<Person>((member) => ({
        key: `team:${member.id}`,
        type: "team",
        name: member.name,
        email: member.email ?? "",
      })),
    ]);
    void peoplePromise.then((availablePeople) => {
      if (!active) return;
      setPeople(availablePeople);
      return listMeetings({ page: 1, perPage: 100 })
        .then((result) => {
          if (active) setMeetings(result.items.map((meeting) => fromApiMeeting(meeting, availablePeople)));
        })
        .catch(fail("meetings"));
    });

    return () => { active = false; };
  }, [currentWorkspace?.id, workspaceMembers]);

  useEffect(() => { void listTags().then(setTags).catch(() => setTags([])); }, [currentWorkspace?.id]);

  function fromApiMeeting(
    meeting: MeetingApi,
    availablePeople: Person[],
  ): Meeting {
    return {
      id: meeting.id,
      title: meeting.title,
      venue: meeting.venue ?? "",
      location: meeting.location ?? "",
      meetingProvider: meeting.meeting_provider ?? "",
      meetingLink: meeting.meeting_link ?? "",
      allDay: meeting.all_day,
      from: toFormDateTime(meeting.starts_at),
      to: toFormDateTime(meeting.ends_at),
      participants: meeting.participants.map((participant) => {
        const key = `${participant.type}:${participant.id}`;
        const person = availablePeople.find((item) => item.key === key);

        return (
          person ?? {
            key,
            type: participant.type,
            name: `Unavailable ${sourceLabels[participant.type].toLowerCase()} (${participant.id.slice(0, 8)})`,
            email: "",
          }
        );
      }),
      relatedTo: meeting.related_to ?? "",
      repeat: meeting.repeat_frequency,
      participantsReminder: meeting.participants_reminder === "Email" ? "Email" : "None",
      participantsReminderTime: meeting.reminder_type,
      reminder: meeting.reminder,
      description: meeting.description ?? "",
      assignedTo: meeting.assigned_to ?? "",
      createdBy: meeting.created_by,
    };
  }

  useEffect(() => {
    const meetingId = new URLSearchParams(location.search).get("meeting_id");
    if (!meetingId || !currentWorkspace?.id) {
      setReminderMeeting(null);
      return;
    }
    let active = true;
    getMeeting(meetingId)
      .then((meeting) => { if (active) setReminderMeeting(fromApiMeeting(meeting, people)); })
      .catch((error: unknown) => { if (active) setApiError(error instanceof Error ? error.message : "Unable to open meeting reminder."); });
    return () => { active = false; };
  }, [location.search, currentWorkspace?.id, people]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const id = params.get("meeting_record_id");
    const action = params.get("meeting_record_action");
    if (!id || (action !== "view" && action !== "edit")) {
      if (handledRecordAction.current) {
        handledRecordAction.current = "";
        setSelectedMeeting(null);
        if (editingId) closeForm();
      }
      return;
    }
    if (!currentWorkspace?.id) return;
    const actionKey = `${id}:${action}`;
    if (handledRecordAction.current === actionKey) return;
    handledRecordAction.current = actionKey;
    const openRecord = (meeting: Meeting) => {
      if (action === "view") setSelectedMeeting(meeting);
      else {
        setSelectedMeeting(null);
        openEdit(meeting);
      }
    };
    const meeting = meetings.find((item) => item.id === id);
    if (meeting) openRecord(meeting);
    else void getMeeting(id).then((result) => openRecord(fromApiMeeting(result, people))).catch((error: unknown) => setApiError(error instanceof Error ? error.message : "Unable to open meeting."));
  }, [currentWorkspace?.id, editingId, location.search, meetings, people]);

  const closeMeetingRecordAction = () => {
    if (new URLSearchParams(location.search).has("meeting_record_id")) {
      navigate({ pathname: location.pathname, search: clearRecordActionSearch(location.search, "meeting_record") }, { replace: true });
    }
    setSelectedMeeting(null);
  };

  useEffect(() => {
    if (!people.length) return;
    setMeetings((current) => current.map((meeting) => ({
      ...meeting,
      participants: meeting.participants.map((participant) =>
        people.find((person) => person.key === participant.key) ?? participant,
      ),
    })));
  }, [people]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const matches = meetings.filter((meeting) =>
      (!q || [
        meeting.title,
        meeting.venue,
        meeting.location,
        meeting.relatedTo,
        meeting.participants.map((person) => person.name).join(" "),
        meeting.meetingProvider,
      ].some((value) => value.toLowerCase().includes(q))) &&
      (!filterValues.platform || meeting.meetingProvider === filterValues.platform) &&
      (!filterValues.venue || meeting.venue === filterValues.venue) &&
      (!filterValues.relatedTo || meeting.relatedTo === filterValues.relatedTo) &&
      (!filterValues.assignedTo || meeting.assignedTo === filterValues.assignedTo),
    );
    if (!sortState) return matches;
    const direction = sortState.direction === "asc" ? 1 : -1;
    const getValue = (meeting: Meeting): string => {
      switch (sortState.key) {
        case "title": return meeting.title;
        case "from": return meeting.from;
        case "to": return meeting.to;
        case "platform": return meeting.meetingProvider;
        case "venue": return meeting.venue;
        case "contactName": return meeting.participants.map((person) => person.name).join(", ");
        case "relatedTo": return meeting.relatedTo;
        case "assignedTo": return workspaceMembers.find((member) => member.id === meeting.assignedTo)?.name ?? meeting.assignedTo;
      }
    };
    return [...matches].sort((a, b) => getValue(a).localeCompare(getValue(b), undefined, { numeric: true, sensitivity: "base" }) * direction);
  }, [filterValues, meetings, searchTerm, sortState, workspaceMembers]);
  const meetingFilterOptions = (values: string[]): FilterOption[] =>
    [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b)).map((value) => ({ value, label: value }));
  const meetingFilterFields: FilterField[] = [
    { id: "platform", label: "Platform", value: filterValues.platform, options: meetingFilterOptions(meetings.map((meeting) => meeting.meetingProvider)) },
    { id: "venue", label: "Venue", value: filterValues.venue, options: meetingFilterOptions(meetings.map((meeting) => meeting.venue)) },
    { id: "relatedTo", label: "Related to", value: filterValues.relatedTo, options: meetingFilterOptions(meetings.map((meeting) => meeting.relatedTo)) },
    { id: "assignedTo", label: "Assigned to", value: filterValues.assignedTo, options: workspaceMembers.map((member) => ({ value: member.id, label: member.name })) },
  ];
  const toggleSort = (key: MeetingSortKey) => {
    setSortState((current) => ({ key, direction: current?.key === key && current.direction === "asc" ? "desc" : "asc" }));
    setPage(1);
  };

  const totalPages = Math.max(
    1,
    Math.ceil(filtered.length / entriesPerPage),
  );
  const currentPage = Math.min(page, totalPages);
  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages);
  const start = (currentPage - 1) * entriesPerPage;
  const visible = filtered.slice(start, start + entriesPerPage);
  const canEditMeeting = (meeting: Meeting) => canUpdate && meeting.createdBy === user?.id;
  const canDeleteMeeting = (meeting: Meeting) => canDelete && meeting.createdBy === user?.id;

  const selectedCount = selectedIds.length;
  const deletableVisible = visible.filter(canDeleteMeeting);
  const allVisibleSelected =
    deletableVisible.length > 0 &&
    deletableVisible.every((meeting) => selectedIds.includes(meeting.id));

  const toggleMeeting = (id: string) => {
    if (!meetings.some((meeting) => meeting.id === id && canDeleteMeeting(meeting))) return;
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((selectedId) => selectedId !== id)
        : [...current, id],
    );
  };

  const toggleAllVisible = () => {
    setSelectedIds((current) => {
      if (allVisibleSelected) {
        return current.filter(
          (id) => !visible.some((meeting) => meeting.id === id),
        );
      }

      const additions = deletableVisible
        .filter((meeting) => !current.includes(meeting.id))
        .map((meeting) => meeting.id);

      return [...current, ...additions];
    });
  };

  const clearSelection = () => setSelectedIds([]);

  const handleBulkDelete = async () => {
    if (!canDelete) return;
    const idsToDelete = selectedIds.filter((id) =>
      meetings.some((meeting) => meeting.id === id && canDeleteMeeting(meeting)),
    );

    if (idsToDelete.length === 0 || isBulkDeleting) return;

    const confirmed = window.confirm(
      `Are you sure you want to permanently delete ${idsToDelete.length} selected meeting(s)?`,
    );

    if (!confirmed) return;

    setIsBulkDeleting(true);
    setApiError("");
    setNotice("");

    try {
      await Promise.all(idsToDelete.map((id) => deleteMeeting(id)));

      setMeetings((current) =>
        current.filter((meeting) => !idsToDelete.includes(meeting.id)),
      );
      setSelectedIds([]);
      setPage(1);
      setNotice(`${idsToDelete.length} meeting(s) deleted successfully.`);
    } catch (error) {
      setApiError(
        error instanceof Error
          ? error.message
          : "Unable to delete selected meetings.",
      );
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const pickerList = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();

    return people.filter(
      (p) =>
        (pickerMode === "tags"
          ? p.type !== "team" && Boolean(pickerTagId) && (p.tagIds?.includes(pickerTagId) ?? p.tagId === pickerTagId)
          : pickerMode === "untagged" ? p.type !== "team" && !(p.tagIds?.length || p.tagId)
          : pickerMode === "teams" ? p.type === "team" : p.type === pickerSource && p.type !== "team") &&
        (!q ||
          p.name.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q)),
    );
  }, [people, pickerSource, pickerSearch, pickerMode, pickerTagId]);

  const isPicked = (key: string) =>
    pickerSelection.some((p) => p.key === key);

  const allListPicked =
    pickerList.length > 0 && pickerList.every((p) => isPicked(p.key));

  const togglePerson = (person: Person) =>
    setPickerSelection((cur) =>
      cur.some((p) => p.key === person.key)
        ? cur.filter((p) => p.key !== person.key)
        : [...cur, person],
    );

  const toggleAllInList = () =>
    setPickerSelection((cur) => {
      if (allListPicked) {
        return cur.filter(
          (p) => !pickerList.some((l) => l.key === p.key),
        );
      }

      const missing = pickerList.filter(
        (l) => !cur.some((p) => p.key === l.key),
      );

      return [...cur, ...missing];
    });

  const openPicker = () => {
    setPickerSelection(form.participants);
    setPickerSource("contact");
    setPickerMode("engagement");
    setPickerTagId("");
    setPickerSearch("");
    setPickerOpen(true);
  };

  const applyPicker = () => {
    setForm((cur) => ({ ...cur, participants: pickerSelection }));
    setPickerOpen(false);
  };

  const openAdd = () => {
    if (!canCreate) return;
    setEditingId(null);
    setTeamsDraftId(null);
    setForm(makeEmptyForm());
    setForm((current) => ({ ...current, assignedTo: user?.id ?? "" }));
    setApiError("");
    setNotice("");
    setShowForm(true);
  };

  const openEdit = (m: Meeting) => {
    if (!canEditMeeting(m)) return;
    setEditingId(m.id);
    setTeamsDraftId(null);
    const { id: _id, ...rest } = m;
    void _id;
    setForm(rest);
    setApiError("");
    setNotice("");
    setShowForm(true);
  };

  const closeForm = () => {
    if (new URLSearchParams(location.search).has("meeting_record_id")) {
      navigate({ pathname: location.pathname, search: clearRecordActionSearch(location.search, "meeting_record") }, { replace: true });
    }
    setShowForm(false);
    setEditingId(null);
    setPickerOpen(false);
    embed?.onClose();
  };

  const handleSave = async (event: FormEvent) => {
    if (editingId ? !canUpdate : !canCreate) return;
    event.preventDefault();
    if (form.venue === "Online" && !form.meetingProvider) {
      setApiError("Select an online meeting platform.");
      return;
    }

    const payload: MeetingPayload = {
      title: form.title.trim(),
      assigned_to: form.assignedTo || null,
      venue: form.venue || null,
      location: form.location.trim() || null,
      meeting_provider: form.venue === "Online" && form.meetingProvider
        ? (form.meetingProvider as MeetingProvider)
        : null,
      meeting_link: form.venue === "Online" ? form.meetingLink.trim() || null : null,
      ...(!editingId ? { meeting_provider_id: form.meetingProvider === "Microsoft Teams" ? teamsDraftId : null } : {}),
      all_day: form.allDay,
      starts_at: toApiDateTime(form.from, form.allDay),
      ends_at: toApiDateTime(form.to, form.allDay),
      participants: form.participants.map((person) => ({
        id: person.key.split(":")[1],
        type: person.type,
      })),
      related_to: form.relatedTo.trim() || null,
      repeat_frequency: form.repeat,
      reminder: form.reminder,
      participants_reminder: form.participantsReminder,
      reminder_type: form.participantsReminderTime,
      description: form.description.trim() || null,
    };

    try {
      setApiError("");
      setNotice("");

      const saved = editingId
        ? await updateMeeting(editingId, payload)
        : await createMeeting(payload);

      const meeting = fromApiMeeting(saved, people);

      setMeetings((cur) =>
        editingId
          ? cur.map((item) => (item.id === editingId ? meeting : item))
          : [meeting, ...cur],
      );

      if (!editingId && meeting.meetingProvider === "Microsoft Teams" && meeting.meetingLink) {
        setEditingId(meeting.id);
        setForm(meeting);
        setShowForm(true);
        setNotice("Meeting created. Your Teams link is ready in the Meeting link field.");
        return;
      }

      setSelectedIds((cur) => cur.filter((id) => id !== meeting.id));
      setPage(1);
      closeForm();
      setNotice(editingId ? "Meeting updated successfully." : "Meeting created successfully.");
    } catch (error) {
      setApiError(
        error instanceof Error ? error.message : "Unable to save meeting.",
      );
    }
  };

  const confirmDelete = async () => {
    if (!canDelete) return;
    if (!deleteId) return;

    try {
      setApiError("");
      setNotice("");

      await deleteMeeting(deleteId);

      setMeetings((cur) =>
        cur.filter((meeting) => meeting.id !== deleteId),
      );
      setSelectedIds((cur) => cur.filter((id) => id !== deleteId));
      setDeleteId(null);
      setNotice("Meeting deleted successfully.");
    } catch (error) {
      setApiError(
        error instanceof Error ? error.message : "Unable to delete meeting.",
      );
    }
  };

  const setAllDay = (allDay: boolean) => setForm((current) => ({ ...current, allDay }));

  const renderSelect = (
    id: string,
    label: string,
    value: string,
    options: string[],
    onChange: (v: string) => void,
  ) => (
    <div>
      {label && (
        <label htmlFor={id} className={labelClass}>
          {label}
        </label>
      )}
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={inputClass}
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </div>
  );

  const embedInit = useRef(false);
  useEffect(() => {
    if (!embed || embedInit.current) return;
    if (!embed.editId) {
      embedInit.current = true;
      openAdd();
      return;
    }
    const target = meetings.find((x) => x.id === embed.editId);
    if (target) {
      embedInit.current = true;
      openEdit(target);
    }
  });

  return (
    <>
      {!embed && (
        <PageMeta
          title="Meetings | Yatzar Operations"
          description="Yatzar Operations meetings"
        />
      )}
      {!embed && <PageBreadcrumb pageTitle="Meetings" parent={{ label: "Activities" }} />}

      {apiError && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700"
        >
          {apiError}
        </div>
      )}

      {notice && !apiError && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700"
        >
          {notice}
        </div>
      )}

      {!showForm && !embed && (
        <section className="rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
          <div className="flex flex-col gap-4 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800">
            <div>
              <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                Meeting Information
              </h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Schedule and manage meetings in one place.
              </p>
            </div>
            {canCreate && <button
              type="button"
              onClick={openAdd}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600"
            >
              <span className="text-lg leading-none">+</span>
              Create Meeting
            </button>}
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
                placeholder="Search meetings"
                className="h-11 w-full rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 outline-none focus:border-brand-300 sm:w-64 sm:shrink-0 dark:border-gray-800 dark:text-white/90"
              />
              <FilterMenu
                fields={meetingFilterFields}
                onChange={(id, value) => {
                  setFilterValues((current) => ({ ...current, [id]: value }));
                  setPage(1);
                }}
                onClear={() => {
                  setFilterValues({ platform: "", venue: "", relatedTo: "", assignedTo: "" });
                  setPage(1);
                }}
              />
            </div>
          </div>

          {/* Bulk action toolbar */}
          {displayMode === "list" && canDelete && selectedCount > 0 && (
            <div className="flex flex-col gap-3 border-y border-gray-200 bg-blue-50/80 px-5 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800 dark:bg-white/5">
              <span className="text-sm text-gray-700 dark:text-gray-300">
                <strong>{selectedCount}</strong> selected
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={clearSelection}
                  disabled={isBulkDeleting}
                  className="h-10 rounded-lg border border-gray-200 bg-white px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
                >
                  Clear selection
                </button>

                <button
                  type="button"
                  onClick={() => void handleBulkDelete()}
                  disabled={isBulkDeleting}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="size-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    aria-hidden="true"
                  >
                    <path d="M4 7h16" />
                    <path d="M9 7V4h6v3" />
                    <path d="M7 7l1 12h8l1-12" />
                    <path d="M10 11v5M14 11v5" />
                  </svg>
                  {isBulkDeleting
                    ? "Deleting..."
                    : `Delete ${selectedCount}`}
                </button>
              </div>
            </div>
          )}

          {displayMode === "chart" && <RecordChartView rows={filtered} title="Meetings chart" fields={[
            { label: "Title", get: (m) => m.title },
            { label: "From", get: (m) => m.from },
            { label: "To", get: (m) => m.to },
            { label: "Platform", get: (m) => m.meetingProvider },
            { label: "Venue", get: (m) => m.venue },
            { label: "Contact Name", get: (m) => m.participants.map((p) => p.name).join(", ") },
            { label: "Related To", get: (m) => m.relatedTo },
            { label: "Assigned to", get: (m) => workspaceMembers.find((member) => member.id === m.assignedTo)?.name ?? "Unassigned" },
          ]} />}
          <div className={`custom-scrollbar overflow-x-auto ${displayMode === "chart" ? "hidden" : ""}`}>
            <table className="w-full min-w-[950px] text-start">
              <thead className="border-y border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/2">
                <tr>
                  {canDelete && <th className="w-12 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleAllVisible}
                      aria-label="Select all visible meetings"
                      className="size-4 cursor-pointer accent-brand-500"
                    />
                  </th>}
                  <SortableTableHeader className={thClass} direction={sortState?.key === "title" ? sortState.direction : undefined} onSort={() => toggleSort("title")}>Title</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "from" ? sortState.direction : undefined} onSort={() => toggleSort("from")}>From</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "to" ? sortState.direction : undefined} onSort={() => toggleSort("to")}>To</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "platform" ? sortState.direction : undefined} onSort={() => toggleSort("platform")}>Platform</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "venue" ? sortState.direction : undefined} onSort={() => toggleSort("venue")}>Related to</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "contactName" ? sortState.direction : undefined} onSort={() => toggleSort("contactName")}>Contact Name</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "relatedTo" ? sortState.direction : undefined} onSort={() => toggleSort("relatedTo")}>Related To</SortableTableHeader>
                  <SortableTableHeader className={thClass} direction={sortState?.key === "assignedTo" ? sortState.direction : undefined} onSort={() => toggleSort("assignedTo")}>Assigned to</SortableTableHeader>
                  <th className={thClass}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {visible.map((m) => (
                  <tr
                    key={m.id}
                    className="transition hover:bg-gray-50 dark:hover:bg-white/2"
                  >
                    {canDelete && <td className="px-4 py-4">
                      {canDeleteMeeting(m) && <input
                        type="checkbox"
                        checked={selectedIds.includes(m.id)}
                        onChange={() => toggleMeeting(m.id)}
                        aria-label={`Select meeting ${m.title}`}
                        className="size-4 cursor-pointer accent-brand-500"
                      />}
                    </td>}
                    <td className="px-3 py-4 text-sm font-medium text-gray-800 sm:px-5 dark:text-white/90">
                      {m.title || "Untitled meeting"}
                    </td>
                    <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">
                      {formatDateTime(m.from)}
                    </td>
                    <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">
                      {formatDateTime(m.to)}
                    </td>
                    <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">
                      {m.meetingProvider || "—"}
                    </td>
                    <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">
                      {m.venue}
                    </td>
                    <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">
                      {m.participants.map((p) => p.name).join(", ") || "—"}
                    </td>
                    <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">
                      {m.relatedTo || "—"}
                    </td>
                    <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">
                      {workspaceMembers.find((member) => member.id === m.assignedTo)?.name ?? (m.assignedTo === user?.id ? user?.display_name || user?.employee_name || user?.username : "—")}
                    </td>
                    <td className="px-3 py-4 sm:px-5">
                      <div className="flex items-center gap-1">
                        <Link to={{ pathname: location.pathname, search: recordActionSearch(location.search, "meeting_record", m.id, "view") }} title="View meeting" aria-label={`View ${m.title}`} className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200">
                          <Eye size={16} />
                        </Link>
                        {canEditMeeting(m) && <Link
                          to={{ pathname: location.pathname, search: recordActionSearch(location.search, "meeting_record", m.id, "edit") }}
                          title="Edit"
                          aria-label="Edit"
                          className="action-icon rounded-md p-1.5"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className="size-4"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                          >
                            <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17l-1 3Z" />
                            <path d="m13.5 6.5 4 4" />
                          </svg>
                        </Link>}
                        {canDeleteMeeting(m) && <button
                          type="button"
                          onClick={() => setDeleteId(m.id)}
                          title="Delete"
                          aria-label="Delete"
                          className="rounded-md p-1.5 text-error-500 transition-colors hover:bg-error-50 dark:hover:bg-red-500/15 dark:hover:text-red-300"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className="size-4"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                          >
                            <path d="M4 7h16" />
                            <path d="M9 7V4h6v3" />
                            <path d="M7 7l1 12h8l1-12" />
                            <path d="M10 11v5M14 11v5" />
                          </svg>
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
              {meetings.length === 0
                ? "No meetings yet. Select Create Meeting to add one."
                : "No meetings match your search."}
            </div>
          )}

          <div className={`flex items-center justify-between border-t border-gray-200 p-4 text-sm text-gray-500 sm:p-5 dark:border-gray-800 dark:text-gray-400 ${displayMode === "chart" ? "hidden" : ""}`}>
            <span>
              Total Records{" "}
              <b className="text-gray-800 dark:text-white/90">
                {filtered.length}
              </b>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
                className="size-9 rounded-lg border border-gray-200 disabled:opacity-40 dark:border-gray-800"
              >
                ‹
              </button>
              {pageNumbers.map((pageNumber) => (
                <button
                  key={pageNumber}
                  type="button"
                  onClick={() => setPage(pageNumber)}
                  aria-current={currentPage === pageNumber ? "page" : undefined}
                  className={`size-9 rounded-lg border text-sm ${currentPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"}`}
                >
                  {pageNumber}
                </button>
              ))}
              <span>
                {filtered.length === 0 ? 0 : start + 1} to{" "}
                {Math.min(start + entriesPerPage, filtered.length)}
              </span>
              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => setPage(currentPage + 1)}
                className="size-9 rounded-lg border border-gray-200 disabled:opacity-40 dark:border-gray-800"
              >
                ›
              </button>
            </div>
          </div>
        </section>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          noValidate
          className="mx-auto w-full max-w-6xl rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark"
        >
          <div className="flex items-center justify-between border-b border-gray-200 p-5 dark:border-gray-800">
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              {editingId ? "Edit meeting" : "Add meeting"}
            </h3>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={closeForm}
                className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-gray-dark dark:hover:text-white"
              >
                ← Back to table
              </button>
              {(editingId ? canUpdate : canCreate) && <button
                type="submit"
                className="h-10 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600"
              >
                Save meeting
              </button>}
            </div>
          </div>

          <div className="space-y-6 p-5 sm:p-6">
            <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
              Meeting Information
            </h4>

            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <label htmlFor="meeting-title" className={labelClass}>
                  Title
                </label>
                <input
                  id="meeting-title"
                  value={form.title}
                  onChange={(e) =>
                    setForm({ ...form, title: e.target.value })
                  }
                  placeholder="Enter title"
                  className={inputClass}
                />
              </div>

              <WorkspaceAssigneeField
                id="meeting-assigned-to"
                value={form.assignedTo}
                members={workspaceMembers}
                onChange={(assignedTo) => setForm((current) => ({ ...current, assignedTo }))}
              />

              {renderSelect("meeting-venue", "Meeting venue", form.venue, venues, (v) =>
                setForm({ ...form, venue: v, meetingProvider: v === "Online" ? form.meetingProvider : "", meetingLink: v === "Online" ? form.meetingLink : "" }),
              )}

              {form.venue === "Online" && (
                <>
                  <div>
                    <label htmlFor="meeting-provider" className={labelClass}>Online meeting platform</label>
                    <div role="radiogroup" aria-labelledby="meeting-provider" className="mt-2 grid grid-cols-2 items-stretch gap-3">
                      {meetingProviders.map((provider) => (
                        <div key={provider} className="flex min-w-0 flex-col gap-2">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={form.meetingProvider === provider}
                          onClick={() => {
                            if (!teamsConnection.connected) {
                              void startTeamsConnection();
                              return;
                            }
                            setForm((current) => ({ ...current, venue: "Online", meetingProvider: provider }));
                            void generateTeamsLink();
                          }}
                          className={`min-h-24 w-full rounded-xl border p-3 text-left transition ${form.meetingProvider === provider ? "border-[#00a6f4] bg-[#00a6f4]/10 ring-1 ring-[#00a6f4]" : "border-gray-200 hover:border-[#00a6f4] dark:border-gray-700"}`}
                        >
                          <span className="block text-sm font-semibold text-gray-800 dark:text-white/90">{provider}</span>
                          <span className="mt-2 block text-xs text-gray-500 dark:text-gray-400">
                            {generatingTeamsLink ? "Creating your meeting link…" : teamsConnection.connected ? `Connected${teamsConnection.account ? ` as ${teamsConnection.account}` : ""}` : connectingTeams ? "Connecting your account…" : "Connect your Microsoft account"}
                          </span>
                        </button>
                        {provider === "Microsoft Teams" && teamsConnection.connected && <button type="button" onClick={() => { void disconnectTeams().then(() => { setTeamsConnection({ connected: false, account: null }); setForm((current) => ({ ...current, meetingProvider: "", meetingLink: "" })); }).catch((error: unknown) => setApiError(error instanceof Error ? error.message : "Unable to disconnect Microsoft Teams.")); }} className="text-xs font-medium text-error-600 hover:underline">Disconnect {teamsConnection.account || "account"}</button>}
                        </div>
                      ))}
                    <button
                      type="button"
                      role="radio"
                      aria-checked={form.meetingProvider === "Other"}
                      onClick={() => {
                        setTeamsDraftId(null);
                        setForm((current) => ({ ...current, venue: "Online", meetingProvider: "Other", meetingLink: "" }));
                      }}
                      className={`min-h-24 w-full rounded-xl border p-3 text-left text-sm font-semibold transition ${form.meetingProvider === "Other" ? "border-[#00a6f4] bg-[#00a6f4]/10 text-[#007db8] ring-1 ring-[#00a6f4] dark:text-[#70ceff]" : "border-gray-200 text-gray-700 hover:border-[#00a6f4] dark:border-gray-700 dark:text-gray-300"}`}
                    >
                      <span>External Provider</span>
                    </button>
                  </div>
                  </div>
                  <div>
                    <label htmlFor="meeting-link" className={labelClass}>{form.meetingProvider === "Other" ? "External meeting link" : "Teams meeting link"}</label>
                    <input
                      id="meeting-link"
                      type="url"
                      maxLength={1000}
                      value={form.meetingLink}
                      onChange={(event) => setForm({ ...form, meetingLink: event.target.value })}
                      placeholder={form.meetingProvider === "Other" ? "Paste the external meeting link" : generatingTeamsLink ? "Creating Teams link…" : "Connect Teams and select the provider to generate a link"}
                      readOnly={form.meetingProvider !== "Other"}
                      className={inputClass}
                    />
                  </div>
                </>
              )}

              {(form.venue === "Client location" || form.venue === "In-office") && (
                <div>
                  <label htmlFor="meeting-location" className={labelClass}>
                    Location
                  </label>
                  <input
                    id="meeting-location"
                    value={form.location}
                    onChange={(e) =>
                      setForm({ ...form, location: e.target.value })
                    }
                    placeholder="Enter location"
                    className={inputClass}
                  />
                </div>
              )}

              <label className="flex items-center gap-2 self-center pt-7 text-sm text-gray-700 dark:text-gray-300">
                <input
                  type="checkbox"
                  checked={form.allDay}
                  onChange={(e) => setAllDay(e.target.checked)}
                  className="size-4 accent-brand-500"
                />
                All day
              </label>

              <div>
                <label htmlFor="meeting-from" className={labelClass}>
                  From
                </label>
                <input
                  id="meeting-from"
                  type={form.allDay ? "date" : "datetime-local"}
                  value={form.allDay ? form.from.slice(0, 10) : form.from}
                  onChange={(e) => setForm((current) => ({
                    ...current,
                    from: form.allDay ? `${e.target.value}T${current.from.slice(11, 16) || "00:00"}` : e.target.value,
                  }))}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="meeting-to" className={labelClass}>
                  To
                </label>
                <input
                  id="meeting-to"
                  type={form.allDay ? "date" : "datetime-local"}
                  value={form.allDay ? form.to.slice(0, 10) : form.to}
                  onChange={(e) => setForm((current) => ({
                    ...current,
                    to: form.allDay ? `${e.target.value}T${current.to.slice(11, 16) || "00:00"}` : e.target.value,
                  }))}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Participants</label>
                <div className="flex min-h-[44px] items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-1.5 text-sm dark:border-gray-800">
                  <div className="flex flex-wrap gap-1.5">
                    {form.participants.length === 0 && (
                      <span className="text-gray-400">None</span>
                    )}
                    {form.participants.map((p) => (
                      <span
                        key={p.key}
                        className="rounded-full bg-[#00a6f4]/10 px-2.5 py-1 text-xs text-[#007db8] dark:bg-[#00a6f4]/15 dark:text-[#70ceff]"
                      >
                        {p.name}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={openPicker}
                    className="rounded-lg border border-gray-200 px-4 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300"
                  >
                    Select
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="meeting-related" className={labelClass}>
                  Related to
                </label>
                <input
                  id="meeting-related"
                  value={form.relatedTo}
                  onChange={(e) =>
                    setForm({ ...form, relatedTo: e.target.value })
                  }
                  placeholder="None"
                  className={inputClass}
                />
              </div>

              {renderSelect("meeting-repeat", "Repeat", form.repeat, repeats, (v) =>
                setForm({ ...form, repeat: v }),
              )}

              <div className="space-y-4">
                {renderSelect(
                  "meeting-pr",
                  "Participants reminder",
                  form.participantsReminder,
                  participantReminders,
                  (v) => setForm({ ...form, participantsReminder: v }),
                )}
              </div>

              {renderSelect("meeting-reminder", "Reminder", form.reminder, reminders, (v) =>
                setForm({ ...form, reminder: v }),
              )}
            </div>

            <div>
              <label htmlFor="meeting-description" className={labelClass}>
                Description
              </label>
              <textarea
                id="meeting-description"
                rows={4}
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                placeholder="Enter description"
                className={inputClass}
              />
            </div>
          </div>
        </form>
      )}

      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl bg-white shadow-xl dark:bg-gray-dark"
          >
            <div className="border-b border-gray-200 p-6 dark:border-gray-800">
              <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                Select participants
              </h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Choose contacts, leads, customers, or members of this workspace.
                Your selections are kept when you switch the list.
              </p>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              <div className="flex gap-3">
                <select aria-label="Participant source" value={pickerMode} onChange={(event) => setPickerMode(event.target.value as typeof pickerMode)} className={`${inputClass} !w-40`}>
                  <option value="engagement">Engagement</option><option value="teams">Teams</option><option value="tags">Tags</option><option value="untagged">Untagged</option>
                </select>
                {pickerMode === "engagement" ? <select value={pickerSource} onChange={(event) => setPickerSource(event.target.value as ParticipantType)} className={`${inputClass} !w-40`}>
                  {(Object.keys(sourceLabels) as ParticipantType[]).filter((type) => type !== "team").map((type) => <option key={type} value={type}>{sourceLabels[type]}</option>)}
                </select> : pickerMode === "tags" ? <div className="w-48"><SearchableTagPicker options={tags.filter((tag) => tag.status === 1).map((tag) => ({ id: tag.id, name: tag.name }))} value={pickerTagId ? [pickerTagId] : []} onChange={(ids) => setPickerTagId(ids[0] ?? "")} label="tag" /></div> : pickerMode === "teams" ? <div className={`${inputClass} !w-48 flex items-center`}>Workspace members</div> : null}
                <input
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search by name or email"
                  className={inputClass}
                />
              </div>

              <div className="flex items-center justify-between text-sm text-gray-600 dark:text-gray-300">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={allListPicked}
                    onChange={toggleAllInList}
                    className="size-4 accent-brand-500"
                  />
                  Select all in this list
                </label>
                <span className="text-gray-500">
                  {pickerSelection.length} selected
                </span>
              </div>

              <div className="custom-scrollbar max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
                {pickerList.length === 0 && (
                  <p className="px-4 py-3 text-sm text-gray-500">
                    Nothing to select.
                  </p>
                )}
                {pickerList.map((p) => (
                  <label
                    key={p.key}
                    className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-white/5"
                  >
                    <input
                      type="checkbox"
                      checked={isPicked(p.key)}
                      onChange={() => togglePerson(p)}
                      className="size-4 accent-brand-500"
                    />
                    <span>
                      <span className="block text-sm font-medium text-gray-800 dark:text-white/90">
                        {p.name}
                      </span>
                      <span className="block text-xs text-gray-500">
                        {p.email}
                      </span>
                    </span>
                  </label>
                ))}
              </div>

              {pickerSelection.length > 0 && (
                <div>
                  <p className="mb-2 text-xs text-gray-500">Selected</p>
                  <div className="flex flex-wrap gap-2">
                    {pickerSelection.map((p) => (
                      <span
                        key={p.key}
                        className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs text-brand-600 dark:bg-brand-500/15 dark:text-brand-400"
                      >
                        {p.name}{" "}
                        <span className="text-gray-400">
                          ({sourceLabels[p.type]})
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${p.name}`}
                          onClick={() => togglePerson(p)}
                          className="ml-1 text-gray-500 hover:text-gray-800"
                        >
                          ×
                        </button>
                      </span>
                    ))}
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
                onClick={applyPicker}
                className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-dark"
          >
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Confirm delete
            </h3>
            <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
              This will permanently remove this meeting.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteId(null)}
                className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 dark:border-gray-800 dark:text-gray-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-500"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedMeeting && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/45 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="meeting-details-title" className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-[#292929] dark:bg-[#000]">
            <header className="flex items-center justify-between border-b border-gray-200 p-6 dark:border-gray-700"><div><h2 id="meeting-details-title" className="text-xl font-semibold text-gray-800 dark:text-white/90">Meeting details</h2><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{selectedMeeting.title || "Untitled meeting"}</p></div><button type="button" aria-label="Close meeting details" title="Close" onClick={closeMeetingRecordAction} className="rounded-lg border border-gray-200 p-2 text-gray-600 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-gray-700 dark:text-gray-300 dark:hover:border-red-500/40 dark:hover:bg-red-500/15 dark:hover:text-red-300"><X size={18} /></button></header>
            <div className="space-y-6 overflow-y-auto p-6"><section><h3 className="mb-4 border-b border-gray-200 pb-2 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">Information</h3><div className="grid gap-4 sm:grid-cols-2">
              {[["From", formatDateTime(selectedMeeting.from)], ["To", formatDateTime(selectedMeeting.to)], ["Venue", selectedMeeting.venue || "—"], ["Location", selectedMeeting.location || "—"], ["Platform", selectedMeeting.meetingProvider || "—"], ["Assigned to", workspaceMembers.find((member) => member.id === selectedMeeting.assignedTo)?.name || "—"], ["Related to", selectedMeeting.relatedTo || "—"], ["All day", selectedMeeting.allDay ? "Yes" : "No"], ["Repeat", selectedMeeting.repeat], ["Reminder", selectedMeeting.reminder], ["Participants", selectedMeeting.participants.map((participant) => participant.name).join(", ") || "—"]].map(([label, value]) => <div key={label}><span className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">{label}</span><div className="min-h-11 break-words rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200">{value}</div></div>)}
              <div><span className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">Calendar date</span><div className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200">{formatDateTime(selectedMeeting.from)}</div></div>
            </div></section>
            <section><h3 className="mb-3 border-b border-gray-200 pb-2 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">Description / notes</h3><div className="min-h-20 whitespace-pre-wrap rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm leading-6 text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200">{selectedMeeting.description || "—"}</div></section>
            {selectedMeeting.meetingLink && <section><h3 className="mb-3 border-b border-gray-200 pb-2 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">Meeting link</h3><div className="min-h-11 break-all rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-950"><a href={selectedMeeting.meetingLink} target="_blank" rel="noreferrer" className="text-brand-500 underline">{selectedMeeting.meetingLink}</a></div></section>}
            </div>
            {canEditMeeting(selectedMeeting) && <footer className="flex justify-end border-t border-gray-200 p-4 dark:border-gray-700"><Link to={{ pathname: location.pathname, search: recordActionSearch(location.search, "meeting_record", selectedMeeting.id, "edit") }} className="rounded-lg bg-[#00a6f4] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#008ecf]">Edit</Link></footer>}
          </section>
        </div>
      )}

      {reminderMeeting && <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-gray-900/45 p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="meeting-reminder-title" className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-8 shadow-xl dark:bg-gray-dark">
          <div className="flex items-start justify-between gap-4"><div><h2 id="meeting-reminder-title" className="text-xl font-semibold text-gray-800 dark:text-white/90">{reminderMeeting.title}</h2><p className="mt-2 text-sm text-gray-500">{currentWorkspace?.name} · {formatDateTime(reminderMeeting.from)}</p></div><button type="button" aria-label="Close meeting details" onClick={() => { const query = new URLSearchParams(location.search); query.delete("meeting_id"); navigate({ pathname: location.pathname, search: query.toString() ? `?${query}` : "" }, { replace: true }); }} className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-300">×</button></div>
          <div className="mt-6 grid gap-x-8 gap-y-4 rounded-xl bg-gray-50 p-6 text-sm leading-6 dark:bg-white/5 sm:grid-cols-2"><p><b>From:</b> {formatDateTime(reminderMeeting.from)}</p><p><b>To:</b> {formatDateTime(reminderMeeting.to)}</p><p><b>Venue:</b> {reminderMeeting.venue || "—"}</p><p><b>Location:</b> {reminderMeeting.location || "—"}</p><p><b>Platform:</b> {reminderMeeting.meetingProvider || "—"}</p><p><b>Assigned to:</b> {workspaceMembers.find((member) => member.id === reminderMeeting.assignedTo)?.name || "—"}</p><p className="sm:col-span-2"><b>Participants:</b> {reminderMeeting.participants.map((participant) => participant.name).join(", ") || "—"}</p><p className="sm:col-span-2"><b>Related to:</b> {reminderMeeting.relatedTo || "—"}</p><p className="sm:col-span-2"><b>Description:</b> {reminderMeeting.description || "—"}</p>{reminderMeeting.meetingLink && <p className="sm:col-span-2"><b>Meeting link:</b> <a href={reminderMeeting.meetingLink} target="_blank" rel="noreferrer" className="text-brand-500 underline">{reminderMeeting.meetingLink}</a></p>}</div>
          <div className="mt-8 flex justify-end"><button type="button" onClick={() => { const query = new URLSearchParams(location.search); query.delete("meeting_id"); navigate({ pathname: location.pathname, search: query.toString() ? `?${query}` : "" }, { replace: true }); }} className="rounded-lg border border-gray-200 px-5 py-2.5 text-sm dark:border-gray-700">Close</button></div>
        </section>
      </div>}
    </>
  );
}
