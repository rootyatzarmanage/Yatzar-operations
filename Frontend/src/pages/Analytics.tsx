import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import {
  Activity,
  BarChart3,
  Building2,
  ChartNoAxesColumn,
  ChartPie,
  ChartSpline,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import { useParams } from "react-router";
import AnalyticsGrid, { type Tile } from "./AnalyticsGrid";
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

type ModuleKey =
  | "contacts"
  | "leads"
  | "customers"
  | "trash"
  | "tasks"
  | "meetings"
  | "calls"
  | "campaigns"
  | "emailMarketing"
  | "eventWebinars"
  | "tags";
type ChartKind = "pie" | "bar" | "column" | "area" | "line";
type Operation = "count" | "sum" | "average";
type FieldKind = "dimension" | "measure";
type FieldDefinition = { key: string; label: string; kind: FieldKind; format?: "currency" | "duration" };
type AnalyticsRow = { id: string; values: Record<string, string | number | boolean | null> };
type Dataset = { key: ModuleKey; label: string; permission: string; description: string; fields: FieldDefinition[] };
type ChartComponent = {
  id: string;
  type: "chart";
  title?: string;
  module: ModuleKey;
  field: string;
  compareModule?: ModuleKey;
  kind: ChartKind;
  operation: Operation;
  valueField?: string;
};
type ComparisonPeriod = "day" | "week" | "month" | "year";
type KpiComponent = {
  id: string;
  type: "kpi";
  title?: string;
  module: ModuleKey;
  operation: Operation;
  valueField?: string;
  comparisonPeriod?: ComparisonPeriod;
};
type DashboardComponent = ChartComponent | KpiComponent;
type ModuleResult = { rows: AnalyticsRow[]; failed: boolean };

const datasets: Dataset[] = [
  {
    key: "contacts",
    label: "Contacts",
    permission: "Contacts",
    description: "Contact records",
    fields: [
      { key: "name", label: "Contact name", kind: "dimension" },
      { key: "company", label: "Company", kind: "dimension" },
      { key: "email", label: "Email", kind: "dimension" },
      { key: "city", label: "City", kind: "dimension" },
      { key: "state", label: "State", kind: "dimension" },
      { key: "country", label: "Country", kind: "dimension" },
      { key: "industry", label: "Industry", kind: "dimension" },
      { key: "department", label: "Department", kind: "dimension" },
      { key: "lead_source", label: "Lead source", kind: "dimension" },
      { key: "created_at", label: "Created date", kind: "dimension" },
      { key: "employee_count", label: "Employee count", kind: "measure" },
      { key: "annual_revenue", label: "Annual revenue", kind: "measure", format: "currency" },
    ],
  },
  {
    key: "leads",
    label: "Leads",
    permission: "Leads",
    description: "Lead records",
    fields: [
      { key: "name", label: "Lead name", kind: "dimension" },
      { key: "company", label: "Company", kind: "dimension" },
      { key: "lead_source", label: "Lead source", kind: "dimension" },
      { key: "lead_status", label: "Lead status", kind: "dimension" },
      { key: "lead_priority", label: "Lead priority", kind: "dimension" },
      { key: "department", label: "Department", kind: "dimension" },
      { key: "city", label: "City", kind: "dimension" },
      { key: "country", label: "Country", kind: "dimension" },
      { key: "industry", label: "Industry", kind: "dimension" },
      { key: "created_at", label: "Created date", kind: "dimension" },
      { key: "employee_count", label: "Employee count", kind: "measure" },
      { key: "annual_revenue", label: "Annual revenue", kind: "measure", format: "currency" },
    ],
  },
  {
    key: "customers",
    label: "Customers",
    permission: "Customers",
    description: "Customer records",
    fields: [
      { key: "name", label: "Customer name", kind: "dimension" },
      { key: "company", label: "Company", kind: "dimension" },
      { key: "industry", label: "Industry", kind: "dimension" },
      { key: "lead_status", label: "Status", kind: "dimension" },
      { key: "city", label: "City", kind: "dimension" },
      { key: "state", label: "State", kind: "dimension" },
      { key: "country", label: "Country", kind: "dimension" },
      { key: "lead_source", label: "Lead source", kind: "dimension" },
      { key: "created_at", label: "Created date", kind: "dimension" },
      { key: "employee_count", label: "Employee count", kind: "measure" },
      { key: "annual_revenue", label: "Annual revenue", kind: "measure", format: "currency" },
    ],
  },
  {
    key: "trash",
    label: "Trash",
    permission: "Trash",
    description: "Deleted contact, lead, and customer records",
    fields: [
      { key: "stage", label: "Record type", kind: "dimension" },
      { key: "name", label: "Record name", kind: "dimension" },
      { key: "company", label: "Company", kind: "dimension" },
      { key: "lead_source", label: "Lead source", kind: "dimension" },
      { key: "lead_status", label: "Status", kind: "dimension" },
      { key: "city", label: "City", kind: "dimension" },
      { key: "created_at", label: "Created date", kind: "dimension" },
    ],
  },
  {
    key: "tasks",
    label: "Tasks",
    permission: "Tasks",
    description: "Task records",
    fields: [
      { key: "subject", label: "Task", kind: "dimension" },
      { key: "status", label: "Status", kind: "dimension" },
      { key: "priority", label: "Priority", kind: "dimension" },
      { key: "assigned_to", label: "Assigned to", kind: "dimension" },
      { key: "task_owner", label: "Task owner", kind: "dimension" },
      { key: "account", label: "Account", kind: "dimension" },
      { key: "due_date", label: "Due date", kind: "dimension" },
      { key: "created_at", label: "Created date", kind: "dimension" },
    ],
  },
  {
    key: "meetings",
    label: "Meetings",
    permission: "Meetings",
    description: "Meeting records",
    fields: [
      { key: "title", label: "Meeting", kind: "dimension" },
      { key: "provider", label: "Meeting provider", kind: "dimension" },
      { key: "venue", label: "Venue", kind: "dimension" },
      { key: "location", label: "Location", kind: "dimension" },
      { key: "all_day", label: "All day", kind: "dimension" },
      { key: "repeat_frequency", label: "Repeat frequency", kind: "dimension" },
      { key: "starts_at", label: "Start date", kind: "dimension" },
      { key: "created_at", label: "Created date", kind: "dimension" },
      { key: "participant_count", label: "Participant count", kind: "measure" },
    ],
  },
  {
    key: "calls",
    label: "Calls",
    permission: "Calls",
    description: "Call records",
    fields: [
      { key: "subject", label: "Call subject", kind: "dimension" },
      { key: "call_type", label: "Call type", kind: "dimension" },
      { key: "call_status", label: "Call status", kind: "dimension" },
      { key: "call_purpose", label: "Call purpose", kind: "dimension" },
      { key: "follow_up", label: "Follow-up", kind: "dimension" },
      { key: "call_date", label: "Call date", kind: "dimension" },
      { key: "duration_minutes", label: "Duration (minutes)", kind: "measure", format: "duration" },
    ],
  },
  {
    key: "campaigns",
    label: "Campaigns",
    permission: "Campaigns",
    description: "Campaign records",
    fields: [
      { key: "campaign_name", label: "Campaign", kind: "dimension" },
      { key: "type", label: "Type", kind: "dimension" },
      { key: "status", label: "Status", kind: "dimension" },
      { key: "created_at", label: "Created date", kind: "dimension" },
      { key: "budgeted_cost", label: "Budgeted cost", kind: "measure", format: "currency" },
      { key: "actual_cost", label: "Actual cost", kind: "measure", format: "currency" },
    ],
  },
  {
    key: "emailMarketing",
    label: "Email Marketing",
    permission: "Email Marketing",
    description: "Email campaign records",
    fields: [
      { key: "campaign_name", label: "Campaign", kind: "dimension" },
      { key: "mail_type", label: "Mail type", kind: "dimension" },
      { key: "status", label: "Status", kind: "dimension" },
      { key: "scheduled_at", label: "Scheduled date", kind: "dimension" },
      { key: "updated_at", label: "Last updated", kind: "dimension" },
      { key: "sent_count", label: "Sent", kind: "measure" },
      { key: "open_count", label: "Opens", kind: "measure" },
      { key: "click_count", label: "Clicks", kind: "measure" },
    ],
  },
  {
    key: "eventWebinars",
    label: "Event Webinar",
    permission: "Event Webinar",
    description: "Event and webinar records",
    fields: [
      { key: "campaign_name", label: "Event", kind: "dimension" },
      { key: "type", label: "Type", kind: "dimension" },
      { key: "status", label: "Status", kind: "dimension" },
      { key: "webinar_schedule", label: "Scheduled date", kind: "dimension" },
      { key: "duration", label: "Duration", kind: "dimension" },
      { key: "created_at", label: "Created date", kind: "dimension" },
      { key: "expected_revenue", label: "Expected revenue", kind: "measure", format: "currency" },
      { key: "budgeted_cost", label: "Budgeted cost", kind: "measure", format: "currency" },
      { key: "actual_cost", label: "Actual cost", kind: "measure", format: "currency" },
    ],
  },
  {
    key: "tags",
    label: "Tags",
    permission: "Tags",
    description: "Workspace tags",
    fields: [
      { key: "name", label: "Tag", kind: "dimension" },
      { key: "status", label: "Status", kind: "dimension" },
      { key: "color", label: "Color", kind: "dimension" },
      { key: "created_at", label: "Created date", kind: "dimension" },
    ],
  },
];

const chartTypes: { value: ChartKind; label: string; icon: typeof ChartPie }[] = [
  { value: "pie", label: "Pie chart", icon: ChartPie },
  { value: "bar", label: "Bar chart", icon: BarChart3 },
  { value: "column", label: "Column chart", icon: ChartNoAxesColumn },
  { value: "area", label: "Area chart", icon: ChartSpline },
  { value: "line", label: "Line chart", icon: ChartSpline },
];
const emptyResults = (): Record<ModuleKey, ModuleResult> =>
  Object.fromEntries(datasets.map(({ key }) => [key, { rows: [], failed: false }])) as unknown as Record<
    ModuleKey,
    ModuleResult
  >;
const toNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
};
const personName = (record: Contact) =>
  [record.first_name, record.last_name].filter(Boolean).join(" ").trim() || "Unnamed";
const contactRow = (record: Contact): AnalyticsRow => ({
  id: record.id,
  values: {
    name: personName(record),
    company: record.company,
    email: record.email,
    city: record.mailing_city,
    state: record.mailing_state,
    country: record.mailing_country,
    department: record.department ?? null,
    lead_source: record.lead_source ?? null,
    lead_status: record.lead_status ?? null,
    lead_priority: record.lead_priority ?? null,
    industry: record.industry ?? null,
    created_at: record.created_at,
    employee_count: toNumber(record.employee_count),
    annual_revenue: toNumber(record.annual_revenue),
  },
});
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
    return stages.flatMap((records, index) =>
      records.map((record) => {
        const row = contactRow(record);
        return { id: row.id, values: { ...row.values, stage: `Deleted ${trashStages[index]}` } };
      }),
    );
  }
  if (key === "tasks") {
    const tasks = await listTasks();
    return tasks.map((task: TaskApi) => ({
      id: task.id,
      values: {
        subject: task.subject,
        status: task.status,
        priority: task.priority,
        assigned_to: task.assigned_to_name,
        task_owner: task.task_owner_name,
        account: task.account,
        due_date: task.due_date,
        created_at: task.created_at,
      },
    }));
  }
  if (key === "meetings") {
    const meetings = await pageAll((page) =>
      listMeetings({ page, perPage: 100 }).then((result) => ({ items: result.items, total: result.total })),
    );
    return meetings.map((meeting: MeetingApi) => ({
      id: meeting.id,
      values: {
        title: meeting.title,
        provider: meeting.meeting_provider,
        venue: meeting.venue,
        location: meeting.location,
        all_day: meeting.all_day ? "Yes" : "No",
        repeat_frequency: meeting.repeat_frequency,
        starts_at: meeting.starts_at,
        created_at: meeting.created_at,
        participant_count: meeting.participants?.length ?? 0,
      },
    }));
  }
  if (key === "calls") {
    const calls = await pageAll((page) =>
      listCalls({ page, perPage: 100, workspaceId }).then((result) => ({ items: result.items, total: result.total })),
    );
    return calls.map((call: CallApi) => ({
      id: call.id,
      values: {
        subject: call.subject,
        call_type: call.call_type,
        call_status: call.call_status,
        call_purpose: call.call_purpose,
        follow_up: call.follow_up,
        call_date: call.call_start_time,
        duration_minutes: call.duration_minutes ?? (call.duration_seconds == null ? null : call.duration_seconds / 60),
      },
    }));
  }
  if (key === "campaigns") {
    const campaigns = await pageAll(async (page) => {
      const response = await listCampaigns({ workspaceId, page, perPage: 100 });
      if (!("items" in response.campaigns)) return { items: [response.campaigns], total: 1 };
      return { items: response.campaigns.items, total: response.campaigns.total };
    });
    return campaigns.map((campaign: Campaign) => ({
      id: campaign.id,
      values: {
        campaign_name: campaign.campaign_name,
        type: campaign.type,
        status: campaign.status,
        created_at: campaign.created_at,
        budgeted_cost: toNumber(campaign.budgeted_cost),
        actual_cost: toNumber(campaign.actual_cost),
      },
    }));
  }
  if (key === "emailMarketing") {
    const campaigns = await listEmailMarketingCampaigns("", 1, 100);
    return campaigns.map((campaign: EmailMarketingListItem) => ({
      id: campaign.id,
      values: {
        campaign_name: campaign.campaign_name,
        mail_type: campaign.mail_type,
        status: campaign.status,
        scheduled_at: campaign.scheduled_at,
        updated_at: campaign.updated_at,
        sent_count: campaign.sent_count,
        open_count: campaign.open_count,
        click_count: campaign.click_count,
      },
    }));
  }
  if (key === "eventWebinars") {
    const events = await pageAll(async (page) => {
      const response = await listEventWebinars({ page, perPage: 100 });
      if (!("items" in response.events)) return { items: [response.events], total: 1 };
      return { items: response.events.items, total: response.events.total };
    });
    return events.map((event: EventWebinar) => ({
      id: event.id,
      values: {
        campaign_name: event.campaign_name,
        type: event.type,
        status: event.status,
        webinar_schedule: event.webinar_schedule,
        duration: event.duration,
        created_at: event.created_at,
        expected_revenue: event.expected_revenue,
        budgeted_cost: event.budgeted_cost,
        actual_cost: event.actual_cost,
      },
    }));
  }
  const tags = await listTags(false);
  return tags.map((tag: WorkspaceTag) => ({
    id: tag.id,
    values: {
      name: tag.name,
      status: tag.status ? "Active" : "Inactive",
      color: tag.color,
      created_at: tag.created_at,
    },
  }));
}

function storageKey(workspaceId: string) {
  return `yatzar.analytics.dashboard.v2.${workspaceId}`;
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
            if (
              typeof old.id !== "string" ||
              !["contacts", "leads", "customers"].includes(String(old.module)) ||
              typeof old.field !== "string" ||
              !chartTypes.some((type) => type.value === old.kind)
            )
              return [];
            const module = old.module as ModuleKey;
            const fieldIsSupported = datasets
              .find((dataset) => dataset.key === module)
              ?.fields.some((field) => field.key === old.field && field.kind === "dimension");
            return fieldIsSupported
              ? [
                  {
                    id: old.id,
                    type: "chart",
                    module,
                    field: old.field,
                    kind: old.kind as ChartKind,
                    operation: "count",
                  },
                ]
              : [];
          });
          if (migrated.length) return migrated;
        }
      }
      const presets: Array<Omit<ChartComponent, "id"> & { id: string; title: string }> = [
        {
          id: "starter-lead-source",
          title: "Leads by source",
          type: "chart",
          module: "leads",
          field: "lead_source",
          kind: "pie",
          operation: "count",
        },
      ];
      return presets.filter((item) => available.includes(item.module)).map(({ id, ...item }) => ({ ...item, id }));
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is DashboardComponent => {
      if (!item || typeof item !== "object") return false;
      const component = item as Partial<DashboardComponent>;
      if (typeof component.id !== "string" || !component.module) return false;
      const dataset = datasets.find((entry) => entry.key === component.module);
      if (!dataset) return false;
      const validMeasure =
        component.operation === "count" ||
        ((component.operation === "sum" || component.operation === "average") &&
          typeof component.valueField === "string" &&
          dataset.fields.some((field) => field.key === component.valueField && field.kind === "measure"));
      if (component.type === "kpi") return validMeasure;
      if (component.type !== "chart") return false;
      const chart = component as Partial<ChartComponent>;
      const comparisonDataset = chart.compareModule
        ? datasets.find((entry) => entry.key === chart.compareModule)
        : undefined;
      const validComparison =
        !chart.compareModule ||
        (!!comparisonDataset &&
          comparisonDataset.key !== component.module &&
          comparisonDataset.fields.some((field) => field.key === chart.field && field.kind === "dimension"));
      return (
        typeof chart.field === "string" &&
        dataset.fields.some((field) => field.key === chart.field && field.kind === "dimension") &&
        chartTypes.some((type) => type.value === chart.kind) &&
        validMeasure &&
        validComparison
      );
    });
  } catch {
    return [];
  }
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
  if (format === "currency")
    return new Intl.NumberFormat(undefined, { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(
      value,
    );
  if (format === "duration")
    return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)} min`;
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);
}
function aggregate(rows: AnalyticsRow[], operation: Operation, valueField?: string) {
  if (operation === "count") return rows.length;
  const values = rows
    .map((row) => toNumber(row.values[valueField ?? ""]))
    .filter((value): value is number => value !== null);
  if (!values.length) return 0;
  return operation === "sum"
    ? values.reduce((total, value) => total + value, 0)
    : values.reduce((total, value) => total + value, 0) / values.length;
}

function isInMonth(value: unknown, offset: number) {
  if (typeof value !== "string" || !value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const target = new Date();
  target.setDate(1);
  target.setMonth(target.getMonth() + offset);
  return date.getFullYear() === target.getFullYear() && date.getMonth() === target.getMonth();
}
function recordDate(row: AnalyticsRow, module: ModuleKey) {
  const key =
    module === "calls"
      ? "call_date"
      : module === "meetings"
        ? "starts_at"
        : module === "emailMarketing"
          ? "scheduled_at"
          : module === "eventWebinars"
            ? "created_at"
            : module === "tasks"
              ? "created_at"
              : module === "trash"
                ? "created_at"
                : "created_at";
  const value = row.values[key];
  if (typeof value !== "string" || !value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
function periodBounds(period: ComparisonPeriod, now = new Date()) {
  const start = new Date(now);
  if (period === "day") start.setHours(0, 0, 0, 0);
  if (period === "week") {
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  }
  if (period === "month") {
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
  }
  if (period === "year") {
    start.setMonth(0, 1);
    start.setHours(0, 0, 0, 0);
  }
  const previousStart = new Date(start);
  if (period === "day") previousStart.setDate(previousStart.getDate() - 1);
  if (period === "week") previousStart.setDate(previousStart.getDate() - 7);
  if (period === "month") previousStart.setMonth(previousStart.getMonth() - 1);
  if (period === "year") previousStart.setFullYear(previousStart.getFullYear() - 1);
  return { start, previousStart, end: now };
}
function periodRows(rows: AnalyticsRow[], module: ModuleKey, period: ComparisonPeriod, previous = false) {
  const { start, previousStart, end } = periodBounds(period);
  const lower = previous ? previousStart : start;
  const upper = previous ? start : end;
  return rows.filter((row) => {
    const date = recordDate(row, module);
    return date !== null && date >= lower && date < upper;
  });
}
const periodLabel: Record<ComparisonPeriod, string> = { day: "day", week: "week", month: "month", year: "year" };
function shortMonth(offset: number) {
  const date = new Date();
  date.setDate(1);
  date.setMonth(date.getMonth() + offset);
  return date.toLocaleDateString(undefined, { month: "short" });
}
function EditableWidgetTitle({ value, onSave }: { value: string; onSave: (value: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  if (editing)
    return (
      <form
        className="flex min-w-0 flex-1 items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(draft.trim() || value);
          setEditing(false);
        }}
      >
        <input
          autoFocus
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setDraft(value);
              setEditing(false);
            }
          }}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={80}
          aria-label="Widget title"
          className="h-8 min-w-0 flex-1 rounded-md border border-brand-300 bg-white px-2 text-xs font-semibold tracking-wide text-gray-700 uppercase ring-2 ring-brand-100 outline-none dark:border-brand-500 dark:bg-gray-900 dark:text-gray-200"
        />
        <button type="submit" className="text-xs font-semibold text-brand-600">
          Save
        </button>
      </form>
    );
  return (
    <div className="flex min-w-0 flex-1 items-start justify-between gap-2">
      <p className="min-w-0 text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400">{value}</p>
      <button
        type="button"
        onClick={() => setEditing(true)}
        aria-label={`Edit ${value} widget`}
        title="Edit widget"
        className="shrink-0 rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-brand-600 dark:hover:bg-white/5"
      >
        <Pencil size={14} />
      </button>
    </div>
  );
}

function MonthlyTargetCard({
  title,
  value,
  caption,
  icon: Icon,
  accent = "blue",
  period,
  onPeriodChange,
  onTitleChange,
}: {
  title: string;
  value: string;
  caption: string;
  icon: typeof Activity;
  accent?: "blue" | "green";
  period: ComparisonPeriod;
  onPeriodChange: (period: ComparisonPeriod) => void;
  onTitleChange: (title: string) => void;
}) {
  const tint =
    accent === "green"
      ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300"
      : "bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300";
  return (
    <article className="flex min-h-[138px] flex-col justify-between rounded-xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-white/[0.03]">
      <div className="flex items-start justify-between gap-3">
        <EditableWidgetTitle value={title} onSave={onTitleChange} />
        <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${tint}`}>
          <Icon size={18} />
        </span>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-white">{value}</p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{caption}</p>
        </div>
        <select
          aria-label={`Period for ${title}`}
          value={period}
          onChange={(event) => onPeriodChange(event.target.value as ComparisonPeriod)}
          className="rounded-md border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
        >
          <option value="day">Today</option>
          <option value="week">This week</option>
          <option value="month">This month</option>
          <option value="year">This year</option>
        </select>
      </div>
    </article>
  );
}

function LeadTargetGauge({
  current,
  target,
  onTargetChange,
  title,
  onTitleChange,
}: {
  current: number;
  target: number;
  onTargetChange: (value: number) => void;
  title: string;
  onTitleChange: (title: string) => void;
}) {
  const { theme } = useTheme();
  const percent = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  const options = useMemo<ApexOptions>(
    () => ({
      chart: { type: "radialBar", sparkline: { enabled: true }, fontFamily: "inherit" },
      colors: [percent >= 100 ? "#12b76a" : "#00a6f4"],
      plotOptions: {
        radialBar: {
          startAngle: -100,
          endAngle: 100,
          hollow: { size: "62%" },
          track: { background: theme === "dark" ? "#303846" : "#edf1f5", strokeWidth: "100%", margin: 5 },
          dataLabels: {
            name: { show: true, offsetY: 26, color: theme === "dark" ? "#98a2b3" : "#667085", fontSize: "12px" },
            value: {
              show: true,
              offsetY: -12,
              color: theme === "dark" ? "#fff" : "#101828",
              fontSize: "28px",
              fontWeight: 700,
              formatter: () => `${percent}%`,
            },
          },
        },
      },
      stroke: { lineCap: "round" },
      labels: ["Annual target"],
    }),
    [percent, theme],
  );
  const gaugeSeries = useMemo(() => [percent], [percent]);
  return (
    <article className="flex min-w-0 flex-col rounded-xl border border-gray-200 bg-white shadow-theme-xs dark:border-gray-800 dark:bg-white/[0.03]">
      <header className="border-b border-gray-100 px-5 py-4 dark:border-gray-800">
        <EditableWidgetTitle value={title} onSave={onTitleChange} />
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Progress toward your annual lead goal</p>
      </header>
      <div className="flex flex-1 flex-col items-center justify-center px-5 pt-2 pb-5">
        <div className="h-[145px] w-full max-w-[300px] overflow-hidden">
          <Chart options={options} series={gaugeSeries} type="radialBar" height={210} />
        </div>
        <div className="text-center">
          <p className="text-sm font-semibold text-gray-900 dark:text-white">
            {current.toLocaleString()}{" "}
            <span className="font-normal text-gray-400">of {target ? target.toLocaleString() : "target not set"}</span>
          </p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {target
              ? `${Math.max(0, target - current).toLocaleString()} leads remaining`
              : "Set an annual goal to track progress"}
          </p>
        </div>
        <label className="mt-3 flex w-full max-w-[250px] items-center justify-between gap-3 text-xs text-gray-500 dark:text-gray-400">
          Annual goal
          <input
            aria-label="Annual lead generation target"
            type="number"
            min="0"
            value={target || ""}
            onChange={(event) => onTargetChange(Math.max(0, Number(event.target.value) || 0))}
            placeholder="e.g. 1000"
            className="w-28 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
          />
        </label>
      </div>
    </article>
  );
}

function PerformanceMonitor({
  leads,
  tasks,
  calls,
  title,
  onTitleChange,
  months,
  onMonthsChange,
}: {
  leads: AnalyticsRow[];
  tasks: AnalyticsRow[];
  calls: AnalyticsRow[];
  title: string;
  onTitleChange: (title: string) => void;
  months: number;
  onMonthsChange: (months: number) => void;
}) {
  const rows = Array.from({ length: months }, (_, index) => index - months + 1).map((offset) => ({
    month: shortMonth(offset),
    leads: leads.filter((row) => isInMonth(row.values.created_at, offset)).length,
    tasks: tasks.filter((row) => isInMonth(row.values.created_at, offset)).length,
    calls: calls.filter((row) => isInMonth(row.values.call_date, offset)).length,
  }));
  const chartOptions: ApexOptions = {
    chart: { type: "area", toolbar: { show: false }, zoom: { enabled: false }, animations: { enabled: true, speed: 350 } },
    colors: ["#0ea5e9", "#8b5cf6", "#10b981"],
    dataLabels: { enabled: false },
    stroke: { curve: "smooth", width: 3 },
    fill: { type: "gradient", gradient: { opacityFrom: 0.22, opacityTo: 0.03, stops: [0, 90, 100] } },
    markers: { size: 4, strokeWidth: 0, hover: { size: 6 } },
    xaxis: { categories: rows.map((row) => row.month), labels: { style: { colors: "#667085", fontSize: "12px" } }, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { min: 0, forceNiceScale: true, decimalsInFloat: 0, title: { text: "Records", style: { color: "#667085", fontSize: "11px", fontWeight: 400 } }, labels: { style: { colors: "#667085", fontSize: "11px" }, formatter: (value) => `${Math.round(value)}` } },
    grid: { borderColor: "#eaecf0", strokeDashArray: 4, padding: { left: 8, right: 12 } },
    legend: { position: "bottom", horizontalAlign: "left", fontSize: "12px", labels: { colors: "#667085" }, markers: { size: 4 }, itemMargin: { horizontal: 14 } },
    tooltip: { shared: true, intersect: false, y: { formatter: (value) => `${value} records` } },
    noData: { text: "No activity for this period", style: { color: "#667085", fontSize: "13px" } },
  };
  const chartSeries = [
    { name: "Leads", data: rows.map((row) => row.leads) },
    { name: "Tasks", data: rows.map((row) => row.tasks) },
    { name: "Calls", data: rows.map((row) => row.calls) },
  ];
  return (
    <article className="min-w-0 rounded-xl border border-gray-200 bg-white shadow-theme-xs dark:border-gray-800 dark:bg-white/[0.03]">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-800">
        <div className="min-w-0 flex-1">
          <EditableWidgetTitle value={title} onSave={onTitleChange} />
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">New leads, tasks, and calls by month</p>
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
          Range
          <select
            value={months}
            onChange={(event) => onMonthsChange(Number(event.target.value))}
            className="rounded-md border border-gray-200 bg-white px-2 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-900"
          >
            <option value={3}>3 months</option>
            <option value={6}>6 months</option>
            <option value={12}>12 months</option>
          </select>
        </label>
      </header>
      <div className="px-3 pb-2 pt-1">
        <Chart options={chartOptions} series={chartSeries} type="area" height={250} />
      </div>
    </article>
  );
}

function KpiCard({
  component,
  result,
  onEdit,
  onRemove,
  onComparisonChange,
}: {
  component: KpiComponent;
  result: ModuleResult;
  onEdit?: () => void;
  onRemove?: () => void;
  onComparisonChange: (period?: ComparisonPeriod) => void;
}) {
  const dataset = datasets.find((item) => item.key === component.module)!;
  const field = dataset.fields.find((item) => item.key === component.valueField);
  const title =
    component.operation === "count"
      ? dataset.label
      : `${component.operation === "sum" ? "Total" : "Average"} ${field?.label ?? "value"}`;
  const currentRows = component.comparisonPeriod
    ? periodRows(result.rows, component.module, component.comparisonPeriod)
    : result.rows;
  const previousRows = component.comparisonPeriod
    ? periodRows(result.rows, component.module, component.comparisonPeriod, true)
    : [];
  const currentValue = aggregate(currentRows, component.operation, component.valueField);
  const previousValue = aggregate(previousRows, component.operation, component.valueField);
  const change = previousValue ? ((currentValue - previousValue) / Math.abs(previousValue)) * 100 : null;
  return (
    <article className="flex min-h-[138px] flex-col justify-between rounded-xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-white/[0.03]">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold tracking-wide break-words text-gray-500 uppercase dark:text-gray-400">
          {component.title?.trim() || title}
        </p>
        <div className="flex shrink-0 gap-2 text-gray-400">
          {onEdit && (
            <button type="button" onClick={onEdit} aria-label="Edit KPI" className="p-1 hover:text-brand-600">
              <Pencil size={14} />
            </button>
          )}
          {onRemove && (
            <button type="button" onClick={onRemove} aria-label="Remove KPI" className="p-1 hover:text-error-600">
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-white">
            {result.failed ? "—" : formatMetric(currentValue, field?.format)}
          </p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {result.failed ? (
              "Data unavailable"
            ) : component.comparisonPeriod ? (
              <>
                {change !== null && (
                  <span className={change > 0 ? "text-emerald-600" : change < 0 ? "text-rose-600" : ""}>
                    {change > 0 ? "↑" : change < 0 ? "↓" : ""}
                    {Math.abs(change).toFixed(1)}% ·{" "}
                  </span>
                )}
                Previous {periodLabel[component.comparisonPeriod]} {formatMetric(previousValue, field?.format)}
              </>
            ) : (
              `${dataset.label} · ${currentRows.length} records`
            )}
          </p>
        </div>
        <select
          aria-label={`Compare ${dataset.label} KPI`}
          disabled={!onEdit}
          value={component.comparisonPeriod ?? ""}
          onChange={(event) => onComparisonChange((event.target.value || undefined) as ComparisonPeriod | undefined)}
          className="rounded-md border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
        >
          <option value="">All time</option>
          {Object.values(periodLabel).map((period) => (
            <option key={period} value={period}>
              vs previous {period}
            </option>
          ))}
        </select>
      </div>
    </article>
  );
}

function AnalyticsChart({
  component,
  result,
  compareResult,
  onEdit,
  onRemove,
}: {
  component: ChartComponent;
  result: ModuleResult;
  compareResult?: ModuleResult;
  onEdit?: () => void;
  onRemove?: () => void;
}) {
  const { theme } = useTheme();
  const dataset = datasets.find((item) => item.key === component.module)!;
  const groupField = dataset.fields.find((item) => item.key === component.field)!;
  const valueField = dataset.fields.find((item) => item.key === component.valueField);
  const groups = useMemo(() => {
    const collect = (rows: AnalyticsRow[]) => {
      const bucket = new Map<string, { total: number; count: number }>();
      rows.forEach((row) => {
        const label = valueLabel(row.values[component.field]);
        const current = bucket.get(label) ?? { total: 0, count: 0 };
        if (component.operation === "count") current.total += 1;
        else {
          const value = toNumber(row.values[component.valueField ?? ""]);
          if (value !== null) {
            current.total += value;
            current.count += 1;
          }
        }
        bucket.set(label, current);
      });
      return bucket;
    };
    const primary = collect(result.rows);
    if (!component.compareModule || !compareResult)
      return [...primary.entries()]
        .map(
          ([label, value]) =>
            [label, component.operation === "average" ? value.total / (value.count || 1) : value.total, 0] as [
              string,
              number,
              number,
            ],
        )
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15);
    const comparison = collect(compareResult.rows);
    const labels = [...new Set([...primary.keys(), ...comparison.keys()])];
    return labels
      .map((label) => {
        const a = primary.get(label),
          b = comparison.get(label);
        const value = (entry: typeof a) =>
          !entry ? 0 : component.operation === "average" ? entry.total / (entry.count || 1) : entry.total;
        return [label, value(a), value(b)] as [string, number, number];
      })
      .sort((a, b) => b[1] + b[2] - (a[1] + a[2]))
      .slice(0, 15);
  }, [
    component.field,
    component.operation,
    component.valueField,
    component.compareModule,
    result.rows,
    compareResult?.rows,
  ]);
  const pie = component.kind === "pie";
  const dark = theme === "dark";
  const lineColor = dark ? "#42bdff" : "#0077b6";
  const options = useMemo<ApexOptions>(
    () => ({
      chart: {
        type: component.kind === "column" ? "bar" : component.kind,
        toolbar: { show: false },
        fontFamily: "inherit",
        foreColor: dark ? "#98a2b3" : "#667085",
        background: "transparent",
      },
      theme: { mode: theme },
      labels: groups.map(([label]) => label),
      xaxis: { categories: groups.map(([label]) => label), labels: { rotate: -30, trim: true } },
      yaxis: {
        min: 0,
        forceNiceScale: true,
        title: { text: component.operation === "count" ? "Records" : valueField?.label },
      },
      plotOptions: {
        bar: {
          horizontal: component.kind === "bar",
          borderRadius: 4,
          columnWidth: "54%",
          barHeight: groups.length === 1 ? "25%" : "55%",
        },
      },
      dataLabels: { enabled: pie },
      legend: { position: pie ? "bottom" : "top", horizontalAlign: "left" },
      stroke: {
        curve: "smooth",
        width: component.kind === "line" ? 3 : 2,
        ...(component.kind === "line" ? { colors: [lineColor] } : {}),
      },
      markers: { size: component.kind === "line" ? 4 : 0, strokeColors: lineColor },
      fill: { opacity: component.kind === "area" ? 0.25 : 1 },
      colors:
        component.kind === "line"
          ? [lineColor]
          : ["#00a6f4", "#38c8b5", "#f4b740", "#ef6b73", "#8b7cf6", "#54a7e8", "#79c96b", "#df83bd"],
      grid: { borderColor: dark ? "#343b49" : "#e7ebf0" },
      tooltip: {
        y: {
          formatter: (value: number ) =>
            component.operation === "count"
              ? `${value} record${value === 1 ? "" : "s"}`
              : formatMetric(value, valueField?.format),
        },
      },
      noData: { text: result.failed ? "Data could not be loaded" : "No records to display" },
    }),
    [
      component.kind,
      component.operation,
      component.compareModule,
      valueField?.label,
      valueField?.format,
      dark,
      theme,
      groups,
      result.failed,
      pie,
      lineColor,
    ],
  );
  const series = useMemo(
    () =>
      pie
        ? groups.map(([, value]) => value)
        : component.compareModule
          ? [
              {
                name: datasets.find((item) => item.key === component.module)?.label ?? "Primary",
                data: groups.map(([, value]) => value),
              },
              {
                name: datasets.find((item) => item.key === component.compareModule)?.label ?? "Comparison",
                data: groups.map((group) => group[2] ?? 0),
              },
            ]
          : [
              {
                name: component.operation === "count" ? "Records" : (valueField?.label ?? "Value"),
                data: groups.map(([, value]) => value),
              },
            ],
    [pie, groups, component.compareModule, component.module, component.operation, valueField?.label],
  );
  const operationLabel =
    component.operation === "count"
      ? "Record count"
      : `${component.operation === "sum" ? "Sum" : "Average"} of ${valueField?.label}`;
  return (
    <article className="min-w-0 rounded-xl border border-gray-200 bg-white shadow-theme-xs dark:border-gray-800 dark:bg-white/[0.03]">
      <header className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-800">
        <div>
          <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
            {component.title?.trim() ||
              `${dataset.label}${component.compareModule ? ` vs ${datasets.find((item) => item.key === component.compareModule)?.label}` : ""} by ${groupField.key === "lead_source" ? "source" : groupField.label}`}
          </h3>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {operationLabel} ·{" "}
            {result.failed
              ? "Data unavailable"
              : `${dataset.label} · ${result.rows.length.toLocaleString()}${component.compareModule && compareResult ? ` · ${datasets.find((item) => item.key === component.compareModule)?.label} · ${compareResult.rows.length.toLocaleString()}` : ""}`}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              aria-label="Edit chart"
              title="Edit or rename chart"
              className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-brand-600 dark:hover:bg-white/5"
            >
              <Pencil size={15} />
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              aria-label="Remove chart"
              title="Remove chart"
              className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-error-600 dark:hover:bg-white/5"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </header>
      <div className="p-3">
        {groups.length && !result.failed ? (
          <Chart
            options={options}
            series={series}
            type={component.kind === "column" ? "bar" : component.kind}
            height={250}
          />
        ) : (
          <p className="py-24 text-center text-sm text-gray-500 dark:text-gray-400">
            {result.failed ? "Records could not be loaded. Refresh to try again." : "No records to display yet."}
          </p>
        )}
      </div>
    </article>
  );
}

type NewDashboardComponent = Omit<ChartComponent, "id"> | Omit<KpiComponent, "id">;
function AddComponentDialog({
  modules,
  initial,
  onClose,
  onSave,
}: {
  modules: ModuleKey[];
  initial?: DashboardComponent;
  onClose: () => void;
  onSave: (component: NewDashboardComponent) => void;
}) {
  const firstModule = modules[0] ?? "contacts";
  const [type, setType] = useState<"chart" | "kpi">(initial?.type ?? "chart");
  const [module, setModule] = useState<ModuleKey>(initial?.module ?? firstModule);
  const [title, setTitle] = useState(initial?.title ?? "");
  const dataset = datasets.find((item) => item.key === module)!;
  const dimensions = dataset.fields.filter((field) => field.kind === "dimension");
  const measures = dataset.fields.filter((field) => field.kind === "measure");
  const [field, setField] = useState(initial?.type === "chart" ? initial.field : (dimensions[0]?.key ?? ""));
  const [operation, setOperation] = useState<Operation>(initial?.operation ?? "count");
  const [valueField, setValueField] = useState(initial?.valueField ?? measures[0]?.key ?? "");
  const [kind, setKind] = useState<ChartKind>(initial?.type === "chart" ? initial.kind : "column");
  const [compareModule, setCompareModule] = useState<ModuleKey | "">(
    initial?.type === "chart" ? (initial.compareModule ?? "") : "",
  );
  const comparisonModules = modules.filter(
    (candidate) =>
      candidate !== module &&
      datasets
        .find((item) => item.key === candidate)
        ?.fields.some((item) => item.key === field && item.kind === "dimension"),
  );
  const changeModule = (next: ModuleKey) => {
    setModule(next);
    const nextDataset = datasets.find((item) => item.key === next)!;
    setField(nextDataset.fields.find((item) => item.kind === "dimension")?.key ?? "");
    const nextMeasure = nextDataset.fields.find((item) => item.kind === "measure")?.key ?? "";
    setValueField(nextMeasure);
    if (!nextMeasure) setOperation("count");
    if (
      compareModule === next ||
      !datasets
        .find((item) => item.key === compareModule)
        ?.fields.some(
          (item) =>
            item.key === (nextDataset.fields.find((entry) => entry.kind === "dimension")?.key ?? "") &&
            item.kind === "dimension",
        )
    )
      setCompareModule("");
  };
  const changeOperation = (next: Operation) => {
    setOperation(next);
    if (next !== "count" && !valueField) setValueField(measures[0]?.key ?? "");
  };
  const submit = () =>
    type === "kpi"
      ? onSave({ type, title: title.trim(), module, operation, ...(operation === "count" ? {} : { valueField }) })
      : onSave({
          type,
          title: title.trim(),
          module,
          field,
          kind,
          operation,
          ...(compareModule ? { compareModule } : {}),
          ...(operation === "count" ? {} : { valueField }),
        });
  return (
    <div
      className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-component-title"
        className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl dark:bg-gray-900"
      >
        <header className="flex items-center justify-between border-b border-gray-100 px-6 py-5 dark:border-gray-800">
          <div>
            <h2 id="add-component-title" className="text-lg font-semibold text-gray-900 dark:text-white">
              {initial ? "Edit component" : "Add component"}
            </h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Build or rename a KPI or chart from a workspace table.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-300"
          >
            <X size={18} />
          </button>
        </header>
        <div className="space-y-5 p-6">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
            Component name <span className="font-normal text-gray-500">(optional)</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={80}
              placeholder="Use the default name"
              className="mt-2 h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800"
            />
          </label>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Component type">
            <button
              type="button"
              aria-pressed={type === "chart"}
              onClick={() => setType("chart")}
              className={`rounded-lg border px-4 py-3 text-sm font-medium ${type === "chart" ? "border-brand-500 bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300" : "border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300"}`}
            >
              <BarChart3 className="mr-2 inline" size={16} />
              Chart
            </button>
            <button
              type="button"
              aria-pressed={type === "kpi"}
              onClick={() => setType("kpi")}
              className={`rounded-lg border px-4 py-3 text-sm font-medium ${type === "kpi" ? "border-brand-500 bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300" : "border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300"}`}
            >
              <Activity className="mr-2 inline" size={16} />
              KPI
            </button>
          </div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
            Table
            <select
              value={module}
              onChange={(event) => changeModule(event.target.value as ModuleKey)}
              className="mt-2 h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800"
            >
              {modules.map((item) => (
                <option key={item} value={item}>
                  {datasets.find((entry) => entry.key === item)?.label}
                </option>
              ))}
            </select>
          </label>
          {type === "chart" && (
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Group records by
              <select
                value={field}
                onChange={(event) => {
                  const next = event.target.value;
                  setField(next);
                  if (
                    !datasets
                      .find((item) => item.key === compareModule)
                      ?.fields.some((item) => item.key === next && item.kind === "dimension")
                  )
                    setCompareModule("");
                }}
                className="mt-2 h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800"
              >
                {dimensions.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {type === "chart" && (
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Compare with <span className="font-normal text-gray-400">(optional)</span>
              <select
                value={compareModule}
                onChange={(event) => {
                  const next = event.target.value as ModuleKey | "";
                  setCompareModule(next);
                  if (next) {
                    setOperation("count");
                    if (kind === "pie") setKind("column");
                  }
                }}
                className="mt-2 h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800"
              >
                <option value="">No comparison</option>
                {comparisonModules.map((item) => (
                  <option key={item} value={item}>
                    {datasets.find((entry) => entry.key === item)?.label}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs font-normal text-gray-400">
                Compares record counts by the same field, such as lead source across Leads and Contacts.
              </span>
            </label>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Measure
              <select
                value={operation}
                onChange={(event) => changeOperation(event.target.value as Operation)}
                className="mt-2 h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800"
              >
                <option value="count">Record count</option>
                {!compareModule && measures.length > 0 && (
                  <>
                    <option value="sum">Sum</option>
                    <option value="average">Average</option>
                  </>
                )}
              </select>
            </label>
            {operation !== "count" && (
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                Numeric field
                <select
                  value={valueField}
                  onChange={(event) => setValueField(event.target.value)}
                  className="mt-2 h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800"
                >
                  {measures.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {type === "chart" && (
            <div>
              <p className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">Chart style</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {chartTypes.map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={kind === value}
                    disabled={!!compareModule && value === "pie"}
                    onClick={() => setKind(value)}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${kind === value ? "border-brand-500 bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300" : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"}`}
                  >
                    <Icon size={16} />
                    {label}
                  </button>
                ))}
              </div>
              {compareModule && (
                <p className="mt-2 text-xs text-gray-400">
                  Pie charts show one series. Choose a bar, column, line, or area chart to compare modules.
                </p>
              )}
            </div>
          )}
        </div>
        <footer className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4 dark:border-gray-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600"
          >
            {initial ? "Save changes" : `Add ${type === "kpi" ? "KPI" : "chart"}`}
          </button>
        </footer>
      </section>
    </div>
  );
}

export default function Analytics() {
  const { t } = useTranslation();
  const { workspaceId = "" } = useParams();
  const { currentWorkspace } = useWorkspace();
  const { user } = useAuth();
  const [results, setResults] = useState<Record<ModuleKey, ModuleResult>>(emptyResults);
  const [components, setComponents] = useState<DashboardComponent[]>([]);
  const [componentsWorkspaceId, setComponentsWorkspaceId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [editingComponent, setEditingComponent] = useState<DashboardComponent | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const canCreate = hasPermission(user, "Analytics", "create");
  const canUpdate = hasPermission(user, "Analytics", "update");
  const canDelete = hasPermission(user, "Analytics", "delete");
  const trashStages = useMemo(
    () =>
      (["contact", "lead", "customer"] as ContactStage[]).filter((stage) =>
        hasPermission(user, stage === "contact" ? "Contacts" : stage === "lead" ? "Leads" : "Customers", "delete"),
      ),
    [user],
  );
  const availableModules = useMemo(
    () =>
      datasets
        .filter((dataset) =>
          dataset.key === "trash" ? trashStages.length > 0 : hasPermission(user, dataset.permission, "view"),
        )
        .map((dataset) => dataset.key),
    [trashStages, user],
  );
  const workspaceName = currentWorkspace?.id === workspaceId ? currentWorkspace.name : "Workspace";

  useEffect(() => {
    setComponents(loadSavedComponents(workspaceId, availableModules));
    setComponentsWorkspaceId(workspaceId);
  }, [availableModules, workspaceId]);
  useEffect(() => {
    if (!workspaceId || componentsWorkspaceId !== workspaceId) return;
    try {
      window.localStorage.setItem(storageKey(workspaceId), JSON.stringify(components));
    } catch {
      /* Components remain available for the current session. */
    }
  }, [components, componentsWorkspaceId, workspaceId]);

  const loadRecords = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    setError("");
    const loaded = emptyResults();
    const entries = await Promise.allSettled(
      availableModules.map(async (key) => [key, await loadDataset(key, workspaceId, trashStages)] as const),
    );
    let hasFailures = false;
    entries.forEach((entry, index) => {
      if (entry.status === "fulfilled") loaded[entry.value[0]] = { rows: entry.value[1], failed: false };
      else {
        const key = availableModules[index];
        if (key) loaded[key] = { rows: [], failed: true };
        hasFailures = true;
      }
    });
    if (hasFailures)
      setError("Some records could not be loaded. Refresh to retry; the remaining modules are still available.");
    setResults(loaded);
    setLoading(false);
  }, [availableModules, trashStages, workspaceId]);
  useEffect(() => {
    void loadRecords();
  }, [loadRecords, refreshKey]);

  const saveComponent = (component: NewDashboardComponent) => {
    if (editingComponent) {
      setComponents((current) =>
        current.map((item) =>
          item.id === editingComponent.id
            ? ({
                ...component,
                ...(item.type === "kpi" && component.type === "kpi"
                  ? { comparisonPeriod: component.comparisonPeriod ?? item.comparisonPeriod }
                  : {}),
                id: item.id,
              } as DashboardComponent)
            : item,
        ),
      );
      setEditingComponent(null);
    } else {
      setComponents((current) => [
        ...current,
        { ...component, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` } as DashboardComponent,
      ]);
    }
    setShowAdd(false);
  };
  const removeComponent = (id: string) => {
    if (canDelete) setComponents((current) => current.filter((item) => item.id !== id));
  };
  const editComponent = (component: DashboardComponent) => {
    if (canUpdate) {
      setEditingComponent(component);
      setShowAdd(true);
    }
  };
  const changeKpiComparison = (id: string, comparisonPeriod?: ComparisonPeriod) =>
    setComponents((current) =>
      current.map((item) => (item.id === id && item.type === "kpi" ? { ...item, comparisonPeriod } : item)),
    );
  const visibleComponents = components.filter(
    (component) =>
      availableModules.includes(component.module) &&
      (component.type !== "chart" || !component.compareModule || availableModules.includes(component.compareModule)),
  );
  const [leadGenerationTarget, setLeadGenerationTarget] = useState(0);
  const [revenueTarget, setRevenueTarget] = useState(0);
  const [widgetTitles, setWidgetTitles] = useState<Record<string, string>>({});
  const [widgetPeriods, setWidgetPeriods] = useState<Record<string, ComparisonPeriod>>({});
  const [monitorMonths, setMonitorMonths] = useState(3);
  const [widgetOrder, setWidgetOrder] = useState(["leads", "revenue", "revenueTarget", "leadTarget", "performance"]);
  const [layout, setLayout] = useState<string[]>([]);
  useEffect(() => {
    try {
      const ids: unknown = JSON.parse(localStorage.getItem(`yatzar.analytics.layout.${workspaceId}`) || "[]");
      setLayout(Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : []);
    } catch {
      setLayout([]);
    }
    setLeadGenerationTarget(Number(window.localStorage.getItem(`yatzar.analytics.lead-target.${workspaceId}`)) || 0);
    setRevenueTarget(Number(window.localStorage.getItem(`yatzar.analytics.revenue-target.${workspaceId}`)) || 0);
    try {
      const saved = JSON.parse(window.localStorage.getItem(`yatzar.analytics.widgets.v1.${workspaceId}`) || "{}") as {
        titles?: Record<string, string>;
        periods?: Record<string, ComparisonPeriod>;
        monitorMonths?: number;
        order?: string[];
      };
      setWidgetTitles(saved.titles ?? {});
      setWidgetPeriods(saved.periods ?? {});
      setMonitorMonths(saved.monitorMonths === 6 || saved.monitorMonths === 12 ? saved.monitorMonths : 3);
      const defaults = ["leads", "revenue", "revenueTarget", "leadTarget", "performance"];
      setWidgetOrder(
        saved.order?.length === defaults.length && defaults.every((id) => saved.order?.includes(id))
          ? saved.order
          : defaults,
      );
    } catch {
      setWidgetTitles({});
      setWidgetPeriods({});
      setMonitorMonths(3);
      setWidgetOrder(["leads", "revenue", "revenueTarget", "leadTarget", "performance"]);
    }
  }, [workspaceId]);
  const persistWidgetSettings = (
    titles: Record<string, string>,
    periods: Record<string, ComparisonPeriod>,
    months: number,
    order = widgetOrder,
  ) => {
    try {
      window.localStorage.setItem(
        `yatzar.analytics.widgets.v1.${workspaceId}`,
        JSON.stringify({ titles, periods, monitorMonths: months, order }),
      );
    } catch {
      /* Current session settings stay available if browser storage is full. */
    }
  };
  const saveWidgetTitle = (id: string, title: string) =>
    setWidgetTitles((current) => {
      const next = { ...current, [id]: title };
      persistWidgetSettings(next, widgetPeriods, monitorMonths);
      return next;
    });
  const saveWidgetPeriod = (id: string, period: ComparisonPeriod) =>
    setWidgetPeriods((current) => {
      const next = { ...current, [id]: period };
      persistWidgetSettings(widgetTitles, next, monitorMonths);
      return next;
    });
  const saveMonitorMonths = (months: number) => {
    setMonitorMonths(months);
    persistWidgetSettings(widgetTitles, widgetPeriods, months);
  };
  const displayTitle = (id: string, fallback: string) => widgetTitles[id] || fallback;
  const leadsPeriod = widgetPeriods.leads ?? "month";
  const revenuePeriod = widgetPeriods.revenue ?? "month";
  const leadsForPeriod = periodRows(results.leads.rows, "leads", leadsPeriod).length;
  const revenueForPeriod = periodRows(results.eventWebinars.rows, "eventWebinars", revenuePeriod).reduce(
    (sum, row) => sum + (toNumber(row.values.expected_revenue) ?? 0),
    0,
  );
  const fixedWidgetElements: Record<string, ReactNode> = {
    leads: (
      <MonthlyTargetCard
        title={displayTitle("leads", `Leads ${leadsPeriod === "day" ? "today" : `this ${leadsPeriod}`}`)}
        value={loading ? "—" : leadsForPeriod.toLocaleString()}
        caption={`New leads ${leadsPeriod === "day" ? "today" : `this ${leadsPeriod}`}`}
        icon={UsersRound}
        period={leadsPeriod}
        onPeriodChange={(period) => saveWidgetPeriod("leads", period)}
        onTitleChange={(title) => saveWidgetTitle("leads", title)}
      />
    ),
    revenue: (
      <MonthlyTargetCard
        title={displayTitle("revenue", `Revenue ${revenuePeriod === "day" ? "today" : `this ${revenuePeriod}`}`)}
        value={loading ? "—" : revenueForPeriod ? formatMetric(revenueForPeriod, "currency") : "—"}
        caption="Expected event revenue"
        icon={Activity}
        accent="green"
        period={revenuePeriod}
        onPeriodChange={(period) => saveWidgetPeriod("revenue", period)}
        onTitleChange={(title) => saveWidgetTitle("revenue", title)}
      />
    ),
    revenueTarget: (
      <article className="flex min-h-[138px] flex-col justify-between rounded-xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-white/[0.03]">
        <div className="flex items-start justify-between gap-3">
          <EditableWidgetTitle
            value={displayTitle("revenueTarget", "Revenue target · this year")}
            onSave={(title) => saveWidgetTitle("revenueTarget", title)}
          />
          <span className="flex size-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300">
            <Building2 size={18} />
          </span>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-white">
              {revenueTarget ? formatMetric(revenueTarget, "currency") : "—"}
            </p>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Actual sales total unavailable</p>
          </div>
          <input
            aria-label="Annual revenue target"
            type="number"
            min="0"
            value={revenueTarget || ""}
            onChange={(event) => {
              const value = Number(event.target.value) || 0;
              setRevenueTarget(value);
              window.localStorage.setItem(`yatzar.analytics.revenue-target.${workspaceId}`, String(value));
            }}
            placeholder="Set target"
            className="w-24 rounded-md border border-gray-200 bg-transparent px-2 py-1.5 text-xs dark:border-gray-700"
          />
        </div>
      </article>
    ),
    leadTarget: (
      <LeadTargetGauge
        title={displayTitle("leadTarget", "Lead generation target · this year")}
        onTitleChange={(title) => saveWidgetTitle("leadTarget", title)}
        current={
          results.leads.rows.filter((row) => {
            const date = new Date(String(row.values.created_at ?? ""));
            return !Number.isNaN(date.getTime()) && date.getFullYear() === new Date().getFullYear();
          }).length
        }
        target={leadGenerationTarget}
        onTargetChange={(value) => {
          setLeadGenerationTarget(value);
          window.localStorage.setItem(`yatzar.analytics.lead-target.${workspaceId}`, String(value));
        }}
      />
    ),
    performance: (
      <PerformanceMonitor
        title={displayTitle("performance", `Last ${monitorMonths} months performance monitor`)}
        onTitleChange={(title) => saveWidgetTitle("performance", title)}
        months={monitorMonths}
        onMonthsChange={saveMonitorMonths}
        leads={results.leads.rows}
        tasks={results.tasks.rows}
        calls={results.calls.rows}
      />
    ),
  };

  const metrics: Tile[] = [];
  const reports: Tile[] = [];
  const labels: Record<string, string> = {
    leads: "Leads",
    revenue: "Revenue",
    revenueTarget: "Revenue target",
    leadTarget: "Lead generation target",
    performance: "Performance monitor",
  };
  for (const id of widgetOrder) {
    const group = id === "performance" || id === "leadTarget" ? reports : metrics;
    group.push({ id, label: displayTitle(id, labels[id]), content: fixedWidgetElements[id] });
  }
  for (const component of visibleComponents) {
    const actions = {
      onEdit: canUpdate ? () => editComponent(component) : undefined,
      onRemove: canDelete ? () => removeComponent(component.id) : undefined,
    };
    const result = results[component.module];
    const label = component.title || datasets.find((item) => item.key === component.module)!.label;
    const id = "custom-" + component.id;
    if (component.type === "kpi") {
      metrics.push({
        id,
        label,
        content: (
          <KpiCard
            {...actions}
            component={component}
            result={result}
            onComparisonChange={(period) => changeKpiComparison(component.id, period)}
          />
        ),
      });
    } else {
      reports.push({
        id,
        label,
        content: (
          <AnalyticsChart
            {...actions}
            component={component}
            result={result}
            compareResult={component.compareModule ? results[component.compareModule] : undefined}
          />
        ),
      });
    }
  }
  const rank = (tile: Tile) => (layout.includes(tile.id) ? layout.indexOf(tile.id) : layout.length);
  for (const group of [metrics, reports]) group.sort((a, b) => rank(a) - rank(b));

  function reorder(from: string, to: string) {
    if (!canUpdate) return;
    const order = [...metrics, ...reports].map((item) => item.id);
    const start = order.indexOf(from),
      end = order.indexOf(to);
    if (start < 0 || end < 0 || start === end) return;
    order.splice(start, 1);
    order.splice(end, 0, from);
    const next = [...order, ...layout.filter((id) => !order.includes(id))];
    setLayout(next);
    try {
      localStorage.setItem(`yatzar.analytics.layout.${workspaceId}`, JSON.stringify(next));
    } catch {
      /* Session only */
    }
  }

  return (
    <>
      <PageMeta title="Analytics | Yatzar Operations" description="Workspace analytics across record modules" />
      <main className="space-y-3 pb-4">
        <header className="flex flex-wrap items-center justify-between gap-3 pb-1">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className="text-xl font-semibold text-gray-900 dark:text-white">
              {t("sidebar.items.analytics") || "Analytics"}
            </h1>
            <span className="truncate border-l border-gray-200 pl-3 text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
              {workspaceName}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              title="Refresh"
              aria-label="Refresh"
              disabled={loading}
              onClick={() => setRefreshKey((value) => value + 1)}
              className="flex size-9 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            </button>
            {canCreate && availableModules.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setEditingComponent(null);
                  setShowAdd(true);
                }}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600"
              >
                <Plus size={16} />
                Add component
              </button>
            )}
          </div>
        </header>
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-200 bg-warning-50 px-4 py-3 text-sm text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-300"
          >
            <span>{error}</span>
            <button type="button" onClick={() => setRefreshKey((value) => value + 1)} className="font-medium underline">
              Try again
            </button>
          </div>
        )}
        {loading ? (
          <div className="grid gap-3 sm:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-36 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-900" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            <AnalyticsGrid cards={metrics} editable={canUpdate} onMove={reorder} compact />
            <AnalyticsGrid cards={reports} editable={canUpdate} onMove={reorder} />
          </div>
        )}
      </main>
      {showAdd && (
        <AddComponentDialog
          modules={availableModules}
          initial={editingComponent ?? undefined}
          onClose={() => {
            setShowAdd(false);
            setEditingComponent(null);
          }}
          onSave={saveComponent}
        />
      )}
    </>
  );
}
