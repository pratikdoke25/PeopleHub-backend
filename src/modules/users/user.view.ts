import type { User } from './entities/user.entity';
import type { UserRole } from './user.types';

/** Public JSON representation of a user. Never includes the password hash. */
export interface UserView {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organizationId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Fields are picked explicitly, so a column added to the model is never exposed by accident. */
export const userView = (user: User): UserView => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  organizationId: user.organizationId ?? null,
  createdAt: user.createdAt.toISOString(),
  updatedAt: user.updatedAt.toISOString(),
});

export const userListView = (users: User[]): UserView[] => users.map(userView);
