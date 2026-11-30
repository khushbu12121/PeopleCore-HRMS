/* Hand-maintained OpenAPI 3 spec for the PeopleCore API (served at /api/docs). */
type Schema = Record<string, unknown>;
interface Op { tag: string; summary: string; roles?: string; body?: Schema; query?: string[]; pathParams?: string[]; public?: boolean; responses?: Record<string, string> }

const paths: Record<string, Record<string, unknown>> = {};
function add(method: string, path: string, o: Op) {
  const params = [
    ...(o.pathParams ?? (path.match(/\{(\w+)\}/g) ?? []).map((p) => p.slice(1, -1))).map((name) => ({ name, in: 'path', required: true, schema: { type: 'string' } })),
    ...(o.query ?? []).map((name) => ({ name, in: 'query', required: false, schema: { type: 'string' } })),
  ];
  paths[path] ??= {};
  paths[path][method] = {
    tags: [o.tag],
    summary: o.summary,
    description: o.roles ? `**Roles:** ${o.roles}` : undefined,
    security: o.public ? [] : [{ bearerAuth: [] }],
    parameters: params.length ? params : undefined,
    requestBody: o.body ? { required: true, content: { 'application/json': { schema: o.body } } } : undefined,
    responses: {
      200: { description: 'OK' },
      ...(o.responses ?? {}),
      ...(o.public ? {} : { 401: { description: 'Missing/invalid token' }, 403: { description: 'Role not permitted' } }),
      400: { description: 'Validation error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
    },
  };
}
const obj = (props: Record<string, Schema>, required: string[] = []): Schema => ({ type: 'object', properties: props, required });
const s = { type: 'string' }, i = { type: 'integer' }, d = { type: 'string', format: 'date', example: '2026-12-01' }, b = { type: 'boolean' };

// Auth
add('post', '/api/auth/login', { tag: 'Auth', summary: 'Login and receive a JWT', public: true, body: obj({ email: { ...s, example: 'admin@peoplecore.dev' }, password: { ...s, example: 'Password@123' } }, ['email', 'password']), responses: { 401: 'Invalid credentials' } });
add('get', '/api/auth/me', { tag: 'Auth', summary: 'Current user profile' });

// Dashboard
add('get', '/api/dashboard/summary', { tag: 'Dashboard', summary: 'Organisation KPIs, attendance trend, departments, upcoming events' });
add('get', '/api/dashboard/me', { tag: 'Dashboard', summary: 'Personal dashboard (balances, attendance, last payslip)' });

// Employees
const employeeBody = obj({
  firstName: s, lastName: s, email: { ...s, format: 'email' }, phone: s, dateOfBirth: d, joiningDate: d,
  status: { type: 'string', enum: ['ONBOARDING', 'ACTIVE', 'INACTIVE', 'TERMINATED'] },
  basicSalary: { ...i, description: 'Monthly basic in paise (₹1 = 100)', example: 6000000 },
  departmentId: s, designationId: s, managerId: s, shiftId: s,
  createAccount: b, role: { type: 'string', enum: ['EMPLOYEE', 'MANAGER', 'HR', 'PAYROLL', 'ADMIN'] }, password: s,
}, ['firstName', 'lastName', 'email', 'joiningDate', 'basicSalary']);
add('get', '/api/employees', { tag: 'Employees', summary: 'List employees (search, filter, paginate)', roles: 'HR, PAYROLL, MANAGER (team only), ADMIN', query: ['q', 'departmentId', 'status', 'page', 'pageSize'] });
add('post', '/api/employees', { tag: 'Employees', summary: 'Create employee (+ optional login, onboarding checklist)', roles: 'HR, ADMIN', body: employeeBody, responses: { 201: 'Created', 409: 'Duplicate email' } });
add('get', '/api/employees/lookup', { tag: 'Employees', summary: 'Minimal active employee list for dropdowns' });
add('get', '/api/employees/{id}', { tag: 'Employees', summary: 'Employee profile', roles: 'self, manager of employee, HR, PAYROLL, ADMIN', responses: { 404: 'Not found' } });
add('put', '/api/employees/{id}', { tag: 'Employees', summary: 'Update employee (salary changes are audited)', roles: 'HR, ADMIN', body: employeeBody });
add('delete', '/api/employees/{id}', { tag: 'Employees', summary: 'Deactivate employee (soft delete) and disable login', roles: 'HR, ADMIN' });
add('post', '/api/employees/{id}/components', { tag: 'Employees', summary: 'Add employee-specific salary component', roles: 'PAYROLL, HR, ADMIN', body: obj({ name: s, kind: { type: 'string', enum: ['ALLOWANCE', 'BONUS', 'DEDUCTION'] }, calcType: { type: 'string', enum: ['FIXED', 'PERCENT_OF_BASIC', 'PERCENT_OF_GROSS'] }, value: i }) });

// Departments
add('get', '/api/departments', { tag: 'Departments', summary: 'Departments with head, designations and employee counts' });
add('post', '/api/departments', { tag: 'Departments', summary: 'Create department', roles: 'HR, ADMIN', body: obj({ name: s, code: s, description: s, headId: s }, ['name', 'code']) });
add('put', '/api/departments/{id}', { tag: 'Departments', summary: 'Update department', roles: 'HR, ADMIN', body: obj({ name: s, code: s, description: s, headId: s }) });
add('delete', '/api/departments/{id}', { tag: 'Departments', summary: 'Delete empty department', roles: 'HR, ADMIN' });
add('post', '/api/departments/designations', { tag: 'Departments', summary: 'Create designation', roles: 'HR, ADMIN', body: obj({ title: s, level: i, departmentId: s }, ['title', 'departmentId']) });

// Shifts
add('get', '/api/shifts', { tag: 'Shifts', summary: 'Shifts with duration, overnight flag and assigned employees' });
add('post', '/api/shifts', { tag: 'Shifts', summary: 'Create shift (overnight when end <= start)', roles: 'HR, ADMIN', body: obj({ name: s, startTime: { ...s, example: '22:00' }, endTime: { ...s, example: '06:00' }, graceMinutes: i }) });
add('post', '/api/shifts/{id}/assign', { tag: 'Shifts', summary: 'Assign employees to shift', roles: 'HR, ADMIN', body: obj({ employeeIds: { type: 'array', items: s } }) });

// Attendance
add('post', '/api/attendance/check-in', { tag: 'Attendance', summary: 'Check in (status LATE if beyond grace period)', responses: { 201: 'Checked in', 409: 'Already checked in' } });
add('post', '/api/attendance/check-out', { tag: 'Attendance', summary: 'Check out (computes hours, half-day, overtime)', responses: { 400: 'Not checked in', 409: 'Already checked out' } });
add('get', '/api/attendance/today', { tag: 'Attendance', summary: "Current user's record for today" });
add('get', '/api/attendance', { tag: 'Attendance', summary: 'Attendance records (scoped by role)', query: ['from', 'to', 'employeeId', 'status', 'q', 'page', 'pageSize'] });
add('get', '/api/attendance/summary', { tag: 'Attendance', summary: 'Monthly per-employee summary', query: ['month'] });
add('post', '/api/attendance', { tag: 'Attendance', summary: 'Manually mark/correct attendance', roles: 'HR, ADMIN', body: obj({ employeeId: s, date: d, status: { type: 'string', enum: ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY'] }, workMinutes: i, note: s }) });

// Leaves
add('get', '/api/leaves/types', { tag: 'Leaves', summary: 'Leave types' });
add('get', '/api/leaves/balances', { tag: 'Leaves', summary: 'Leave balances (allocated / used / pending / available)', query: ['employeeId', 'year'] });
add('get', '/api/leaves/requests', { tag: 'Leaves', summary: 'Leave requests — scope=mine|team', query: ['scope', 'status', 'page'] });
add('post', '/api/leaves/requests', { tag: 'Leaves', summary: 'Apply for leave (validates range, overlap, balance)', body: obj({ leaveTypeId: s, startDate: d, endDate: d, reason: s }, ['leaveTypeId', 'startDate', 'endDate', 'reason']), responses: { 201: 'Created', 409: 'Overlapping request' } });
add('post', '/api/leaves/requests/{id}/approve', { tag: 'Leaves', summary: 'Approve (deducts balance)', roles: 'Manager of employee, HR, ADMIN', body: obj({ note: s }), responses: { 409: 'Already decided' } });
add('post', '/api/leaves/requests/{id}/reject', { tag: 'Leaves', summary: 'Reject', roles: 'Manager of employee, HR, ADMIN', body: obj({ note: s }) });
add('post', '/api/leaves/requests/{id}/cancel', { tag: 'Leaves', summary: 'Cancel own pending request' });

// Payroll
add('get', '/api/payroll/runs', { tag: 'Payroll', summary: 'List payroll runs', roles: 'PAYROLL, ADMIN' });
add('post', '/api/payroll/runs', { tag: 'Payroll', summary: 'Create run for a period (idempotent — returns existing run)', roles: 'PAYROLL, ADMIN', body: obj({ year: { ...i, example: 2026 }, month: { ...i, example: 11 } }), responses: { 201: 'Created', 200: 'Existing run returned' } });
add('get', '/api/payroll/runs/{id}', { tag: 'Payroll', summary: 'Run with entries', roles: 'PAYROLL, ADMIN' });
add('post', '/api/payroll/runs/{id}/process', { tag: 'Payroll', summary: 'Process run — idempotent, never duplicates entries', roles: 'PAYROLL, ADMIN' });
add('post', '/api/payroll/runs/{id}/pay', { tag: 'Payroll', summary: 'Mark processed run as paid', roles: 'PAYROLL, ADMIN' });
add('delete', '/api/payroll/runs/{id}', { tag: 'Payroll', summary: 'Delete a DRAFT run', roles: 'PAYROLL, ADMIN' });
add('get', '/api/payroll/preview', { tag: 'Payroll', summary: 'Dry-run calculation for a period', roles: 'PAYROLL, ADMIN', query: ['year', 'month'] });
add('get', '/api/payroll/components', { tag: 'Payroll', summary: 'Salary component configuration', roles: 'PAYROLL, ADMIN' });
add('post', '/api/payroll/components', { tag: 'Payroll', summary: 'Create global salary component', roles: 'PAYROLL, ADMIN', body: obj({ name: s, kind: s, calcType: s, value: i }) });

// Payslips
add('get', '/api/payslips', { tag: 'Payslips', summary: 'Payslips (employees see only their own)', query: ['scope', 'runId', 'q'] });
add('get', '/api/payslips/{id}', { tag: 'Payslips', summary: 'Payslip with full salary breakdown' });

// Performance
add('get', '/api/performance', { tag: 'Performance', summary: 'Performance reviews (scoped)', query: ['period', 'employeeId'] });
add('post', '/api/performance', { tag: 'Performance', summary: 'Create review', roles: 'MANAGER (direct reports), HR, ADMIN', body: obj({ employeeId: s, period: { ...s, example: '2026-H2' }, rating: i, strengths: s, improvements: s, comments: s }) });
add('post', '/api/performance/{id}/acknowledge', { tag: 'Performance', summary: 'Employee acknowledges review' });

// Documents
add('get', '/api/documents', { tag: 'Documents', summary: 'Employee documents (scoped)', query: ['employeeId', 'type', 'status'] });
paths['/api/documents'].post = {
  tags: ['Documents'], summary: 'Upload document (multipart, max 5MB; local dev storage)', security: [{ bearerAuth: [] }],
  requestBody: { content: { 'multipart/form-data': { schema: obj({ title: s, type: s, employeeId: s, file: { type: 'string', format: 'binary' } }) } } },
  responses: { 201: { description: 'Uploaded' } },
};
add('get', '/api/documents/{id}/download', { tag: 'Documents', summary: 'Download file (authorization checked)' });
add('patch', '/api/documents/{id}/status', { tag: 'Documents', summary: 'Verify / reject document', roles: 'HR, ADMIN', body: obj({ status: s }) });

// Onboarding
add('get', '/api/onboarding', { tag: 'Onboarding', summary: 'Employees in onboarding with checklist progress', roles: 'HR, MANAGER, ADMIN', query: ['all'] });
add('patch', '/api/onboarding/tasks/{id}', { tag: 'Onboarding', summary: 'Toggle checklist task', body: obj({ completed: b }) });
add('post', '/api/onboarding/{employeeId}/complete', { tag: 'Onboarding', summary: 'Complete onboarding → ACTIVE', roles: 'HR, ADMIN' });

// Admin
add('get', '/api/admin/audit-logs', { tag: 'Admin', summary: 'Audit log', roles: 'ADMIN', query: ['entity', 'action', 'q', 'page'] });
add('get', '/api/admin/users', { tag: 'Admin', summary: 'User accounts', roles: 'ADMIN' });
add('patch', '/api/admin/users/{id}/role', { tag: 'Admin', summary: 'Change role (audited)', roles: 'ADMIN', body: obj({ role: s }) });

// Analytics
add('get', '/api/analytics/{name}', { tag: 'Analytics', summary: 'Proxy to FastAPI workforce analytics: headcount | departments | attendance | leave-utilization | hiring-trends | attrition | payroll-cost', roles: 'HR, MANAGER, PAYROLL, ADMIN' });

export const openapi = {
  openapi: '3.0.3',
  info: { title: 'PeopleCore HRMS API', version: '1.0.0', description: 'Employee lifecycle, attendance, leave & payroll API. Login via /api/auth/login, then click **Authorize** and paste the token. All money values are integer paise.' },
  servers: [{ url: '/' }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: { Error: obj({ error: s, details: { type: 'array', items: obj({ path: s, message: s }) } }) },
  },
  paths,
};
