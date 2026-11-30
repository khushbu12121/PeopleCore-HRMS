from datetime import date
from decimal import Decimal
from pydantic import BaseModel, Field, field_validator


class Health(BaseModel):
    status: str
    service: str
    database: str


class Headcount(BaseModel):
    total: int
    active: int
    onboarding: int
    inactive: int
    new_hires_30d: int
    average_tenure_years: float


class DepartmentStat(BaseModel):
    department: str
    headcount: int
    share_percent: float
    avg_basic_salary: Decimal = Field(description="INR, rounded to 2dp")


class AttendanceStats(BaseModel):
    period_days: int
    records: int
    attendance_rate: float
    late_rate: float
    absence_rate: float
    avg_work_hours: float
    total_overtime_hours: float
    by_status: dict[str, int]
    daily: list[dict]


class LeaveUtilization(BaseModel):
    leave_type: str
    allocated_days: int
    used_days: int
    utilization_percent: float
    pending_requests: int


class MonthlyCount(BaseModel):
    month: str
    hires: int
    exits: int


class Attrition(BaseModel):
    window_months: int
    exits: int
    average_headcount: float
    attrition_rate_percent: float
    exits_by_department: dict[str, int]


class PayrollCostPoint(BaseModel):
    period: str
    status: str
    employees: int
    gross: Decimal
    deductions: Decimal
    net: Decimal


class HireScenario(BaseModel):
    department: str = Field(min_length=1)
    count: int = Field(ge=1, le=500)
    monthly_basic_inr: Decimal = Field(gt=0, le=Decimal("10000000"))


class PayrollSimulationRequest(BaseModel):
    """What-if projection of monthly payroll cost."""
    current_monthly_gross_inr: Decimal = Field(ge=0)
    increment_percent: Decimal = Field(default=Decimal("0"), ge=0, le=100)
    new_hires: list[HireScenario] = Field(default_factory=list, max_length=50)
    allowance_ratio: Decimal = Field(default=Decimal("0.5"), ge=0, le=5, description="Allowances as a multiple of basic")
    months: int = Field(default=12, ge=1, le=36)
    effective_from: date | None = None

    @field_validator("increment_percent", "current_monthly_gross_inr")
    @classmethod
    def two_dp(cls, v: Decimal) -> Decimal:
        return v.quantize(Decimal("0.01"))


class PayrollSimulationResult(BaseModel):
    projected_monthly_gross_inr: Decimal
    increment_cost_inr: Decimal
    new_hire_cost_inr: Decimal
    projected_period_cost_inr: Decimal
    months: int
    added_headcount: int
