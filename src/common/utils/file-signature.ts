export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MiB

export const ALLOWED_DOCUMENT_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

/**
 * Validates uploaded employee documents against PDF, PNG, and JPEG MIME types and magic bytes.
 */
export const detectDocumentSignature = (
  buffer: Buffer,
  declaredMime: string,
): { valid: boolean; extension: string; contentType: string } => {
  if (buffer.length === 0 || buffer.length > MAX_DOCUMENT_BYTES) {
    return { valid: false, extension: '', contentType: declaredMime };
  }

  // PDF: %PDF-
  if (
    declaredMime === 'application/pdf' &&
    buffer.subarray(0, 5).toString('ascii') === '%PDF-'
  ) {
    return { valid: true, extension: 'pdf', contentType: 'application/pdf' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    declaredMime === 'image/png' &&
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { valid: true, extension: 'png', contentType: 'image/png' };
  }

  // JPEG: FF D8 FF
  if (
    (declaredMime === 'image/jpeg' || declaredMime === 'image/jpg') &&
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { valid: true, extension: 'jpg', contentType: 'image/jpeg' };
  }

  return { valid: false, extension: '', contentType: declaredMime };
};
