"""Read-only data access against the PeopleCore Postgres database (shared with the Express API)."""
import os
from datetime import date, timedelta
from typing import Protocol

import psycopg
from psycopg.rows import dict_row


class Repository(Protocol):
    def ping(self) -> bool: ...
    def employees(self) -> list[dict]: ...
    def attendance(self, since: date) -> list[dict]: ...
    def leave_balances(self, year: int) -> list[dict]: ...
    def pending_leaves(self) -> list[dict]: ...
    def payroll_runs(self) -> list[dict]: ...


class PostgresRepository:
    def __init__(self, dsn: str | None = None):
        self.dsn = dsn or os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/peoplecore")

    def _q(self, sql: str, params: tuple = ()) -> list[dict]:
        with psycopg.connect(self.dsn, row_factory=dict_row, connect_timeout=5) as conn:
            conn.read_only = True
            return conn.execute(sql, params).fetchall()

    def ping(self) -> bool:
        try:
            self._q("SELECT 1 AS ok")
            return True
        except psycopg.Error:
            return False

    def employees(self) -> list[dict]:
        return self._q('''SELECT e.status::text AS status, e."joiningDate"::date AS joining_date, e."exitDate"::date AS exit_date,
                                 e."basicSalary" AS basic_salary, d.name AS department
                          FROM "Employee" e LEFT JOIN "Department" d ON d.id = e."departmentId"''')

    def attendance(self, since: date) -> list[dict]:
        return self._q('''SELECT date, status::text AS status, "workMinutes" AS work_minutes, "overtimeMinutes" AS overtime_minutes
                          FROM "Attendance" WHERE date >= %s''', (since,))

    def leave_balances(self, year: int) -> list[dict]:
        return self._q('''SELECT t.name AS leave_type, b.allocated, b.used FROM "LeaveBalance" b
                          JOIN "LeaveType" t ON t.id = b."leaveTypeId" WHERE b.year = %s AND t.paid''', (year,))

    def pending_leaves(self) -> list[dict]:
        return self._q('''SELECT t.name AS leave_type FROM "LeaveRequest" r JOIN "LeaveType" t ON t.id = r."leaveTypeId"
                          WHERE r.status = 'PENDING' ''')

    def payroll_runs(self) -> list[dict]:
        return self._q('''SELECT "periodYear" AS period_year, "periodMonth" AS period_month, status::text AS status,
                                 "employeeCount" AS employee_count, "totalGross" AS total_gross,
                                 "totalDeductions" AS total_deductions, "totalNet" AS total_net
                          FROM "PayrollRun" WHERE status <> 'DRAFT' ''')


def default_since(days: int) -> date:
    return date.today() - timedelta(days=days)
