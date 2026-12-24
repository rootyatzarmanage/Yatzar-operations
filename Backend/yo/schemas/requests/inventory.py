import math
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, EmailStr, Field, StringConstraints, model_validator
from typing_extensions import Annotated


ColumnValue = Annotated[str, StringConstraints(max_length=2000)] | float | bool
ColumnValues = dict[str, ColumnValue]
DiscountRow = tuple[int, float] | tuple[int, float, ColumnValues]


class InventoryFolderInput(BaseModel):
    parent_id: UUID | None = None
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class InventoryFileMoveInput(BaseModel):
    folder_id: UUID | None


class InventoryFileRenameInput(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]


class InventoryFileFavouriteInput(BaseModel):
    favourite: bool


class InventoryColumn(BaseModel):
    key: str = Field(pattern=r"^[a-zA-Z][a-zA-Z0-9_-]{0,55}$")
    label: str = Field(min_length=1, max_length=80)
    type: Literal["text", "number", "percent", "yesno", "date", "status"]
    showInPricing: bool = True


class InventoryColumnsInput(BaseModel):
    columns: list[InventoryColumn] = Field(max_length=40)
    title: str | None = Field(default=None, min_length=1, max_length=80)


class ProductInput(BaseModel):
    id: UUID
    name: str = Field(min_length=1, max_length=150)
    model: str = Field(default="", max_length=150)
    category: str = Field(default="", max_length=150)
    description: str = Field(default="", max_length=3000)
    q1: Literal["Y", "N"] = "N"
    q2: Literal["Y", "N"] = "N"
    skus: int = Field(default=1, ge=0, le=100000)
    formats: int = Field(default=0, ge=0, le=1000)
    active: bool = True
    extra: ColumnValues = Field(default_factory=dict, max_length=40)


class TemplateInput(BaseModel):
    show_pricing: bool | None = None
    code: str = Field(pattern=r"^[A-Z0-9][A-Z0-9_-]{0,23}$")
    name: str = Field(min_length=1, max_length=150)
    stage: Literal["Enquiry", "Proposal", "Order", "Delivery", "Go-live", "Account"]
    kind: Literal["doc", "email"]
    subject: str = Field(default="", max_length=500)
    body: str = Field(min_length=1, max_length=120000)
    versioned: bool = True
    fy: bool = False
    internal: bool = False
    params: list[str] = Field(default_factory=list, max_length=40)
    defaults: dict[str, str] = Field(default_factory=dict, max_length=100)
    expected_version: int = Field(default=0, ge=0)


class HostingPlan(BaseModel):
    enabled: bool = True
    name: str = Field(min_length=1, max_length=100)
    max: int = Field(ge=1)
    onb: float = Field(ge=0, allow_inf_nan=False)
    host: float = Field(ge=0, allow_inf_nan=False)
    per: float = Field(ge=0, allow_inf_nan=False)
    extra: ColumnValues = Field(default_factory=dict, max_length=40)


class OptionalUnit(BaseModel, extra="forbid"):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    quantity: Literal["manual", "order", "products", "skus", "extraSkus", "formats", "years", "months"] = "manual"


class OptionalItem(BaseModel):
    enabled: bool = True
    k: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,40}$")
    name: str = Field(min_length=1, max_length=100)
    rate: float = Field(ge=0, allow_inf_nan=False)
    unit: str = Field(max_length=100)
    extra: ColumnValues = Field(default_factory=dict, max_length=40)


FormulaText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class PricingFormulaColumn(BaseModel, extra="forbid"):
    key: Annotated[str, StringConstraints(pattern=r"^COL_[A-Z0-9][A-Z0-9_]{0,31}$")]
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    formula: FormulaText
    apply: Literal["reference", "add", "subtract"] = "reference"


PricingName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
PricingGroupKey = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{0,39}$")]
PricingInputKey = Annotated[str, StringConstraints(pattern=r"^INPUT_[A-Z0-9][A-Z0-9_]{0,31}$")]
PricingConditionKey = Annotated[str, StringConstraints(pattern=r"^COND_[A-Z0-9][A-Z0-9_]{0,31}$")]
PricingRuleKey = Literal[
    "Simple", "Standard", "Complex", "sku", "formats", "volume", "express", "existing",
    "onboarding", "hosting", "term", "gst", "optional", "creationTotal",
]


class PricingInput(BaseModel, extra="forbid"):
    key: PricingInputKey
    name: PricingName
    value: float = Field(allow_inf_nan=False)


class PricingCondition(BaseModel, extra="forbid"):
    key: PricingConditionKey
    name: PricingName
    formula: FormulaText


class PricingGroup(BaseModel, extra="forbid"):
    key: PricingGroupKey
    name: PricingName


class CreationAdjustment(BaseModel, extra="forbid"):
    conditionKey: PricingConditionKey | None = None
    groupKey: PricingGroupKey | None = None
    formula: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=512)] | None = None
    signedFormula: bool = False
    metric: Literal["always", "products", "skus", "extraSkus", "formats", "productSkus", "subtotal"] = "always"
    comparison: Literal["gt", "gte", "eq", "lt", "lte"] = "gt"
    threshold: int = Field(default=0, ge=0)

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    enabled: bool = True
    operation: Literal["add", "subtract"]
    basis: Literal["tiers", "sku", "formats", "creation", "afterDiscount", "product", "extraSku", "format", "order", "matched", "excess"]
    value: float = Field(ge=0, allow_inf_nan=False)

    @model_validator(mode="after")
    def validate_percentage(self):
        if self.signedFormula:
            if not self.formula:
                raise ValueError("Enter an adjustment formula.")
            return self
        if self.formula and len(self.formula) > 500:
            raise ValueError("Use at most 500 characters in the formula.")
        if self.basis in {"tiers", "sku", "formats", "creation", "afterDiscount"} and self.value > 1:
            raise ValueError("Enter a percentage between 0 and 100.")
        if self.basis == "excess" and (self.metric in {"always", "subtotal"} or self.comparison not in {"gt", "gte"}):
            raise ValueError("Use a count above a threshold to charge per excess unit.")
        if self.basis == "matched" and self.metric in {"always", "subtotal"}:
            raise ValueError("Choose a count to charge per matching unit.")
        return self


class PricingPreset(BaseModel, extra="forbid"):
    key: Annotated[str, StringConstraints(pattern=r"^preset_[a-z0-9_]{1,32}$")]
    name: PricingName
    rule: PricingRuleKey
    formula: FormulaText
    signed: bool = False


class OrderTabField(BaseModel, extra="forbid"):
    key: Annotated[str, StringConstraints(pattern=r"^ROW_[A-Z0-9][A-Z0-9_]{0,31}$")]
    label: PricingName
    type: Literal["text", "number", "percent", "date", "status", "yesno"]


class OrderTabRow(BaseModel, extra="forbid"):
    key: str = Field(min_length=1, max_length=64)
    enabled: bool = True
    values: ColumnValues = Field(default_factory=dict, max_length=20)


class CustomOrderTab(BaseModel, extra="forbid"):
    groupKey: PricingGroupKey | None = None
    key: Annotated[str, StringConstraints(pattern=r"^tab_[a-z0-9_]{1,32}$")]
    name: PricingName
    enabled: bool = False
    target: Literal["volume", "creation", "onboarding", "hosting", "optional"] = "creation"
    selection: Literal["all", "highest", "lowest"] = "all"
    customerQuantity: bool = False
    fields: list[OrderTabField] = Field(default_factory=list, max_length=20)
    rows: list[OrderTabRow] = Field(default_factory=list, max_length=100)
    condition: FormulaText = "1"
    priority: FormulaText | None = None
    formula: FormulaText = "0"

    @model_validator(mode="after")
    def validate_rows(self):
        fields = {field.key: field.type for field in self.fields}
        if "ROW_SELECTED_QUANTITY" in fields:
            raise ValueError("The selected quantity field comes from customer pricing.")
        if len(fields) != len(self.fields) or len({row.key for row in self.rows}) != len(self.rows):
            raise ValueError("Use unique order tab field and row identifiers.")
        if self.customerQuantity and self.target != "optional":
            raise ValueError("Customer quantities apply to optional items.")
        if self.selection != "all" and not self.priority:
            raise ValueError("Enter a ranking formula for the order tab.")
        for row in self.rows:
            for key, value in row.values.items():
                kind = fields.get(key)
                if kind in {"number", "percent"} and (type(value) not in (int, float) or not math.isfinite(value)):
                    raise ValueError("Use numeric values in numeric order tab fields.")
                if kind in {"status", "yesno"} and type(value) is not bool:
                    raise ValueError("Use a checkbox value in yes/no order tab fields.")
                if kind in {"text", "date"} and not isinstance(value, str):
                    raise ValueError("Use text values in text and date fields.")
                if kind is None:
                    raise ValueError("Remove values for deleted order tab fields.")
        return self


class OrderPricingFieldOverride(BaseModel, extra="forbid"):
    name: PricingName | None = None
    formula: FormulaText | None = None
    hidden: bool = False


class RateCardInput(BaseModel, extra="forbid"):
    signedPricingRules: list[PricingRuleKey] = Field(default_factory=list, max_length=14)
    disabledPricingRules: list[PricingRuleKey] = Field(default_factory=list, max_length=14)
    hiddenPricingInputs: list[
        Literal[
            "tier_simple", "tier_standard", "tier_complex", "inclSku", "sku", "existing", "change",
            "batch", "validity", "payDays", "gst", "fmtPct", "expressPct", "renewCap",
        ]
    ] = Field(default_factory=list, max_length=14)
    pricingRuleConditions: dict[PricingRuleKey, FormulaText] = Field(default_factory=dict)
    pricingFieldOverrides: dict[
        Literal[
            "PRODUCT_COUNT", "SKU_COUNT", "EXTRA_SKUS", "FORMAT_COUNT", "TIER_TOTAL", "SKU_TOTAL",
            "FORMAT_TOTAL", "CREATION_SUBTOTAL", "VOLUME_ADJUSTMENT", "AFTER_VOLUME", "EXPRESS_AMOUNT",
            "EXISTING_FILES", "EXISTING_AMOUNT", "CREATION_BASE",
        ],
        OrderPricingFieldOverride,
    ] = Field(default_factory=dict)
    customOrderTabs: list[CustomOrderTab] = Field(default_factory=list, max_length=12)
    pricingPresets: list[PricingPreset] = Field(default_factory=list, max_length=50)
    pricingFormulas: dict[PricingRuleKey, FormulaText] = Field(default_factory=dict)
    formulaColumns: list[PricingFormulaColumn] = Field(default_factory=list, max_length=30)
    pricingInputs: list[PricingInput] = Field(default_factory=list, max_length=30)
    pricingConditions: list[PricingCondition] = Field(default_factory=list, max_length=30)
    pricingGroups: list[PricingGroup] | None = Field(default=None, min_length=1, max_length=20)
    pricingRuleGroups: dict[PricingRuleKey, PricingGroupKey] = Field(default_factory=dict)
    pricingRateSources: dict[PricingRuleKey, PricingInputKey] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_pricing_configuration(self):
        for rows in (self.formulaColumns, self.pricingInputs, self.pricingConditions, self.pricingGroups or [], self.customOrderTabs, self.pricingPresets):
            if len({row.key for row in rows}) != len(rows):
                raise ValueError("Pricing configuration requires unique identifiers.")
        inputs = {row.key: row.value for row in self.pricingInputs}
        groups = {row.key for row in self.pricingGroups} if self.pricingGroups else {
            "tiers", "creation", "onboarding", "hosting", "tax", "optional"
        }
        conditions = {row.key for row in self.pricingConditions}
        if any(key not in groups for key in self.pricingRuleGroups.values()):
            raise ValueError("Choose an existing pricing group.")
        if any(tab.groupKey and tab.groupKey not in groups for tab in self.customOrderTabs):
            raise ValueError("Choose an existing order tab pricing group.")
        if any(rule.groupKey and rule.groupKey not in groups for rule in self.adjustments):
            raise ValueError("Choose an existing adjustment group.")
        if any(rule.conditionKey and rule.conditionKey not in conditions for rule in self.adjustments):
            raise ValueError("Choose an existing pricing condition.")
        valid_sources = {"Simple", "Standard", "Complex", "sku", "formats", "express", "existing", "gst"}
        for rule, source in self.pricingRateSources.items():
            if rule not in valid_sources or source not in inputs:
                raise ValueError("Choose an existing numeric rate source.")
            if inputs[source] < 0 or (rule in {"formats", "express", "gst"} and inputs[source] > 1):
                raise ValueError("Use a nonnegative rate, or a decimal from 0 to 1 for percentages.")
        return self

    adjustmentOperations: dict[
        Literal["sku", "formats", "volume", "express", "existing", "onboarding", "hosting", "term", "optional"],
        Literal["add", "subtract"],
    ] = Field(default_factory=dict)
    tierBases: dict[Literal["Simple", "Standard", "Complex"], Literal["product", "skus", "formats"]] = Field(default_factory=dict)
    skuMode: Literal["excess", "all", "once"] = "excess"
    formatBase: Literal["tiers", "tiersAndSkus", "sku", "Simple", "Standard", "Complex"] = "tiers"
    volumeBase: Literal["creation", "tiers", "tiersAndSkus", "sku", "formats"] = "creation"
    expressBase: Literal["afterDiscount", "creation", "tiers", "sku", "formats"] = "afterDiscount"
    existingBase: Literal["files", "products", "order"] = "files"
    onboardingBase: Literal["order", "products"] = "order"
    hostingBase: Literal["plan", "flat", "products", "combined"] = "plan"
    termBase: Literal["gross", "annual"] = "gross"
    optionalBase: Literal["unit", "manual", "order", "products", "skus", "extraSkus", "formats", "years", "months"] = "unit"
    adjustments: list[CreationAdjustment] = Field(default_factory=list, max_length=30)
    enabled: bool = True
    version: str = Field(min_length=1, max_length=40)
    date: str = Field(max_length=20)
    tiers: dict[Literal["Simple", "Standard", "Complex"], float] = Field(min_length=3, max_length=3)
    inclSku: int = Field(ge=0)
    sku: float = Field(ge=0)
    fmtPct: float = Field(ge=0, le=1)
    expressOn: bool = True
    existingOn: bool = True
    expressPct: float = Field(ge=0, le=1)
    existing: float = Field(ge=0)
    change: float = Field(ge=0)
    gst: float = Field(ge=0, le=1)
    batch: int = Field(ge=1)
    validity: int = Field(ge=1)
    payDays: int = Field(ge=1)
    renewCap: float = Field(ge=0, le=1)
    extra: ColumnValues = Field(default_factory=dict, max_length=40)


class RateInput(RateCardInput):
    optionalUnits: list[OptionalUnit] = Field(default_factory=list, max_length=100)
    groupsEnabled: dict[Literal["plans", "years", "vol", "optional"], bool] = Field(default_factory=dict)
    plans: list[HostingPlan] = Field(default_factory=list, max_length=30)
    vol: list[DiscountRow] = Field(default_factory=list, max_length=30)
    years: list[DiscountRow] = Field(default_factory=list, max_length=30)
    optional: list[OptionalItem] = Field(default_factory=list, max_length=50)


class DisabledRateCard(BaseModel, extra="forbid"):
    enabled: Literal[False]


class SaveRateCard(BaseModel):
    group: Literal["rate"]
    rate: RateCardInput | DisabledRateCard


class SaveHostingPlans(BaseModel):
    group: Literal["plans"]
    enabled: bool
    rows: list[HostingPlan] = Field(max_length=30)


class SaveDiscounts(BaseModel):
    group: Literal["years", "vol"]
    enabled: bool
    rows: list[DiscountRow] = Field(max_length=30)


class SaveOptionalItems(BaseModel):
    optionalUnits: list[OptionalUnit] | None = Field(default=None, max_length=100)
    group: Literal["optional"]
    enabled: bool
    rows: list[OptionalItem] = Field(max_length=50)


OrderOptionInput = Annotated[
    SaveRateCard | SaveHostingPlans | SaveDiscounts | SaveOptionalItems,
    Field(discriminator="group"),
]


SettingValue = Annotated[str, StringConstraints(max_length=1000)] | bool


class InventorySettingsInput(BaseModel):
    company: dict[str, SettingValue] | None = Field(default=None, max_length=45)
    rate: RateInput | None = None


ProgressKey = Annotated[str, StringConstraints(pattern=r"^[a-z0-9_-]{1,40}$")]
ProgressLabel = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
ProgressTemplateCode = Annotated[str, StringConstraints(pattern=r"^[A-Z0-9][A-Z0-9_-]{0,23}$")]


class ProgressItemInput(BaseModel):
    id: ProgressKey
    label: ProgressLabel
    template: ProgressTemplateCode | None = None
    completion_template: ProgressTemplateCode | None = None
    invoice_milestone: Literal["M1", "M2", "M3"] | None = None
    optional: bool = False
    initially_complete: bool = False
    show_note: bool = True

    @model_validator(mode="after")
    def check_completion_template(self):
        if self.invoice_milestone and not self.completion_template:
            raise ValueError("Choose an automatic completion template for the invoice milestone.")
        return self


class ProgressStageInput(BaseModel):
    id: ProgressKey
    label: ProgressLabel
    steps: list[ProgressItemInput] = Field(max_length=100)


class ProgressOutcomeInput(BaseModel):
    # Existing customer records use the original outcome label as the ID.
    id: ProgressLabel
    label: ProgressLabel


class InventoryProgressInput(BaseModel):
    revision: int = Field(ge=0)
    stages: list[ProgressStageInput] = Field(max_length=30)
    outcomes: list[ProgressOutcomeInput] = Field(max_length=50)
    batch_step: ProgressKey | None = None
    go_live_step: ProgressKey | None = None
    note_label: ProgressLabel = "Note"
    optional_label: ProgressLabel = "Not applicable"
    delivered_label: ProgressLabel = "Delivered batches"
    approved_label: ProgressLabel = "Approved batches"
    outcome_label: ProgressLabel = "Outcome"

    @model_validator(mode="after")
    def check_workflow(self):
        step_ids = [step.id for stage in self.stages for step in stage.steps]
        if len(step_ids) > 100:
            raise ValueError("A workflow can contain up to 100 checklist items.")
        for ids in ([stage.id for stage in self.stages], step_ids, [outcome.id for outcome in self.outcomes]):
            if len(set(ids)) != len(ids):
                raise ValueError("Workflow stages, checklist items, and outcomes must have unique IDs.")
        if any(key is not None and key not in step_ids for key in (self.batch_step, self.go_live_step)):
            raise ValueError("Batch tracking and the go-live date must use a checklist item in the workflow.")
        return self


class PricingOptions(BaseModel):
    onboardingPlan: str = Field(default="", max_length=100)
    termDiscounts: dict[Annotated[str, Field(pattern=r"^[1-9]\d{0,2}$")], Annotated[float, Field(ge=0, le=1)]] = Field(default_factory=dict, max_length=100)
    autoPlan: bool = False
    plan: str = Field(max_length=100)
    years: int = Field(ge=1, le=100)
    express: bool
    existing: int = Field(ge=0, le=100000)
    optional: dict[str, Annotated[int, Field(ge=0, le=100000)]] = Field(max_length=50)
    customOptional: dict[Annotated[str, Field(max_length=101)], Annotated[int, Field(ge=1, le=100000)]] = Field(default_factory=dict, max_length=1200)


class WorkflowStep(BaseModel):
    done: bool = False
    na: bool = False
    date: str = Field(default="", pattern=r"^(?:[0-9]{4}-[0-9]{2}-[0-9]{2})?$")
    note: str = Field(default="", max_length=3000)


class DeliveryBatches(BaseModel):
    delivered: int = Field(ge=0, le=100000)
    approved: int = Field(ge=0, le=100000)


class InventoryProfileInput(BaseModel):
    version: int = Field(ge=0)
    fields: dict[str, str] = Field(max_length=50)
    params: dict[str, str] = Field(max_length=100)
    products: list[ProductInput] = Field(max_length=500)
    options: PricingOptions
    steps: dict[str, WorkflowStep]
    batches: DeliveryBatches
    outcome: str = Field(max_length=100)
    outcome_label: str = Field(default="", max_length=100)


class IssueDocumentInput(BaseModel):
    id: UUID
    code: str = Field(pattern=r"^[A-Z0-9][A-Z0-9_-]{0,23}$")
    name: str = Field(min_length=1, max_length=150)
    template_version: int = Field(ge=1)
    versioned: bool = True
    fy: bool = False
    new_reference: bool = False
    html: str = Field(min_length=1, max_length=500000)
    meta: dict[str, str] = Field(default_factory=dict, max_length=5)


DocumentStatus = Literal["Issued", "Sent", "Signed", "Accepted", "Paid", "Superseded", "Void"]


class DocumentStatusInput(BaseModel):
    status: DocumentStatus


class InventoryMailInput(BaseModel):
    id: UUID
    mode: Literal["send", "schedule", "draft"]
    sender: Literal["workspace", "user", "manual"]
    template_code: str | None = Field(default=None, pattern=r"^[A-Z0-9][A-Z0-9_-]{0,23}$")
    manual_from: EmailStr | None = None
    to_emails: list[EmailStr] = Field(default_factory=list, max_length=100)
    cc_emails: list[EmailStr] = Field(default_factory=list, max_length=100)
    bcc_emails: list[EmailStr] = Field(default_factory=list, max_length=100)
    subject: str = Field(default="", max_length=500, pattern=r"^[^\r\n]*$")
    html: str = Field(default="", max_length=200000)
    attachment_ids: list[UUID] = Field(default_factory=list, max_length=12)
    document_codes: list[Annotated[str, StringConstraints(pattern=r"^[A-Z0-9][A-Z0-9_-]{0,23}$")]] = Field(default_factory=list, max_length=12)
    scheduled_at: AwareDatetime | None = None


class InventoryBatchMessage(BaseModel):
    record_id: UUID
    mail: InventoryMailInput
    issue_documents: list[IssueDocumentInput] = Field(default_factory=list, max_length=12)


class InventoryBatchMailInput(BaseModel):
    messages: list[InventoryBatchMessage] = Field(min_length=1, max_length=100)
