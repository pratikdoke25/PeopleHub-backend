import { AuditEvent } from '../common/entities/audit-event.entity';
import { AttendanceRecord } from '../modules/attendance/entities/attendance-record.entity';
import { AuthSession } from '../modules/auth/entities/auth-session.entity';
import { MfaChallenge } from '../modules/auth/entities/mfa-challenge.entity';
import { PasswordResetToken } from '../modules/auth/entities/password-reset-token.entity';
import { RefreshToken } from '../modules/auth/entities/refresh-token.entity';
import { Department } from '../modules/departments/entities/department.entity';
import { EmployeeDocument } from '../modules/employees/entities/employee-document.entity';
import { Employee } from '../modules/employees/entities/employee.entity';
import { LeaveBalance } from '../modules/leaves/entities/leave-balance.entity';
import { LeaveRequest } from '../modules/leaves/entities/leave-request.entity';
import { LeaveType } from '../modules/leaves/entities/leave-type.entity';
import { Location } from '../modules/locations/entities/location.entity';
import { EmailMessage } from '../modules/notifications/entities/email-message.entity';
import { NotificationPreference } from '../modules/notifications/entities/notification-preference.entity';
import { Notification } from '../modules/notifications/entities/notification.entity';
import { Organization } from '../modules/organizations/entities/organization.entity';
import { CompensationLine } from '../modules/payroll/entities/compensation-line.entity';
import { Compensation } from '../modules/payroll/entities/compensation.entity';
import { PayrollItem } from '../modules/payroll/entities/payroll-item.entity';
import { PayrollLine } from '../modules/payroll/entities/payroll-line.entity';
import { PayrollRun } from '../modules/payroll/entities/payroll-run.entity';
import { PermissionOverride } from '../modules/rbac/entities/permission-override.entity';
import { RoleGrant } from '../modules/rbac/entities/role-grant.entity';
import { Role } from '../modules/rbac/entities/role.entity';
import { User } from '../modules/users/entities/user.entity';

/** Every entity registered with the TypeORM data source. Add new entities here. */
export const entities = [
  Organization,
  Location,
  Role,
  RoleGrant,
  User,
  PermissionOverride,
  RefreshToken,
  AuthSession,
  PasswordResetToken,
  MfaChallenge,
  Department,
  Employee,
  EmployeeDocument,
  AttendanceRecord,
  LeaveType,
  LeaveBalance,
  LeaveRequest,
  Compensation,
  CompensationLine,
  PayrollRun,
  PayrollItem,
  PayrollLine,
  NotificationPreference,
  Notification,
  EmailMessage,
  AuditEvent,
];
