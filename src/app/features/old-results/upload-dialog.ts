import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ToastService } from '../../core/services/toast.service';
import { downloadTemplate, fileSize, messageOf } from './old-results-format';
import {
  ArchiveSemester,
  ArchiveSheetKind,
  IAlumniSetDetail,
  IArchiveSheet,
  KIND_LABELS,
  SEMESTERS,
  semesterLabel,
} from './old-results.model';
import { OldResultsService } from './old-results.service';

export interface IUploadDialogData {
  set: Pick<IAlumniSetDetail, '_id' | 'admissionYear' | 'levels'>;
  levelKey?: string;
  semester?: ArchiveSemester;
  /** "11 digits, e.g. 20171048835". */
  registrationNumbers: string | null;
}

const ACCEPT = '.xlsx,.xls,.csv';
const MAX_BYTES = 5 * 1024 * 1024;
const COURSE_CODE = /^[A-Za-z]{2,4}[\s-]?\d{3}[A-Za-z]?$/;

/**
 * Upload one sheet as the department typed it up (the user, 2026-12-13:
 * "upload their results, via OGR or semester results soft copy"). It is read
 * into a draft the office checks before sending it to the Head.
 */
@Component({
  selector: 'app-upload-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatFormFieldModule, MatSelectModule],
  template: `
    <form class="mg-dialog" (submit)="$event.preventDefault(); upload()">
      <h2>Upload a sheet · {{ data.set.admissionYear }} set</h2>
      <p>
        A spreadsheet (.xlsx, .xls or .csv) with the column names in one row. You check what was read before it goes
        to the Head.
      </p>

      <div class="fields">
        <div class="mg-field mg-field--select">
          <span class="mg-field__label" id="upload-kind-label">Sheet</span>
          <div class="input-style-1 acheva-input">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-select aria-labelledby="upload-kind-label" [value]="kind()" (selectionChange)="kind.set($event.value)">
                @for (option of kinds; track option) {
                  <mat-option [value]="option">{{ kindLabels[option] }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          </div>
        </div>
        <div class="mg-field mg-field--select">
          <span class="mg-field__label" id="upload-level-label">Level</span>
          <div class="input-style-1 acheva-input">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-select
                aria-labelledby="upload-level-label"
                [value]="levelKey()"
                (selectionChange)="levelKey.set($event.value)"
              >
                @for (entry of data.set.levels; track entry.key) {
                  <mat-option [value]="entry.key">{{ entry.label }} · {{ entry.session }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          </div>
        </div>
        <div class="mg-field mg-field--select">
          <span class="mg-field__label" id="upload-semester-label">Semester</span>
          <div class="input-style-1 acheva-input">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-select
                aria-labelledby="upload-semester-label"
                [value]="semester()"
                (selectionChange)="semester.set($event.value)"
              >
                @for (option of semesters; track option) {
                  <mat-option [value]="option">{{ semesterLabel(option) }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          </div>
        </div>
      </div>

      @if (kind() === 'GRADE_REPORT') {
        <div class="fields">
          <label class="mg-field">
            <span class="mg-field__label">Course code</span>
            <input
              class="mg-input"
              placeholder="e.g. MTH 101"
              maxlength="12"
              data-testid="upload-course"
              [value]="courseCode()"
              (input)="courseCode.set($any($event.target).value)"
            />
          </label>
          <label class="mg-field">
            <span class="mg-field__label">Course title (optional)</span>
            <input
              class="mg-input"
              maxlength="150"
              [value]="courseTitle()"
              (input)="courseTitle.set($any($event.target).value)"
            />
          </label>
          <label class="mg-field">
            <span class="mg-field__label">Units (optional)</span>
            <input
              class="mg-input"
              inputmode="numeric"
              maxlength="2"
              [value]="units()"
              (input)="units.set($any($event.target).value)"
            />
          </label>
        </div>
        <p class="mg-hint">A course in the catalogue takes its title and units from there.</p>
      } @else {
        <p class="mg-hint">
          Head each course column with its code and units, e.g. “MTH 101 (3)”, or put the units in a row under the
          codes.
        </p>
      }

      <label class="file" [class.file--chosen]="file()">
        <input type="file" [accept]="accept" data-testid="upload-file" (change)="pick($event)" />
        @if (file(); as chosen) {
          <span>{{ chosen.name }} · {{ size(chosen.size) }}</span>
          <span class="mg-hint">Choose another to replace it.</span>
        } @else {
          <span>Choose the spreadsheet</span>
          <span class="mg-hint">.xlsx, .xls or .csv, up to 5 MB</span>
        }
      </label>

      <p class="mg-hint">
        Start from a template:
        <button type="button" class="mg-link" (click)="template('GRADE_REPORT')">Grade report</button>
        <button type="button" class="mg-link" (click)="template('SEMESTER_RESULT')">Semester result</button>
        @if (data.registrationNumbers) {
          <br />Registration numbers here are {{ data.registrationNumbers }}. Older formats are allowed and marked for
          a second look.
        }
      </p>

      @if (problem(); as problem) {
        <p class="mg-hint">{{ problem }}</p>
      }

      <div class="mg-dialog__actions">
        <button type="button" class="mg-btn mg-btn--outline" (click)="ref.close(null)">Cancel</button>
        <button type="submit" class="mg-btn" data-testid="upload-submit" [disabled]="busy() || !ready()">
          {{ busy() ? 'Reading…' : 'Upload and check' }}
        </button>
      </div>
    </form>
  `,
  styles: `
    .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
    .file {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 20px;
      border: 1px dashed var(--brand-secondary);
      border-radius: 10px;
      background: color-mix(in srgb, var(--brand-secondary) 8%, transparent);
      color: color-mix(in srgb, var(--brand-primary) 55%, #000);
      font-size: 0.875rem;
      text-align: center;
      cursor: pointer;
      input { position: absolute; width: 1px; height: 1px; opacity: 0; }
      &:focus-within { outline: 2px solid color-mix(in srgb, var(--brand-primary) 35%, transparent); }
    }
    .file--chosen { border-style: solid; }
    .mg-hint .mg-link { margin: 4px 4px 0 0; padding: 4px 10px; }
  `,
})
export class UploadDialog {
  readonly ref = inject(MatDialogRef<UploadDialog, IArchiveSheet | null>);
  readonly data = inject<IUploadDialogData>(MAT_DIALOG_DATA);
  private readonly api = inject(OldResultsService);
  private readonly toast = inject(ToastService);

  readonly kinds: ArchiveSheetKind[] = ['GRADE_REPORT', 'SEMESTER_RESULT'];
  readonly kindLabels = KIND_LABELS;
  readonly semesters = SEMESTERS;
  readonly semesterLabel = semesterLabel;
  readonly accept = ACCEPT;
  readonly size = fileSize;

  readonly kind = signal<ArchiveSheetKind>('GRADE_REPORT');
  readonly levelKey = signal(this.data.levelKey ?? this.data.set.levels[0]?.key ?? '');
  readonly semester = signal<ArchiveSemester>(this.data.semester ?? '1ST SEMESTER');
  readonly courseCode = signal('');
  readonly courseTitle = signal('');
  readonly units = signal('');
  readonly file = signal<File | null>(null);
  readonly busy = signal(false);

  readonly problem = computed<string | null>(() => {
    const file = this.file();
    if (file && file.size > MAX_BYTES) return 'That file is over 5 MB.';
    if (file && !/\.(xlsx|xls|csv)$/i.test(file.name)) return 'Choose a spreadsheet: .xlsx, .xls or .csv.';
    if (this.kind() === 'GRADE_REPORT') {
      const code = this.courseCode().trim();
      if (code && !COURSE_CODE.test(code)) return 'Write the course code like MTH 101.';
      const units = this.units().trim();
      if (units && (!/^\d{1,2}$/.test(units) || Number(units) < 1 || Number(units) > 15)) {
        return 'Units are a whole number from 1 to 15.';
      }
    }
    return null;
  });

  readonly ready = computed(
    () =>
      !!this.file() &&
      !!this.levelKey() &&
      !this.problem() &&
      (this.kind() === 'SEMESTER_RESULT' || COURSE_CODE.test(this.courseCode().trim())),
  );

  pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.file.set(input.files?.[0] ?? null);
  }

  template(kind: ArchiveSheetKind): void {
    downloadTemplate(kind);
  }

  upload(): void {
    const file = this.file();
    if (!file || !this.ready() || this.busy()) return;
    this.busy.set(true);
    this.api
      .upload(this.data.set._id, {
        kind: this.kind(),
        levelKey: this.levelKey(),
        semester: this.semester(),
        ...(this.kind() === 'GRADE_REPORT'
          ? {
              courseCode: this.courseCode().trim().toUpperCase(),
              courseTitle: this.courseTitle().trim() || undefined,
              units: this.units().trim() ? Number(this.units()) : null,
            }
          : {}),
        file,
      })
      .subscribe({
        next: (sheet) => this.ref.close(sheet),
        error: (err) => {
          this.busy.set(false);
          this.toast.error(messageOf(err, 'That sheet could not be read.'));
        },
      });
  }
}
