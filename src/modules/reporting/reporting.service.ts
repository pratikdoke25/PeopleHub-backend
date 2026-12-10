import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ForbiddenError } from '../../common/errors/app-error';
import { AuditService } from '../../common/services/audit.service';
import { toCsv } from '../../common/utils/csv';
import { AttendanceRecord } from '../attendance/entities/attendance-record.entity';
import { computeWorkedMinutes } from '../attendance/attendance.view';
import type { AuthUser } from '../auth/auth.types';
import { Department } from '../departments/entities/department.entity';
import { Employee } from '../employees/entities/employee.entity';
import { EmployeeRepository } from '../employees/employee.repository';
import { LeaveRequest } from '../leaves/entities/leave-request.entity';
import { LeaveType } from '../leaves/entities/leave-type.entity';
import { PayrollItem } from '../payroll/entities/payroll-item.entity';
import { PayrollRun } from '../payroll/entities/payroll-run.entity';
import { PermissionService, type ResolvedActorContext } from '../rbac/permission.service';
import type { ReportKind } from './dto/reporting.dto';

export interface ReportFilter {
  dateFrom?: string;
  dateTo?: string;
  departmentId?: string;
  status?: string;
  period?: string;
}

@Injectable()
export class ReportingService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly permissions: PermissionService,
    private readonly employees: EmployeeRepository,
    private readonly audit: AuditService,
  ) {}

  public async getDashboard(actor: AuthUser, tenantId?: string) {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    const orgId = ctx.organizationId;

    const [canEmployees, canAttendance, canLeaves, canPayroll] = await Promise.all([
      this.permissions.hasModulePermission(actor, 'employees', 'view'),
      this.permissions.hasModulePermission(actor, 'attendance', 'view'),
      this.permissions.hasModulePermission(actor, 'leaves', 'view'),
      this.permissions.hasModulePermission(actor, 'payroll', 'view'),
    ]);

    const scopedIds = await this.getScopedEmployeeIds(ctx);
    const today = new Date().toISOString().slice(0, 10);

    const dashboard: Record<string, unknown> = {};

    if (canEmployees) {
      const empQb = this.dataSource
        .getRepository(Employee)
        .createQueryBuilder('e')
        .where('e.organization_id = :orgId', { orgId });
      if (scopedIds) {
        if (scopedIds.length === 0) empQb.andWhere('1 = 0');
        else empQb.andWhere('e.id IN (:...ids)', { ids: scopedIds });
      }
      const emps = await empQb.getMany();
      const active = emps.filter((e) => !e.archivedAt && e.status === 'active').length;
      const archived = emps.filter((e) => Boolean(e.archivedAt)).length;
      dashboard.employees = { total: emps.length, active, archived };
    }

    if (canAttendance) {
      const attQb = this.dataSource
        .getRepository(AttendanceRecord)
        .createQueryBuilder('a')
        .where('a.organization_id = :orgId', { orgId });
      if (scopedIds) {
        if (scopedIds.length === 0) attQb.andWhere('1 = 0');
        else attQb.andWhere('a.employee_id IN (:...ids)', { ids: scopedIds });
      }
      const allAtt = await attQb.getMany();
      const todayRecords = allAtt.filter((r) => r.date === today);

      const trendMap = new Map<string, number>();
      for (const r of allAtt) {
        trendMap.set(r.date, (trendMap.get(r.date) ?? 0) + 1);
      }
      const trend = Array.from(trendMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-7)
        .map(([date, count]) => ({ date, count }));

      dashboard.attendance = {
        todayTotal: todayRecords.length,
        todayPresent: todayRecords.filter((r) => r.status === 'present').length,
        todayLate: todayRecords.filter((r) => r.status === 'late').length,
        trend,
      };
    }

    if (canLeaves) {
      const lrQb = this.dataSource
        .getRepository(LeaveRequest)
        .createQueryBuilder('lr')
        .where('lr.organization_id = :orgId', { orgId });
      if (scopedIds) {
        if (scopedIds.length === 0) lrQb.andWhere('1 = 0');
        else lrQb.andWhere('lr.employee_id IN (:...ids)', { ids: scopedIds });
      }
      const reqs = await lrQb.getMany();
      dashboard.leaves = {
        pending: reqs.filter((r) => r.status === 'pending').length,
        approved: reqs.filter((r) => r.status === 'approved').length,
      };
    }

    if (canPayroll && ctx.scope === 'organization') {
      const latestRun = await this.dataSource.getRepository(PayrollRun).findOne({
        where: { organizationId: orgId },
        order: { period: 'DESC' },
      });
      if (latestRun) {
        const items = await this.dataSource
          .getRepository(PayrollItem)
          .find({ where: { runId: latestRun.id } });
        const totalNet = items.reduce((sum, i) => sum + Number(i.net), 0).toFixed(2);
        dashboard.payroll = {
          latestRunId: latestRun.id,
          period: latestRun.period,
          status: latestRun.status,
          currency: latestRun.currency,
          totalNet,
        };
      } else {
        dashboard.payroll = null;
      }
    }

    if (ctx.scope === 'organization') {
      const recent = await this.audit.listRecentForOrganization(orgId, 10);
      dashboard.recentActivity = recent.map((a) => ({
        id: a.id,
        action: a.action,
        targetType: a.targetType,
        targetId: a.targetId,
        createdAt: a.createdAt.toISOString(),
      }));
    }

    return dashboard;
  }

  public async getReport(
    actor: AuthUser,
    kind: ReportKind,
    tenantId?: string,
    filters: ReportFilter = {},
  ): Promise<{ kind: ReportKind; headers: string[]; rows: Record<string, unknown>[] }> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope === 'self') {
      throw new ForbiddenError('Employees cannot access reports');
    }

    const orgId = ctx.organizationId;
    const scopedIds = await this.getScopedEmployeeIds(ctx);

    if (kind === 'payroll') {
      const canPayroll = await this.permissions.hasModulePermission(actor, 'payroll', 'view');
      if (!canPayroll || ctx.scope !== 'organization') {
        throw new ForbiddenError('You do not have permission to view payroll reports');
      }
      return this.buildPayrollReport(orgId, filters);
    }

    if (kind === 'employees') {
      if (!(await this.permissions.hasModulePermission(actor, 'employees', 'view'))) {
        throw new ForbiddenError('You do not have permission to view employee reports');
      }
      return this.buildEmployeeReport(orgId, scopedIds, filters);
    }

    if (kind === 'attendance') {
      if (!(await this.permissions.hasModulePermission(actor, 'attendance', 'view'))) {
        throw new ForbiddenError('You do not have permission to view attendance reports');
      }
      return this.buildAttendanceReport(orgId, scopedIds, filters);
    }

    if (!(await this.permissions.hasModulePermission(actor, 'leaves', 'view'))) {
      throw new ForbiddenError('You do not have permission to view leave reports');
    }
    return this.buildLeaveReport(orgId, scopedIds, filters);
  }

  public async exportReportCsv(
    actor: AuthUser,
    kind: ReportKind,
    tenantId?: string,
    filters: ReportFilter = {},
  ): Promise<{ filename: string; csv: string }> {
    const report = await this.getReport(actor, kind, tenantId, filters);
    const matrix = report.rows.map((row) => report.headers.map((h) => row[h]));
    return {
      filename: `peoplehub-${kind}-report.csv`,
      csv: toCsv(report.headers, matrix),
    };
  }

  private async getScopedEmployeeIds(ctx: ResolvedActorContext): Promise<string[] | null> {
    if (ctx.scope === 'organization') return null;
    if (ctx.scope === 'self') return ctx.employee ? [ctx.employee.id] : [];
    return this.employees.getTeamEmployeeIds(ctx.organizationId!, ctx.employee);
  }

  private async buildEmployeeReport(
    orgId: string,
    scopedIds: string[] | null,
    filters: ReportFilter,
  ) {
    const depts = await this.dataSource
      .getRepository(Department)
      .find({ where: { organizationId: orgId } });
    const deptNames = new Map(depts.map((d) => [d.id, d.name]));

    const qb = this.dataSource
      .getRepository(Employee)
      .createQueryBuilder('e')
      .where('e.organization_id = :orgId', { orgId })
      .andWhere('e.archived_at IS NULL');

    if (scopedIds) {
      if (scopedIds.length === 0) qb.andWhere('1 = 0');
      else qb.andWhere('e.id IN (:...ids)', { ids: scopedIds });
    }
    if (filters.departmentId) qb.andWhere('e.department_id = :deptId', { deptId: filters.departmentId });
    if (filters.status) qb.andWhere('e.status = :status', { status: filters.status });

    const emps = await qb.orderBy('e.employee_code', 'ASC').getMany();
    const headers = [
      'employeeCode',
      'firstName',
      'lastName',
      'email',
      'department',
      'jobTitle',
      'employmentType',
      'status',
      'startDate',
    ];
    const rows = emps.map((e) => ({
      employeeCode: e.employeeCode,
      firstName: e.firstName,
      lastName: e.lastName,
      email: e.email,
      department: deptNames.get(e.departmentId) ?? '',
      jobTitle: e.jobTitle,
      employmentType: e.employmentType,
      status: e.status,
      startDate: e.startDate,
    }));

    return { kind: 'employees' as const, headers, rows };
  }

  private async buildAttendanceReport(
    orgId: string,
    scopedIds: string[] | null,
    filters: ReportFilter,
  ) {
    const emps = await this.dataSource
      .getRepository(Employee)
      .find({ where: { organizationId: orgId } });
    const empById = new Map(emps.map((e) => [e.id, e]));

    const qb = this.dataSource
      .getRepository(AttendanceRecord)
      .createQueryBuilder('a')
      .where('a.organization_id = :orgId', { orgId });

    if (scopedIds) {
      if (scopedIds.length === 0) qb.andWhere('1 = 0');
      else qb.andWhere('a.employee_id IN (:...ids)', { ids: scopedIds });
    }
    if (filters.dateFrom) qb.andWhere('a.date >= :dateFrom', { dateFrom: filters.dateFrom });
    if (filters.dateTo) qb.andWhere('a.date <= :dateTo', { dateTo: filters.dateTo });
    if (filters.status) qb.andWhere('a.status = :status', { status: filters.status });

    const records = await qb.orderBy('a.date', 'DESC').getMany();
    const headers = [
      'date',
      'employeeCode',
      'employeeName',
      'status',
      'source',
      'breakMinutes',
      'workedMinutes',
    ];
    const rows = records.map((r) => {
      const emp = empById.get(r.employeeId);
      return {
        date: r.date,
        employeeCode: emp?.employeeCode ?? '',
        employeeName: emp ? `${emp.firstName} ${emp.lastName}` : '',
        status: r.status,
        source: r.source,
        breakMinutes: r.breakMinutes,
        workedMinutes: computeWorkedMinutes(r) ?? 0,
      };
    });

    return { kind: 'attendance' as const, headers, rows };
  }

  private async buildLeaveReport(
    orgId: string,
    scopedIds: string[] | null,
    filters: ReportFilter,
  ) {
    const [emps, types] = await Promise.all([
      this.dataSource.getRepository(Employee).find({ where: { organizationId: orgId } }),
      this.dataSource.getRepository(LeaveType).find({ where: { organizationId: orgId } }),
    ]);
    const empById = new Map(emps.map((e) => [e.id, e]));
    const typeById = new Map(types.map((t) => [t.id, t]));

    const qb = this.dataSource
      .getRepository(LeaveRequest)
      .createQueryBuilder('lr')
      .where('lr.organization_id = :orgId', { orgId });

    if (scopedIds) {
      if (scopedIds.length === 0) qb.andWhere('1 = 0');
      else qb.andWhere('lr.employee_id IN (:...ids)', { ids: scopedIds });
    }
    if (filters.dateFrom) qb.andWhere('lr.start_date >= :dateFrom', { dateFrom: filters.dateFrom });
    if (filters.dateTo) qb.andWhere('lr.end_date <= :dateTo', { dateTo: filters.dateTo });
    if (filters.status) qb.andWhere('lr.status = :status', { status: filters.status });

    const reqs = await qb.orderBy('lr.start_date', 'DESC').getMany();
    const headers = [
      'employeeCode',
      'employeeName',
      'leaveTypeCode',
      'startDate',
      'endDate',
      'days',
      'status',
    ];
    const rows = reqs.map((r) => {
      const emp = empById.get(r.employeeId);
      const lt = typeById.get(r.leaveTypeId);
      return {
        employeeCode: emp?.employeeCode ?? '',
        employeeName: emp ? `${emp.firstName} ${emp.lastName}` : '',
        leaveTypeCode: lt?.code ?? '',
        startDate: r.startDate,
        endDate: r.endDate,
        days: r.days,
        status: r.status,
      };
    });

    return { kind: 'leave' as const, headers, rows };
  }

  private async buildPayrollReport(orgId: string, filters: ReportFilter) {
    const qb = this.dataSource
      .getRepository(PayrollItem)
      .createQueryBuilder('pi')
      .innerJoinAndSelect('pi.run', 'run')
      .where('run.organization_id = :orgId', { orgId })
      .andWhere("run.status IN ('finalized', 'paid')");

    if (filters.period) qb.andWhere('run.period = :period', { period: filters.period });
    if (filters.status) qb.andWhere('run.status = :status', { status: filters.status });

    const items = await qb
      .orderBy('run.period', 'DESC')
      .addOrderBy('pi.employee_code', 'ASC')
      .getMany();

    const headers = [
      'period',
      'status',
      'currency',
      'employeeCode',
      'employeeName',
      'departmentName',
      'gross',
      'deductions',
      'net',
    ];
    const rows = items.map((i) => ({
      period: i.run?.period ?? '',
      status: i.run?.status ?? '',
      currency: i.run?.currency ?? '',
      employeeCode: i.employeeCode,
      employeeName: i.employeeName,
      departmentName: i.departmentName,
      gross: Number(i.gross).toFixed(2),
      deductions: Number(i.deductions).toFixed(2),
      net: Number(i.net).toFixed(2),
    }));

    return { kind: 'payroll' as const, headers, rows };
  }
}
