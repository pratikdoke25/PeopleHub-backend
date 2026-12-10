import type { EmployeeDocument } from './entities/employee-document.entity';
import type { Employee } from './entities/employee.entity';

export interface EmployeeView {
  id: string;
  organizationId: string;
  userId: string | null;
  employeeCode: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  personalEmail?: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  jobTitle: string;
  departmentId: string;
  managerId: string | null;
  startDate: string;
  endDate: string | null;
  employmentType: string;
  status: string;
  location: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeViewOptions {
  redactPrivateForManager?: boolean;
  selfEmployeeId?: string;
}

export const employeeView = (
  emp: Employee,
  options: EmployeeViewOptions = {},
): EmployeeView => {
  const hidePrivate =
    Boolean(options.redactPrivateForManager) && emp.id !== options.selfEmployeeId;

  return {
    id: emp.id,
    organizationId: emp.organizationId,
    userId: emp.userId ?? null,
    employeeCode: emp.employeeCode,
    firstName: emp.firstName,
    lastName: emp.lastName,
    email: emp.email,
    ...(!hidePrivate && {
      phone: emp.phone,
      personalEmail: emp.personalEmail,
      address: emp.address,
      emergencyContactName: emp.emergencyContactName,
      emergencyContactPhone: emp.emergencyContactPhone,
    }),
    jobTitle: emp.jobTitle,
    departmentId: emp.departmentId,
    managerId: emp.managerId ?? null,
    startDate: emp.startDate,
    endDate: emp.endDate ?? null,
    employmentType: emp.employmentType,
    status: emp.status,
    location: emp.location,
    archivedAt: emp.archivedAt ? emp.archivedAt.toISOString() : null,
    createdAt: emp.createdAt.toISOString(),
    updatedAt: emp.updatedAt.toISOString(),
  };
};

export const employeeSummaryListView = (
  emps: Employee[],
  options: EmployeeViewOptions = {},
): EmployeeView[] => emps.map((e) => employeeView(e, options));

export interface EmployeeDocumentView {
  id: string;
  employeeId: string;
  title: string;
  category: string;
  originalName: string;
  contentType: string;
  size: number;
  uploadedById: string | null;
  createdAt: string;
  updatedAt: string;
}

export const employeeDocumentView = (doc: EmployeeDocument): EmployeeDocumentView => ({
  id: doc.id,
  employeeId: doc.employeeId,
  title: doc.title,
  category: doc.category,
  originalName: doc.originalName,
  contentType: doc.contentType,
  size: doc.size,
  uploadedById: doc.uploadedById ?? null,
  createdAt: doc.createdAt.toISOString(),
  updatedAt: doc.updatedAt.toISOString(),
});
