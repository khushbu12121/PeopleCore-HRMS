"""PeopleCore Workforce Analytics service (FastAPI). Docs at /docs."""
import os
from datetime import date

from fastapi import Depends, FastAPI, Header, HTTPException, Query

from . import analytics as an
from .repository import PostgresRepository, Repository, default_since
from .schemas import (Attrition, AttendanceStats, DepartmentStat, Headcount, Health, LeaveUtilization, MonthlyCount,
                      PayrollCostPoint, PayrollSimulationRequest, PayrollSimulationResult)

app = FastAPI(title="PeopleCore Workforce Analytics", version="1.0.0",
              description="Read-only workforce analytics derived from the PeopleCore database, plus a payroll what-if simulator.")

_repo = PostgresRepository()


def get_repo() -> Repository:
    return _repo


def get_today() -> date:
    return date.today()


def service_key(x_service_key: str | None = Header(default=None)) -> None:
    expected = os.getenv("ANALYTICS_SERVICE_KEY")
    if expected and x_service_key != expected:
        raise HTTPException(status_code=401, detail="Invalid service key")


@app.get("/health", response_model=Health, tags=["Health"])
def health(repo: Repository = Depends(get_repo)):
    return Health(status="ok", service="peoplecore-analytics", database="up" if repo.ping() else "down")


secured = [Depends(service_key)]


@app.get("/analytics/headcount", response_model=Headcount, tags=["Analytics"], dependencies=secured)
def headcount(repo: Repository = Depends(get_repo), today: date = Depends(get_today)):
    return an.headcount(repo.employees(), today)


@app.get("/analytics/departments", response_model=list[DepartmentStat], tags=["Analytics"], dependencies=secured)
def departments(repo: Repository = Depends(get_repo)):
    return an.department_distribution(repo.employees())


@app.get("/analytics/attendance", response_model=AttendanceStats, tags=["Analytics"], dependencies=secured)
def attendance(days: int = Query(30, ge=1, le=365), repo: Repository = Depends(get_repo)):
    return an.attendance_stats(repo.attendance(default_since(days)), days)


@app.get("/analytics/leave-utilization", response_model=list[LeaveUtilization], tags=["Analytics"], dependencies=secured)
def leave_utilization(year: int | None = Query(None, ge=2000, le=2100), repo: Repository = Depends(get_repo), today: date = Depends(get_today)):
    return an.leave_utilization(repo.leave_balances(year or today.year), repo.pending_leaves())


@app.get("/analytics/hiring-trends", response_model=list[MonthlyCount], tags=["Analytics"], dependencies=secured)
def hiring_trends(months: int = Query(12, ge=1, le=60), repo: Repository = Depends(get_repo), today: date = Depends(get_today)):
    return an.hiring_trends(repo.employees(), today, months)


@app.get("/analytics/attrition", response_model=Attrition, tags=["Analytics"], dependencies=secured)
def attrition(window_months: int = Query(12, ge=1, le=60), repo: Repository = Depends(get_repo), today: date = Depends(get_today)):
    return an.attrition(repo.employees(), today, window_months)


@app.get("/analytics/payroll-cost", response_model=list[PayrollCostPoint], tags=["Payroll"], dependencies=secured)
def payroll_cost(repo: Repository = Depends(get_repo)):
    return an.payroll_cost(repo.payroll_runs())


@app.post("/payroll/simulate", response_model=PayrollSimulationResult, tags=["Payroll"], dependencies=secured)
def simulate(req: PayrollSimulationRequest):
    return an.simulate_payroll(req)
