"""Pure analytics functions — they take plain rows (dicts) so they are trivially testable."""
from collections import Counter, defaultdict
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

from .schemas import (Attrition, AttendanceStats, DepartmentStat, Headcount, LeaveUtilization, MonthlyCount,
                      PayrollCostPoint, PayrollSimulationRequest, PayrollSimulationResult)

TWO = Decimal("0.01")
ACTIVE = {"ACTIVE", "ONBOARDING"}


def paise_to_inr(paise: int) -> Decimal:
    return (Decimal(paise) / 100).quantize(TWO, rounding=ROUND_HALF_UP)


def pct(part: float, whole: float) -> float:
    return round(part * 100 / whole, 1) if whole else 0.0


def headcount(employees: list[dict], today: date) -> Headcount:
    status = Counter(e["status"] for e in employees)
    active = [e for e in employees if e["status"] in ACTIVE]
    tenure = [(today - e["joining_date"]).days / 365.25 for e in active]
    return Headcount(
        total=len(employees),
        active=status["ACTIVE"] + status["ONBOARDING"],
        onboarding=status["ONBOARDING"],
        inactive=status["INACTIVE"] + status["TERMINATED"],
        new_hires_30d=sum(1 for e in employees if e["joining_date"] >= today - timedelta(days=30)),
        average_tenure_years=round(sum(tenure) / len(tenure), 2) if tenure else 0.0,
    )


def department_distribution(employees: list[dict]) -> list[DepartmentStat]:
    active = [e for e in employees if e["status"] in ACTIVE]
    groups: dict[str, list[dict]] = defaultdict(list)
    for e in active:
        groups[e["department"] or "Unassigned"].append(e)
    out = []
    for dept, rows in sorted(groups.items(), key=lambda kv: -len(kv[1])):
        avg = sum(r["basic_salary"] for r in rows) // len(rows)
        out.append(DepartmentStat(department=dept, headcount=len(rows), share_percent=pct(len(rows), len(active)),
                                  avg_basic_salary=paise_to_inr(avg)))
    return out


def attendance_stats(records: list[dict], days: int) -> AttendanceStats:
    by_status = Counter(r["status"] for r in records)
    n = len(records)
    attended = by_status["PRESENT"] + by_status["LATE"] + by_status["HALF_DAY"] * 0.5
    worked = [r["work_minutes"] for r in records if r["status"] != "ABSENT"]
    daily: dict[str, Counter] = defaultdict(Counter)
    for r in records:
        daily[r["date"].isoformat()][r["status"]] += 1
    return AttendanceStats(
        period_days=days, records=n,
        attendance_rate=pct(attended, n), late_rate=pct(by_status["LATE"], n), absence_rate=pct(by_status["ABSENT"], n),
        avg_work_hours=round(sum(worked) / len(worked) / 60, 2) if worked else 0.0,
        total_overtime_hours=round(sum(r["overtime_minutes"] for r in records) / 60, 1),
        by_status=dict(by_status),
        daily=[{"date": d, **dict(c)} for d, c in sorted(daily.items())],
    )


def leave_utilization(balances: list[dict], pending: list[dict]) -> list[LeaveUtilization]:
    pend = Counter(p["leave_type"] for p in pending)
    agg: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for b in balances:
        agg[b["leave_type"]][0] += b["allocated"]
        agg[b["leave_type"]][1] += b["used"]
    return [LeaveUtilization(leave_type=t, allocated_days=a, used_days=u, utilization_percent=pct(u, a), pending_requests=pend[t])
            for t, (a, u) in sorted(agg.items())]


def _month(d: date) -> str:
    return f"{d.year}-{d.month:02d}"


def hiring_trends(employees: list[dict], today: date, months: int = 12) -> list[MonthlyCount]:
    keys = []
    y, m = today.year, today.month
    for _ in range(months):
        keys.append(f"{y}-{m:02d}")
        y, m = (y - 1, 12) if m == 1 else (y, m - 1)
    keys.reverse()
    hires = Counter(_month(e["joining_date"]) for e in employees)
    exits = Counter(_month(e["exit_date"]) for e in employees if e.get("exit_date"))
    return [MonthlyCount(month=k, hires=hires[k], exits=exits[k]) for k in keys]


def attrition(employees: list[dict], today: date, window_months: int = 12) -> Attrition:
    start = today - timedelta(days=round(window_months * 30.44))
    exited = [e for e in employees if e.get("exit_date") and start <= e["exit_date"] <= today]
    headcount_start = sum(1 for e in employees if e["joining_date"] <= start and (not e.get("exit_date") or e["exit_date"] > start))
    headcount_end = sum(1 for e in employees if e["status"] in ACTIVE)
    avg = (headcount_start + headcount_end) / 2
    return Attrition(window_months=window_months, exits=len(exited), average_headcount=avg,
                     attrition_rate_percent=pct(len(exited), avg),
                     exits_by_department=dict(Counter(e["department"] or "Unassigned" for e in exited)))


def payroll_cost(runs: list[dict]) -> list[PayrollCostPoint]:
    return [PayrollCostPoint(period=f"{r['period_year']}-{r['period_month']:02d}", status=r["status"], employees=r["employee_count"],
                             gross=paise_to_inr(r["total_gross"]), deductions=paise_to_inr(r["total_deductions"]), net=paise_to_inr(r["total_net"]))
            for r in sorted(runs, key=lambda r: (r["period_year"], r["period_month"]))]


def simulate_payroll(req: PayrollSimulationRequest) -> PayrollSimulationResult:
    increment = (req.current_monthly_gross_inr * req.increment_percent / 100).quantize(TWO, rounding=ROUND_HALF_UP)
    hires = sum((h.monthly_basic_inr * (1 + req.allowance_ratio) * h.count for h in req.new_hires), Decimal(0)).quantize(TWO, rounding=ROUND_HALF_UP)
    monthly = req.current_monthly_gross_inr + increment + hires
    return PayrollSimulationResult(projected_monthly_gross_inr=monthly, increment_cost_inr=increment, new_hire_cost_inr=hires,
                                   projected_period_cost_inr=(monthly * req.months).quantize(TWO), months=req.months,
                                   added_headcount=sum(h.count for h in req.new_hires))
