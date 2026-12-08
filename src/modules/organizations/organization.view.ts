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

export const organizationListView = (orgs: Organization[]): OrganizationView[] =>
  orgs.map(organizationView);
