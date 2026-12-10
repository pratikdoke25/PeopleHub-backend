import type { Organization } from './entities/organization.entity';

export interface OrganizationView {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
}

export const organizationView = (org: Organization): OrganizationView => ({
  id: org.id,
  name: org.name,
  slug: org.slug,
  createdAt: org.createdAt.toISOString(),
  updatedAt: org.updatedAt.toISOString(),
});

export interface OrganizationSettingsView extends OrganizationView {
  industry: string;
  email: string;
  phone: string;
  address: string;
  timezone: string;
  isActive: boolean;
  managerScope: 'department' | 'direct_reports';
  shiftStart: string;
  shiftEnd: string;
  breakMinutes: number;
  lateGraceMinutes: number;
  workingDays: number[];
  payrollCurrency: string;
}

export const organizationSettingsView = (org: Organization): OrganizationSettingsView => ({
  ...organizationView(org),
  industry: org.industry,
  email: org.email,
  phone: org.phone,
  address: org.address,
  timezone: org.timezone,
  isActive: org.isActive,
  managerScope: org.managerScope,
  shiftStart: org.shiftStart,
  shiftEnd: org.shiftEnd,
  breakMinutes: org.breakMinutes,
  lateGraceMinutes: org.lateGraceMinutes,
  workingDays: org.workingDays,
  payrollCurrency: org.payrollCurrency,
});

export const organizationListView = (orgs: Organization[]): OrganizationView[] =>
  orgs.map(organizationView);
