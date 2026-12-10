import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { NotificationService } from '../../src/modules/notifications/notification.service';
import { OrganizationRepository } from '../../src/modules/organizations/organization.repository';
import { app, nestApp } from '../helpers/app';
import { createUserAndLogin } from '../helpers/auth';
import { setupTestDatabase } from '../helpers/db';

const orgRepo = nestApp.get(OrganizationRepository);
const notificationService = nestApp.get(NotificationService);

setupTestDatabase();

describe('Payroll, Payslips, Notifications & Reporting Integration Tests', () => {
  it('should execute full payroll lifecycle, generate payslip PDFs, notify employees, and export CSV reports', async () => {
    const org = await orgRepo.create({ name: 'Payroll Co', slug: 'payroll-co' });
    const superAdmin = await createUserAndLogin({ role: 'super_admin' });
    const hr = await createUserAndLogin({ role: 'org_admin', organizationId: org.id });
    const empUser = await createUserAndLogin({ role: 'user', organizationId: org.id });

    const dept = (
      await request(app)
        .post('/api/v1/departments')
        .set('Authorization', hr.authHeader)
        .send({ name: 'Finance' })
    ).body.data;

    const emp = (
      await request(app)
        .post('/api/v1/employees')
        .set('Authorization', hr.authHeader)
        .send({
          employeeCode: 'PAY01',
          firstName: 'Priya',
          lastName: 'Patel',
          email: 'priya@payroll.co',
          jobTitle: 'Controller',
          departmentId: dept.id,
          userId: empUser.user.id,
          startDate: '2026-01-01',
        })
    ).body.data;

    // Create effective-dated compensation (Super Admin has payroll permission)
    const compRes = await request(app)
      .post('/api/v1/compensations')
      .set('Authorization', superAdmin.authHeader)
      .set('x-organization-id', org.id)
      .send({
        employeeId: emp.id,
        effectiveFrom: '2026-09-01',
        currency: 'INR',
        lines: [
          { label: 'Base Salary', kind: 'earning', amount: 100000 },
          { label: 'HRA', kind: 'earning', amount: 25000 },
          { label: 'Tax', kind: 'deduction', amount: 15000 },
        ],
      });
    expect(compRes.status).toBe(201);

    // Create draft payroll run for 2026-10-01
    const runRes = await request(app)
      .post('/api/v1/payroll-runs')
      .set('Authorization', superAdmin.authHeader)
      .set('x-organization-id', org.id)
      .send({ period: '2026-10-01', paymentDate: '2026-10-31', currency: 'INR' });
    expect(runRes.status).toBe(201);
    const runId = runRes.body.data.id as string;

    // Calculate
    const calcRes = await request(app)
      .post(`/api/v1/payroll-runs/${runId}/calculate`)
      .set('Authorization', superAdmin.authHeader)
      .set('x-organization-id', org.id);
    expect(calcRes.status).toBe(200);
    expect(calcRes.body.data.status).toBe('calculated');

    // Summary
    const sumRes = await request(app)
      .get(`/api/v1/payroll-runs/${runId}/summary`)
      .set('Authorization', superAdmin.authHeader)
      .set('x-organization-id', org.id);
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.data).toMatchObject({
      employeeCount: 1,
      totalGross: '125000.00',
      totalDeductions: '15000.00',
      totalNet: '110000.00',
    });

    // If a new compensation version is added for 2026-10-01 after calculation, finalization rejects
    await request(app)
      .post('/api/v1/compensations')
      .set('Authorization', superAdmin.authHeader)
      .set('x-organization-id', org.id)
      .send({
        employeeId: emp.id,
        effectiveFrom: '2026-10-01',
        currency: 'INR',
        lines: [{ label: 'Base Salary', kind: 'earning', amount: 130000 }],
      });

    const staleFinalize = await request(app)
      .post(`/api/v1/payroll-runs/${runId}/finalize`)
      .set('Authorization', superAdmin.authHeader)
      .set('x-organization-id', org.id);
    expect(staleFinalize.status).toBe(409);

    // Recalculate and finalize
    await request(app)
      .post(`/api/v1/payroll-runs/${runId}/calculate`)
      .set('Authorization', superAdmin.authHeader)
      .set('x-organization-id', org.id);

    const finalizeRes = await request(app)
      .post(`/api/v1/payroll-runs/${runId}/finalize`)
      .set('Authorization', superAdmin.authHeader)
      .set('x-organization-id', org.id);
    expect(finalizeRes.status).toBe(200);
    expect(finalizeRes.body.data.status).toBe('finalized');

    // Finalized run cannot be recalculated
    const recalcFinalized = await request(app)
      .post(`/api/v1/payroll-runs/${runId}/calculate`)
      .set('Authorization', superAdmin.authHeader)
      .set('x-organization-id', org.id);
    expect(recalcFinalized.status).toBe(409);

    // Record payment
    const paidRes = await request(app)
      .post(`/api/v1/payroll-runs/${runId}/record-payment`)
      .set('Authorization', superAdmin.authHeader)
      .set('x-organization-id', org.id)
      .send({ paymentReference: 'BANK-UTR-202610' });
    expect(paidRes.status).toBe(200);
    expect(paidRes.body.data.status).toBe('paid');

    // Employee lists own payslip and downloads valid PDF
    const payslipsRes = await request(app)
      .get('/api/v1/payslips')
      .set('Authorization', empUser.authHeader);
    expect(payslipsRes.status).toBe(200);
    expect(payslipsRes.body.data).toHaveLength(1);
    const payslipId = payslipsRes.body.data[0].id as string;

    const pdfRes = await request(app)
      .get(`/api/v1/payslips/${payslipId}/download`)
      .set('Authorization', empUser.authHeader);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // Employee received in-app notification & outbox email
    const notifRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', empUser.authHeader);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data).toHaveLength(1);

    const markAll = await request(app)
      .post('/api/v1/notifications/read-all')
      .set('Authorization', empUser.authHeader);
    expect(markAll.status).toBe(200);
    expect(markAll.body.data.updated).toBe(1);

    // Weekly digest preference + deduplicated outbox
    await request(app)
      .patch('/api/v1/notification-preferences')
      .set('Authorization', empUser.authHeader)
      .send({ weeklyDigest: true });
    expect(await notificationService.queueWeeklyDigest()).toBe(1);
    expect(await notificationService.queueWeeklyDigest()).toBe(0);

    const outboxRes = await notificationService.processOutboxBatch();
    expect(outboxRes.sent).toBeGreaterThanOrEqual(1);

    // Dashboard & Reports
    const dashRes = await request(app)
      .get('/api/v1/dashboard')
      .set('Authorization', superAdmin.authHeader)
      .set('x-organization-id', org.id);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.payroll.totalNet).toBe('130000.00');

    // HR/Admin can export employees CSV, but is denied payroll report
    const hrEmpCsv = await request(app)
      .get('/api/v1/reports/employees/export')
      .set('Authorization', hr.authHeader);
    expect(hrEmpCsv.status).toBe(200);
    expect(hrEmpCsv.headers['content-type']).toContain('text/csv');
    expect(hrEmpCsv.text).toContain('PAY01');

    const hrPayrollDeny = await request(app)
      .get('/api/v1/reports/payroll')
      .set('Authorization', hr.authHeader);
    expect(hrPayrollDeny.status).toBe(403);

    const superPayrollCsv = await request(app)
      .get('/api/v1/reports/payroll/export')
      .set('Authorization', superAdmin.authHeader)
      .set('x-organization-id', org.id);
    expect(superPayrollCsv.status).toBe(200);
    expect(superPayrollCsv.text).toContain('130000.00');
  });
});
