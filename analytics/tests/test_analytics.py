from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from app import analytics as an
from app.main import app, get_repo, get_today

TODAY = date(2026, 11, 30)


class FakeRepo:
    def ping(self): return True
    def employees(self):
        return [
            {"status": "ACTIVE", "joining_date": date(2022, 1, 10), "exit_date": None, "basic_salary": 5000000, "department": "Engineering"},
            {"status": "ACTIVE", "joining_date": date(2026, 11, 20), "exit_date": None, "basic_salary": 3000000, "department": "Engineering"},
            {"status": "ONBOARDING", "joining_date": date(2026, 11, 25), "exit_date": None, "basic_salary": 4000000, "department": "Sales"},
            {"status": "INACTIVE", "joining_date": date(2023, 3, 1), "exit_date": date(2026, 6, 15), "basic_salary": 3500000, "department": "Sales"},
        ]
    def attendance(self, since):
        return [
            {"date": date(2026, 11, 27), "status": "PRESENT", "work_minutes": 540, "overtime_minutes": 0},
            {"date": date(2026, 11, 27), "status": "LATE", "work_minutes": 500, "overtime_minutes": 0},
            {"date": date(2026, 11, 27), "status": "ABSENT", "work_minutes": 0, "overtime_minutes": 0},
            {"date": date(2026, 11, 28), "status": "HALF_DAY", "work_minutes": 240, "overtime_minutes": 0},
            {"date": date(2026, 11, 28), "status": "PRESENT", "work_minutes": 660, "overtime_minutes": 120},
        ]
    def leave_balances(self, year):
        return [{"leave_type": "Annual Leave", "allocated": 18, "used": 9}, {"leave_type": "Annual Leave", "allocated": 18, "used": 0}]
    def pending_leaves(self): return [{"leave_type": "Annual Leave"}]
    def payroll_runs(self):
        return [{"period_year": 2026, "period_month": 10, "status": "PAID", "employee_count": 3,
                 "total_gross": 12345678, "total_deductions": 2345678, "total_net": 10000000}]


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("ANALYTICS_SERVICE_KEY", raising=False)

    app.dependency_overrides[get_repo] = lambda: FakeRepo()
    app.dependency_overrides[get_today] = lambda: TODAY

    yield TestClient(app)

    app.dependency_overrides.clear()

def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json() == {"status": "ok", "service": "peoplecore-analytics", "database": "up"}


def test_headcount(client):
    body = client.get("/analytics/headcount").json()
    assert body["total"] == 4 and body["active"] == 3 and body["onboarding"] == 1 and body["inactive"] == 1
    assert body["new_hires_30d"] == 2


def test_department_distribution(client):
    body = client.get("/analytics/departments").json()
    eng = next(d for d in body if d["department"] == "Engineering")
    assert eng["headcount"] == 2 and eng["share_percent"] == 66.7
    assert Decimal(eng["avg_basic_salary"]) == Decimal("40000.00")


def test_attendance_stats(client):
    body = client.get("/analytics/attendance?days=7").json()
    # (2 present + 1 late + 0.5 half) / 5
    assert body["attendance_rate"] == 70.0 and body["absence_rate"] == 20.0
    assert body["total_overtime_hours"] == 2.0 and len(body["daily"]) == 2


def test_leave_utilization(client):
    body = client.get("/analytics/leave-utilization").json()
    assert body == [{"leave_type": "Annual Leave", "allocated_days": 36, "used_days": 9, "utilization_percent": 25.0, "pending_requests": 1}]


def test_hiring_trends_and_attrition(client):
    trends = client.get("/analytics/hiring-trends?months=6").json()
    assert [t["month"] for t in trends][-1] == "2026-11" and trends[-1]["hires"] == 2
    att = client.get("/analytics/attrition").json()
    assert att["exits"] == 1 and att["exits_by_department"] == {"Sales": 1}


def test_payroll_cost_money_conversion(client):
    body = client.get("/analytics/payroll-cost").json()
    assert body[0]["period"] == "2026-10" and Decimal(body[0]["gross"]) == Decimal("123456.78")


def test_simulation_decimal_safe(client):
    r = client.post("/payroll/simulate", json={
        "current_monthly_gross_inr": "1000000.10", "increment_percent": "7.5",
        "new_hires": [{"department": "Engineering", "count": 2, "monthly_basic_inr": "50000"}],
        "allowance_ratio": "0.5", "months": 12,
    })
    assert r.status_code == 200
    b = r.json()
    assert Decimal(b["increment_cost_inr"]) == Decimal("75000.01")
    assert Decimal(b["new_hire_cost_inr"]) == Decimal("150000.00")
    assert Decimal(b["projected_monthly_gross_inr"]) == Decimal("1225000.11")
    assert b["added_headcount"] == 2


@pytest.mark.parametrize("payload", [
    {"current_monthly_gross_inr": -5},
    {"current_monthly_gross_inr": 100, "increment_percent": 150},
    {"current_monthly_gross_inr": 100, "new_hires": [{"department": "", "count": 1, "monthly_basic_inr": 100}]},
    {"current_monthly_gross_inr": 100, "new_hires": [{"department": "X", "count": 0, "monthly_basic_inr": 100}]},
])
def test_simulation_validation(client, payload):
    assert client.post("/payroll/simulate", json=payload).status_code == 422


def test_service_key_enforced(client, monkeypatch):
    monkeypatch.setenv("ANALYTICS_SERVICE_KEY", "secret")
    assert client.get("/analytics/headcount").status_code == 401
    assert client.get("/analytics/headcount", headers={"X-Service-Key": "secret"}).status_code == 200


def test_pure_paise_rounding():
    assert an.paise_to_inr(12345) == Decimal("123.45")
    assert an.pct(1, 3) == 33.3
