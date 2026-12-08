import type { Location } from './entities/location.entity';

export interface LocationView {
  id: string;
  organizationId: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string;
  postalCode: string | null;
  createdAt: string;
  updatedAt: string;
}

export const locationView = (location: Location): LocationView => ({
  id: location.id,
  organizationId: location.organizationId,
  name: location.name,
  address: location.address ?? null,
  city: location.city ?? null,
  state: location.state ?? null,
  country: location.country,
  postalCode: location.postalCode ?? null,
  createdAt: location.createdAt.toISOString(),
  updatedAt: location.updatedAt.toISOString(),
});

export const locationListView = (locations: Location[]): LocationView[] =>
  locations.map(locationView);
