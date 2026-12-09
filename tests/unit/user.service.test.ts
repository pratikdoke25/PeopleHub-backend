import { describe, it, expect, beforeEach } from 'vitest';
import { ConflictError, ForbiddenError, NotFoundError } from '../../src/common/errors/app-error';
import { UserService } from '../../src/modules/users/user.service';
import { createUserRepositoryMock, makeUniqueViolationError, makeUser } from '../helpers/factories';

describe('UserService Unit Tests', () => {
  let users: ReturnType<typeof createUserRepositoryMock>['mock'];
  let userService: UserService;

  beforeEach(() => {
    const repo = createUserRepositoryMock();
    users = repo.mock;
    userService = new UserService(repo.repository);
  });

  describe('getAllUsers', () => {
    it('should return all users from repository', async () => {
      const page = { items: [makeUser(), makeUser({ email: 'second@example.com' })], total: 2 };
      users.findPage.mockResolvedValue(page);

      const result = await userService.getAllUsers({
        id: 'sa',
        role: 'super_admin',
        organizationId: null,
      });

      expect(result).toBe(page);
      expect(users.findPage).toHaveBeenCalledWith(undefined, {});
    });

    it('should scope users by organizationId for non-super_admin', async () => {
      const page = { items: [makeUser({ organizationId: 'org-1' })], total: 1 };
      users.findPage.mockResolvedValue(page);
      const list = { page: { no: 2, size: 10 }, search: 'jane' };

      const result = await userService.getAllUsers(
        { id: 'admin-1', role: 'org_admin', organizationId: 'org-1' },
        'org-1',
        list,
      );

      expect(result).toBe(page);
      expect(users.findPage).toHaveBeenCalledWith('org-1', list);
    });
  });

  describe('getUserById', () => {
    it('should return the user when found', async () => {
      const user = makeUser();
      users.findById.mockResolvedValue(user);

      const result = await userService.getUserById(user.id);

      expect(result).toBe(user);
      expect(users.findById).toHaveBeenCalledWith(user.id);
    });

    it('should throw NotFoundError when not found', async () => {
      users.findById.mockResolvedValue(null);

      await expect(userService.getUserById('missing-id')).rejects.toThrow(NotFoundError);
    });
  });

  describe('createUser', () => {
    const input = {
      name: 'Alice',
      email: 'alice@example.com',
      password: 'password123',
      role: 'user' as const,
    };

    it('should create and return the user', async () => {
      const created = makeUser({ ...input, email: input.email.toLowerCase() });
      users.findByEmail.mockResolvedValue(null);
      users.create.mockResolvedValue(created);

      const result = await userService.createUser(input);

      expect(result).toBe(created);
      expect(users.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: input.name,
          email: input.email,
          role: input.role,
        }),
      );
    });

    it('should throw ConflictError when email already exists', async () => {
      users.findByEmail.mockResolvedValue(makeUser({ email: input.email }));

      await expect(userService.createUser(input)).rejects.toThrow(ConflictError);
      expect(users.create).not.toHaveBeenCalled();
    });

    it('should throw ConflictError when create throws a unique violation (race condition)', async () => {
      users.findByEmail.mockResolvedValue(null);
      users.create.mockRejectedValue(makeUniqueViolationError());

      await expect(userService.createUser(input)).rejects.toThrow(ConflictError);
    });
  });

  describe('updateUser', () => {
    const target = makeUser({ email: 'target@example.com', organizationId: 'org-1' });

    it('should let users update their own profile', async () => {
      users.findById.mockResolvedValue(target);
      users.update.mockResolvedValue(makeUser({ ...target, name: 'Renamed' }));

      const user = await userService.updateUser(
        { id: target.id, role: 'user', organizationId: 'org-1' },
        target.id,
        { name: 'Renamed' },
      );

      expect(user.name).toBe('Renamed');
      expect(users.update).toHaveBeenCalledWith(target.id, { name: 'Renamed' });
    });

    it("should forbid non-admins from updating someone else's profile", async () => {
      await expect(
        userService.updateUser(
          { id: 'someone-else', role: 'user', organizationId: 'org-1' },
          target.id,
          { name: 'X' },
        ),
      ).rejects.toThrow(ForbiddenError);
      expect(users.update).not.toHaveBeenCalled();
    });

    it('should forbid non-admins from changing roles, including their own', async () => {
      await expect(
        userService.updateUser(
          { id: target.id, role: 'user', organizationId: 'org-1' },
          target.id,
          { role: 'admin' },
        ),
      ).rejects.toThrow('Only admins can change user roles');
    });

    it("should let admins change anyone's role in their organization", async () => {
      users.findById.mockResolvedValue(target);
      users.update.mockResolvedValue(makeUser({ ...target, role: 'manager' }));

      const user = await userService.updateUser(
        { id: 'admin-id', role: 'admin', organizationId: 'org-1' },
        target.id,
        { role: 'manager' },
      );

      expect(user.role).toBe('manager');
    });

    it('should forbid org admins from updating users in another organization', async () => {
      users.findById.mockResolvedValue(target);

      await expect(
        userService.updateUser(
          { id: 'admin-id', role: 'org_admin', organizationId: 'different-org' },
          target.id,
          { name: 'Hacked' },
        ),
      ).rejects.toThrow(NotFoundError);
    });

    it('should throw ConflictError when the new email belongs to another user', async () => {
      users.findById.mockResolvedValue(target);
      users.findByEmail.mockResolvedValue(makeUser({ email: 'taken@example.com' }));

      await expect(
        userService.updateUser(
          { id: target.id, role: 'user', organizationId: 'org-1' },
          target.id,
          { email: 'Taken@example.com' },
        ),
      ).rejects.toThrow(ConflictError);
    });

    it('should throw ConflictError when the update hits the unique constraint (race)', async () => {
      users.findById.mockResolvedValue(target);
      users.findByEmail.mockResolvedValue(null);
      users.update.mockRejectedValue(makeUniqueViolationError());

      await expect(
        userService.updateUser(
          { id: target.id, role: 'user', organizationId: 'org-1' },
          target.id,
          { email: 'new@example.com' },
        ),
      ).rejects.toThrow(ConflictError);
    });

    it('should throw NotFoundError when the user does not exist', async () => {
      users.findById.mockResolvedValue(null);

      await expect(
        userService.updateUser({ id: 'admin-id', role: 'admin', organizationId: null }, 'missing', {
          name: 'X',
        }),
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('deleteUser', () => {
    it('should delete an existing user', async () => {
      users.delete.mockResolvedValue(true);

      await expect(userService.deleteUser('id')).resolves.toBeUndefined();
    });

    it('should throw NotFoundError when the user does not exist', async () => {
      users.delete.mockResolvedValue(false);

      await expect(userService.deleteUser('missing')).rejects.toThrow(NotFoundError);
    });
  });
});
