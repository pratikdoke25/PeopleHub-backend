import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import path from 'path';
import { DataSource } from 'typeorm';
import { BadRequestError, NotFoundError } from '../../common/errors/app-error';
import { AuditService } from '../../common/services/audit.service';
import { detectDocumentSignature } from '../../common/utils/file-signature';
import { appConfig, type AppConfig } from '../../config/app.config';
import type { AuthUser } from '../auth/auth.types';
import { uploadDocumentBodySchema } from './dto/employee.dto';
import { EmployeeDocument } from './entities/employee-document.entity';
import { EmployeeService } from './employee.service';

export interface UploadedDocumentFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

@Injectable()
export class EmployeeDocumentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly employees: EmployeeService,
    private readonly audit: AuditService,
    @Inject(appConfig.KEY) private readonly config: AppConfig,
  ) {}

  private get repo() {
    return this.dataSource.getRepository(EmployeeDocument);
  }

  private resolveDiskPath(relativePath: string): string {
    return path.resolve(this.config.STORAGE_ROOT, relativePath);
  }

  public async listForEmployee(
    actor: AuthUser,
    employeeId: string,
    tenantId?: string,
  ): Promise<EmployeeDocument[]> {
    const { employee } = await this.employees.getById(actor, employeeId, tenantId);
    return this.repo.find({
      where: { employeeId: employee.id },
      order: { createdAt: 'DESC' },
    });
  }

  public async upload(
    actor: AuthUser,
    employeeId: string,
    file: UploadedDocumentFile | undefined,
    body: unknown,
    tenantId?: string,
    requestId?: string,
  ): Promise<EmployeeDocument> {
    if (!file || !file.buffer) {
      throw new BadRequestError('A PDF, PNG, or JPEG file is required');
    }

    const parsedBody = uploadDocumentBodySchema.safeParse(body);
    if (!parsedBody.success) {
      throw new BadRequestError('Invalid document metadata', parsedBody.error.issues);
    }

    const sig = detectDocumentSignature(file.buffer, file.mimetype);
    if (!sig.valid) {
      throw new BadRequestError(
        'Invalid file type, signature, or size (PDF/PNG/JPEG up to 10 MiB allowed)',
      );
    }

    const { employee } = await this.employees.getById(actor, employeeId, tenantId);
    const docId = randomUUID();
    const relPath = path.posix.join('docs', `${docId}.${sig.extension}`);
    const fullPath = this.resolveDiskPath(relPath);

    await mkdir(path.dirname(fullPath), { recursive: true });
    await writeFile(fullPath, file.buffer);

    const doc = await this.repo.save(
      this.repo.create({
        id: docId,
        employeeId: employee.id,
        title: parsedBody.data.title,
        category: parsedBody.data.category,
        file: relPath,
        originalName: (file.originalname || `${docId}.${sig.extension}`).slice(0, 255),
        contentType: sig.contentType,
        size: file.buffer.length,
        uploadedById: actor.id,
      }),
    );

    await this.audit.record({
      organizationId: employee.organizationId,
      actorId: actor.id,
      action: 'employee_document.uploaded',
      targetType: 'employee_document',
      targetId: doc.id,
      details: { employeeId: employee.id, category: doc.category, size: doc.size },
      requestId,
    });

    return doc;
  }

  public async getMetadata(
    actor: AuthUser,
    documentId: string,
    tenantId?: string,
  ): Promise<EmployeeDocument> {
    const doc = await this.repo.findOneBy({ id: documentId });
    if (!doc) {
      throw new NotFoundError(`Document with id '${documentId}' not found`);
    }
    await this.employees.getById(actor, doc.employeeId, tenantId);
    return doc;
  }

  public async download(
    actor: AuthUser,
    documentId: string,
    tenantId?: string,
  ): Promise<{ doc: EmployeeDocument; buffer: Buffer }> {
    const doc = await this.getMetadata(actor, documentId, tenantId);
    const fullPath = this.resolveDiskPath(doc.file);
    try {
      const buffer = await readFile(fullPath);
      return { doc, buffer };
    } catch {
      throw new NotFoundError(`Document file for '${documentId}' not found in storage`);
    }
  }

  public async delete(
    actor: AuthUser,
    documentId: string,
    tenantId?: string,
    requestId?: string,
  ): Promise<void> {
    const doc = await this.getMetadata(actor, documentId, tenantId);
    const { employee } = await this.employees.getById(actor, doc.employeeId, tenantId);
    await this.repo.delete({ id: doc.id });
    await unlink(this.resolveDiskPath(doc.file)).catch(() => undefined);

    await this.audit.record({
      organizationId: employee.organizationId,
      actorId: actor.id,
      action: 'employee_document.deleted',
      targetType: 'employee_document',
      targetId: doc.id,
      details: { employeeId: doc.employeeId },
      requestId,
    });
  }
}
