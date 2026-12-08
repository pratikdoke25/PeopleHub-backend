export interface CreateLocationInput {
  name: string;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string;
  postalCode?: string | null;
  organizationId?: string;
}

export interface UpdateLocationInput {
  name?: string;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string;
  postalCode?: string | null;
}
