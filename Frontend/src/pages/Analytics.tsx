import { useCallback, useEffect, useMemo, useState } from "react";
import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import {
  Activity, BarChart3, Building2, CalendarClock, ChartNoAxesColumn, ChartPie,
  ChartSpline, Mail, Megaphone, MoreHorizontal, Pencil, Plus, RefreshCw, Tag, Trash2, UsersRound, X,
} from "lucide-react";
import { useParams } from "react-router";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { listContactStage, listDeletedContactStage, type Contact, type ContactStage } from "@/api/contacts";
import { listTasks, type TaskApi } from "@/api/task";
import { listMeetings, type MeetingApi } from "@/api/meetings";
import { listCalls, type CallApi } from "@/api/calls";
import { listCampaigns, type Campaign } from "@/api/campaigns";
import { listEmailMarketingCampaigns, type EmailMarketingListItem } from "@/api/emailMarketing";
import { listEventWebinars, type EventWebinar } from "@/api/eventWebinar";
import { listTags, type Tag as WorkspaceTag } from "@/api/tags";
import { useTheme } from "@/context/ThemeContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { useTranslation } from "react-i18next";

type ModuleKey = "contacts" | "leads" | "customers" | "trash" | "tasks" | "meetings" | "calls" | "campaigns" | "emailMarketing" | "eventWebinars" | "tags";
type ChartKind = "pie" | "bar" | "column" | "area" | "line";
type Operation = "count" | "sum" | "average";
type FieldKind = "dimension" | "measure";
type FieldDefinition = { key: string; label: string; kind: FieldKind; format?: "currency" | "duration" };
type AnalyticsRow = { id: string; values: Record<string, string | number | boolean | null> };
type Dataset = { key: ModuleKey; label: string; permission: string; description: string; fields: FieldDefinition[] };
type ChartComponent = { id: string; type: "chart"; title?: string; module: ModuleKey; field: string; kind: ChartKind; operation: Operation; valueField?: string };
type KpiComponent = { id: string; type: "kpi"; title?: string; module: ModuleKey; operation: Operation; valueField?: string };
type DashboardComponent = ChartComponent | KpiComponent;
type ModuleResult = { rows: AnalyticsRow[]; failed: boolean };

const datasets: Dataset[] = [
  { key: "contacts", label: "Contacts", permission: "Contacts", description: "Contact records", fields: [
    { key: "name", label: "Contact name", kind: "dimension" }, { key: "company", label: "Company", kind: "dimension" }, { key: "email", label: "Email", kind: "dimension" },
    { key: "city", label: "City", kind: "dimension" }, { key: "state", label: "State", kind: "dimension" }, { key: "country", label: "Country", kind: "dimension" },
    { key: "department", label: "Department", kind: "dimension" }, { key: "lead_source", label: "Lead source", kind: "dimension" }, { key: "created_at", label: "Created date", kind: "dimension" },
    { key: "employee_count", label: "Employee count", kind: "measure" }, { key: "annual_revenue", label: "Annual revenue", kind: "measure", format: "currency" },
  ] },
  { key: "leads", label: "Leads", permission: "Leads", description: "Lead records", fields: [
    { key: "name", label: "Lead name", kind: "dimension" }, { key: "company", label: "Company", kind: "dimension" }, { key: "lead_source", label: "Lead source", kind: "dimension" },
    { key: "lead_status", label: "Lead status", kind: "dimension" }, { key: "lead_priority", label: "Lead priority", kind: "dimension" }, { key: "department", label: "Department", kind: "dimension" },
    { key: "city", label: "City", kind: "dimension" }, { key: "country", label: "Country", kind: "dimension" }, { key: "created_at", label: "Created date", kind: "dimension" },
    { key: "employee_count", label: "Employee count", kind: "measure" }, { key: "annual_revenue", label: "Annual revenue", kind: "measure", format: "currency" },
  ] },
  { key: "customers", label: "Customers", permission: "Customers", description: "Customer records", fields: [
    { key: "name", label: "Customer name", kind: "dimension" }, { key: "company", label: "Company", kind: "dimension" }, { key: "industry", label: "Industry", kind: "dimension" },
    { key: "lead_status", label: "Status", kind: "dimension" }, { key: "city", label: "City", kind: "dimension" }, { key: "state", label: "State", kind: "dimension" },
    { key: "country", label: "Country", kind: "dimension" }, { key: "created_at", label: "Created date", kind: "dimension" },
    { key: "employee_count", label: "Employee count", kind: "measure" }, { key: "annual_revenue", label: "Annual revenue", kind: "measure", format: "currency" },
  ] },
  { key: "trash", label: "Trash", permission: "Trash", description: "Deleted contact, lead, and customer records", fields: [
    { key: "stage", label: "Record type", kind: "dimension" }, { key: "name", label: "Record name", kind: "dimension" }, { key: "company", label: "Company", kind: "dimension" },
    { key: "lead_source", label: "Lead source", kind: "dimension" }, { key: "lead_status", label: "Status", kind: "dimension" }, { key: "city", label: "City", kind: "dimension" }, { key: "created_at", label: "Created date", kind: "dimension" },
  ] },
  { key: "tasks", label: "Tasks", permission: "Tasks", description: "Task records", fields: [
    { key: "subject", label: "Task", kind: "dimension" }, { key: "status", label: "Status", kind: "dimension" }, { key: "priority", label: "Priority", kind: "dimension" },
    { key: "assigned_to", label: "Assigned to", kind: "dimension" }, { key: "task_owner", label: "Task owner", kind: "dimension" }, { key: "account", label: "Account", kind: "dimension" },
    { key: "due_date", label: "Due date", kind: "dimension" }, { key: "created_at", label: "Created date", kind: "dimension" },
  ] },
  { key: "meetings", label: "Meetings", permission: "Meetings", description: "Meeting records", fields: [
    { key: "title", label: "Meeting", kind: "dimension" }, { key: "provider", label: "Meeting provider", kind: "dimension" }, { key: "venue", label: "Venue", kind: "dimension" },
    { key: "location", label: "Location", kind: "dimension" }, { key: "all_day", label: "All day", kind: "dimension" }, { key: "repeat_frequency", label: "Repeat frequency", kind: "dimension" },
    { key: "starts_at", label: "Start date", kind: "dimension" }, { key: "created_at", label: "Created date", kind: "dimension" }, { key: "participant_count", label: "Participant count", kind: "measure" },
  ] },
  { key: "calls", label: "Calls", permission: "Calls", description: "Call records", fields: [
    { key: "subject", label: "Call subject", kind: "dimension" }, { key: "call_type", label: "Call type", kind: "dimension" }, { key: "call_status", label: "Call status", kind: "dimension" },
    { key: "call_purpose", label: "Call purpose", kind: "dimension" }, { key: "follow_up", label: "Follow-up", kind: "dimension" }, { key: "call_date", label: "Call date", kind: "dimension" },
    { key: "duration_minutes", label: "Duration (minutes)", kind: "measure", format: "duration" },
  ] },
  { key: "campaigns", label: "Campaigns", permission: "Campaigns", description: "Campaign records", fields: [
    { key: "campaign_name", label: "Campaign", kind: "dimension" }, { key: "type", label: "Type", kind: "dimension" }, { key: "status", label: "Status", kind: "dimension" }, { key: "created_at", label: "Created date", kind: "dimension" },
    { key: "budgeted_cost", label: "Budgeted cost", kind: "measure", format: "currency" }, { key: "actual_cost", label: "Actual cost", kind: "measure", format: "currency" },
  ] },
  { key: "emailMarketing", label: "Email Marketing", permission: "Email Marketing", description: "Email campaign records", fields: [
    { key: "campaign_name", label: "Campaign", kind: "dimension" }, { key: "mail_type", label: "Mail type", kind: "dimension" }, { key: "status", label: "Status", kind: "dimension" },
    { key: "scheduled_at", label: "Scheduled date", kind: "dimension" }, { key: "updated_at", label: "Last updated", kind: "dimension" },
    { key: "sent_count", label: "Sent", kind: "measure" }, { key: "open_count", label: "Opens", kind: "measure" }, { key: "click_count", label: "Clicks", kind: "measure" },
  ] },
  { key: "eventWebinars", label: "Event Webinar", permission: "Event Webinar", description: "Event and webinar records", fields: [
    { key: "campaign_name", label: "Event", kind: "dimension" }, { key: "type", label: "Type", kind: "dimension" }, { key: "status", label: "Status", kind: "dimension" },
    { key: "webinar_schedule", label: "Scheduled date", kind: "dimension" }, { key: "duration", label: "Duration", kind: "dimension" }, { key: "created_at", label: "Created date", kind: "dimension" },
    { key: "expected_revenue", label: "Expected revenue", kind: "measure", format: "currency" }, { key: "budgeted_cost", label: "Budgeted cost", kind: "measure", format: "currency" },
    { key: "actual_cost", label: "Actual cost", kind: "measure", format: "currency" },
  ] },
  { key: "tags", label: "Tags", permission: "Tags", description: "Workspace tags", fields: [
    { key: "name", label: "Tag", kind: "dimension" }, { key: "status", label: "Status", kind: "dimension" }, { key: "color", label: "Color", kind: "dimension" }, { key: "created_at", label: "Created date", kind: "dimension" },
  ] },
];

const chartTypes: { value: ChartKind; label: string; icon: typeof ChartPie }[] = [
  { value: "pie", label: "Pie chart", icon: ChartPie }, { value: "bar", label: "Bar chart", icon: BarChart3 },
  { value: "column", label: "Column chart", icon: ChartNoAxesColumn }, { value: "area", label: "Area chart", icon: ChartSpline }, { value: "line", label: "Line chart", icon: ChartSpline },
];
const emptyResults = (): Record<ModuleKey, ModuleResult> => Object.fromEntries(datasets.map(({ key }) => [key, { rows: [], failed: false }])) as unknown as Record<ModuleKey, ModuleResult>;
const toNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
};
const personName = (record: Contact) => [record.first_name, record.last_name].filter(Boolean).join(" ").trim() || "Unnamed";
const contactRow = (record: Contact): AnalyticsRow => ({ id: record.id, values: {
  name: personName(record), company: record.company, email: record.email, city: record.mailing_city, state: record.mailing_state, country: record.mailing_country,
  department: record.department ?? null, lead_source: record.lead_source ?? null, lead_status: record.lead_status ?? null, lead_priority: record.lead_priority ?? null,
  industry: record.industry ?? null, created_at: record.created_at, employee_count: toNumber(record.employee_count), annual_revenue: toNumber(record.annual_revenue),
} });
const pageAll = async <T,>(fetchPage: (page: number) => Promise<{ items: T[]; total: number }>) => {
  const items: T[] = [];
  for (let page = 1; page <= 1000; page += 1) {
    const result = await fetchPage(page);
    items.push(...result.items);
    if (items.length >= result.total || result.items.length === 0) return items;
  }
  return items;
};

async function loadDataset(key: ModuleKey, workspaceId: string, trashStages: ContactStage[]): Promise<AnalyticsRow[]> {
  if (key === "contacts" || key === "leads" || key === "customers") {
    const stage: ContactStage = key === "contacts" ? "contact" : key === "leads" ? "lead" : "customer";
    return (await listContactStage(stage)).filter((record) => record.workspace_id === workspaceId).map(contactRow);
  }
  if (key === "trash") {
    const stages = await Promise.all(trashStages.map((stage) => listDeletedContactStage(stage, workspaceId)));
    return stages.flatMap((records, index) => records.map((record) => {
      const row = contactRow(record);
      return { id: row.id, values: { ...row.values, stage: `Deleted ${trashStages[index]}` } };
    }));
  }
  if (key === "tasks") {
    const tasks = await listTasks();
    return tasks.map((task: TaskApi) => ({ id: task.id, values: {
      subject: task.subject, status: task.status, priority: task.priority, assigned_to: task.assigned_to_name, task_owner: task.task_owner_name,
      account: task.account, due_date: task.due_date, created_at: task.created_at,
    } }));
  }
  if (key === "meetings") {
    const meetings = await pageAll((page) => listMeetings({ page, perPage: 100 }).then((result) => ({ items: result.items, total: result.total })));
    return meetings.map((meeting: MeetingApi) => ({ id: meeting.id, values: {
      title: meeting.title, provider: meeting.meeting_provider, venue: meeting.venue, location: meeting.location,
      all_day: meeting.all_day ? "Yes" : "No", repeat_frequency: meeting.repeat_frequency, starts_at: meeting.starts_at,
      created_at: meeting.created_at, participant_count: meeting.participants?.length ?? 0,
    } }));
  }
  if (key === "calls") {
    const calls = await pageAll((page) => listCalls({ page, perPage: 100, workspaceId }).then((result) => ({ items: result.items, total: result.total })));
    return calls.map((call: CallApi) => ({ id: call.id, values: {
      subject: call.subject, call_type: call.call_type, call_status: call.call_status, call_purpose: call.call_purpose,
      follow_up: call.follow_up, call_date: call.call_start_time, duration_minutes: call.duration_minutes ?? (call.duration_seconds == null ? null : call.duration_seconds / 60),
    } }));
  }
  if (key === "campaigns") {
    const campaigns = await pageAll(async (page) => {
      const response = await listCampaigns({ workspaceId, page, perPage: 100 });
      if (!("items" in response.campaigns)) return { items: [response.campaigns], total: 1 };
      return { items: response.campaigns.items, total: response.campaigns.total };
    });
    return campaigns.map((campaign: Campaign) => ({ id: campaign.id, values: {
      campaign_name: campaign.campaign_name, type: campaign.type, status: campaign.status, created_at: campaign.created_at,
      budgeted_cost: toNumber(campaign.budgeted_cost), actual_cost: toNumber(campaign.actual_cost),
    } }));
  }
  if (key === "emailMarketing") {
    const campaigns = await listEmailMarketingCampaigns("", 1, 100);
    return campaigns.map((campaign: EmailMarketingListItem) => ({ id: campaign.id, values: {
      campaign_name: campaign.campaign_name, mail_type: campaign.mail_type, status: campaign.status,
      scheduled_at: campaign.scheduled_at, updated_at: campaign.updated_at, sent_count: campaign.sent_count,
      open_count: campaign.open_count, click_count: campaign.click_count,
    } }));
  }
  if (key === "eventWebinars") {
    const events = await pageAll(async (page) => {
      const response = await listEventWebinars({ page, perPage: 100 });
      if (!("items" in response.events)) return { items: [response.events], total: 1 };
      return { items: response.events.items, total: response.events.total };
    });
    return events.map((event: EventWebinar) => ({ id: event.id, values: {
      campaign_name: event.campaign_name, type: event.type, status: event.status, webinar_schedule: event.webinar_schedule,
      duration: event.duration, created_at: event.created_at, expected_revenue: event.expected_revenue,
      budgeted_cost: event.budgeted_cost, actual_cost: event.actual_cost,
    } }));
  }
  const tags = await listTags(false);
  return tags.map((tag: WorkspaceTag) => ({ id: tag.id, values: {
    name: tag.name, status: tag.status ? "Active" : "Inactive", color: tag.color, created_at: tag.created_at,
  } }));
}

function storageKey(workspaceId: string) { return `yatzar.analytics.dashboard.v2.${workspaceId}`; }
function summaryStorageKey(workspaceId: string) { return `yatzar.analytics.summary.v1.${workspaceId}`; }
function loadSavedSummary(workspaceId: string, available: ModuleKey[]): KpiComponent[] {
  try {
    const raw = window.localStorage.getItem(summaryStorageKey(workspaceId));
    if (raw === null) return available.map((module) => ({ id: `summary-${module}`, type: "kpi", module, operation: "count" }));
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is KpiComponent => {
      if (!item || typeof item !== "object") return false;
      const component = item as Partial<KpiComponent>;
      const dataset = datasets.find((entry) => entry.key === component.module);
      if (typeof component.id !== "string" || !dataset) return false;
      return component.operation === "count" || ((component.operation === "sum" || component.operation === "average") && typeof component.valueField === "string" && dataset.fields.some((field) => field.key === component.valueField && field.kind === "measure"));
    });
  } catch { return []; }
}
function loadSavedComponents(workspaceId: string, available: ModuleKey[]): DashboardComponent[] {
  try {
    const raw = window.localStorage.getItem(storageKey(workspaceId));
    if (raw === null) {
      const legacy = window.localStorage.getItem(`yatzar.analytics.engagement.v1.${workspaceId}`);
      if (legacy) {
        const oldItems: unknown = JSON.parse(legacy);
        if (Array.isArray(oldItems)) {
          const migrated = oldItems.flatMap((entry): DashboardComponent[] => {
            if (!entry || typeof entry !== "object") return [];
            const old = entry as { id?: unknown; module?: unknown; field?: unknown; kind?: unknown };
            if (typeof old.id !== "string" || !["contacts", "leads", "customers"].includes(String(old.module)) || typeof old.field !== "string" || !chartTypes.some((type) => type.value === old.kind)) return [];
            const module = old.module as ModuleKey;
            const fieldIsSupported = datasets.find((dataset) => dataset.key === module)?.fields.some((field) => field.key === old.field && field.kind === "dimension");
            return fieldIsSupported ? [{ id: old.id, type: "chart", module, field: old.field, kind: old.kind as ChartKind, operation: "count" }] : [];
          });
          if (migrated.length) return migrated;
        }
      }
      const presets: Array<Omit<ChartComponent, "id">> = [
        { type: "chart", module: "contacts", field: "company", kind: "column", operation: "count" },
        { type: "chart", module: "leads", field: "lead_source", kind: "pie", operation: "count" },
        { type: "chart", module: "customers", field: "industry", kind: "bar", operation: "count" },
        { type: "chart", module: "trash", field: "stage", kind: "column", operation: "count" },
        { type: "chart", module: "tasks", field: "status", kind: "column", operation: "count" },
        { type: "chart", module: "meetings", field: "provider", kind: "bar", operation: "count" },
        { type: "chart", module: "calls", field: "call_type", kind: "bar", operation: "count" },
        { type: "chart", module: "campaigns", field: "status", kind: "column", operation: "count" },
        { type: "chart", module: "emailMarketing", field: "status", kind: "column", operation: "count" },
        { type: "chart", module: "eventWebinars", field: "status", kind: "pie", operation: "count" },
        { type: "chart", module: "tags", field: "status", kind: "pie", operation: "count" },
      ];
      return presets.filter((item) => available.includes(item.module)).map((item, index) => ({ ...item, id: `starter-${index}` }));
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is DashboardComponent => {
      if (!item || typeof item !== "object") return false;
      const component = item as Partial<DashboardComponent>;
      if (typeof component.id !== "string" || !component.module) return false;
      const dataset = datasets.find((entry) => entry.key === component.module);
      if (!dataset) return false;
      const validMeasure = component.operation === "count" || ((component.operation === "sum" || component.operation === "average") && typeof component.valueField === "string" && dataset.fields.some((field) => field.key === component.valueField && field.kind === "measure"));
      if (component.type === "kpi") return validMeasure;
      return component.type === "chart" && typeof component.field === "string" && dataset.fields.some((field) => field.key === component.field && field.kind === "dimension") && chartTypes.some((type) => type.value === component.kind) && validMeasure;
    });
  } catch { return []; }
}

function valueLabel(value: unknown) {
  if (value === null || value === undefined || value === "") return "Not set";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) return date.toLocaleDateString(undefined, { month: "short", year: "numeric" });
  }
  return text;
}
function formatMetric(value: number, format?: FieldDefinition["format"]) {
  if (format === "currency") return new Intl.NumberFormat(undefined, { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
  if (format === "duration") return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)} min`;
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);
}
function aggregate(rows: AnalyticsRow[], operation: Operation, valueField?: string) {
  if (operation === "count") return rows.length;
  const values = rows.map((row) => toNumber(row.values[valueField ?? ""])).filter((value): value is number => value !== null);
  if (!values.length) return 0;
  return operation === "sum" ? values.reduce((total, value) => total + value, 0) : values.reduce((total, value) => total + value, 0) / values.length;
}

function KpiCard({ component, result, onEdit, onRemove }: { component: KpiComponent; result: ModuleResult; onEdit?: () => void; onRemove?: () => void }) {
  const dataset = datasets.find((item) => item.key === component.module)!;
  const field = dataset.fields.find((item) => item.key === component.valueField);
  const title = component.operation === "count" ? `${dataset.label} records` : `${component.operation === "sum" ? "Total" : "Average"} ${field?.label ?? "value"}`;
  return <article className="rounded-xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-white/[0.03]"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-medium text-gray-500 dark:text-gray-400">{component.title?.trim() || title}</p><p className="mt-3 text-3xl font-semibold tracking-tight text-gray-900 dark:text-white">{result.failed ? "—" : formatMetric(aggregate(result.rows, component.operation, component.valueField), field?.format)}</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{dataset.label} · {result.failed ? "Data unavailable" : `${result.rows.length.toLocaleString()} records`}</p></div><div className="flex items-start gap-1"><span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300"><Activity size={19} /></span>{onEdit && <button type="button" onClick={onEdit} aria-label="Edit KPI" title="Edit or rename KPI" className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-brand-600 dark:hover:bg-white/5"><Pencil size={15} /></button>}{onRemove && <button type="button" onClick={onRemove} aria-label="Remove KPI" title="Remove KPI" className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-error-600 dark:hover:bg-white/5"><Trash2 size={15} /></button>}</div></div></article>;
}

function AnalyticsChart({ component, result, onEdit, onRemove }: { component: ChartComponent; result: ModuleResult; onEdit?: () => void; onRemove?: () => void }) {
  const { theme } = useTheme();
  const dataset = datasets.find((item) => item.key === component.module)!;
  const groupField = dataset.fields.find((item) => item.key === component.field)!;
  const valueField = dataset.fields.find((item) => item.key === component.valueField);
  const groups = useMemo(() => {
    const bucket = new Map<string, { total: number; count: number }>();
    result.rows.forEach((row) => {
      const label = valueLabel(row.values[component.field]);
      const current = bucket.get(label) ?? { total: 0, count: 0 };
      if (component.operation === "count") current.total += 1;
      else {
        const value = toNumber(row.values[component.valueField ?? ""]);
        if (value !== null) { current.total += value; current.count += 1; }
      }
      bucket.set(label, current);
    });
    return [...bucket.entries()].map(([label, value]) => [label, component.operation === "average" ? value.total / (value.count || 1) : value.total] as [string, number]).sort((a, b) => b[1] - a[1]).slice(0, 15);
  }, [component.field, component.operation, component.valueField, result.rows]);
  const pie = component.kind === "pie";
  const dark = theme === "dark";
  const lineColor = dark ? "#42bdff" : "#0077b6";
  const options: ApexOptions = {
    chart: { type: component.kind === "column" ? "bar" : component.kind, toolbar: { show: false }, fontFamily: "inherit", foreColor: dark ? "#98a2b3" : "#667085", background: "transparent" }, theme: { mode: theme },
    labels: groups.map(([label]) => label), xaxis: { categories: groups.map(([label]) => label), labels: { rotate: -30, trim: true } },
    yaxis: { min: 0, forceNiceScale: true, title: { text: component.operation === "count" ? "Records" : valueField?.label } },
    plotOptions: { bar: { horizontal: component.kind === "bar", borderRadius: 4, columnWidth: "54%" } },
    dataLabels: { enabled: pie }, legend: { position: pie ? "bottom" : "top", horizontalAlign: "left" },
    stroke: { curve: "smooth", width: component.kind === "line" ? 3 : 2, ...(component.kind === "line" ? { colors: [lineColor] } : {}) },
    markers: { size: component.kind === "line" ? 4 : 0, strokeColors: lineColor }, fill: { opacity: component.kind === "area" ? 0.25 : 1 },
    colors: component.kind === "line" ? [lineColor] : ["#00a6f4", "#38c8b5", "#f4b740", "#ef6b73", "#8b7cf6", "#54a7e8", "#79c96b", "#df83bd"],
    grid: { borderColor: dark ? "#343b49" : "#e7ebf0" }, tooltip: { y: { formatter: (value) => component.operation === "count" ? `${value} record${value === 1 ? "" : "s"}` : formatMetric(value, valueField?.format) } },
    noData: { text: result.failed ? "Data could not be loaded" : "No records to display" },
  };
  const series = pie ? groups.map(([, value]) => value) : [{ name: component.operation === "count" ? "Records" : valueField?.label ?? "Value", data: groups.map(([, value]) => value) }];
  const operationLabel = component.operation === "count" ? "Record count" : `${component.operation === "sum" ? "Sum" : "Average"} of ${valueField?.label}`;
  return <article className="min-w-0 rounded-xl border border-gray-200 bg-white shadow-theme-xs dark:border-gray-800 dark:bg-white/[0.03]"><header className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-800"><div><h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">{component.title?.trim() || `${dataset.label} by ${groupField.label}`}</h3><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{operationLabel} · {result.failed ? "Data unavailable" : `${result.rows.length} records`}</p></div><div className="flex items-center gap-1">{onEdit && <button type="button" onClick={onEdit} aria-label="Edit chart" title="Edit or rename chart" className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-brand-600 dark:hover:bg-white/5"><Pencil size={15} /></button>}{onRemove && <button type="button" onClick={onRemove} aria-label="Remove chart" title="Remove chart" className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-error-600 dark:hover:bg-white/5"><Trash2 size={16} /></button>}</div></header><div className="px-3 pb-3 pt-4 sm:px-5">{groups.length && !result.failed ? <Chart options={options} series={series} type={component.kind === "column" ? "bar" : component.kind} height={300} /> : <p className="py-24 text-center text-sm text-gray-500 dark:text-gray-400">{result.failed ? "Records could not be loaded. Refresh to try again." : "No records to display yet."}</p>}</div></article>;
}

type NewDashboardComponent = Omit<ChartComponent, "id"> | Omit<KpiComponent, "id">;
function AddComponentDialog({ modules, initial, onClose, onSave }: { modules: ModuleKey[]; initial?: DashboardComponent; onClose: () => void; onSave: (component: NewDashboardComponent) => void }) {
  const firstModule = modules[0] ?? "contacts";
  const [type, setType] = useState<"chart" | "kpi">(initial?.type ?? "chart");
  const [module, setModule] = useState<ModuleKey>(initial?.module ?? firstModule);
  const [title, setTitle] = useState(initial?.title ?? "");
  const dataset = datasets.find((item) => item.key === module)!;
  const dimensions = dataset.fields.filter((field) => field.kind === "dimension");
  const measures = dataset.fields.filter((field) => field.kind === "measure");
  const [field, setField] = useState(initial?.type === "chart" ? initial.field : dimensions[0]?.key ?? "");
  const [operation, setOperation] = useState<Operation>(initial?.operation ?? "count");
  const [valueField, setValueField] = useState(initial?.valueField ?? measures[0]?.key ?? "");
  const [kind, setKind] = useState<ChartKind>(initial?.type === "chart" ? initial.kind : "column");
  const changeModule = (next: ModuleKey) => {
    setModule(next);
    const nextDataset = datasets.find((item) => item.key === next)!;
    setField(nextDataset.fields.find((item) => item.kind === "dimension")?.key ?? "");
    const nextMeasure = nextDataset.fields.find((item) => item.kind === "measure")?.key ?? "";
    setValueField(nextMeasure);
    if (!nextMeasure) setOperation("count");
  };
  const changeOperation = (next: Operation) => { setOperation(next); if (next !== "count" && !valueField) setValueField(measures[0]?.key ?? ""); };
  const submit = () => type === "kpi"
    ? onSave({ type, title: title.trim(), module, operation, ...(operation === "count" ? {} : { valueField }) })
    : onSave({ type, title: title.trim(), module, field, kind, operation, ...(operation === "count" ? {} : { valueField }) });
  return <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-labelledby="add-component-title" className="w-full max-w-2xl rounded-2xl bg-white shadow-xl dark:bg-gray-900"><header className="flex items-center justify-between border-b border-gray-100 px-6 py-5 dark:border-gray-800"><div><h2 id="add-component-title" className="text-lg font-semibold text-gray-900 dark:text-white">{initial ? "Edit component" : "Add component"}</h2><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Build or rename a KPI or chart from a workspace table.</p></div><button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-white/5"><X size={18} /></button></header><div className="space-y-5 p-6">
    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Component name <span className="font-normal text-gray-500">(optional)</span><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} placeholder="Use the default name" className="mt-2 h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800" /></label>
    {!initial?.id.startsWith("summary-") && <div className="grid grid-cols-2 gap-2" role="group" aria-label="Component type"><button type="button" aria-pressed={type === "chart"} onClick={() => setType("chart")} className={`rounded-lg border px-4 py-3 text-sm font-medium ${type === "chart" ? "border-brand-500 bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300" : "border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300"}`}><BarChart3 className="mr-2 inline" size={16} />Chart</button><button type="button" aria-pressed={type === "kpi"} onClick={() => setType("kpi")} className={`rounded-lg border px-4 py-3 text-sm font-medium ${type === "kpi" ? "border-brand-500 bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300" : "border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300"}`}><Activity className="mr-2 inline" size={16} />KPI</button></div>}
    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Table<select value={module} onChange={(event) => changeModule(event.target.value as ModuleKey)} className="mt-2 h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800">{modules.map((item) => <option key={item} value={item}>{datasets.find((entry) => entry.key === item)?.label}</option>)}</select></label>
    {type === "chart" && <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Group records by<select value={field} onChange={(event) => setField(event.target.value)} className="mt-2 h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800">{dimensions.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>}
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Measure<select value={operation} onChange={(event) => changeOperation(event.target.value as Operation)} className="mt-2 h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800"><option value="count">Record count</option>{measures.length > 0 && <><option value="sum">Sum</option><option value="average">Average</option></>}</select></label>{operation !== "count" && <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Numeric field<select value={valueField} onChange={(event) => setValueField(event.target.value)} className="mt-2 h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800">{measures.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>}</div>
    {type === "chart" && <div><p className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">Chart style</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{chartTypes.map(({ value, label, icon: Icon }) => <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)} className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${kind === value ? "border-brand-500 bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300" : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"}`}><Icon size={16} />{label}</button>)}</div></div>}
  </div><footer className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4 dark:border-gray-800"><button type="button" onClick={onClose} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5">Cancel</button><button type="button" onClick={submit} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600">{initial ? "Save changes" : `Add ${type === "kpi" ? "KPI" : "chart"}`}</button></footer></section></div>;
}

export default function Analytics() {
  const { t } = useTranslation();
  const { workspaceId = "" } = useParams();
  const { currentWorkspace } = useWorkspace();
  const { user } = useAuth();
  const [results, setResults] = useState<Record<ModuleKey, ModuleResult>>(emptyResults);
  const [components, setComponents] = useState<DashboardComponent[]>([]);
  const [summaryComponents, setSummaryComponents] = useState<KpiComponent[]>([]);
  const [componentsWorkspaceId, setComponentsWorkspaceId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [editingComponent, setEditingComponent] = useState<DashboardComponent | null>(null);
  const [editingSummary, setEditingSummary] = useState(false);
  const [openSummaryMenu, setOpenSummaryMenu] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const canCreate = hasPermission(user, "Analytics", "create");
  const canUpdate = hasPermission(user, "Analytics", "update");
  const canDelete = hasPermission(user, "Analytics", "delete");
  const trashStages = useMemo(() => (["contact", "lead", "customer"] as ContactStage[]).filter((stage) =>
    hasPermission(user, stage === "contact" ? "Contacts" : stage === "lead" ? "Leads" : "Customers", "delete"),
  ), [user]);
  const availableModules = useMemo(() => datasets.filter((dataset) => dataset.key === "trash"
    ? trashStages.length > 0
    : hasPermission(user, dataset.permission, "view")).map((dataset) => dataset.key), [trashStages, user]);
  const workspaceName = currentWorkspace?.id === workspaceId ? currentWorkspace.name : "Workspace";

  useEffect(() => {
    setComponents(loadSavedComponents(workspaceId, availableModules));
    setSummaryComponents(loadSavedSummary(workspaceId, availableModules));
    setComponentsWorkspaceId(workspaceId);
  }, [availableModules, workspaceId]);
  useEffect(() => {
    if (!workspaceId || componentsWorkspaceId !== workspaceId) return;
    try { window.localStorage.setItem(storageKey(workspaceId), JSON.stringify(components)); } catch { /* Components remain available for the current session. */ }
  }, [components, componentsWorkspaceId, workspaceId]);
  useEffect(() => {
    if (!workspaceId || componentsWorkspaceId !== workspaceId) return;
    try { window.localStorage.setItem(summaryStorageKey(workspaceId), JSON.stringify(summaryComponents)); } catch { /* Summary settings remain available for the current session. */ }
  }, [summaryComponents, componentsWorkspaceId, workspaceId]);

  const loadRecords = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    setError("");
    const loaded = emptyResults();
    const entries = await Promise.allSettled(availableModules.map(async (key) => [key, await loadDataset(key, workspaceId, trashStages)] as const));
    let hasFailures = false;
    entries.forEach((entry, index) => {
      if (entry.status === "fulfilled") loaded[entry.value[0]] = { rows: entry.value[1], failed: false };
      else {
        const key = availableModules[index];
        if (key) loaded[key] = { rows: [], failed: true };
        hasFailures = true;
      }
    });
    if (hasFailures) setError("Some records could not be loaded. Refresh to retry; the remaining modules are still available.");
    setResults(loaded);
    setLoading(false);
  }, [availableModules, trashStages, workspaceId]);
  useEffect(() => { void loadRecords(); }, [loadRecords, refreshKey]);

  const saveComponent = (component: NewDashboardComponent) => {
    if (editingSummary && editingComponent) {
      setSummaryComponents((current) => current.map((item) => item.id === editingComponent.id ? { ...component, id: item.id, type: "kpi" } as KpiComponent : item));
      setEditingSummary(false);
      setEditingComponent(null);
    } else if (editingComponent) {
      setComponents((current) => current.map((item) => item.id === editingComponent.id ? { ...component, id: item.id } as DashboardComponent : item));
      setEditingComponent(null);
    } else {
      setComponents((current) => [...current, { ...component, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` } as DashboardComponent]);
    }
    setShowAdd(false);
  };
  const removeComponent = (id: string) => { if (canDelete) setComponents((current) => current.filter((item) => item.id !== id)); };
  const editComponent = (component: DashboardComponent) => { if (canUpdate) { setEditingSummary(false); setEditingComponent(component); setShowAdd(true); } };
  const removeSummary = (id: string) => { if (canDelete) setSummaryComponents((current) => current.filter((item) => item.id !== id)); };
  const editSummary = (component: KpiComponent) => { if (canUpdate) { setEditingComponent(component); setEditingSummary(true); setShowAdd(true); } };
  const summaries = summaryComponents.filter((component) => availableModules.includes(component.module)).map((component) => ({ component, dataset: datasets.find((dataset) => dataset.key === component.module)!, result: results[component.module] }));
  const visibleComponents = components.filter((component) => availableModules.includes(component.module));

  return <>
    <PageMeta title="Analytics | Yatzar Operations" description="Workspace analytics across record modules" />
    <PageBreadcrumb pageTitle={t("sidebar.items.analytics") || "Analytics"} parent={{ label: "Workspace" }} />
    <main className="space-y-8 pb-6">
      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-white/[0.03]">
        <header className="flex flex-wrap items-center justify-between gap-5 border-b border-gray-100 px-5 py-5 dark:border-gray-800 sm:px-7">
          <div className="flex items-center gap-4"><span className="flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300"><BarChart3 size={22} /></span><div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600 dark:text-brand-300">{workspaceName}</p><h1 className="mt-1 text-xl font-semibold tracking-tight text-gray-900 dark:text-white">Analytics overview</h1><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">A live view of records across the workspace.</p></div></div>
          <div className="flex items-center gap-2"><span className="hidden rounded-full bg-gray-50 px-3 py-2 text-xs font-medium text-gray-500 dark:bg-gray-800 dark:text-gray-400 sm:inline-flex">{summaries.length} metrics · {visibleComponents.length} charts</span><button type="button" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-600 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-white/5"><RefreshCw size={15} className={loading ? "animate-spin" : ""} /><span className="hidden sm:inline">Refresh</span></button>{canCreate && <button type="button" onClick={() => { setEditingSummary(false); setEditingComponent(null); setShowAdd(true); }} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-600"><Plus size={16} />Add component</button>}</div>
        </header>
        <div className="px-5 py-5 sm:px-7 sm:py-6">
          <div className="mb-4 flex items-end justify-between gap-3"><div><h2 className="text-sm font-semibold text-gray-900 dark:text-white">At a glance</h2><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Select the pencil menu to customize a metric.</p></div><span className="text-xs text-gray-400">{summaries.length} shown</span></div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{summaries.map(({ component, dataset, result }) => { const Icon = dataset.key === "contacts" || dataset.key === "leads" || dataset.key === "customers" ? UsersRound : dataset.key === "tags" ? Tag : dataset.key === "emailMarketing" ? Mail : dataset.key === "campaigns" ? Megaphone : dataset.key === "meetings" || dataset.key === "eventWebinars" ? CalendarClock : dataset.key === "calls" ? Activity : Building2; const field = dataset.fields.find((item) => item.key === component.valueField); const fallback = component.operation === "count" ? dataset.label : `${component.operation === "sum" ? "Total" : "Average"} ${field?.label ?? "value"}`; const metric = component.operation === "count" ? result.rows.length : aggregate(result.rows, component.operation, component.valueField); return <article key={component.id} className="relative min-h-[150px] rounded-xl border border-gray-200 bg-white p-4 transition hover:border-brand-200 hover:shadow-theme-sm dark:border-gray-800 dark:bg-gray-900/50 dark:hover:border-brand-500/40 sm:p-5"><div className="flex items-start justify-between gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300"><Icon size={19} /></span>{(canUpdate || canDelete) && <div className="relative"><button type="button" aria-label={`Manage ${component.title?.trim() || fallback}`} aria-expanded={openSummaryMenu === component.id} onClick={() => setOpenSummaryMenu((id) => id === component.id ? null : component.id)} className="rounded-lg p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:hover:bg-white/5 dark:hover:text-white"><MoreHorizontal size={18} /></button>{openSummaryMenu === component.id && <div role="menu" className="absolute right-0 top-10 z-20 min-w-36 rounded-xl border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-900">{canUpdate && <button role="menuitem" type="button" onClick={() => { setOpenSummaryMenu(null); editSummary(component); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-white/5"><Pencil size={14} />Edit metric</button>}{canDelete && <button role="menuitem" type="button" onClick={() => { setOpenSummaryMenu(null); removeSummary(component.id); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-error-600 hover:bg-error-50 dark:hover:bg-error-500/10"><Trash2 size={14} />Remove metric</button>}</div>}</div>}</div><p className="mt-3 truncate text-sm font-medium text-gray-500 dark:text-gray-400">{component.title?.trim() || fallback}</p><p className="mt-1 text-3xl font-semibold tracking-tight text-gray-900 dark:text-white">{loading || result.failed ? "—" : formatMetric(metric, field?.format)}</p><p className="mt-1 truncate text-xs text-gray-500 dark:text-gray-400">{result.failed ? "Data unavailable" : dataset.description}</p></article>; })}</div>
        </div>
      </section>
      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-200 bg-warning-50 px-4 py-3 text-sm text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-300"><span>{error}</span><button type="button" onClick={() => setRefreshKey((value) => value + 1)} className="font-medium underline">Try again</button></div>}
      {loading && <div className="grid grid-cols-1 gap-5 xl:grid-cols-2"><div className="h-[360px] animate-pulse rounded-xl border border-gray-200 bg-gray-100 dark:border-gray-800 dark:bg-gray-900" /><div className="h-[360px] animate-pulse rounded-xl border border-gray-200 bg-gray-100 dark:border-gray-800 dark:bg-gray-900" /></div>}
      {!loading && visibleComponents.length > 0 && <section aria-label="Dashboard components" className="space-y-4"><div className="flex items-end justify-between gap-3"><div><h2 className="text-lg font-semibold tracking-tight text-gray-900 dark:text-white">Charts and reports</h2><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Compare records by the fields that matter to your team.</p></div><span className="rounded-full bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">{visibleComponents.length} components</span></div><div className="grid grid-cols-1 gap-5 xl:grid-cols-2">{visibleComponents.map((component) => component.type === "kpi" ? <KpiCard key={component.id} component={component} result={results[component.module]} onEdit={canUpdate ? () => editComponent(component) : undefined} onRemove={canDelete ? () => removeComponent(component.id) : undefined} /> : <AnalyticsChart key={component.id} component={component} result={results[component.module]} onEdit={canUpdate ? () => editComponent(component) : undefined} onRemove={canDelete ? () => removeComponent(component.id) : undefined} />)}</div></section>}
      {!loading && visibleComponents.length === 0 && <section className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-16 text-center dark:border-gray-700 dark:bg-white/[0.02]"><span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300"><ChartNoAxesColumn size={22} /></span><h2 className="mt-4 text-base font-semibold text-gray-900 dark:text-white">Create your dashboard</h2><p className="mx-auto mt-2 max-w-md text-sm text-gray-500 dark:text-gray-400">Add a KPI to track a record count or numeric measure, or chart a field from any module you can view.</p>{canCreate && <button type="button" onClick={() => { setEditingSummary(false); setEditingComponent(null); setShowAdd(true); }} className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600"><Plus size={16} />Add component</button>}</section>}
    </main>
    {showAdd && <AddComponentDialog modules={availableModules} initial={editingComponent ?? undefined} onClose={() => { setShowAdd(false); setEditingComponent(null); setEditingSummary(false); }} onSave={saveComponent} />}
  </>;
}
