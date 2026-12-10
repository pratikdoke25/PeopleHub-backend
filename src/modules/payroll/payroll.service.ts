import { Injectable } from '@nestjs/common';
import { DataSource, IsNull, type EntityManager } from 'typeorm';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/app-error';
import type { ListOptions, Page } from '../../common/pagination/pagination';
import { AuditService } from '../../common/services/audit.service';
import { generatePayslipPdf } from '../../common/utils/pdf';
import { isUniqueViolation } from '../../database';
import type { AuthUser } from '../auth/auth.types';
import { Department } from '../departments/entities/department.entity';
import { Employee } from '../employees/entities/employee.entity';
import { NotificationService } from '../notifications/notification.service';
import { Organization } from '../organizations/entities/organization.entity';
import { PermissionService } from '../rbac/permission.service';
import type {
  CreateCompensationDto,
  CreatePayrollRunDto,
  RecordPaymentDto,
} from './dto/payroll.dto';
import { CompensationLine } from './entities/compensation-line.entity';
import { Compensation } from './entities/compensation.entity';
import { PayrollItem } from './entities/payroll-item.entity';
import { PayrollLine } from './entities/payroll-line.entity';
import { PayrollRun } from './entities/payroll-run.entity';

const periodBounds = (periodStart: string): { start: string; end: string } => {
  const [y, m] = periodStart.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return {
    start: periodStart,
    end: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
};

const toCents = (val: number | string): number => Math.round(Number(val) * 100);
const fromCents = (cents: number): string => (cents / 100).toFixed(2);

interface EligibleSelection {
  employee: Employee;
  departmentName: string;
  compensation: Compensation;
  grossCents: number;
  deductionsCents: number;
  netCents: number;
}

@Injectable()
export class PayrollService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly permissions: PermissionService,
    private readonly notifications: NotificationService,
    private readonly audit: AuditService,
  ) {}

  // ---- Compensations ----

  public async listCompensations(
    actor: AuthUser,
    tenantId: string | undefined,
    list: ListOptions = {},
    employeeId?: string,
  ): Promise<Page<Compensation>> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can view compensations');
    }

    const qb = this.dataSource
      .getRepository(Compensation)
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.lines', 'lines')
      .where('c.organization_id = :orgId', { orgId: ctx.organizationId });

    if (employeeId) {
      qb.andWhere('c.employee_id = :employeeId', { employeeId });
    }
    qb.orderBy('c.effective_from', 'DESC').addOrderBy('c.id', 'ASC');
    if (list.page) {
      qb.skip((list.page.no - 1) * list.page.size).take(list.page.size);
    }
    const [items, total] = await qb.getManyAndCount();
    return { items, total };
  }

  public async getCompensation(
    actor: AuthUser,
    id: string,
    tenantId?: string,
  ): Promise<Compensation> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can view compensations');
    }
    const comp = await this.dataSource.getRepository(Compensation).findOne({
      where: { id, organizationId: ctx.organizationId },
      relations: { lines: true },
    });
    if (!comp) {
      throw new NotFoundError(`Compensation with id '${id}' not found`);
    }
    return comp;
  }

  public async createCompensation(
    actor: AuthUser,
    input: CreateCompensationDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<Compensation> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can create compensations');
    }
    const orgId = ctx.organizationId;

    const emp = await this.dataSource.getRepository(Employee).findOne({
      where: { id: input.employeeId, organizationId: orgId, archivedAt: IsNull() },
    });
    if (!emp) {
      throw new BadRequestError(`Employee '${input.employeeId}' not found in organization`);
    }

    let earningCents = 0;
    let deductionCents = 0;
    for (const line of input.lines) {
      const c = toCents(line.amount);
      if (line.kind === 'earning') earningCents += c;
      else deductionCents += c;
    }

    if (earningCents <= 0) {
      throw new BadRequestError('Total earnings must be greater than zero');
    }
    if (deductionCents > earningCents) {
      throw new BadRequestError('Total deductions cannot exceed total earnings');
    }

    const org = await this.dataSource.getRepository(Organization).findOneBy({ id: orgId });
    const currency = input.currency ?? org?.payrollCurrency ?? 'INR';

    try {
      const created = await this.dataSource.transaction(async (em) => {
        const compRepo = em.getRepository(Compensation);
        const lineRepo = em.getRepository(CompensationLine);
        const comp = await compRepo.save(
          compRepo.create({
            organizationId: orgId,
            employeeId: emp.id,
            effectiveFrom: input.effectiveFrom,
            currency,
          }),
        );
        await lineRepo.save(
          input.lines.map((l) =>
            lineRepo.create({
              compensationId: comp.id,
              label: l.label,
              kind: l.kind,
              amount: fromCents(toCents(l.amount)),
            }),
          ),
        );

        await this.audit.record(
          {
            organizationId: orgId,
            actorId: actor.id,
            action: 'compensation.created',
            targetType: 'compensation',
            targetId: comp.id,
            details: { employeeId: emp.id, effectiveFrom: comp.effectiveFrom, currency },
            requestId,
          },
          em,
        );

        return (await compRepo.findOne({
          where: { id: comp.id },
          relations: { lines: true },
        }))!;
      });

      return created;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError(
          `Compensation already exists for employee on ${input.effectiveFrom}`,
        );
      }
      throw error;
    }
  }

  // ---- Payroll Runs ----

  public async listPayrollRuns(
    actor: AuthUser,
    tenantId: string | undefined,
    list: ListOptions = {},
  ): Promise<Page<PayrollRun>> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can access payroll runs');
    }

    const qb = this.dataSource
      .getRepository(PayrollRun)
      .createQueryBuilder('pr')
      .where('pr.organization_id = :orgId', { orgId: ctx.organizationId });

    qb.orderBy('pr.period', 'DESC').addOrderBy('pr.id', 'ASC');
    if (list.page) {
      qb.skip((list.page.no - 1) * list.page.size).take(list.page.size);
    }
    const [items, total] = await qb.getManyAndCount();
    return { items, total };
  }

  public async getPayrollRun(
    actor: AuthUser,
    id: string,
    tenantId?: string,
  ): Promise<PayrollRun> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can access payroll runs');
    }
    const run = await this.dataSource
      .getRepository(PayrollRun)
      .findOneBy({ id, organizationId: ctx.organizationId });
    if (!run) {
      throw new NotFoundError(`Payroll run with id '${id}' not found`);
    }
    return run;
  }

  public async createPayrollRun(
    actor: AuthUser,
    input: CreatePayrollRunDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<PayrollRun> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can create payroll runs');
    }

    const org = await this.dataSource
      .getRepository(Organization)
      .findOneBy({ id: ctx.organizationId });
    const currency = input.currency ?? org?.payrollCurrency ?? 'INR';

    try {
      const repo = this.dataSource.getRepository(PayrollRun);
      const created = await repo.save(
        repo.create({
          organizationId: ctx.organizationId,
          period: input.period,
          paymentDate: input.paymentDate,
          currency,
          status: 'draft',
        }),
      );
      await this.audit.record({
        organizationId: ctx.organizationId,
        actorId: actor.id,
        action: 'payroll_run.created',
        targetType: 'payroll_run',
        targetId: created.id,
        details: { period: created.period, currency },
        requestId,
      });
      return created;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError(`Payroll run already exists for period ${input.period}`);
      }
      throw error;
    }
  }

  public async calculateRun(
    actor: AuthUser,
    runId: string,
    tenantId?: string,
    requestId?: string,
  ): Promise<PayrollRun> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId || ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can calculate payroll');
    }

    return this.dataSource.transaction(async (em) => {
      const runRepo = em.getRepository(PayrollRun);
      const run = await runRepo
        .createQueryBuilder('pr')
        .setLock('pessimistic_write')
        .where('pr.id = :id AND pr.organization_id = :orgId', {
          id: runId,
          orgId: ctx.organizationId,
        })
        .getOne();

      if (!run) {
        throw new NotFoundError(`Payroll run with id '${runId}' not found`);
      }

      if (run.status === 'finalized' || run.status === 'paid') {
        throw new ConflictError('Finalized or paid payroll runs cannot be recalculated');
      }

      const selections = await this.resolveEligibleSelections(em, run);
      if (selections.length === 0) {
        throw new BadRequestError('No eligible active employees found for this payroll period');
      }

      const itemRepo = em.getRepository(PayrollItem);
      const lineRepo = em.getRepository(PayrollLine);

      await itemRepo.delete({ runId: run.id });

      for (const sel of selections) {
        const item = await itemRepo.save(
          itemRepo.create({
            runId: run.id,
            employeeId: sel.employee.id,
            compensationId: sel.compensation.id,
            employeeName: `${sel.employee.firstName} ${sel.employee.lastName}`.slice(0, 180),
            employeeCode: sel.employee.employeeCode,
            jobTitle: sel.employee.jobTitle,
            departmentName: sel.departmentName.slice(0, 80),
            gross: fromCents(sel.grossCents),
            deductions: fromCents(sel.deductionsCents),
            net: fromCents(sel.netCents),
          }),
        );

        const compLines = sel.compensation.lines ?? [];
        if (compLines.length > 0) {
          await lineRepo.save(
            compLines.map((cl) =>
              lineRepo.create({
                itemId: item.id,
                label: cl.label,
                kind: cl.kind,
                amount: cl.amount,
              }),
            ),
          );
        }
      }

      await runRepo.update({ id: run.id }, { status: 'calculated' });

      await this.audit.record(
        {
          organizationId: run.organizationId,
          actorId: actor.id,
          action: 'payroll_run.calculated',
          targetType: 'payroll_run',
          targetId: run.id,
          details: { itemCount: selections.length },
          requestId,
        },
        em,
      );

      return (await runRepo.findOneBy({ id: run.id }))!;
    });
  }

  public async finalizeRun(
    actor: AuthUser,
    runId: string,
    tenantId?: string,
    requestId?: string,
  ): Promise<PayrollRun> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId || ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can finalize payroll');
    }

    return this.dataSource.transaction(async (em) => {
      const runRepo = em.getRepository(PayrollRun);
      const run = await runRepo
        .createQueryBuilder('pr')
        .setLock('pessimistic_write')
        .where('pr.id = :id AND pr.organization_id = :orgId', {
          id: runId,
          orgId: ctx.organizationId,
        })
        .getOne();

      if (!run) {
        throw new NotFoundError(`Payroll run with id '${runId}' not found`);
      }

      if (run.status !== 'calculated') {
        throw new ConflictError(
          `Only calculated payroll runs can be finalized (current: ${run.status})`,
        );
      }

      const savedItems = await em
        .getRepository(PayrollItem)
        .find({ where: { runId: run.id } });
      if (savedItems.length === 0) {
        throw new ConflictError('Cannot finalize a payroll run with no items');
      }

      // Verify eligible employees & compensation selections have not changed since calculation
      const currentSelections = await this.resolveEligibleSelections(em, run);
      const savedMap = new Map(savedItems.map((i) => [i.employeeId, i.compensationId]));
      const currentMap = new Map(
        currentSelections.map((s) => [s.employee.id, s.compensation.id]),
      );

      if (savedMap.size !== currentMap.size) {
        throw new ConflictError(
          'Eligible employees changed since calculation; recalculate before finalizing',
        );
      }
      for (const [empId, compId] of currentMap) {
        if (savedMap.get(empId) !== compId) {
          throw new ConflictError(
            'Employee compensation changed since calculation; recalculate before finalizing',
          );
        }
      }

      await runRepo.update(
        { id: run.id },
        { status: 'finalized', finalizedById: actor.id, finalizedAt: new Date() },
      );

      await this.audit.record(
        {
          organizationId: run.organizationId,
          actorId: actor.id,
          action: 'payroll_run.finalized',
          targetType: 'payroll_run',
          targetId: run.id,
          details: { itemCount: savedItems.length },
          requestId,
        },
        em,
      );

      for (const sel of currentSelections) {
        if (sel.employee.userId) {
          await this.notifications.notifyUser(
            {
              userId: sel.employee.userId,
              category: 'payroll',
              title: `Payslip ready for ${run.period}`,
              body: `Your payslip for ${run.period} (${run.currency} ${fromCents(sel.netCents)}) has been finalized.`,
              targetId: run.id,
            },
            em,
          );
        }
      }

      return (await runRepo.findOneBy({ id: run.id }))!;
    });
  }

  public async recordPayment(
    actor: AuthUser,
    runId: string,
    input: RecordPaymentDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<PayrollRun> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId || ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can record payroll payment');
    }

    return this.dataSource.transaction(async (em) => {
      const runRepo = em.getRepository(PayrollRun);
      const run = await runRepo
        .createQueryBuilder('pr')
        .setLock('pessimistic_write')
        .where('pr.id = :id AND pr.organization_id = :orgId', {
          id: runId,
          orgId: ctx.organizationId,
        })
        .getOne();

      if (!run) {
        throw new NotFoundError(`Payroll run with id '${runId}' not found`);
      }

      if (run.status !== 'finalized') {
        throw new ConflictError(
          `Only finalized payroll runs can be marked paid (current: ${run.status})`,
        );
      }

      await runRepo.update(
        { id: run.id },
        {
          status: 'paid',
          paidAt: new Date(),
          paymentReference: input.paymentReference,
        },
      );

      await this.audit.record(
        {
          organizationId: run.organizationId,
          actorId: actor.id,
          action: 'payroll_run.paid',
          targetType: 'payroll_run',
          targetId: run.id,
          details: { paymentReference: input.paymentReference },
          requestId,
        },
        em,
      );

      return (await runRepo.findOneBy({ id: run.id }))!;
    });
  }

  public async listRunItems(
    actor: AuthUser,
    runId: string,
    tenantId?: string,
  ): Promise<PayrollItem[]> {
    const run = await this.getPayrollRun(actor, runId, tenantId);
    return this.dataSource.getRepository(PayrollItem).find({
      where: { runId: run.id },
      relations: { lines: true, run: true },
      order: { employeeCode: 'ASC' },
    });
  }

  public async getRunSummary(
    actor: AuthUser,
    runId: string,
    tenantId?: string,
  ) {
    const run = await this.getPayrollRun(actor, runId, tenantId);
    const items = await this.dataSource
      .getRepository(PayrollItem)
      .find({ where: { runId: run.id } });

    let totalGrossCents = 0;
    let totalDeductionsCents = 0;
    let totalNetCents = 0;

    for (const item of items) {
      totalGrossCents += toCents(item.gross);
      totalDeductionsCents += toCents(item.deductions);
      totalNetCents += toCents(item.net);
    }

    return {
      runId: run.id,
      period: run.period,
      paymentDate: run.paymentDate,
      currency: run.currency,
      status: run.status,
      employeeCount: items.length,
      totalGross: fromCents(totalGrossCents),
      totalDeductions: fromCents(totalDeductionsCents),
      totalNet: fromCents(totalNetCents),
    };
  }

  // ---- Payslips ----

  public async listPayslips(
    actor: AuthUser,
    tenantId: string | undefined,
    list: ListOptions = {},
    filters: { runId?: string; employeeId?: string; period?: string } = {},
  ): Promise<Page<PayrollItem>> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }

    const qb = this.dataSource
      .getRepository(PayrollItem)
      .createQueryBuilder('pi')
      .innerJoinAndSelect('pi.run', 'run')
      .leftJoinAndSelect('pi.lines', 'lines')
      .where('run.organization_id = :orgId', { orgId: ctx.organizationId })
      .andWhere("run.status IN ('finalized', 'paid')");

    if (ctx.scope !== 'organization') {
      if (!ctx.employee) return { items: [], total: 0 };
      qb.andWhere('pi.employee_id = :selfEmpId', { selfEmpId: ctx.employee.id });
    } else if (filters.employeeId) {
      qb.andWhere('pi.employee_id = :employeeId', { employeeId: filters.employeeId });
    }

    if (filters.runId) qb.andWhere('pi.run_id = :runId', { runId: filters.runId });
    if (filters.period) qb.andWhere('run.period = :period', { period: filters.period });

    qb.orderBy('run.period', 'DESC').addOrderBy('pi.id', 'ASC');
    if (list.page) {
      qb.skip((list.page.no - 1) * list.page.size).take(list.page.size);
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total };
  }

  public async getPayslip(
    actor: AuthUser,
    id: string,
    tenantId?: string,
  ): Promise<PayrollItem> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }

    const item = await this.dataSource
      .getRepository(PayrollItem)
      .createQueryBuilder('pi')
      .innerJoinAndSelect('pi.run', 'run')
      .leftJoinAndSelect('pi.lines', 'lines')
      .where('pi.id = :id', { id })
      .andWhere('run.organization_id = :orgId', { orgId: ctx.organizationId })
      .andWhere("run.status IN ('finalized', 'paid')")
      .getOne();

    if (!item) {
      throw new NotFoundError(`Payslip with id '${id}' not found`);
    }

    if (ctx.scope !== 'organization' && ctx.employee?.id !== item.employeeId) {
      throw new NotFoundError(`Payslip with id '${id}' not found`);
    }

    return item;
  }

  public async downloadPayslipPdf(
    actor: AuthUser,
    id: string,
    tenantId?: string,
  ): Promise<{ filename: string; buffer: Buffer }> {
    const item = await this.getPayslip(actor, id, tenantId);
    const run = item.run!;
    const org = await this.dataSource
      .getRepository(Organization)
      .findOneBy({ id: run.organizationId });

    const buffer = generatePayslipPdf({
      organizationName: org?.name ?? 'PeopleHub',
      period: run.period,
      paymentDate: run.paymentDate,
      currency: run.currency,
      status: run.status,
      employeeName: item.employeeName,
      employeeCode: item.employeeCode,
      jobTitle: item.jobTitle,
      departmentName: item.departmentName,
      gross: Number(item.gross).toFixed(2),
      deductions: Number(item.deductions).toFixed(2),
      net: Number(item.net).toFixed(2),
      lines: (item.lines ?? []).map((l) => ({
        label: l.label,
        kind: l.kind,
        amount: Number(l.amount).toFixed(2),
      })),
    });

    const filename = `payslip-${item.employeeCode}-${run.period}.pdf`;
    return { filename, buffer };
  }

  private async resolveEligibleSelections(
    em: EntityManager,
    run: PayrollRun,
  ): Promise<EligibleSelection[]> {
    const { start, end } = periodBounds(run.period);
    const employees = await em
      .getRepository(Employee)
      .createQueryBuilder('e')
      .where('e.organization_id = :orgId', { orgId: run.organizationId })
      .andWhere('e.archived_at IS NULL')
      .andWhere("e.status = 'active'")
      .andWhere('e.start_date <= :end', { end })
      .andWhere('(e.end_date IS NULL OR e.end_date >= :start)', { start })
      .orderBy('e.employee_code', 'ASC')
      .getMany();

    const depts = await em
      .getRepository(Department)
      .find({ where: { organizationId: run.organizationId } });
    const deptNameById = new Map(depts.map((d) => [d.id, d.name]));

    const compRepo = em.getRepository(Compensation);
    const selections: EligibleSelection[] = [];

    for (const emp of employees) {
      const isPartialMonth =
        emp.startDate > start || (emp.endDate !== null && emp.endDate !== undefined && emp.endDate < end);

      let comp: Compensation | null = null;
      if (isPartialMonth) {
        comp = await compRepo.findOne({
          where: { employeeId: emp.id, effectiveFrom: start },
          relations: { lines: true },
        });
        if (!comp) {
          throw new BadRequestError(
            `Partial employment month for employee '${emp.employeeCode}' requires an explicitly dated compensation for ${start}`,
          );
        }
      } else {
        comp = await compRepo
          .createQueryBuilder('c')
          .leftJoinAndSelect('c.lines', 'lines')
          .where('c.employee_id = :empId', { empId: emp.id })
          .andWhere('c.effective_from <= :start', { start })
          .orderBy('c.effective_from', 'DESC')
          .getOne();
        if (!comp) {
          throw new BadRequestError(
            `No applicable compensation found for employee '${emp.employeeCode}' as of ${start}`,
          );
        }
      }

      if (comp.currency !== run.currency) {
        throw new BadRequestError(
          `Compensation currency (${comp.currency}) for '${emp.employeeCode}' does not match payroll run currency (${run.currency})`,
        );
      }

      let grossCents = 0;
      let deductionsCents = 0;
      for (const line of comp.lines ?? []) {
        const c = toCents(line.amount);
        if (line.kind === 'earning') grossCents += c;
        else deductionsCents += c;
      }
      const netCents = grossCents - deductionsCents;
      if (netCents < 0) {
        throw new BadRequestError(
          `Computed net pay is negative for employee '${emp.employeeCode}'`,
        );
      }

      selections.push({
        employee: emp,
        departmentName: deptNameById.get(emp.departmentId) ?? 'Unknown',
        compensation: comp,
        grossCents,
        deductionsCents,
        netCents,
      });
    }

    return selections;
  }
}
