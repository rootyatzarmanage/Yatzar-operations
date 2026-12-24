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


class CreationAdjustment(BaseModel, extra="forbid"):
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
        if self.basis in {"tiers", "sku", "formats", "creation", "afterDiscount"} and self.value > 1:
            raise ValueError("Enter a percentage between 0 and 100.")
        if self.basis == "excess" and (self.metric in {"always", "subtotal"} or self.comparison not in {"gt", "gte"}):
            raise ValueError("Use a count above a threshold to charge per excess unit.")
        if self.basis == "matched" and self.metric in {"always", "subtotal"}:
            raise ValueError("Choose a count to charge per matching unit.")
        return self


class RateCardInput(BaseModel, extra="forbid"):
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
