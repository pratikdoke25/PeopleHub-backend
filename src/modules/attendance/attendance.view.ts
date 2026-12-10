import type { AttendanceRecord } from './entities/attendance-record.entity';

export interface AttendanceRecordView {
  id: string;
  organizationId: string;
  employeeId: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  breakMinutes: number;
  workedMinutes: number | null;
  status: string;
  source: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export const computeWorkedMinutes = (rec: AttendanceRecord): number | null => {
  if (!rec.checkIn || !rec.checkOut) return null;
  const elapsed = Math.floor((rec.checkOut.getTime() - rec.checkIn.getTime()) / 60_000);
  return Math.max(0, elapsed - rec.breakMinutes);
};

export const attendanceRecordView = (rec: AttendanceRecord): AttendanceRecordView => ({
  id: rec.id,
  organizationId: rec.organizationId,
  employeeId: rec.employeeId,
  date: rec.date,
  checkIn: rec.checkIn ? rec.checkIn.toISOString() : null,
  checkOut: rec.checkOut ? rec.checkOut.toISOString() : null,
  breakMinutes: rec.breakMinutes,
  workedMinutes: computeWorkedMinutes(rec),
  status: rec.status,
  source: rec.source,
  notes: rec.notes,
  createdAt: rec.createdAt.toISOString(),
  updatedAt: rec.updatedAt.toISOString(),
});

export const attendanceRecordListView = (items: AttendanceRecord[]): AttendanceRecordView[] =>
  items.map(attendanceRecordView);
