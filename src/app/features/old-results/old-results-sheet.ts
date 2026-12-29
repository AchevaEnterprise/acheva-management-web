import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, of, Subscription, switchMap } from 'rxjs';
import { keepFresh } from '../../core/live-data';
import { formatDate, formatDateTime } from '../../core/sheet-format';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialog, IConfirmData } from '../../shared/confirm-dialog';
import { Skeleton } from '../../shared/skeleton';
import { fileSize, messageOf, numberText, readNumberInput, saveBlob, statusChip } from './old-results-format';
import {
  IArchiveCourse,
  IArchiveFile,
  IArchiveRow,
  IArchiveSheet,
  IArchiveTotals,
  IRowIssue,
  semesterLabel,
  sheetName,
  STATUS_LABELS,
  TRAIL_LABELS,
} from './old-results.model';
import { OldResultsService } from './old-results.service';
import { AuthService } from '../../core/services/auth.service';

type ScorePart = 'test' | 'lab' | 'exam' | 'total';
type Filter = 'all' | 'errors' | 'warnings';
type TotalsKey = 'current' | 'cumulative';

const EDITABLE = ['DRAFT', 'RETURNED'];

/**
 * A sheet as it was read from the upload, every row checked (the user,
 * 2026-12-13). The office fixes what is marked, saves (the API checks it
 * again) and sends it to the Head, who approves it before the grades count.
 * Marked in solid blue: must be fixed. Tinted: worth a look against the
 * paper, and may still be sent.
 */
@Component({
  selector: 'app-old-results-sheet',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  // A box counts as changed from the first key, not only on leaving it, so a
  // refresh never writes over a cell being typed in.
  host: { '(input)': 'dirty.set(true)' },
  imports: [RouterLink, Skeleton],
  templateUrl: './old-results-sheet.html',
  styleUrl: './old-results-sheet.scss',
})
export class OldResultsSheet {
  private readonly api = inject(OldResultsService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  /** Exams & Records work across departments, so the page names this one. */
  readonly records = inject(AuthService).isRecords;

  readonly sheet = signal<IArchiveSheet | null>(null);
  readonly rows = signal<IArchiveRow[]>([]);
  readonly course = signal<IArchiveCourse | null>(null);
  readonly columns = signal<IArchiveCourse[]>([]);
  readonly dirty = signal(false);
  readonly busy = signal(false);
  readonly filter = signal<Filter>('all');

  readonly statusLabels = STATUS_LABELS;
  readonly chip = statusChip;
  readonly semesterLabel = semesterLabel;
  readonly date = formatDate;
  readonly dateTime = formatDateTime;
  readonly size = fileSize;
  readonly num = numberText;
  readonly totalsFields: (keyof IArchiveTotals)[] = ['tnu', 'tgp', 'gpa'];

  readonly editable = computed(() => EDITABLE.includes(this.sheet()?.status ?? ''));
  /** Only a sheet never sent to the Head; one they returned is corrected instead (2026-12-26). */
  readonly deletable = computed(() => this.sheet()?.status === 'DRAFT');
  readonly title = computed(() => {
    const sheet = this.sheet();
    return sheet ? sheetName(sheet) : '';
  });
  readonly gradeReport = computed(() => this.sheet()?.kind === 'GRADE_REPORT');

  /** Which score columns a grade report shows: a part the sheet never had stays hidden. */
  readonly parts = computed<ScorePart[]>(() => {
    const rows = this.rows();
    const has = (part: ScorePart) => rows.some((row) => row[part] !== null && row[part] !== undefined);
    const parts: ScorePart[] = (['test', 'lab', 'exam'] as const).filter((part) => has(part) || this.editable());
    return [...parts, 'total'];
  });

  readonly hasCumulative = computed(() => this.rows().some((row) => !!row.cumulative));
  readonly hasRemark = computed(() => this.rows().some((row) => !!row.remark));

  readonly counts = computed(() => {
    const rows = this.rows();
    return {
      all: rows.length,
      errors: rows.filter((row) => row.issues?.some((issue) => issue.level === 'ERROR')).length,
      warnings: rows.filter((row) => row.issues?.some((issue) => issue.level === 'WARNING')).length,
    };
  });

  /** The rows on show, with their place on the sheet (edits go by it). */
  readonly visible = computed(() => {
    const filter = this.filter();
    return this.rows()
      .map((row, index) => ({ row, index }))
      .filter(({ row }) =>
        filter === 'all' ? true : row.issues?.some((issue) => issue.level === (filter === 'errors' ? 'ERROR' : 'WARNING')),
      );
  });

  private request?: Subscription;

  constructor() {
    this.load();
    keepFresh(() => this.load(true));
  }

  // ── Cells ─────────────────────────────────────────────────────────────

  /** `cell--error` / `cell--warning` for a field with an issue. */
  cellClass(row: IArchiveRow, field: string): string {
    const issues = row.issues ?? [];
    if (issues.some((issue) => issue.field === field && issue.level === 'ERROR')) return 'cell cell--error';
    if (issues.some((issue) => issue.field === field && issue.level === 'WARNING')) return 'cell cell--warning';
    return 'cell';
  }

  issuesOf(row: IArchiveRow): IRowIssue[] {
    return [...(row.issues ?? [])].sort((a, b) => (a.level === b.level ? 0 : a.level === 'ERROR' ? -1 : 1));
  }

  setText(index: number, field: 'regNo' | 'name' | 'remark', value: string): void {
    this.patchRow(index, { [field]: value });
  }

  setPart(index: number, part: ScorePart, value: string): void {
    this.patchRow(index, { [part]: readNumberInput(value) });
  }

  setLetter(index: number, value: string): void {
    this.patchRow(index, { grade: value.trim().toUpperCase() || null });
  }

  setCourseGrade(index: number, code: string, value: string): void {
    const row = this.rows()[index];
    const grades = { ...(row.grades ?? {}) };
    const letter = value.trim().toUpperCase();
    if (letter) grades[code] = letter;
    else delete grades[code];
    this.patchRow(index, { grades });
  }

  totals(row: IArchiveRow, which: TotalsKey, field: keyof IArchiveTotals): string {
    return numberText(row[which]?.[field]);
  }

  setTotal(index: number, which: TotalsKey, field: keyof IArchiveTotals, value: string): void {
    const row = this.rows()[index];
    const next: IArchiveTotals = { tnu: null, tgp: null, gpa: null, ...(row[which] ?? {}), [field]: readNumberInput(value) };
    const empty = next.tnu === null && next.tgp === null && next.gpa === null;
    this.patchRow(index, { [which]: empty ? null : next });
  }

  addRow(): void {
    const blank: IArchiveRow = this.gradeReport()
      ? { regNo: '', name: '', test: null, lab: null, exam: null, total: null, grade: null, issues: [] }
      : { regNo: '', name: '', grades: {}, current: null, cumulative: null, issues: [] };
    this.rows.update((rows) => [...rows, blank]);
    this.filter.set('all');
    this.dirty.set(true);
  }

  removeRow(index: number): void {
    this.rows.update((rows) => rows.filter((_, i) => i !== index));
    this.dirty.set(true);
  }

  setCourse(field: 'title' | 'units', value: string): void {
    const course = this.course();
    if (!course) return;
    this.course.set({ ...course, [field]: field === 'units' ? readNumberInput(value) : value.trim() || null });
    this.dirty.set(true);
  }

  setColumn(index: number, field: 'title' | 'units', value: string): void {
    this.columns.update((columns) =>
      columns.map((column, i) =>
        i === index ? { ...column, [field]: field === 'units' ? readNumberInput(value) : value.trim() || null } : column,
      ),
    );
    this.dirty.set(true);
  }

  // ── Actions ───────────────────────────────────────────────────────────

  save(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.saved$().subscribe({
      next: (sheet) => {
        this.busy.set(false);
        this.show(sheet);
        this.toast.success(
          sheet.errors ? `Saved. ${this.plural(sheet.errors, 'problem')} still to fix.` : 'Saved and checked.',
        );
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error(messageOf(err, 'The sheet could not be saved.'));
      },
    });
  }

  send(): void {
    const sheet = this.sheet();
    if (!sheet || this.busy()) return;
    const data: IConfirmData = {
      title: 'Send this sheet to the Head?',
      message: `${this.plural(this.rows().length, 'student')}. You cannot change it while the Head reviews it. Once approved, these grades go on the students’ records as alumni.`,
      confirmLabel: 'Send to the Head',
    };
    this.dialog
      .open(ConfirmDialog, { data, width: '460px', maxWidth: '92vw' })
      .afterClosed()
      .subscribe((yes: boolean) => {
        if (!yes) return;
        this.busy.set(true);
        this.saved$()
          .pipe(switchMap((saved) => (saved.errors ? of(saved) : this.api.submit(this.id))))
          .subscribe({
            next: (result) => {
              this.busy.set(false);
              this.show(result);
              if (result.status === 'PENDING_HOD') this.toast.success('Sent to the Head.');
              else this.toast.error(`Fix the ${this.plural(result.errors, 'problem')} marked first.`);
            },
            error: (err) => {
              this.busy.set(false);
              this.toast.error(messageOf(err, 'The sheet could not be sent.'));
              this.load();
            },
          });
      });
  }

  remove(): void {
    const sheet = this.sheet();
    if (!sheet) return;
    const data: IConfirmData = {
      title: 'Delete this sheet?',
      message: 'What was read from it goes, and so does the uploaded file. Nothing approved is touched.',
      confirmLabel: 'Delete',
    };
    this.dialog
      .open(ConfirmDialog, { data, width: '460px', maxWidth: '92vw' })
      .afterClosed()
      .subscribe((yes: boolean) => {
        if (!yes) return;
        this.api.remove(this.id).subscribe({
          next: () => {
            this.toast.success('Sheet deleted.');
            void this.router.navigate(['/old-results/sets', sheet.set._id]);
          },
          error: (err) => this.toast.error(messageOf(err, 'The sheet could not be deleted.')),
        });
      });
  }

  openFile(file: IArchiveFile): void {
    this.api.file(this.id, file.index).subscribe({
      next: (blob) => saveBlob(blob, file.originalName),
      error: () => this.toast.error('The file could not be opened.'),
    });
  }

  trailLabel(action: string): string {
    return TRAIL_LABELS[action] ?? action;
  }

  plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? '' : 's'}`;
  }

  // ── Loading ───────────────────────────────────────────────────────────

  /** Save first when there are changes; otherwise the sheet as it stands. */
  private saved$(): Observable<IArchiveSheet> {
    if (!this.dirty() || !this.editable()) return of(this.sheet() as IArchiveSheet);
    return this.api.save(this.id, {
      rows: this.rows(),
      ...(this.gradeReport() && this.course() ? { course: this.course() as IArchiveCourse } : {}),
      ...(!this.gradeReport() ? { columns: this.columns() } : {}),
    });
  }

  private patchRow(index: number, patch: Partial<IArchiveRow>): void {
    this.rows.update((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    this.dirty.set(true);
  }

  private show(sheet: IArchiveSheet): void {
    this.sheet.set(sheet);
    this.rows.set(sheet.rows);
    this.course.set(sheet.course);
    this.columns.set(sheet.columns ?? []);
    this.dirty.set(false);
    if (this.filter() !== 'all' && !this.visible().length) this.filter.set('all');
  }

  /** The newest answer wins; a failed quiet one leaves the sheet on screen. */
  private load(quiet = false): void {
    this.request?.unsubscribe();
    this.request = this.api.sheet(this.id).subscribe({
      next: (sheet) => {
        // Cells changed and not saved, or on their way, are never written over.
        if (quiet && this.sheet() && (this.dirty() || this.busy())) return;
        this.show(sheet);
      },
      error: () => {
        if (!quiet || !this.sheet()) void this.router.navigate(['/old-results']);
      },
    });
  }
}
