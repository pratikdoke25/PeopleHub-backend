import type { Department } from './entities/department.entity';

export interface DepartmentView {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  headId: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export const departmentView = (dept: Department): DepartmentView => ({
  id: dept.id,
  organizationId: dept.organizationId,
  name: dept.name,
  description: dept.description,
  headId: dept.headId ?? null,
  isActive: dept.isActive,
  createdAt: dept.createdAt.toISOString(),
  updatedAt: dept.updatedAt.toISOString(),
});

export const departmentListView = (depts: Department[]): DepartmentView[] =>
  depts.map(departmentView);
