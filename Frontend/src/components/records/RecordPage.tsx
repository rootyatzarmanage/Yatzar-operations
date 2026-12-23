import { usePageView } from "@/hooks/usePageQuery";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import InventoryBulkMail from "@/components/inventory/InventoryBulkMail";
import type { RecordValues, StoredRecord } from "@/storage/localStore";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import RecordView from "@/components/records/RecordView";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import type { EmbedConfig } from "@/components/records/embed";
import { useWorkspace } from "@/context/WorkspaceContext";
import { hasPermission, useAuth } from "@/context/AuthContext";
import SpreadsheetBulkImport, { type SpreadsheetImportField } from "@/components/records/SpreadsheetBulkImport";
import { getVisiblePageNumbers } from "@/utils/pagination";
import { SortableTableHeader } from "@/components/common/DataTableControls";
import ManageColumns, { usePersistentVisibleColumns } from "@/components/common/ManageColumns";
import { ArrowRightLeft, Filter } from "lucide-react";
import SearchableTagPicker from "@/components/records/SearchableTagPicker";
import RecordChartView, { RecordViewSwitch } from "@/components/records/RecordChartView";
import RecordMapView from "@/components/records/RecordMapView";
import { listTasks } from "@/api/task";
import { listMeetings } from "@/api/meetings";
import { listEmailMarketingCampaigns } from "@/api/emailMarketing";
import { getEmailMarketingRecipients } from "@/api/emailMarketing";
import { listCampaigns } from "@/api/campaigns";
import AddressMapPicker from "@/components/records/AddressMapPicker";
import { formatContactTimelineEvent, getContactTimeline } from "@/api/contacts";
import { mailRecipientIds, mailRecipientSearch } from "@/utils/inventoryMailUrl";

export type FieldDef = {
  key: string;
  label: string;
  type?: "text" | "email" | "tel" | "number" | "date" | "select" | "tag" | "tags" | "textarea" | "checkbox" | "purchased-products";
  required?: boolean;
  options?: (string | { value: string; label: string; color?: string })[];
  placeholder?: string;
  defaultValue?: string;
  unknownValueLabel?: string;
  validate?: (value: string) => string | undefined;
};

export type FormSection = {
  title: string;
  subtitle?: string;
  fields: FieldDef[];
};

export type Column<T> = { header: string; fieldKey?: string; render: (record: T) => ReactNode; get?: (record: T) => unknown };

export type RecordStore<T extends StoredRecord> = {
  list: () => T[] | Promise<T[]>;
  create: (values: RecordValues) => T | Promise<T>;
  update: (id: string, values: RecordValues) => T | Promise<T>;
  remove: (id: string) => void | Promise<void>;
};

export type RecordMove<T> = {
  label: string;
  tone: "amber" | "emerald";
  confirm: (name: string) => string;
  done: (name: string) => string;
  run: (record: T) => Promise<unknown>;
};
export type FilterDef<T> = { label: string; get: (record: T) => string; type?: "tags"; options?: { value: string; label: string; color?: string }[]; matches?: (record: T, value: string) => boolean };
export type SortDef<T> = { label: string; get: (record: T) => string };

const toneClass = {
  amber:
    "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300",
  emerald:
    "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300",
};

type PurchasedProductValue = {
  name: string;
  quantity: number;
  purchased_on: string;
};

function readPurchasedProducts(value: string): PurchasedProductValue[] {
  try {
    const parsed: unknown = JSON.parse(value || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
      .map((item) => ({
        name: typeof item.name === "string" ? item.name : "",
        quantity: typeof item.quantity === "number" && item.quantity >= 1 ? item.quantity : 1,
        purchased_on: typeof item.purchased_on === "string" ? item.purchased_on : "",
      }));
  } catch {
    return [];
  }
}
const toolBtn =
  "inline-flex h-10 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/5";

type Props<T extends StoredRecord> = {
  permissionMenu: string;
  moves?: RecordMove<T>[];
  filters?: FilterDef<T>[];
  sorts?: SortDef<T>[];
  viewBadge?: (record: T) => string;
  viewTagBadge?: (record: T) => { name: string; color: string } | undefined;
  embed?: EmbedConfig;
  pageTitle: string;
  parent?: {
    label: string;
    to?: string;
  };
  heading: string;
  subtitle: string;
  singular: string;
  plural: string;
  addLabel: string;
  searchPlaceholder: string;
  sections: FormSection[];
  columns: Column<T>[];
  searchText: (record: T) => string[];
  recordName: (record: T) => string;
  store: RecordStore<T>;
  showExport?: boolean;
  bulkImportFields?: SpreadsheetImportField[];
  bulkTagOptions?: { id: string; name: string }[];
  onBulkTag?: (recordIds: string[], tagId: string) => Promise<void>;
  recordRoutes?: boolean;
};

const inputClass =
  "w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-3 text-sm text-gray-700 transition outline-none focus:border-blue-300 focus:bg-white focus:ring-2 focus:ring-blue-100 dark:border-gray-800 dark:bg-gray-dark dark:text-white/90 dark:focus:border-brand-800";
const headerClass =
  "px-3 py-3 text-start text-xs font-medium tracking-wide whitespace-nowrap text-gray-500 uppercase sm:px-5 dark:text-gray-400";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phoneCountryCodeFieldByNumber: Record<string, string> = {
  phone: "phoneCountryCode",
  otherPhone: "otherPhoneCountryCode",
  homePhone: "homePhoneCountryCode",
  mobile: "mobileCountryCode",
  fax: "faxCountryCode",
};

export function validateCoordinate(
  min: number,
  max: number,
  label: string,
): (value: string) => string | undefined {
  return (value) => {
    if (!value.trim()) return undefined;
    const n = Number(value);
    if (!Number.isFinite(n) || n < min || n > max) {
      return `Enter a valid ${label.toLowerCase()} from ${min} to ${max}.`;
    }
    return undefined;
  };
}

export default function RecordPage<T extends StoredRecord>({
  permissionMenu,
  pageTitle,
  parent,
  heading,
  subtitle,
  singular,
  plural,
  addLabel,
  searchPlaceholder,
  sections,
  columns,
  searchText,
  recordName,
  store,
  showExport = true,
  bulkImportFields,
  bulkTagOptions,
  onBulkTag,
  recordRoutes = false,
  moves = [],
  filters = [],
  sorts = [],
  viewBadge,
  viewTagBadge,
  embed,
}: Props<T>) {
  const { currentWorkspace } = useWorkspace();
  const location = useLocation();
  const navigate = useNavigate();
  const { recordId, recordAction } = useParams<{ recordId?: string; recordAction?: string }>();
  const { user } = useAuth();
  const canCreate = hasPermission(user, permissionMenu, "create");
  const canUpdate = hasPermission(user, permissionMenu, "update");
  const canDelete = hasPermission(user, permissionMenu, "delete");
  const canSendInventoryMail = Boolean(currentWorkspace && recordRoutes && canUpdate && hasPermission(user, "Inventory") && hasPermission(user, "Inventory", "create"));
  const canSelectRows = canDelete || canSendInventoryMail || (canUpdate && Boolean(onBulkTag));
  const allFields = useMemo(
    () => sections.flatMap((section) => section.fields),
    [sections],
  );
  const defaults = useMemo<RecordValues>(
    () =>
      Object.fromEntries(
        allFields.map((field) => [
          field.key,
          field.type === "checkbox" ? false : (field.defaultValue ?? ""),
        ]),
      ),
    [allFields],
  );

  const [records, setRecords] = useState<T[]>([]);
  const [pageError, setPageError] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  useAutoDismissMessage(notice, setNotice);
  useAutoDismissMessage(pageError, setPageError, 6000);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkTagId, setBulkTagId] = useState("");
  const [page, setPage] = useState(1);
  const [entriesPerPage, setEntriesPerPage] = useState(5);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewing, setViewing] = useState(false);
  const [values, setValues] = useState<RecordValues>(defaults);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<{ record: T; move: RecordMove<T> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<"filter" | null>(null);
  const filterPanelRef = useRef<HTMLDivElement | null>(null);
  const [filterValues, setFilterValues] = useState<Record<number, string>>({});
  const [sortState, setSortState] = useState<{ i: number; dir: "asc" | "desc" } | null>(null);
  const [displayMode, setDisplayMode] = usePageView("view", ["list", "chart", "map"], "list");
  const [relatedItems, setRelatedItems] = useState<{ title: string; items: { title: string; detail?: string }[] }[]>([]);
  const [timelineItems, setTimelineItems] = useState<{ title: string; detail?: string; date?: string }[]>([]);
  useEffect(() => {
    if (panel !== "filter") return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !filterPanelRef.current?.contains(event.target)) setPanel(null);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [panel]);
  const listColumns = useMemo(() => {
    const existingFields = new Set(columns.map((column) => column.fieldKey));
    const defaults = columns.map((column) => ({
      ...column, id: column.header, label: column.header, defaultVisible: true,
    }));
    const fields = sections.flatMap((section) => section.fields)
      .filter((field) => !existingFields.has(field.key))
      .map((field) => {
        const label = field.key.startsWith("other") && !field.label.toLowerCase().startsWith("other")
          ? `Other address · ${field.label}`
          : field.key === "phoneCountryCode" ? "Phone country code" : field.label;
        return {
          id: `field:${field.key}`,
          label,
          header: label,
          defaultVisible: false,
          render: (record: T) => {
            const value = record[field.key];
            if (typeof value === "boolean") return value ? "Yes" : "No";
            const option = field.options?.find((option) => typeof option !== "string" && option.value === value);
            if (option && typeof option !== "string") return option.label;
            return String(value ?? "") || "—";
          },
        };
      });
    return [...defaults, ...fields];
  }, [columns, sections]);
  const columnStorageKey = `yatzar:visible-columns:${permissionMenu.toLowerCase()}:${currentWorkspace?.id ?? "all"}`;
  const { layout, saveLayout } = usePersistentVisibleColumns(columnStorageKey, listColumns);
  const columnsById = new Map(listColumns.map((column) => [column.id, column]));
  const displayedColumns = layout.visible.flatMap((id) => {
    const column = columnsById.get(id);
    return column ? [column] : [];
  });
  const chartFields = columns.map((column) => ({ label: column.header, get: column.get ?? ((record: T) => {
    const sort = sorts.find((item) => item.label === column.header);
    if (sort) return sort.get(record);
    const filter = filters.find((item) => item.label === column.header);
    if (filter) return filter.get(record);
    const field = allFields.find((item) => item.label === column.header);
    if (field) return record[field.key];
    return recordName(record);
  }) }));
  const canSave = editingId ? canUpdate : canCreate;
  const addressKey = (...candidates: string[]) => candidates.find((key) => allFields.some((field) => field.key === key));
  const mailingKeys = {
    building: addressKey("flat", "addressLine1"), street: addressKey("street", "addressLine2"),
    city: addressKey("city"), state: addressKey("state"), country: addressKey("country"), postalCode: addressKey("zip", "pincode"),
    latitude: addressKey("latitude"), longitude: addressKey("longitude"),
  };

  useEffect(() => {
    let active = true;
    setRecords([]);
    setSelectedIds([]);
    setLoading(true);
    void Promise.resolve(store.list())
      .then((items) => {
        if (active) setRecords(items);
      })
      .catch((error: unknown) => {
        if (active) setPageError(error instanceof Error ? error.message : `Unable to load ${plural}.`);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [currentWorkspace?.id, plural, store]);

  const filtered = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    let list = records.filter(
      (record) =>
        (!query || searchText(record).some((value) => value.toLowerCase().includes(query))) &&
        filters.every((f, i) => {
          const selected = filterValues[i];
          if (!selected) return true;
          if (f.type === "tags") {
            let selectedIds: string[] = [];
            try {
              const parsed: unknown = JSON.parse(selected);
              if (Array.isArray(parsed)) selectedIds = parsed.filter((id): id is string => typeof id === "string");
            } catch {
              selectedIds = [selected];
            }
            return !selectedIds.length || selectedIds.some((value) => f.matches ? f.matches(record, value) : f.get(record) === value);
          }
          return f.matches ? f.matches(record, selected) : f.get(record) === selected;
        }),
    );
    if (sortState && sorts[sortState.i]) {
      const get = sorts[sortState.i].get;
      const dir = sortState.dir === "desc" ? -1 : 1;
      list = [...list].sort(
        (a, b) => get(a).localeCompare(get(b), undefined, { numeric: true }) * dir,
      );
    }
    return list;
  }, [records, searchTerm, searchText, filters, filterValues, sorts, sortState]);
  const viewRecord = records.find((record) => record.id === (recordRoutes ? recordId ?? viewId : viewId)) ?? null;
  useEffect(() => {
    let active = true;
    if (!viewRecord) { setRelatedItems([]); setTimelineItems([]); return; }
    const id = viewRecord.id;
    const tags = (() => { try { const parsed: unknown = JSON.parse(String(viewRecord.tagIds ?? "[]")); return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : []; } catch { return String(viewRecord.tagId ?? "") ? [String(viewRecord.tagId)] : []; } })();
    const productList = (() => { try { const parsed: unknown = JSON.parse(String(viewRecord.purchasedProducts ?? "[]")); return Array.isArray(parsed) ? parsed as Array<{ name?: string; quantity?: number; purchased_on?: string }> : []; } catch { return []; } })();
    const loadCampaignModule = async () => {
      const all: Array<{ id: string; campaign_name: string; status: string | null }> = [];
      let page = 1;
      let total = 0;
      do {
        const workspaceId = currentWorkspace?.id ?? String(viewRecord.workspaceId ?? "");
        const result = await listCampaigns({ workspaceId: workspaceId || undefined, page, perPage: 100 });
        if (!result.campaigns || !("items" in result.campaigns)) break;
        all.push(...result.campaigns.items.map((campaign) => ({ id: campaign.id, campaign_name: campaign.campaign_name, status: campaign.status })));
        total = result.campaigns.total;
        page += 1;
      } while (all.length < total);
      return all;
    };
    const recordWorkspaceId = currentWorkspace?.id ?? String(viewRecord.workspaceId ?? "");
    void Promise.allSettled([listTasks(), listMeetings({ page: 1, perPage: 100 }), listEmailMarketingCampaigns(), loadCampaignModule(), getContactTimeline(id, recordWorkspaceId || undefined)]).then(async ([taskResult, meetingResult, emailCampaignResult, campaignModuleResult, auditResult]) => {
      if (!active) return;
      const tasks = taskResult.status === "fulfilled" ? taskResult.value.filter((task) => task.contact_selection?.contact_ids?.includes(id)) : [];
      const meetings = meetingResult.status === "fulfilled" ? meetingResult.value.items.filter((meeting) => meeting.participants.some((participant) => participant.id === id && participant.type.toLowerCase() === singular.toLowerCase())) : [];
      const emailCampaigns = emailCampaignResult.status === "fulfilled" ? emailCampaignResult.value : [];
      const campaigns = campaignModuleResult.status === "fulfilled" ? campaignModuleResult.value : [];
      const taskOpen = tasks.filter((task) => task.status.toLowerCase() !== "completed");
      const taskClosed = tasks.filter((task) => task.status.toLowerCase() === "completed");
      const taskItems = (items: typeof tasks) => items.map((task) => ({ title: task.subject, detail: `${task.status}${task.due_date ? ` · Due ${task.due_date}` : ""}` }));
      const meetingItems = meetings.map((meeting) => ({ title: meeting.title, detail: `${new Date(meeting.starts_at).toLocaleString()}${meeting.location ? ` · ${meeting.location}` : ""}` }));
      const emailResults = await Promise.allSettled(emailCampaigns.map(async (campaign) => {
        const status = (campaign.status ?? "").toLowerCase();
        const isTagged = campaign.tag_ids?.some((tag) => tags.includes(tag)) ?? false;
        const isDraftOrScheduled = isTagged && (status.includes("draft") || status.includes("scheduled"));
        const recipients = status.includes("sent") ? await getEmailMarketingRecipients(campaign.id) : [];
        const wasSentToRecord = Boolean(viewRecord.email) && recipients.some((recipient) => recipient.sent && recipient.email.trim().toLowerCase() === String(viewRecord.email).trim().toLowerCase());
        if (!isDraftOrScheduled && !wasSentToRecord) return null;
        return { title: campaign.subject, detail: campaign.status, href: `${currentWorkspace?.id ? `/workspace/${currentWorkspace.id}` : ""}/email-marketing#view-${campaign.id}` };
      }));
      const emailItems = emailResults.flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []);
      const campaignItems = campaigns.map((campaign) => ({ title: campaign.campaign_name, detail: campaign.status ?? "", href: `${currentWorkspace?.id ? `/workspace/${currentWorkspace.id}` : ""}/campaigns#view-${campaign.id}` }));
      const related = [
        { title: "Open Tasks", items: taskItems(taskOpen) }, { title: "Closed Tasks", items: taskItems(taskClosed) },
        { title: "Invited Meetings", items: meetingItems }, { title: "Products", items: productList.map((product) => ({ title: product.name ?? "Product", detail: `Quantity: ${product.quantity ?? 1}${product.purchased_on ? ` · Purchased ${product.purchased_on}` : ""}` })) },
        { title: "Emails", items: emailItems }, { title: "Campaigns", items: campaignItems },
      ];
      const auditEvents = auditResult.status === "fulfilled" ? auditResult.value.map(formatContactTimelineEvent) : [];
      const events = [ ...(auditEvents.length ? auditEvents : [{ title: `${singular} created`, date: viewRecord.createdAt }]), ...tasks.map((task) => ({ title: `Task: ${task.subject}`, detail: task.status, date: task.updated_at || task.created_at })), ...meetings.map((meeting) => ({ title: `Meeting: ${meeting.title}`, date: meeting.starts_at })) ].sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
      setRelatedItems(related); setTimelineItems(events);
    });
    return () => { active = false; };
  }, [viewRecord, singular, currentWorkspace?.id]);
  const filterCount = Object.values(filterValues).filter(Boolean).length;
  const toggleSort = (index: number) => {
    setSortState((current) => ({
      i: index,
      dir: current?.i === index && current.dir === "asc" ? "desc" : "asc",
    }));
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filtered.length / entriesPerPage));
  const currentPage = Math.min(page, totalPages);
  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages);
  const startIndex = (currentPage - 1) * entriesPerPage;
  const visible = filtered.slice(startIndex, startIndex + entriesPerPage);
  const allPageSelected =
    visible.length > 0 && visible.every((record) => selectedIds.includes(record.id));
  const selectedCount = selectedIds.filter((id) =>
    records.some((record) => record.id === id),
  ).length;
  const recordToDelete = records.find((record) => record.id === deleteId) ?? null;

  const openAdd = () => {
    if (!canCreate) return;
    setViewing(false);
    setNotice("");
    setPageError("");
    setEditingId(null);
    setValues({ ...defaults });
    setErrors({});
    setFormError("");
    setShowForm(true);
  };

  const openEdit = useCallback((record: T) => {
    if (!canUpdate) return;
    setViewing(false);
    setNotice("");
    setPageError("");
    setEditingId(record.id);
    setValues(
      Object.fromEntries(
        allFields.map((field) => [
          field.key,
          Array.isArray(record[field.key]) ? JSON.stringify(record[field.key]) : record[field.key] ?? defaults[field.key],
        ]),
      ),
    );
    setErrors({});
    setFormError("");
    setShowForm(true);
  }, [allFields, canUpdate, defaults]);

  const handledRouteRecord = useRef<string | null>(null);
  useEffect(() => {
    if (!recordRoutes || !recordId) {
      handledRouteRecord.current = null;
      return;
    }
    const routeKey = `${recordId}:${recordAction ?? "view"}`;
    if (handledRouteRecord.current === routeKey) return;
    const record = records.find((item) => item.id === recordId);
    if (!record) return;
    handledRouteRecord.current = routeKey;
    if (recordAction === "edit") openEdit(record);
    else setViewId(record.id);
  }, [recordAction, recordId, recordRoutes, records, openEdit]);

  const handledTagMemberEditId = useRef<string | null>(null);
  useEffect(() => {
    const requestedId = (location.state as { tagMemberEditId?: unknown } | null)?.tagMemberEditId;
    if (typeof requestedId !== "string" || handledTagMemberEditId.current === requestedId) return;
    const record = records.find((item) => item.id === requestedId);
    if (!record) return;
    handledTagMemberEditId.current = requestedId;
    openEdit(record);
    navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, { replace: true, state: null });
  }, [location.pathname, location.search, location.hash, location.state, navigate, openEdit, records]);

  const openView = (record: T) => {
    setNotice("");
    if (recordRoutes) navigate(`${location.pathname.replace(/\/$/, "")}/${record.id}`);
    else setViewId(record.id);
  };

  const handledOpenContactId = useRef<string | null>(null);
  useEffect(() => {
    const requestedId = (location.state as { openContactId?: unknown } | null)?.openContactId;
    if (typeof requestedId !== "string" || handledOpenContactId.current === requestedId) return;
    const record = records.find((item) => item.id === requestedId);
    if (!record) return;
    handledOpenContactId.current = requestedId;
    openView(record);
    navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, { replace: true, state: null });
  }, [location.pathname, location.search, location.hash, location.state, navigate, records]);

  const cleanValues = (source: RecordValues = values): RecordValues =>
    Object.fromEntries(
      Object.entries(source).map(([key, value]) => [
        key,
        typeof value === "string" ? value.trim() : value,
      ]),
    );

  const readFormValues = (): RecordValues => {
    const form = document.getElementById("record-form");
    if (!(form instanceof HTMLFormElement)) return values;

    const submittedValues = { ...values };
    for (const field of allFields) {
      const control = form.elements.namedItem(field.key);
      if (control instanceof HTMLInputElement && field.type === "checkbox") {
        submittedValues[field.key] = control.checked;
      } else if (
        control instanceof HTMLInputElement ||
        control instanceof HTMLSelectElement ||
        control instanceof HTMLTextAreaElement
      ) {
        submittedValues[field.key] = control.value;
      }
    }
    return submittedValues;
  };

  const runMove = async (record: T, move: RecordMove<T>) => {
    if (!canUpdate) return;
    setBusy(true);
    try {
      await move.run(record);
      setRecords((current) => current.filter((r) => r.id !== record.id));
      setSelectedIds((current) => current.filter((id) => id !== record.id));
      setViewId(null);
      setPageError("");
      setNotice(move.done(recordName(record)));
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to move this record.");
    } finally {
      setBusy(false);
      setMoveTarget(null);
    }
  };

  const saveAndMove = async (move: RecordMove<T>) => {
    if (editingId ? !canUpdate : !canCreate) return;
    const submittedValues = readFormValues();
    setValues(submittedValues);
    const found = validate(submittedValues);
    setErrors(found);
    setFormError("");
    if (Object.values(found).some(Boolean)) return;
    setBusy(true);
    try {
      const cleaned = cleanValues(submittedValues);
      const saved = editingId ? await store.update(editingId, cleaned) : await store.create(cleaned);
      await move.run(saved as T);
      setRecords((current) => current.filter((r) => r.id !== saved.id));
      setNotice(move.done(recordName(saved as T)));
      closeForm();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Unable to save and move.");
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      allFields.map((f) => q(f.label)).join(","),
      ...filtered.map((r) => allFields.map((f) => q(r[f.key])).join(",")),
    ];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
    a.download = `${plural}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    setNotice(`Exported ${filtered.length} ${plural}.`);
  };

  const bulkDelete = async () => {
    if (!canDelete) return;
    const ids = selectedIds.filter((id) => records.some((r) => r.id === id));
    if (!ids.length || !window.confirm(`Delete ${ids.length} selected ${plural}? This cannot be undone.`)) return;
    try {
      for (const id of ids) await store.remove(id);
      setRecords((current) => current.filter((r) => !ids.includes(r.id)));
      setSelectedIds([]);
      setNotice(`${ids.length} ${plural} deleted.`);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to delete selected records.");
    }
  };

  const bulkAssignTag = async () => {
    const ids = selectedIds.filter((id) => records.some((record) => record.id === id));
    if (!onBulkTag || !bulkTagId || !ids.length) return;
    try {
      await onBulkTag(ids, bulkTagId);
      setRecords(await store.list());
      setSelectedIds([]);
      setNotice(`Tag assigned to ${ids.length} ${plural}.`);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to assign tag.");
    }
  };

  const viewBlocks = (record: T) =>
    sections.map((section) => ({
      title: section.title,
      subtitle: section.subtitle,
      items: section.fields.filter((f) => ![
        "phoneCountryCode", "otherPhoneCountryCode", "homePhoneCountryCode",
        "mobileCountryCode", "faxCountryCode",
        ].includes(f.key)).map((f) => ({
        label: f.key === "linkedinUrl" ? "LinkedIn" : f.label,
        value: f.type === "checkbox"
          ? (record[f.key] ? "Yes" : "No")
          : f.type === "tags" || f.type === "tag"
            ? (() => {
                const raw = String(record[f.key] ?? "");
                let ids: string[] = [];
                try {
                  const parsed: unknown = JSON.parse(raw);
                  if (Array.isArray(parsed)) ids = parsed.filter((item): item is string => typeof item === "string");
                } catch {
                  if (raw) ids = [raw];
                }
                return ids.map((id) => {
                  const option = f.options?.find((item) => typeof item === "string" ? item === id : item.value === id);
                  return typeof option === "string" ? option : option?.label ?? f.unknownValueLabel ?? "Unknown tag";
                }).join(", ");
              })()
          : f.type === "purchased-products"
            ? readPurchasedProducts(String(record[f.key] ?? "[]"))
                .map((product) => `${product.name || "Unnamed product"} × ${product.quantity}${product.purchased_on ? ` (${product.purchased_on})` : ""}`)
                .join(", ")
            : f.type === "select"
              ? (() => {
                  const value = String(record[f.key] ?? "");
                  const option = f.options?.find((item) => typeof item === "string" ? item === value : item.value === value);
                  return typeof option === "string" ? option : option?.label ?? (value ? f.unknownValueLabel ?? "" : "");
                })()
            : ["phone", "otherPhone", "homePhone", "mobile", "fax"].includes(f.key)
              ? [
                  String(record[phoneCountryCodeFieldByNumber[f.key]] ?? "").trim(),
                  String(record[f.key] ?? "").trim(),
                ].filter(Boolean).join(" ")
              : String(record[f.key] ?? ""),
        link: f.key === "linkedinUrl" || f.key === "website",
      })),
    }));

  const moveButtons = (record: T) =>
    (canUpdate ? moves : []).map((move) => (
      <button
        key={move.label}
        type="button"
        onClick={() => setMoveTarget({ record, move })}
        title={move.label}
        aria-label={`${move.label}: ${recordName(record)}`}
        className={`inline-flex size-7 items-center justify-center rounded-md border ${toneClass[move.tone]}`}
      >
        <ArrowRightLeft size={15} aria-hidden="true" />
      </button>
    ));

  const closeForm = () => {
    if (recordRoutes && recordId) {
      const basePath = location.pathname.replace(/\/[^/]+(?:\/edit)?\/?$/, "");
      navigate(basePath);
    }
    setShowForm(false);
    setEditingId(null);
    setViewing(false);
    setValues({ ...defaults });
    setErrors({});
    setFormError("");
    embed?.onClose();
  };

  const setField = (key: string, value: string | boolean) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const validate = (source: RecordValues = values) => {
    const found: Record<string, string | undefined> = {};
    for (const field of allFields) {
      if (field.type === "checkbox") continue;
      const value = String(source[field.key] ?? "").trim();
      if (field.required && !value) {
        found[field.key] = `${field.label} is required.`;
      } else if (value && field.type === "email" && !emailPattern.test(value)) {
        found[field.key] = "Enter a valid email address.";
      } else if (value && field.validate) {
        found[field.key] = field.validate(value);
      }
    }
    return found;
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave || busy) return;
    const submittedValues = readFormValues();
    setValues(submittedValues);
    const found = validate(submittedValues);
    setErrors(found);
    setFormError("");
    if (Object.values(found).some(Boolean)) return;

    const cleaned: RecordValues = Object.fromEntries(
      Object.entries(submittedValues).map(([key, value]) => [
        key,
        typeof value === "string" ? value.trim() : value,
      ]),
    );
    setBusy(true);
    try {
      if (editingId) {
        const updated = await store.update(editingId, cleaned);
        setRecords((current) =>
          current.map((record) =>
            record.id === updated.id ? (updated as T) : record,
          ),
        );
        setNotice(`${singular} updated successfully.`);
      } else {
        const created = await store.create(cleaned);
        setRecords((current) => [created, ...current]);
        setPage(1);
        setNotice(`${singular} saved successfully.`);
      }
      closeForm();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : `Unable to save this ${singular.toLowerCase()}.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!canDelete) return;
    if (!deleteId) return;
    try {
      await store.remove(deleteId);
      setRecords((current) => current.filter((record) => record.id !== deleteId));
      setSelectedIds((current) => current.filter((id) => id !== deleteId));
      setNotice(`${singular} deleted from this browser.`);
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : `Unable to delete this ${singular.toLowerCase()}.`,
      );
    }
    setDeleteId(null);
  };

  const toggleSelectAll = () => {
    if (allPageSelected) {
      setSelectedIds((current) =>
        current.filter((id) => !visible.some((record) => record.id === id)),
      );
    } else {
      setSelectedIds((current) => [
        ...new Set([...current, ...visible.map((record) => record.id)]),
      ]);
    }
  };

  const renderField = (field: FieldDef) => {
    const id = `${singular}-${field.key}`;
    const error = errors[field.key];
    const errorClass = error ? " border-red-500 focus:border-red-500 focus:ring-red-100" : "";

    if (field.type === "checkbox") {
      return (
        <label key={field.key} className="flex items-center gap-2 self-end pb-2 text-xs text-gray-600 dark:text-gray-300">
          <input
            type="checkbox"
            name={field.key}
            checked={Boolean(values[field.key])}
            onChange={(event) => setField(field.key, event.target.checked)}
            className="size-4 rounded accent-brand-500"
          />
          {field.label}
        </label>
      );
    }

    const current = String(values[field.key] ?? "");
    if (field.type === "tag" || field.type === "tags") {
      let selected: string[] = field.type === "tag" ? (current ? [current] : []) : [];
      if (field.type === "tags") {
        try { const parsed: unknown = JSON.parse(current || "[]"); if (Array.isArray(parsed)) selected = parsed.filter((item): item is string => typeof item === "string"); } catch { selected = []; }
      }
      const tagOptions = (field.options ?? []).flatMap((option) => typeof option === "string" ? [] : [{ id: option.value, name: option.label, color: option.color }]);
      return <div key={field.key}><label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">{field.label}</label><SearchableTagPicker options={tagOptions} value={selected} multiple={field.type === "tags"} onChange={(ids) => setField(field.key, field.type === "tag" ? ids[0] ?? "" : JSON.stringify(ids))} /></div>;
    }
    if (field.type === "purchased-products") {
      const products = readPurchasedProducts(current);
      const updateProducts = (next: PurchasedProductValue[]) =>
        setField(field.key, JSON.stringify(next));
      return (
        <div key={field.key} className="md:col-span-2">
          <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
            {field.label}
          </label>
          <div className="space-y-3">
            {products.map((product, index) => (
              <div key={index} className="grid gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-800 sm:grid-cols-[minmax(0,2fr)_minmax(5rem,0.7fr)_minmax(9rem,1fr)_auto]">
                <input
                  value={product.name}
                  onChange={(event) => updateProducts(products.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))}
                  placeholder="Product name"
                  aria-label={`Purchased product ${index + 1} name`}
                  className={inputClass}
                />
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={product.quantity}
                  onChange={(event) => updateProducts(products.map((item, itemIndex) => itemIndex === index ? { ...item, quantity: Number(event.target.value) } : item))}
                  aria-label={`Purchased product ${index + 1} quantity`}
                  className={inputClass}
                />
                <input
                  type="date"
                  value={product.purchased_on}
                  onChange={(event) => updateProducts(products.map((item, itemIndex) => itemIndex === index ? { ...item, purchased_on: event.target.value } : item))}
                  aria-label={`Purchased product ${index + 1} purchase date`}
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => updateProducts(products.filter((_, itemIndex) => itemIndex !== index))}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-error-600 hover:bg-error-50 dark:text-error-400 dark:hover:bg-error-500/10"
                  aria-label={`Remove purchased product ${index + 1}`}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => updateProducts([...products, { name: "", quantity: 1, purchased_on: "" }])}
            className="mt-3 inline-flex h-9 items-center rounded-lg border border-gray-200 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/5"
          >
            + Add product
          </button>
        </div>
      );
    }

    let control: ReactNode;
    if (field.type === "select") {
      const options = [...(field.options ?? []).map((option) => typeof option === "string" ? { value: option, label: option } : option)];
      if (current && !options.some((option) => option.value === current)) options.push({ value: current, label: field.unknownValueLabel ?? current });
      control = (
        <select
          id={id}
          name={field.key}
          value={current}
          onChange={(event) => setField(field.key, event.target.value)}
          aria-invalid={Boolean(error)}
          className={`${inputClass}${errorClass}`}
        >
          <option value="">{field.placeholder ?? "-None-"}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
    } else if (field.type === "textarea") {
      control = (
        <textarea
          id={id}
          name={field.key}
          rows={4}
          value={current}
          placeholder={field.placeholder}
          onChange={(event) => setField(field.key, event.target.value)}
          className={`${inputClass}${errorClass}`}
        />
      );
    } else {
      control = (
        <input
          id={id}
          name={field.key}
          type={field.type ?? "text"}
          min={field.type === "number" ? 0 : undefined}
          value={current}
          placeholder={field.placeholder}
          onChange={(event) => setField(field.key, event.target.value)}
          aria-invalid={Boolean(error)}
          className={`${inputClass}${errorClass}`}
        />
      );
    }

    return (
      <div key={field.key} className={field.type === "textarea" ? "md:col-span-2" : undefined}>
        <label htmlFor={id} className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
          {field.label}
          {field.required && <span className="text-red-500"> *</span>}
        </label>
        {control}
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
    );
  };

  const embedInit = useRef(false);
  useEffect(() => {
    if (!embed || embedInit.current) return;
    embedInit.current = true;
    if (canCreate) openAdd();
  }, [embed, canCreate]);

  const mailIds = mailRecipientIds(location.search);
  const closeMail = () => navigate({ pathname: location.pathname, search: mailRecipientSearch(location.search, []) }, { replace: true });
  if (mailIds.length && canSendInventoryMail && currentWorkspace && loading) return <p className="p-6 text-sm text-gray-500" role="status">Loading recipients…</p>;
  if (mailIds.length && canSendInventoryMail && currentWorkspace && mailIds.some((id) => !records.some((record) => record.id === id))) return <div className="space-y-3 p-6"><p role="alert">One or more selected records could not be loaded.</p><button type="button" className={toolBtn} onClick={closeMail}>Back to records</button></div>;
  return mailIds.length && canSendInventoryMail && currentWorkspace ? <InventoryBulkMail workspace={currentWorkspace.id}
    targets={records.map((record) => ({
      id: record.id, name: recordName(record), email: String(record.email ?? ""), module: plural.toLowerCase(), fields: record as unknown as Record<string, unknown>,
    }))} initialSelectedIds={mailIds} tagOptions={bulkTagOptions}
    onClose={closeMail} onSaved={(message) => {
      closeMail(); setSelectedIds([]); setNotice(message);
    }} /> : (
    <>
      {!embed && <PageMeta title={`${pageTitle} | Yatzar Operations`} description={`Yatzar Operations ${plural}`} />}
      {!embed && <PageBreadcrumb pageTitle={pageTitle} parent={parent} />}

      {pageError && (
        <div role="alert" className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {pageError}
        </div>
      )}
      {notice && (
        <div role="status" className="mb-4 rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-400">
          {notice}
        </div>
      )}

      {!showForm && !viewRecord && !embed && !(recordRoutes && recordId) && (
        <section className="max-w-full min-w-0 overflow-visible rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
          <div className="flex flex-col gap-4 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800">
            <div>
              <h3 className="text-base font-medium text-[#1d2939] dark:text-white/90">{heading}</h3>
              <p className="mt-1 text-xs font-normal text-[#6a7282] dark:text-gray-400">{subtitle}</p>
            </div>
            <div className="flex flex-wrap items-start gap-2">
              {canCreate && bulkImportFields && <SpreadsheetBulkImport
                label={singular}
                fileName={plural}
                fields={bulkImportFields}
                onImportRow={async (row) => {
                  await store.create(row);
                }}
                onImportComplete={async () => {
                  const items = await Promise.resolve(store.list());
                  setRecords(items);
                  setPage(1);
                }}
              />}
              {canCreate && <button type="button" onClick={openAdd} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white shadow-theme-xs transition hover:bg-brand-600">
                <span className="text-lg leading-none">+</span>
                {addLabel}
              </button>}
            </div>
          </div>

          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            {displayMode === "list" && <label className="flex shrink-0 items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
              Show
              <select
                value={entriesPerPage}
                onChange={(event) => {
                  setEntriesPerPage(Number(event.target.value));
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300"
              >
                {[5, 10, 25, 50].map((size) => (
                  <option key={size} value={size}>{size}</option>
                ))}
              </select>
              entries
            </label>}
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-end">
            <div className="relative flex flex-nowrap items-center gap-2">
              <RecordViewSwitch value={displayMode} onChange={(mode) => setDisplayMode(mode === "chart" || mode === "map" ? mode : "list")} withMap />
            </div>
            <div className="relative w-full sm:w-64 sm:shrink-0">
              <span className="pointer-events-none absolute inset-s-3 top-1/2 -translate-y-1/2 text-gray-400">⌕</span>
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => {
                  setSearchTerm(event.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                className="h-11 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 ps-9 text-base text-gray-800 shadow-theme-xs transition outline-none focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 sm:text-sm dark:border-gray-800 dark:bg-gray-dark dark:text-white/90 dark:focus:border-brand-800"
              />
            </div>
            <div className="relative flex flex-nowrap items-center gap-2">
              {filters.length > 0 && (
                <button type="button" onClick={() => setPanel(panel === "filter" ? null : "filter")} className={toolBtn}>
                  <Filter size={15} aria-hidden="true" />
                  Filter{filterCount ? ` (${filterCount})` : ""}
                </button>
              )}
              {showExport && (
                <button type="button" onClick={exportCsv} className={toolBtn}>Export CSV</button>
              )}
              <ManageColumns columns={listColumns} layout={layout} onSave={saveLayout} />
              {panel === "filter" && (
                <div ref={filterPanelRef} role="dialog" aria-label="Record filters" className="absolute end-0 top-12 z-[1000] w-64 space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark">
                  {filters.map((f, i) => {
                    const options: NonNullable<FilterDef<T>["options"]> = f.options ?? [...new Set(records.map(f.get).filter(Boolean))].map((value) => ({ value, label: value }));
                    return (
                      <div key={f.label}>
                        <label className="mb-1 block text-xs text-gray-500 dark:text-gray-400">{f.label}</label>
                        {f.type === "tags" ? (
                          <SearchableTagPicker
                            options={options.map((option) => ({ id: option.value, name: option.label, color: option.color }))}
                            value={(() => {
                              try {
                                const parsed: unknown = JSON.parse(filterValues[i] ?? "[]");
                                return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
                              } catch {
                                return filterValues[i] ? [filterValues[i]] : [];
                              }
                            })()}
                            onChange={(ids) => { setFilterValues((current) => ({ ...current, [i]: JSON.stringify(ids) })); setPage(1); }}
                            multiple
                            showCheckboxes
                            showSelectAll
                            label={f.label.toLowerCase()}
                          />
                        ) : (
                          <select
                            value={filterValues[i] ?? ""}
                            onChange={(e) => { setFilterValues((c) => ({ ...c, [i]: e.target.value })); setPage(1); }}
                            className="h-9 w-full rounded-lg border border-gray-200 bg-transparent px-2 text-sm text-gray-700 dark:border-gray-800 dark:text-gray-300"
                          >
                            <option value="">All</option>
                            {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </select>
                        )}
                      </div>
                    );
                  })}
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setFilterValues({})} className={`${toolBtn} flex-1 justify-center`}>Clear filter</button>
                    <button type="button" onClick={() => setPanel(null)} className={`${toolBtn} flex-1 justify-center`}>Close</button>
                  </div>
                </div>
              )}
            </div>
            </div>
          </div>

          {canSelectRows && selectedCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-blue-50 px-5 py-3 text-sm dark:border-gray-800 dark:bg-white/5">
              <span><b>{selectedCount}</b> selected</span>
              <div className="flex flex-wrap gap-2">
                {canSendInventoryMail && <Link to={{ pathname: location.pathname, search: mailRecipientSearch(location.search, selectedIds) }} className={toolBtn}>Send mail</Link>}
                {canUpdate && onBulkTag && bulkTagOptions && <><div className="w-48"><SearchableTagPicker options={bulkTagOptions.filter((tag) => tag.id)} value={bulkTagId ? [bulkTagId] : []} onChange={(ids) => setBulkTagId(ids[0] ?? "")} /></div><button type="button" disabled={!bulkTagId} onClick={() => void bulkAssignTag()} className="h-10 rounded-lg bg-brand-500 px-3 text-sm font-medium text-white disabled:opacity-50">Assign tag</button></>}
                <button type="button" onClick={() => setSelectedIds([])} className={toolBtn}>Clear selection</button>
                {canDelete && <button type="button" onClick={bulkDelete} className="inline-flex h-10 items-center rounded-lg bg-red-600 px-3 text-sm font-medium text-white hover:bg-red-500">Delete {selectedCount}</button>}
              </div>
            </div>
          )}
          {displayMode === "chart" ? <RecordChartView rows={filtered} fields={chartFields} title={`${heading} chart`} /> : displayMode === "map" ? <div className="p-4"><RecordMapView onRecordClick={(pin) => {
            const record = filtered.find((item) => item.id === pin.id);
            if (record) openView(record);
          }} records={filtered.map((record) => {
            const part = (key: string) => String(record[key] ?? "").trim();
            const address = [part("addressLine1") || part("flat"), part("addressLine2") || part("street"), part("city"), part("state"), part("country"), part("pincode") || part("zip")].filter(Boolean).join(", ");
            const latitude = part("latitude") ? Number(part("latitude")) : undefined;
            const longitude = part("longitude") ? Number(part("longitude")) : undefined;
            const label = recordName(record).trim() || part("company") || part("email") || `Unnamed ${singular.toLowerCase()}`;
            return { id: record.id, name: label, address, color: viewTagBadge?.(record)?.color ?? "#64748b", latitude, longitude };
          })} /></div> : <>
          <div className="custom-scrollbar max-w-full overflow-x-auto">
            <table className="w-full min-w-[900px] text-start">
              <thead className="border-y border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/2">
                <tr>
                  {canSelectRows && <th className="w-12 px-5 py-3">
                    <input type="checkbox" checked={allPageSelected} onChange={toggleSelectAll} className="size-4 rounded accent-brand-500" aria-label={`Select all ${plural} on this page`} />
                  </th>}
                  {displayedColumns.map((column) => {
                    const sortIndex = sorts.findIndex((sort) => sort.label === column.header);
                    if (sortIndex < 0) return <th key={column.id} className={headerClass}>{column.header}</th>;
                    return (
                      <SortableTableHeader
                        key={column.id}
                        className={headerClass}
                        direction={sortState?.i === sortIndex ? sortState.dir : undefined}
                        onSort={() => toggleSort(sortIndex)}
                      >
                        {column.header}
                      </SortableTableHeader>
                    );
                  })}
                  <th className="px-3 py-3 text-center text-xs font-medium tracking-wide whitespace-nowrap text-gray-500 uppercase sm:px-5 dark:text-gray-400">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {visible.map((record) => (
                  <tr key={record.id} className="transition hover:bg-gray-50 dark:hover:bg-white/2">
                    {canSelectRows && <td className="px-5 py-4">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(record.id)}
                        onChange={() =>
                          setSelectedIds((current) =>
                            current.includes(record.id)
                              ? current.filter((id) => id !== record.id)
                              : [...current, record.id],
                          )
                        }
                        className="size-4 rounded accent-brand-500"
                        aria-label={`Select ${recordName(record)}`}
                      />
                    </td>}
                    {displayedColumns.map((column) => (
                      <td key={column.id} className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">
                        {column.render(record)}
                      </td>
                    ))}
                    <td className="px-3 py-4 sm:px-5">
                      <div className="flex items-center justify-center gap-1 sm:gap-3">
                        {moveButtons(record)}
                        {recordRoutes ? <Link to={`${location.pathname.replace(/\/$/, "")}/${record.id}`} className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200" aria-label={`View ${recordName(record)}`} title="View">
                          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
                            <circle cx="12" cy="12" r="2.5" />
                          </svg>
                        </Link> : <button type="button" onClick={() => openView(record)} className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200" aria-label={`View ${recordName(record)}`} title="View">
                          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" /><circle cx="12" cy="12" r="2.5" /></svg>
                        </button>}
                        {canUpdate && (recordRoutes ? <Link to={`${location.pathname.replace(/\/$/, "")}/${record.id}/edit`} className="action-icon rounded-md p-1.5" aria-label={`Edit ${recordName(record)}`} title="Edit">
                          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17l-1 3Z" />
                            <path d="m13.5 6.5 4 4" />
                          </svg>
                        </Link> : <button type="button" onClick={() => openEdit(record)} className="action-icon rounded-md p-1.5" aria-label={`Edit ${recordName(record)}`} title="Edit">
                          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17l-1 3Z" />
                            <path d="m13.5 6.5 4 4" />
                          </svg>
                        </button>)}
                        {canDelete && <button type="button" onClick={() => { setNotice(""); setDeleteId(record.id); }} className="rounded-md p-1.5 text-error-500 hover:bg-error-50 hover:text-error-600 dark:text-error-400 dark:hover:bg-error-500/10" aria-label={`Delete ${recordName(record)}`} title="Delete">
                          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8">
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

          <div className="flex flex-col gap-3 border-t border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-gray-800">
            <div className="flex flex-col gap-1 text-sm text-gray-500 sm:flex-row sm:items-center sm:gap-3 dark:text-gray-400">
              <span>
                {filtered.length === 0
                  ? `Showing 0 ${plural}`
                  : `Showing ${startIndex + 1} to ${Math.min(startIndex + entriesPerPage, filtered.length)} of ${filtered.length} ${plural}`}
              </span>
              {canDelete && <span>{selectedCount} selected</span>}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button type="button" disabled={currentPage === 1} onClick={() => setPage((c) => Math.max(1, c - 1))} className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:bg-transparent dark:text-gray-300">
                Previous
              </button>
              {pageNumbers.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n)}
                  aria-current={currentPage === n ? "page" : undefined}
                  className={`size-9 rounded-lg border text-sm font-medium ${currentPage === n ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/5"}`}
                >
                  {n}
                </button>
              ))}
              <button type="button" disabled={currentPage === totalPages} onClick={() => setPage((c) => Math.min(totalPages, c + 1))} className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:bg-transparent dark:text-gray-300">
                Next
              </button>
            </div>
          </div>

          {filtered.length === 0 && (
            <div className="mx-5 mb-5 rounded-xl border border-dashed border-gray-200 bg-gray-50 py-10 text-center text-sm text-gray-500 dark:border-gray-700 dark:bg-white/2 dark:text-gray-400">
              {records.length === 0
                ? `No ${plural} yet. Select ${addLabel} to create one, or move a contact here from Contacts.`
                : `No ${plural} match your search.`}
            </div>
          )}
          </>}
        </section>
      )}

      {!showForm && viewRecord && !embed && (
        <RecordView
          singular={singular}
          plural={plural}
          name={recordName(viewRecord)}
          subtitle={`${String(viewRecord.email || "—")}  |  ${String(viewRecord.phone || "—")}`}
          badge={viewBadge?.(viewRecord)}
          tagBadge={viewTagBadge?.(viewRecord)}
          blocks={viewBlocks(viewRecord)}
          related={relatedItems}
          inventory={currentWorkspace && recordRoutes && hasPermission(user, "Inventory") ? {
            workspace: currentWorkspace.id, record: viewRecord.id,
            stage: permissionMenu === "Customers" ? "customer" : "lead",
            customerNumber: typeof viewRecord.customerId === "string" ? viewRecord.customerId : undefined,
            canUpdate: canUpdate && hasPermission(user, "Inventory", "update"),
            canIssue: canUpdate && hasPermission(user, "Inventory", "create"),
          } : undefined}
          timeline={timelineItems}
          actions={moveButtons(viewRecord)}
          onBack={() => {
            if (recordRoutes && recordId) navigate(location.pathname.replace(/\/[^/]+\/?$/, ""));
            setViewId(null);
          }}
          onEdit={canUpdate ? () => {
            if (recordRoutes && recordId) {
              navigate(`${location.pathname.replace(/\/[^/]+\/?$/, "")}/${recordId}/edit`);
              return;
            }
            setViewId(null);
            openEdit(viewRecord);
          } : undefined}
        />
      )}

      {showForm && (
        <div className="w-full">
          <div className="flex w-full flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
            <div className="flex flex-col gap-4 border-b border-gray-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-gray-800 dark:bg-gray-dark">
              <div>
                <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                  {viewing ? `View ${singular}` : editingId ? `Edit ${singular}` : addLabel}
                </h3>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  {singular} details are stored.
                </p>
                {formError && <p role="alert" className="mt-2 text-sm text-red-600">{formError}</p>}
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={closeForm} className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-dark">
                  ← Back to table
                </button>
                {!viewing && canUpdate && canSave && moves.map((move) => (
                  <button key={move.label} type="button" disabled={busy} onClick={() => saveAndMove(move)} className={`rounded-lg border px-3 py-2 text-xs font-medium disabled:opacity-50 ${toneClass[move.tone]}`}>
                    Save &amp; {move.label.toLowerCase()}
                  </button>
                ))}
                {!viewing && canSave && (
                  <button type="submit" form="record-form" disabled={busy} className="rounded-lg bg-brand-500 px-3 py-2 text-xs font-medium text-white hover:bg-brand-600 disabled:cursor-wait disabled:opacity-60">
                    {busy ? "Saving…" : `Save ${singular.toLowerCase()}`}
                  </button>
                )}
              </div>
            </div>

            <form id="record-form" onSubmit={handleSave} noValidate>
              <fieldset disabled={viewing}>
              <div className="columns-1 gap-4 bg-gray-50/60 p-4 sm:p-6 dark:bg-gray-950/20 min-[900px]:columns-2">
                {sections.map((section) => (
                  (() => {
                    const isMailingAddress = ["address", "address information"].includes(section.title.trim().toLowerCase());
                    const addressFromValues = Object.values(mailingKeys).slice(0, 6).map((key) => key ? String(values[key] ?? "").trim() : "").filter(Boolean).join(", ");
                    const latitudeValue = mailingKeys.latitude ? String(values[mailingKeys.latitude] ?? "").trim() : "";
                    const longitudeValue = mailingKeys.longitude ? String(values[mailingKeys.longitude] ?? "").trim() : "";
                    const latitude = latitudeValue ? Number(latitudeValue) : NaN;
                    const longitude = longitudeValue ? Number(longitudeValue) : NaN;
                    return (
                  <section key={section.title} className="mb-4 inline-block w-full break-inside-avoid rounded-xl border border-[#d8edf8] bg-white p-4 sm:p-5 dark:border-gray-800 dark:bg-gray-dark">
                    <div className="border-b border-gray-100 pb-3 dark:border-gray-800">
                      <h4 className="text-base font-semibold text-gray-800 dark:text-white/90">{section.title}</h4>
                      {section.subtitle && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{section.subtitle}</p>}
                    </div>
                    {isMailingAddress && <AddressMapPicker
                      address={addressFromValues}
                      point={Number.isFinite(latitude) && Number.isFinite(longitude) ? { lat: latitude, lon: longitude } : null}
                      onPointChange={(point) => setValues((current) => ({ ...current, ...(mailingKeys.latitude ? { [mailingKeys.latitude]: String(point.lat) } : {}), ...(mailingKeys.longitude ? { [mailingKeys.longitude]: String(point.lon) } : {}) }))}
                    />}
                    <div className="mt-4 grid gap-3 min-[560px]:grid-cols-2">{section.fields.map(renderField)}</div>
                  </section>
                    );
                  })()
                ))}
              </div>
              </fieldset>
            </form>
          </div>
        </div>
      )}

      {moveTarget && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/40 p-4">
          <div role="alertdialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-dark">
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">{moveTarget.move.label}</h3>
            <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">{moveTarget.move.confirm(recordName(moveTarget.record))}</p>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setMoveTarget(null)} className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-transparent dark:text-gray-300">Cancel</button>
              <button type="button" disabled={busy} onClick={() => runMove(moveTarget.record, moveTarget.move)} className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-50">{busy ? "Moving..." : "Move"}</button>
            </div>
          </div>
        </div>
      )}

      {deleteId !== null && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/40 p-4">
          <div role="alertdialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-dark">
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">Confirm delete</h3>
            <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
              {recordToDelete
                ? `This will permanently remove ${recordName(recordToDelete)} from this browser.`
                : `This will permanently remove this ${singular.toLowerCase()} from this browser.`}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setDeleteId(null)} className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 dark:border-gray-800 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/5">
                Cancel
              </button>
              <button type="button" onClick={confirmDelete} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-red-500">
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
