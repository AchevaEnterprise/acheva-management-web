import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { IAPIResponse } from '../../core/models/api-response.model';
import {
  ArchiveSemester,
  ArchiveSheetKind,
  IAlumniSet,
  IAlumniSetDetail,
  IArchiveContext,
  IArchiveCourse,
  IArchiveLevel,
  IArchiveRow,
  IArchiveSheet,
  IGradeReportScan,
} from './old-results.model';

export interface IUploadSheet {
  kind: ArchiveSheetKind;
  levelKey: string;
  semester: ArchiveSemester;
  /** A grade report's course. */
  courseCode?: string;
  courseTitle?: string;
  units?: number | null;
  file: File;
}

/** Photos of an Official Grade Report, one per page in order, and which report it is. */
export interface IScanGradeReport {
  levelKey: string;
  semester: ArchiveSemester;
  courseCode: string;
  courseTitle?: string;
  units?: number | null;
  photos: File[];
}

export interface ISheetChanges {
  rows: IArchiveRow[];
  course?: IArchiveCourse;
  columns?: IArchiveCourse[];
}

/** A Department Office's old results: `/old-results` on the API (2026-12-13). */
@Injectable({ providedIn: 'root' })
export class OldResultsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.BASE_URL}/old-results`;

  /** `department`: the one Exams & Records chose; an office's own is used otherwise. */
  context(department?: string | null): Observable<IArchiveContext> {
    return this.http
      .get<IAPIResponse<IArchiveContext>>(`${this.base}/context`, { params: departmentParam(department) })
      .pipe(map((resp) => resp.data));
  }

  sets(department?: string | null): Observable<IAlumniSet[]> {
    return this.http
      .get<IAPIResponse<IAlumniSet[]>>(`${this.base}/sets`, { params: departmentParam(department) })
      .pipe(map((resp) => resp.data ?? []));
  }

  createSet(admissionYear: string, levels: IArchiveLevel[], department?: string | null): Observable<IAlumniSet> {
    return this.http
      .post<IAPIResponse<IAlumniSet>>(`${this.base}/sets`, {
        admissionYear,
        levels: levels.map(plainLevel),
        ...(department ? { department } : {}),
      })
      .pipe(map((resp) => resp.data));
  }

  updateSet(id: string, levels: IArchiveLevel[]): Observable<IAlumniSet> {
    return this.http
      .patch<IAPIResponse<IAlumniSet>>(`${this.base}/sets/${id}`, { levels: levels.map(plainLevel) })
      .pipe(map((resp) => resp.data));
  }

  set(id: string): Observable<IAlumniSetDetail> {
    return this.http.get<IAPIResponse<IAlumniSetDetail>>(`${this.base}/sets/${id}`).pipe(map((resp) => resp.data));
  }

  upload(setId: string, upload: IUploadSheet): Observable<IArchiveSheet> {
    const form = new FormData();
    form.append('kind', upload.kind);
    form.append('levelKey', upload.levelKey);
    form.append('semester', upload.semester);
    if (upload.courseCode) form.append('courseCode', upload.courseCode);
    if (upload.courseTitle) form.append('courseTitle', upload.courseTitle);
    if (upload.units) form.append('units', String(upload.units));
    form.append('file', upload.file, upload.file.name);
    return this.http
      .post<IAPIResponse<IArchiveSheet>>(`${this.base}/sets/${setId}/sheets`, form)
      .pipe(map((resp) => resp.data));
  }

  /** Read the photos of a grade report, one per page (2026-12-23). The API stores nothing. */
  scan(setId: string, scan: IScanGradeReport): Observable<IGradeReportScan> {
    const form = new FormData();
    form.append('levelKey', scan.levelKey);
    form.append('semester', scan.semester);
    form.append('courseCode', scan.courseCode);
    for (const photo of scan.photos) form.append('file', photo, photo.name);
    return this.http
      .post<IAPIResponse<IGradeReportScan>>(`${this.base}/sets/${setId}/sheets/scan`, form)
      .pipe(map((resp) => resp.data));
  }

  /** The rows as checked against the paper: a new draft. No photo is sent or kept. */
  createFromPhoto(setId: string, scan: IScanGradeReport, rows: IArchiveRow[]): Observable<IArchiveSheet> {
    return this.http
      .post<IAPIResponse<IArchiveSheet>>(`${this.base}/sets/${setId}/sheets/photo`, {
        levelKey: scan.levelKey,
        semester: scan.semester,
        courseCode: scan.courseCode,
        ...(scan.courseTitle ? { courseTitle: scan.courseTitle } : {}),
        ...(scan.units ? { units: scan.units } : {}),
        rows: rows.map(plainRow),
      })
      .pipe(map((resp) => resp.data));
  }

  sheet(id: string): Observable<IArchiveSheet> {
    return this.http.get<IAPIResponse<IArchiveSheet>>(`${this.base}/sheets/${id}`).pipe(map((resp) => resp.data));
  }

  save(id: string, changes: ISheetChanges): Observable<IArchiveSheet> {
    return this.http
      .patch<IAPIResponse<IArchiveSheet>>(`${this.base}/sheets/${id}`, {
        rows: changes.rows.map(plainRow),
        ...(changes.course ? { course: plainCourse(changes.course) } : {}),
        ...(changes.columns ? { columns: changes.columns.map(plainCourse) } : {}),
      })
      .pipe(map((resp) => resp.data));
  }

  submit(id: string): Observable<IArchiveSheet> {
    return this.http
      .post<IAPIResponse<IArchiveSheet>>(`${this.base}/sheets/${id}/submit`, {})
      .pipe(map((resp) => resp.data));
  }

  remove(id: string): Observable<unknown> {
    return this.http.delete(`${this.base}/sheets/${id}`);
  }

  file(id: string, index: number): Observable<Blob> {
    return this.http.get(`${this.base}/sheets/${id}/files/${index}`, { responseType: 'blob' });
  }
}

const departmentParam = (department?: string | null): Record<string, string> =>
  department ? { department } : {};

const plainLevel = (entry: IArchiveLevel): IArchiveLevel => ({
  level: entry.level,
  extraYear: entry.extraYear,
  session: entry.session.trim(),
});

const plainCourse = (course: IArchiveCourse): IArchiveCourse => ({
  code: course.code,
  title: course.title || null,
  units: course.units ?? null,
});

/** Only what the API takes back: the checks are worked out again there. */
function plainRow(row: IArchiveRow): IArchiveRow {
  const out: IArchiveRow = { regNo: row.regNo.trim(), name: row.name.trim() };
  for (const key of ['test', 'lab', 'exam', 'total'] as const) {
    if (row[key] !== undefined) out[key] = row[key] ?? null;
  }
  if (row.grade !== undefined) out.grade = row.grade ? row.grade.trim().toUpperCase() : null;
  if (row.grades) out.grades = row.grades;
  if (row.current !== undefined) out.current = row.current ?? null;
  if (row.cumulative !== undefined) out.cumulative = row.cumulative ?? null;
  if (row.remark !== undefined) out.remark = row.remark || null;
  return out;
}
