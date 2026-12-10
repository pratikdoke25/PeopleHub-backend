import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { OrganizationRepository } from '../../src/modules/organizations/organization.repository';
import { app, nestApp } from '../helpers/app';
import { createUserAndLogin } from '../helpers/auth';
import { setupTestDatabase } from '../helpers/db';

const orgRepo = nestApp.get(OrganizationRepository);

setupTestDatabase();

describe('Departments, Employees & Documents Integration Tests', () => {
  it('should manage departments, enforce deactivation block, and list department employees', async () => {
    const org = await orgRepo.create({ name: 'People Co', slug: 'people-co' });
    const hr = await createUserAndLogin({ role: 'org_admin', organizationId: org.id });

    const deptRes = await request(app)
      .post('/api/v1/departments')
      .set('Authorization', hr.authHeader)
      .send({ name: 'Engineering', description: 'Product Engineering' });
    expect(deptRes.status).toBe(201);
    const deptId = deptRes.body.data.id as string;

    // Duplicate CI name rejected
    const dupDept = await request(app)
      .post('/api/v1/departments')
      .set('Authorization', hr.authHeader)
      .send({ name: 'engineering' });
    expect(dupDept.status).toBe(409);

    // Create employee in department
    const empRes = await request(app)
      .post('/api/v1/employees')
      .set('Authorization', hr.authHeader)
      .send({
        employeeCode: 'EMP001',
        firstName: 'Alice',
        lastName: 'Smith',
        email: 'alice.smith@people.co',
        jobTitle: 'Software Engineer',
        departmentId: deptId,
        startDate: '2026-01-01',
      });
    expect(empRes.status).toBe(201);

    // Deactivation blocked while active employee assigned
    const deactivateRes = await request(app)
      .patch(`/api/v1/departments/${deptId}`)
      .set('Authorization', hr.authHeader)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(409);

    const listEmps = await request(app)
      .get(`/api/v1/departments/${deptId}/employees`)
      .set('Authorization', hr.authHeader);
    expect(listEmps.status).toBe(200);
    expect(listEmps.body.data).toHaveLength(1);
  });

  it('should enforce manager redaction, self-edit contact restrictions, cycle prevention, and archive dependencies', async () => {
    const org = await orgRepo.create({ name: 'Scope Co', slug: 'scope-co' });
    const hr = await createUserAndLogin({ role: 'org_admin', organizationId: org.id });
    const mgrUser = await createUserAndLogin({ role: 'manager', organizationId: org.id });
    const empUser = await createUserAndLogin({ role: 'user', organizationId: org.id });

    const dept = (
      await request(app)
        .post('/api/v1/departments')
        .set('Authorization', hr.authHeader)
        .send({ name: 'Platform' })
    ).body.data;

    const mgrEmp = (
      await request(app)
        .post('/api/v1/employees')
        .set('Authorization', hr.authHeader)
        .send({
          employeeCode: 'M001',
          firstName: 'Maya',
          lastName: 'Manager',
          email: 'maya@scope.co',
          jobTitle: 'Engineering Manager',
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
          employeeCode: 'E001',
          firstName: 'Bob',
          lastName: 'Builder',
          email: 'bob@scope.co',
          personalEmail: 'bob.personal@gmail.com',
          phone: '+19998887777',
          address: '42 Secret Lane',
          jobTitle: 'Backend Developer',
          departmentId: dept.id,
          managerId: mgrEmp.id,
          userId: empUser.user.id,
          startDate: '2026-01-01',
        })
    ).body.data;

    // Manager viewing team member does NOT see private contact fields
    const mgrView = await request(app)
      .get(`/api/v1/employees/${emp.id}`)
      .set('Authorization', mgrUser.authHeader);
    expect(mgrView.status).toBe(200);
    expect(mgrView.body.data.personalEmail).toBeUndefined();
    expect(mgrView.body.data.phone).toBeUndefined();
    expect(mgrView.body.data.address).toBeUndefined();

    // Employee can view own profile via /employees/me and update own phone
    const meRes = await request(app)
      .get('/api/v1/employees/me')
      .set('Authorization', empUser.authHeader);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.personalEmail).toBe('bob.personal@gmail.com');

    const selfUpdateOk = await request(app)
      .patch(`/api/v1/employees/${emp.id}`)
      .set('Authorization', empUser.authHeader)
      .send({ phone: '+19991112222' });
    expect(selfUpdateOk.status).toBe(200);
    expect(selfUpdateOk.body.data.phone).toBe('+19991112222');

    // Employee CANNOT update jobTitle
    const selfUpdateForbidden = await request(app)
      .patch(`/api/v1/employees/${emp.id}`)
      .set('Authorization', empUser.authHeader)
      .send({ jobTitle: 'CEO' });
    expect(selfUpdateForbidden.status).toBe(403);

    // Cycle prevention: making emp the manager of mgrEmp fails
    const cycleRes = await request(app)
      .patch(`/api/v1/employees/${mgrEmp.id}`)
      .set('Authorization', hr.authHeader)
      .send({ managerId: emp.id });
    expect(cycleRes.status).toBe(400);

    // Archiving manager blocked while active direct report exists
    const archiveMgrBlocked = await request(app)
      .delete(`/api/v1/employees/${mgrEmp.id}`)
      .set('Authorization', hr.authHeader);
    expect(archiveMgrBlocked.status).toBe(409);

    // Archive employee succeeds and disables linked user's access
    const archiveEmp = await request(app)
      .delete(`/api/v1/employees/${emp.id}`)
      .set('Authorization', hr.authHeader);
    expect(archiveEmp.status).toBe(204);

    const empAfterArchive = await request(app)
      .get('/api/v1/employees/me')
      .set('Authorization', empUser.authHeader);
    expect(empAfterArchive.status).toBe(401);
  });

  it('should upload, validate signature, download, and delete private employee documents', async () => {
    const org = await orgRepo.create({ name: 'Docs Co', slug: 'docs-co' });
    const hr = await createUserAndLogin({ role: 'org_admin', organizationId: org.id });
    const dept = (
      await request(app)
        .post('/api/v1/departments')
        .set('Authorization', hr.authHeader)
        .send({ name: 'HR' })
    ).body.data;
    const emp = (
      await request(app)
        .post('/api/v1/employees')
        .set('Authorization', hr.authHeader)
        .send({
          employeeCode: 'D001',
          firstName: 'Dana',
          lastName: 'Docs',
          email: 'dana@docs.co',
          jobTitle: 'Analyst',
          departmentId: dept.id,
          startDate: '2026-01-01',
        })
    ).body.data;

    // Reject spoofed PDF signature
    const badUpload = await request(app)
      .post(`/api/v1/employees/${emp.id}/documents`)
      .set('Authorization', hr.authHeader)
      .field('title', 'Fake PDF')
      .field('category', 'contract')
      .attach('file', Buffer.from('NOT-A-PDF'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    expect(badUpload.status).toBe(400);

    // Upload valid PDF
    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
    const uploadRes = await request(app)
      .post(`/api/v1/employees/${emp.id}/documents`)
      .set('Authorization', hr.authHeader)
      .field('title', 'Employment Contract')
      .field('category', 'contract')
      .attach('file', pdfBytes, {
        filename: 'contract.pdf',
        contentType: 'application/pdf',
      });
    expect(uploadRes.status).toBe(201);
    const docId = uploadRes.body.data.id as string;

    const dlRes = await request(app)
      .get(`/api/v1/documents/${docId}/download`)
      .set('Authorization', hr.authHeader);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.compare(dlRes.body, pdfBytes)).toBe(0);

    const delRes = await request(app)
      .delete(`/api/v1/documents/${docId}`)
      .set('Authorization', hr.authHeader);
    expect(delRes.status).toBe(204);
  });
});
