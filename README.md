PeopleCore HRMS
Employee Lifecycle, Attendance, Leave & Payroll Platform

PeopleCore is a full-stack Human Resource Management System (HRMS) built for the PeopleCore technical assessment. It brings core employee operations into one platform—from onboarding and attendance to leave management, payroll processing, payslips, performance reviews, and workforce analytics.
Demo / assessment project: All seeded people, emails, phone numbers, and salary figures are synthetic. Do not use real employee, payroll, or banking data.

Contents
- Highlights
- Technology Stack
- Architecture
- Design Diagrams
- Modules
- Roles and Access Control
- Demo Accounts
- Run with Docker Compose
- Local Development
- Environment Variables
- API Documentation
- Testing and CI
- Payroll Calculation
- Database Design
- Project Structure
- Known Limitations
Highlights
- End-to-end employee lifecycle management
- Role-based access control (RBAC) with API-side authorization
- Employee onboarding checklist and activation workflow
- Attendance check-in/check-out, late detection, overtime, and HR corrections
- Leave balances, requests, approvals, and validation
- Configurable payroll components and payroll processing workflow
- Payslips with detailed earnings and deductions, print-to-PDF support
- Performance reviews and employee acknowledgement
- Employee document upload, verification, and authorized downloads
- Audit trail for important HR and payroll actions
- Separate FastAPI workforce analytics service
- Docker Compose environment
- Automated backend, analytics, frontend, and Docker checks through GitHub Actions
Technology Stack
Layer	Technologies
Frontend	Next.js App Router, React, TypeScript, Tailwind CSS, Recharts, lucide-react
Backend API	Node.js, Express, TypeScript, Zod
ORM / Data Access	Prisma ORM with PostgreSQL adapter
Database	PostgreSQL
Authentication	JWT, bcryptjs
File Handling	Multer
Analytics	Python, FastAPI, Pydantic, psycopg
Testing	Vitest, Supertest, pytest
Tooling	ESLint, Docker Compose, GitHub Actions


Architecture
The browser communicates with the Express API. The API handles authentication, authorization, business logic, validation, database access, and proxies authorized analytics requests to the separate FastAPI service.

Main request flow
1. A user signs in and receives a JWT.
2. The frontend sends authenticated requests to the backend API.
3. The backend validates the token, role, request data, and record-level access.
4. Prisma accesses PostgreSQL for application data.
5. Analytics requests are forwarded through the backend to FastAPI using an internal service key.
6. FastAPI performs read-only analytics queries and returns aggregated results.
Design Diagrams
Deployment Architecture

Use Case Diagram

Employee Lifecycle Workflow

Payroll Processing Workflow

Role-Based Access Control

Entity Relationship Diagram (ERD)
The database ERD is split into two views for readability.

Core HR, Attendance & Leave

Payroll, Performance, Documents & Audit

A PDF copy of the diagrams is also available in the docs/ folder if included in the repository.
Modules
Module	Main capabilities
Dashboard	Database-backed KPIs, attendance chart, department distribution, payroll overview, audit activity, birthdays and work anniversaries; employee-specific dashboard
Employee Management	Create/update, search, filters, pagination, deactivate employees, profile tabs, validation
Organization	Departments, department heads, designations, reporting lines, headcounts
Onboarding	Checklist generated for new hires; employee becomes active after all onboarding tasks are completed
Attendance	Check-in/check-out, late detection, half-day status, overtime, monthly summaries, HR corrections
Shifts	Shift configuration, grace periods, duration, overnight shifts, bulk assignment
Leave	Annual, sick, casual, unpaid leave; balances; request validation; manager/HR approval
Payroll	Configurable components, overtime, unpaid-leave and absence deductions, prorating, preview/process/pay workflow
Payslips	Payslip list/detail, earnings and deduction breakdown, amount in words, browser print-to-PDF
Performance	Reviews, ratings, strengths, improvement areas, comments, manager/direct-report scope, employee acknowledgement
Documents	Upload, authorized download, verification/rejection workflow
Admin & RBAC	Five roles, user management, role changes, access control
Audit Logs	Records key employee, leave, payroll, document, and role-management actions
Workforce Analytics	Headcount, departments, attendance, leave usage, hiring, attrition, payroll cost, what-if simulator


Roles and Access Control
The platform has five roles:
Capability	Employee	Manager	HR	Payroll	Admin
Own profile and employee self-service	✓	✓	✓	✓	✓
Check-in/out and apply for leave	✓	✓	✓	✓	✓
View direct-report team information	—	✓	All	—	✓
Approve/reject leave	—	Direct reports	✓	—	✓
Create performance reviews	—	Direct reports	✓	—	✓
Manage employees, departments, shifts, onboarding	—	—	✓	—	✓
Attendance corrections and document verification	—	—	✓	—	✓
View employee salary information	—	—	✓	✓	✓
Payroll runs and payroll components	—	—	Read-only payslips	✓	✓
Workforce analytics	—	✓	✓	✓	✓
Audit logs and user/role administration	—	—	—	—	✓


Authorization is enforced on the API—not only by hiding frontend navigation. JWT identity and role are checked on requests, and record-level rules restrict access to relevant employees and payslips.
Demo Accounts
All demo accounts use the same demo password:

Password: Password@123
Role	Email	Suggested demo path
Administrator	admin@peoplecore.dev	Dashboard, audit logs, users and roles
HR Officer	hr@peoplecore.dev	Employees, onboarding, departments, shifts, attendance, leave, documents
Payroll Specialist	payroll@peoplecore.dev	Salary components, payroll preview, process, mark paid, simulator
Manager	manager@peoplecore.dev	Team directory, direct-report leave approval, performance review
Employee	employee@peoplecore.dev	Attendance, leave request, own payslips, review acknowledgement


Demo credentials are for local assessment use only. Do not reuse them in a real deployment.
Run with Docker Compose
Prerequisites
- Docker Desktop (with Docker Compose)
- Git
1. Clone the repository
git clone https://github.com/khushbu12121/PeopleCore-HRMS.git
cd PeopleCore-HRMS
2. Configure environment
Create a local .env from the example file:
cp .env.example .env
On Windows PowerShell:
Copy-Item .env.example .env
Set your own JWT_SECRET and ANALYTICS_SERVICE_KEY values in .env. Do not commit the real .env file.
3. Start the application
docker compose up --build
4. Open the services
Service	URL
Frontend	http://localhost:3200
Backend API	http://localhost:4200
Backend Swagger	http://localhost:4200/api/docs
Analytics Swagger	http://localhost:8200/docs
PostgreSQL	localhost:55434


To stop the stack:
docker compose down
To stop and remove the database volume as well (this deletes local database data):
docker compose down -v
Local Development
Local setup is available if you prefer running the services outside Docker.
Prerequisites
- Node.js 22+
- npm
- Python 3.11+
- PostgreSQL
Create the application and test databases, then configure the backend and analytics environment files using their example files.
Backend
cd backend
npm install
npx prisma migrate deploy
npm run seed
npm run dev
Backend: http://localhost:4200
Swagger: http://localhost:4200/api/docs
The seed script resets and repopulates the target database. Use only a disposable development database.

Analytics
cd analytics
python -m venv .venv
Activate the virtual environment:

Windows PowerShell
.venv\Scripts\Activate.ps1
macOS/Linux
source .venv/bin/activate
Then:
pip install -r requirements.txt
uvicorn app.main:app --port 8200 --reload
Analytics Swagger: http://localhost:8200/docs
Frontend
cd frontend
npm install
npm run dev
Frontend: http://localhost:3200
Environment Variables
Configure values in your local .env files. Example values are placeholders for development.
Variable	Purpose
DATABASE_URL	PostgreSQL connection string
JWT_SECRET	Secret used to sign JWTs; configure a strong secret
PORT	Backend port
CORS_ORIGIN	Allowed frontend origin(s)
ANALYTICS_URL	FastAPI service base URL
ANALYTICS_SERVICE_KEY	Internal key used for backend-to-analytics requests
UPLOAD_DIR	Local document upload directory
TZ	Server timezone
TEST_DATABASE_URL	Separate test database connection
NEXT_PUBLIC_API_URL	API base URL used by frontend


Never commit real credentials, tokens, database passwords, or private environment files.
API Documentation
- Backend Swagger UI: http://localhost:4200/api/docs
- Backend OpenAPI JSON: http://localhost:4200/api/docs.json
- Analytics Swagger UI: http://localhost:8200/docs
- Postman collection: docs/PeopleCore.postman_collection.json
For Swagger authorization, sign in through the login endpoint, copy the returned access token, and use the Authorize control.
Testing and CI
Automated tests cover business logic, API integration, authorization, validation, and analytics.
Test results
Suite	Result
Backend	35 / 35 passed
Analytics	14 / 14 passed
GitHub Actions	All 4 workflow jobs passed


Backend test coverage includes
- Payroll calculations, rounding, overtime, deductions, pro-rating, and validation
- Payroll idempotency and concurrent processing protection
- Leave date/balance validation, approval/rejection, and manager scope
- Authentication and invalid-token handling
- Role-based access control and record ownership
- Employee creation, onboarding checklist, and audit logging
- Attendance check-in/check-out validation and half-day handling
The backend test setup uses a separate test database. The test database is reset during the test process—never configure it to point at the demo or production database.
Payroll Calculation
All monetary values are stored and calculated as integer paise (₹1 = 100 paise). Percentage values use basis points (12% = 1200), avoiding floating-point calculations for money.

The payroll engine calculates:
- Basic salary
- Allowances
- Bonuses
- Overtime pay (1.5× hourly rate)
- Unpaid leave and absence deductions
- Other configured deductions
- Gross pay, total deductions, and net pay
The payroll workflow is:
1. Create a payroll run for a month.
2. Review the payroll preview.
3. Process the run.
4. Generate payroll entries and payslips.
5. Mark the run as paid.
Payroll processing is designed to be idempotent: repeated or concurrent processing requests do not create duplicate payroll entries or payslips.
Payroll rules are simplified for this assessment and are not a statutory payroll/tax compliance engine.

Database Design
The database is modeled with Prisma and PostgreSQL. Core entities include:
- User and Employee
- Department and Designation
- Shift
- OnboardingTask
- Attendance
- LeaveType, LeaveBalance, and LeaveRequest
- SalaryComponent
- PayrollRun, PayrollEntry, and Payslip
- PerformanceReview
- EmployeeDocument
- AuditLog
Database constraints enforce uniqueness for important records, including employee codes, emails, attendance per employee/day, leave balance per employee/type/year, payroll period, payroll entry per run/employee, payslip per payroll entry, and performance review per employee/period.
Project Structure
PeopleCore-HRMS/
├── backend/
│   ├── prisma/              # Prisma schema, migrations, seed
│   ├── src/
│   │   ├── routes/          # API route modules
│   │   ├── services/        # Business logic and payroll engine
│   │   ├── middleware/      # Authentication and authorization
│   │   └── tests/           # Backend tests
│   └── uploads/             # Local uploaded documents (runtime)
├── frontend/                 # Next.js application
├── analytics/                # FastAPI analytics service
├── docs/
│   ├── diagrams/             # Architecture and design diagrams
│   └── PeopleCore.postman_collection.json
├── docker-compose.yml
├── .github/
│   └── workflows/            # CI pipeline
└── README.md
Known Limitations
This project is an assessment/demo implementation, not a production HR or payroll system.
- Payroll statutory calculations are simplified. Tax is a demo flat rate; PF/ESI/LWF and statutory wage ceilings are not fully modeled.
- Multiple time zones and holiday calendars are not modeled; working days use a simplified weekday calendar.
- Leave balances are calendar-year based; carry-forward/accrual and cross-year requests are not implemented.
- Authentication uses JWT stored in browser local storage for the demo; refresh tokens, password reset, and rate limiting are not implemented.
- Document storage is local disk. Production-grade object storage, encryption at rest, virus scanning, and additional security controls are not implemented.
- Payslip PDF output uses the browser's print-to-PDF functionality rather than server-side PDF generation.
- Seed data is synthetic and the seed process is destructive to its target database.
- Workforce analytics simulator is a simplified projection, not a predictive forecasting model.
- Payroll runs process active employees together; off-cycle payroll and arrears are not supported.
Author
Khushbu Bansal

B.Tech — Computer Science & Engineering

GitHub: khushbu12121

Repository: PeopleCore-HRMS