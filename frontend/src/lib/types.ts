export interface Dept { id: string; name: string; code: string; description?: string | null; headId?: string | null; head?: { id: string; firstName: string; lastName: string } | null; designations: { id: string; title: string; level: number; _count?: { employees: number } }[]; _count: { employees: number } }
export interface LookupEmp { id: string; employeeCode: string; firstName: string; lastName: string; departmentId: string | null }
export interface Shift { id: string; name: string; startTime: string; endTime: string; graceMinutes: number; durationMinutes: number; overnight: boolean; employees: { id: string; firstName: string; lastName: string; employeeCode: string }[] }
export interface Employee {
  id: string; employeeCode: string; firstName: string; lastName: string; email: string; phone?: string | null;
  dateOfBirth?: string | null; joiningDate: string; exitDate?: string | null; status: string; basicSalary?: number;
  departmentId?: string | null; designationId?: string | null; managerId?: string | null; shiftId?: string | null;
  department?: { id: string; name: string } | null; designation?: { id: string; title: string } | null;
  manager?: { id: string; firstName: string; lastName: string } | null;
}
