/**
 * Old results (the user, 2026-12-13): a Department Office brings in the
 * results of students who left before Acheva, as sets → levels → sheets.
 * Shapes as `acheva-nestjs/src/old-results` returns them.
 */

export type ArchiveSheetKind = 'GRADE_REPORT' | 'SEMESTER_RESULT';
export type ArchiveSheetStatus = 'DRAFT' | 'PENDING_HOD' | 'RETURNED' | 'APPROVED';
export type ArchiveSemester = '1ST SEMESTER' | '2ND SEMESTER';

export const SEMESTERS: readonly ArchiveSemester[] = ['1ST SEMESTER', '2ND SEMESTER'];

/** A department Exams & Records may work on (2026-12-21). */
export interface IArchiveDepartment {
  _id: string;
  name: string;
  faculty: { _id: string; name: string };
}

export interface IArchiveContext {
  /** Null for Exams & Records until they choose one. */
  department: { _id: string; name: string } | null;
  officeName: string;
  /** Exams & Records: any department of the university. */
  universityWide: boolean;
  /** Exams & Records' choices; null for a department's own office. */
  departments: IArchiveDepartment[] | null;
  /** The department's final level (500 for five years), or null when unknown. */
  finalLevel: number | null;
  /** "11 digits, e.g. 20171048835", or null when the university set no rule. */
  registrationNumbers: string | null;
}

/** One level of a set: a numeric level or an extra year, and its session. */
export interface IArchiveLevel {
  level: number | null;
  extraYear: number | null;
  session: string;
  key?: string;
  label?: string;
}

export interface IAlumniSet {
  _id: string;
  admissionYear: string;
  levels: Required<IArchiveLevel>[];
  createdAt: string;
  /** Sheets per status. */
  sheets: Partial<Record<ArchiveSheetStatus, number>>;
  alumni: number;
}

export interface IArchiveCourse {
  code: string;
  title: string | null;
  units: number | null;
  course?: string | null;
}

/** A sheet in a list: no rows. */
export interface IArchiveSheetSummary {
  _id: string;
  kind: ArchiveSheetKind;
  level: number | null;
  extraYear: number | null;
  levelKey: string;
  levelLabel: string;
  session: string;
  semester: ArchiveSemester;
  course: IArchiveCourse | null;
  /** How many course columns (a semester result). */
  columns: number;
  students: number;
  status: ArchiveSheetStatus;
  returnReason: string | null;
  method?: 'FILE' | 'PHOTO';
  submittedAt?: string | null;
  decidedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  /** The Head's list names the set. */
  admissionYear?: string;
}

export interface IAlumniSetDetail extends Omit<IAlumniSet, 'sheets'> {
  department: { _id: string; name: string };
  sheets: IArchiveSheetSummary[];
}

export interface IArchiveTotals {
  tnu: number | null;
  tgp: number | null;
  gpa: number | null;
}

/** What a check found: `field` is a column name (regNo, total, a course code…). */
export interface IRowIssue {
  field: string;
  level: 'ERROR' | 'WARNING';
  message: string;
}

export interface IArchiveRow {
  regNo: string;
  name: string;
  test?: number | null;
  lab?: number | null;
  exam?: number | null;
  total?: number | null;
  grade?: string | null;
  grades?: Record<string, string>;
  current?: IArchiveTotals | null;
  cumulative?: IArchiveTotals | null;
  remark?: string | null;
  issues?: IRowIssue[];
}

export interface IArchiveFile {
  index: number;
  originalName: string;
  mimeType: string | null;
  size: number;
}

export interface IArchiveTrailEvent {
  action: string;
  byName: string;
  at: string;
  note: string | null;
}

export interface IArchiveSheet {
  _id: string;
  set: { _id: string; admissionYear: string | null };
  department: { _id: string; name: string };
  /** The team that uploaded it (2026-12-21). */
  uploadedBy: 'DEPARTMENT_OFFICE' | 'EXAMS_RECORDS';
  /** "Mathematics Office" or "Exams & Records". */
  from: string;
  kind: ArchiveSheetKind;
  kindName: string;
  level: number | null;
  extraYear: number | null;
  levelKey: string;
  levelLabel: string;
  session: string;
  semester: ArchiveSemester;
  course: IArchiveCourse | null;
  columns: IArchiveCourse[];
  status: ArchiveSheetStatus;
  method: 'FILE' | 'PHOTO';
  files: IArchiveFile[];
  rows: IArchiveRow[];
  sheetIssues: IRowIssue[];
  errors: number;
  warnings: number;
  returnReason: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  trail: IArchiveTrailEvent[];
  createdAt: string;
  updatedAt: string;
}

export const KIND_LABELS: Record<ArchiveSheetKind, string> = {
  GRADE_REPORT: 'Official Grade Report',
  SEMESTER_RESULT: 'Semester Result',
};

export const STATUS_LABELS: Record<ArchiveSheetStatus, string> = {
  DRAFT: 'Draft',
  PENDING_HOD: 'With the Head',
  RETURNED: 'Returned',
  APPROVED: 'Approved',
};

export const TRAIL_LABELS: Record<string, string> = {
  CREATED: 'Uploaded',
  SUBMITTED: 'Sent to the Head',
  RETURNED: 'Returned',
  APPROVED: 'Approved',
};

/** "First semester" from "1ST SEMESTER". */
export function semesterLabel(semester: string): string {
  return semester.startsWith('1') ? 'First semester' : 'Second semester';
}

/** A sheet's name: "MTH 101 Official Grade Report" or "Semester Result". */
export function sheetName(sheet: Pick<IArchiveSheetSummary, 'kind' | 'course'>): string {
  return sheet.kind === 'GRADE_REPORT' && sheet.course
    ? `${sheet.course.code} ${KIND_LABELS.GRADE_REPORT}`
    : KIND_LABELS[sheet.kind];
}

/** The sessions of a set: 2017/2018 for the first level of the 2017 set. */
export function sessionFor(admissionYear: number, yearsIn: number): string {
  return `${admissionYear + yearsIn}/${admissionYear + yearsIn + 1}`;
}

/**
 * A set's levels before anyone changes them: 100 Level in the admission
 * year's session, one level a session up to the final level. Mirrors the
 * API's `defaultLevels`.
 */
export function defaultLevels(admissionYear: number, finalLevel: number | null): IArchiveLevel[] {
  const last = finalLevel && finalLevel >= 100 ? finalLevel : 500;
  const levels: IArchiveLevel[] = [];
  for (let level = 100, year = 0; level <= last; level += 100, year += 1) {
    levels.push({ level, extraYear: null, session: sessionFor(admissionYear, year) });
  }
  return levels;
}

export function levelLabel(entry: Pick<IArchiveLevel, 'level' | 'extraYear'>): string {
  return entry.extraYear ? `Extra Year ${entry.extraYear}` : `${entry.level} Level`;
}

export function levelKey(entry: Pick<IArchiveLevel, 'level' | 'extraYear'>): string {
  return entry.extraYear ? `EY${entry.extraYear}` : String(entry.level);
}

// ── Scanning a grade report (2026-12-23) ──────────────────────────────────
// Shapes as `acheva-nestjs/src/old-results/utils/archive-scan.ts` returns them.

export type ScanCellStatus = 'blank' | 'read' | 'uncertain' | 'unreadable';

export interface IScanCell {
  readonly status: ScanCellStatus;
  readonly value: string | number | null;
  /** Exactly what the reader saw, e.g. "S" or "6?". */
  readonly raw: string | null;
  readonly confidence: number | null;
}

export type ScanColumnKey =
  'serial' | 'registrationNumber' | 'name' | 'test' | 'lab' | 'exam' | 'total' | 'grade';

/** The cells a person may have to check against the paper. */
export type ScanField = 'regNo' | 'name' | 'test' | 'lab' | 'exam' | 'total' | 'grade';

export interface IScanColumn {
  readonly key: ScanColumnKey;
  readonly header: string;
  /** Printed in the heading, e.g. "C.A (30)"; null when it does not say. */
  readonly maximum: number | null;
}

export interface IScannedRow {
  /** 1, 2, 3… down the whole sheet, across its pages. */
  readonly rowNumber: number;
  /** Which photo the row is on (1 for the first). */
  readonly page: number;
  /** What the photo gave, every unsure value left empty. */
  readonly row: IArchiveRow;
  readonly cells: Partial<Record<ScanColumnKey, IScanCell>>;
  /** Cells to check against the paper before the draft is made. */
  readonly check: readonly ScanField[];
  /** test + lab + exam against the printed total; null with no total. */
  readonly sumMatches: boolean | null;
}

/** One photo's own reading: a page can print its maximums differently. */
export interface IScanPage {
  readonly page: number;
  readonly columns: readonly IScanColumn[];
  readonly skewDegrees: number;
  readonly warnings: readonly string[];
  readonly rows: number;
  readonly ms: number;
}

export interface IGradeReportScan {
  /** Every column any page has. */
  readonly columns: readonly IScanColumn[];
  readonly pages: readonly IScanPage[];
  /** Named by page when there are several. */
  readonly warnings: readonly string[];
  readonly rows: readonly IScannedRow[];
  readonly rowsToCheck: number;
  readonly sumMismatches: number;
  readonly ms: number;
}
