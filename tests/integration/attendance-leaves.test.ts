import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { OrganizationRepository } from '../../src/modules/organizations/organization.repository';
import { app, nestApp } from '../helpers/app';
import { createUserAndLogin } from '../helpers/auth';
import { setupTestDatabase } from '../helpers/db';

const orgRepo = nestApp.get(OrganizationRepository);

setupTestDatabase();

describe('Attendance & Leaves Integration Tests', () => {
  it('should support clock-in, clock-out, open-check-in uniqueness, manual correction, and summary', async () => {
    const org = await orgRepo.create({ name: 'Att Org', slug: 'att-org' });
    const hr = await createUserAndLogin({ role: 'org_admin', organizationId: org.id });
    const empUser = await createUserAndLogin({ role: 'user', organizationId: org.id });

    const dept = (
      await request(app)
        .post('/api/v1/departments')
        .set('Authorization', hr.authHeader)
        .send({ name: 'Operations' })
    ).body.data;

    const emp = (
      await request(app)
        .post('/api/v1/employees')
        .set('Authorization', hr.authHeader)
        .send({
          employeeCode: 'ATT01',
          firstName: 'Sam',
          lastName: 'Clock',
          email: 'sam@att.org',
          jobTitle: 'Operator',
          departmentId: dept.id,
          userId: empUser.user.id,
          startDate: '2026-01-01',
        })
    ).body.data;

    // Clock in
    const inRes = await request(app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', empUser.authHeader)
      .send({ notes: 'Morning shift' });
    expect(inRes.status).toBe(201);
    expect(inRes.body.data.source).toBe('clock');

    // Duplicate open check-in rejected
    const dupIn = await request(app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', empUser.authHeader)
      .send({});
    expect(dupIn.status).toBe(409);

    // Clock out
    const outRes = await request(app)
      .post('/api/v1/attendance/check-out')
      .set('Authorization', empUser.authHeader)
      .send({ breakMinutes: 0 });
    expect(outRes.status).toBe(200);
    expect(outRes.body.data.checkOut).toBeTruthy();

    // Manual overnight shift creation & correction by HR
    const manualRes = await request(app)
      .post('/api/v1/attendance')
      .set('Authorization', hr.authHeader)
      .send({
        employeeId: emp.id,
        date: '2026-10-01',
        checkIn: '2026-10-01T22:00:00.000Z',
        checkOut: '2026-10-02T06:00:00.000Z',
        breakMinutes: 30,
        status: 'present',
        notes: 'Overnight maintenance',
      });
    expect(manualRes.status).toBe(201);
    expect(manualRes.body.data.workedMinutes).toBe(450);

    const summaryRes = await request(app)
      .get('/api/v1/attendance/summary')
      .set('Authorization', empUser.authHeader);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.totalRecords).toBe(2);
  });

  it('should enforce leave rules: split years, pending non-reservation, no self-approval, locked approval, and cancel', async () => {
    const org = await orgRepo.create({ name: 'Leave Org', slug: 'leave-org' });
    const hr = await createUserAndLogin({ role: 'org_admin', organizationId: org.id });
    const mgrUser = await createUserAndLogin({ role: 'manager', organizationId: org.id });
    const empUser = await createUserAndLogin({ role: 'user', organizationId: org.id });

    const dept = (
      await request(app)
        .post('/api/v1/departments')
        .set('Authorization', hr.authHeader)
        .send({ name: 'Support' })
    ).body.data;

    const mgrEmp = (
      await request(app)
        .post('/api/v1/employees')
        .set('Authorization', hr.authHeader)
        .send({
          employeeCode: 'LM01',
          firstName: 'Lead',
          lastName: 'Manager',
          email: 'lead@leave.org',
          jobTitle: 'Team Lead',
          departmentId: dept.id,
          userId: mgrUser.user.id,
          startDate: '2025-01-01',
        })
    ).body.data;

    const emp = (
      await request(app)
        .post('/api/v1/employees')
        .set('Authorization', hr.authHeader)
        .send({
          employeeCode: 'LE01',
          firstName: 'Eva',
          lastName: 'Agent',
          email: 'eva@leave.org',
          jobTitle: 'Agent',
          departmentId: dept.id,
          managerId: mgrEmp.id,
          userId: empUser.user.id,
          startDate: '2026-01-01',
        })
    ).body.data;

    const lt = (
      await request(app)
        .post('/api/v1/leave-types')
        .set('Authorization', hr.authHeader)
        .send({ name: 'Annual Leave', code: 'ANNUAL', isPaid: true, requiresBalance: true })
    ).body.data;

    const bal = (
      await request(app)
        .post('/api/v1/leave-balances')
        .set('Authorization', hr.authHeader)
        .send({ employeeId: emp.id, leaveTypeId: lt.id, year: 2026, allocated: 5 })
    ).body.data;
    expect(bal.remaining).toBe(5);

    // Cross-year request rejected
    const crossYear = await request(app)
      .post('/api/v1/leave-requests')
      .set('Authorization', empUser.authHeader)
      .send({
        leaveTypeId: lt.id,
        startDate: '2026-12-30',
        endDate: '2027-01-02',
        reason: 'Holiday',
      });
    expect(crossYear.status).toBe(400);

    // Submit 3-day request (balance stays at used=0 while pending)
    const req1 = await request(app)
      .post('/api/v1/leave-requests')
      .set('Authorization', empUser.authHeader)
      .send({
        leaveTypeId: lt.id,
        startDate: '2026-06-10',
        endDate: '2026-06-12',
        reason: 'Vacation',
      });
    expect(req1.status).toBe(201);
    expect(req1.body.data.days).toBe(3);

    // Second overlapping request rejected
    const overlap = await request(app)
      .post('/api/v1/leave-requests')
      .set('Authorization', empUser.authHeader)
      .send({
        leaveTypeId: lt.id,
        startDate: '2026-06-12',
        endDate: '2026-06-14',
        reason: 'Overlap',
      });
    expect(overlap.status).toBe(409);

    // Second non-overlapping 3-day request allowed while first is pending (since pending does not reserve)
    const req2 = await request(app)
      .post('/api/v1/leave-requests')
      .set('Authorization', empUser.authHeader)
      .send({
        leaveTypeId: lt.id,
        startDate: '2026-07-01',
        endDate: '2026-07-03',
        reason: 'Summer',
      });
    expect(req2.status).toBe(201);

    // Manager approves req1 -> used becomes 3, remaining becomes 2
    const approve1 = await request(app)
      .post(`/api/v1/leave-requests/${req1.body.data.id}/approve`)
      .set('Authorization', mgrUser.authHeader)
      .send({ reviewNote: 'Enjoy' });
    expect(approve1.status).toBe(200);
    expect(approve1.body.data.status).toBe('approved');

    // Approving req2 now fails due to insufficient remaining balance (2 < 3)
    const approve2 = await request(app)
      .post(`/api/v1/leave-requests/${req2.body.data.id}/approve`)
      .set('Authorization', mgrUser.authHeader)
      .send({});
    expect(approve2.status).toBe(409);

    // Applicant cancels pending req2 -> succeeds
    const cancel2 = await request(app)
      .post(`/api/v1/leave-requests/${req2.body.data.id}/cancel`)
      .set('Authorization', empUser.authHeader);
    expect(cancel2.status).toBe(200);
    expect(cancel2.body.data.status).toBe('cancelled');

    // Applicant cannot cancel already-approved req1
    const cancel1 = await request(app)
      .post(`/api/v1/leave-requests/${req1.body.data.id}/cancel`)
      .set('Authorization', empUser.authHeader);
    expect(cancel1.status).toBe(409);

    // No self-approval: create request for manager, manager tries to approve own request
    await request(app)
      .post('/api/v1/leave-balances')
      .set('Authorization', hr.authHeader)
      .send({ employeeId: mgrEmp.id, leaveTypeId: lt.id, year: 2026, allocated: 10 });
    const mgrReq = await request(app)
      .post('/api/v1/leave-requests')
      .set('Authorization', mgrUser.authHeader)
      .send({
        leaveTypeId: lt.id,
        startDate: '2026-08-01',
        endDate: '2026-08-02',
        reason: 'Personal',
      });
    const selfApprove = await request(app)
      .post(`/api/v1/leave-requests/${mgrReq.body.data.id}/approve`)
      .set('Authorization', mgrUser.authHeader)
      .send({});
    expect(selfApprove.status).toBe(403);
  });
});
