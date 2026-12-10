export interface PayslipPdfData {
  organizationName: string;
  period: string;
  paymentDate: string;
  currency: string;
  status: string;
  employeeName: string;
  employeeCode: string;
  jobTitle: string;
  departmentName: string;
  gross: string;
  deductions: string;
  net: string;
  lines: { label: string; kind: string; amount: string }[];
}

const escapePdfText = (text: string): string =>
  text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/**
 * Generates a valid, self-contained PDF 1.4 payslip document without external binaries.
 */
export const generatePayslipPdf = (data: PayslipPdfData): Buffer => {
  const lines: string[] = [
    'BT',
    '/F1 16 Tf',
    '50 760 Td',
    `(${escapePdfText(data.organizationName)} - Payslip) Tj`,
    '/F1 10 Tf',
    '0 -22 Td',
    `(${escapePdfText(`Period: ${data.period}   Payment Date: ${data.paymentDate}   Status: ${data.status.toUpperCase()}`)}) Tj`,
    '0 -18 Td',
    `(${escapePdfText(`Employee: ${data.employeeName} (${data.employeeCode})`)}) Tj`,
    '0 -15 Td',
    `(${escapePdfText(`Department: ${data.departmentName}   Title: ${data.jobTitle}`)}) Tj`,
    '0 -24 Td',
    '(Breakdown:) Tj',
  ];

  for (const item of data.lines) {
    lines.push('0 -14 Td');
    const sign = item.kind === 'deduction' ? '-' : '+';
    lines.push(
      `(${escapePdfText(`  [${item.kind.toUpperCase()}] ${item.label}: ${sign}${data.currency} ${item.amount}`)}) Tj`,
    );
  }

  lines.push('0 -22 Td');
  lines.push(`(${escapePdfText(`Gross Earnings: ${data.currency} ${data.gross}`)}) Tj`);
  lines.push('0 -15 Td');
  lines.push(`(${escapePdfText(`Total Deductions: ${data.currency} ${data.deductions}`)}) Tj`);
  lines.push('0 -18 Td');
  lines.push('/F1 12 Tf');
  lines.push(`(${escapePdfText(`Net Pay: ${data.currency} ${data.net}`)}) Tj`);
  lines.push('ET');

  const streamContent = lines.join('\n');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${offsets[i]!.toString().padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
};
