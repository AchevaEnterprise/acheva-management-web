import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { WIDE_DIALOG } from '../../core/dialog';
import { keepFresh } from '../../core/live-data';
import { formatDate } from '../../core/sheet-format';
import { Skeleton } from '../../shared/skeleton';
import { statusChip } from './old-results-format';
import {
  ArchiveSemester,
  IAlumniSetDetail,
  IArchiveContext,
  IArchiveSheet,
  IArchiveSheetSummary,
  SEMESTERS,
  semesterLabel,
  sheetName,
  STATUS_LABELS,
} from './old-results.model';
import { OldResultsService } from './old-results.service';
import { ISetDialogData, SetDialog } from './set-dialog';
import { IUploadDialogData, UploadDialog } from './upload-dialog';

interface ILevelBlock {
  key: string;
  label: string;
  session: string;
  semesters: { semester: ArchiveSemester; sheets: IArchiveSheetSummary[] }[];
}

/**
 * One set: its levels, each with a first and a second semester, and the
 * sheets uploaded for each (the user, 2026-12-13). Upload from here; a sheet
 * opens to be checked and sent to the Head.
 */
@Component({
  selector: 'app-old-results-set',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Skeleton],
  template: `
    <a class="mg-link crumb" routerLink="/old-results" [queryParams]="crumbParams()">All sets</a>
    @if (!set()) {
      <app-skeleton height="4rem" />
      <app-skeleton height="12rem" />
    } @else {
      @if (set(); as set) {
        <header class="mg-page-head">
          <div>
            <h1 class="mg-keep">{{ set.admissionYear }} set</h1>
            <p>
              @if (context()?.universityWide) {
                {{ set.department.name }} ·
              }
              Admitted {{ set.admissionYear }} · {{ set.alumni }} {{ set.alumni === 1 ? 'alumnus' : 'alumni' }} on
              record · {{ set.sheets.length }} {{ set.sheets.length === 1 ? 'sheet' : 'sheets' }}
            </p>
          </div>
          <div class="actions">
            <button type="button" class="mg-btn mg-btn--outline" data-testid="edit-levels" (click)="editLevels()">
              Edit levels
            </button>
            <button type="button" class="mg-btn" data-testid="upload-sheet" (click)="upload()">Upload a sheet</button>
          </div>
        </header>

        @for (block of blocks(); track block.key) {
          <section class="mg-card level" [attr.data-testid]="'level-' + block.key">
            <h2 class="mg-section-title">{{ block.label }} · {{ block.session }}</h2>
            @for (part of block.semesters; track part.semester) {
              <div class="semester">
                <div class="semester__head">
                  <h3>{{ semesterLabel(part.semester) }}</h3>
                  <button type="button" class="mg-link" (click)="upload(block.key, part.semester)">Upload</button>
                </div>
                @if (part.sheets.length) {
                  <div class="mg-table-wrap">
                    <table class="mg-table mg-table--rows">
                      <thead>
                        <tr><th>Sheet</th><th>Students</th><th>Status</th><th>Updated</th></tr>
                      </thead>
                      <tbody>
                        @for (sheet of part.sheets; track sheet._id) {
                          <tr (click)="openSheet(sheet._id)" tabindex="0" (keydown.enter)="openSheet(sheet._id)">
                            <td>
                              {{ name(sheet) }}
                              @if (sheet.kind === 'SEMESTER_RESULT') {
                                <span class="mg-cell-sub">{{ sheet.columns }} courses</span>
                              } @else if (sheet.course?.title) {
                                <span class="mg-cell-sub">{{ sheet.course?.title }}</span>
                              }
                            </td>
                            <td data-label="Students">{{ sheet.students }}</td>
                            <td class="mg-aside">
                              <span [class]="chip(sheet.status)">{{ statusLabels[sheet.status] }}</span>
                            </td>
                            <td data-label="Updated">{{ date(sheet.updatedAt) }}</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                } @else {
                  <p class="mg-hint empty">Nothing uploaded yet.</p>
                }
              </div>
            }
          </section>
        }
      }
    }
  `,
  styles: `
    .crumb { display: inline-flex; margin-bottom: 16px; }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; }
    .level { margin-bottom: 16px; }
    .semester + .semester { margin-top: 20px; }
    .semester__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 8px;
      h3 { margin: 0; font-size: 0.875rem; font-weight: 500; color: #4b5563; }
    }
    .empty { padding: 8px 0; }
  `,
})
export class OldResultsSet {
  private readonly api = inject(OldResultsService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  readonly set = signal<IAlumniSetDetail | null>(null);
  readonly context = signal<IArchiveContext | null>(null);
  readonly statusLabels = STATUS_LABELS;
  readonly semesterLabel = semesterLabel;
  readonly name = sheetName;
  readonly chip = statusChip;
  readonly date = formatDate;

  readonly blocks = computed<ILevelBlock[]>(() => {
    const set = this.set();
    if (!set) return [];
    return set.levels.map((entry) => ({
      key: entry.key,
      label: entry.label,
      session: entry.session,
      semesters: SEMESTERS.map((semester) => ({
        semester,
        sheets: set.sheets.filter((sheet) => sheet.levelKey === entry.key && sheet.semester === semester),
      })),
    }));
  });

  /** Back to the list of this set's department (Exams & Records work on many). */
  readonly crumbParams = computed(() =>
    this.context()?.universityWide && this.set() ? { department: this.set()!.department._id } : {},
  );

  private request?: Subscription;

  constructor() {
    this.load();
    keepFresh(() => this.load(true));
  }

  upload(levelKey?: string, semester?: ArchiveSemester): void {
    const set = this.set();
    if (!set) return;
    const data: IUploadDialogData = {
      set,
      levelKey,
      semester,
      registrationNumbers: this.context()?.registrationNumbers ?? null,
    };
    this.dialog
      .open(UploadDialog, { ...WIDE_DIALOG, data })
      .afterClosed()
      .subscribe((sheet: IArchiveSheet | null) => {
        if (sheet) this.openSheet(sheet._id);
      });
  }

  editLevels(): void {
    const set = this.set();
    if (!set) return;
    const data: ISetDialogData = {
      finalLevel: this.context()?.finalLevel ?? null,
      set,
      usedLevels: [...new Set(set.sheets.map((sheet) => sheet.levelKey))],
    };
    this.dialog.open(SetDialog, { ...WIDE_DIALOG, data });
  }

  openSheet(id: string): void {
    void this.router.navigate(['/old-results/sheets', id]);
  }

  /** The newest answer wins; a failed quiet one leaves the set on screen. */
  private load(quiet = false): void {
    this.request?.unsubscribe();
    this.request = this.api.set(this.id).subscribe({
      next: (set) => {
        this.set.set(set);
        // The department's rules (final level, registration numbers): the set's own.
        this.api
          .context(set.department?._id)
          .subscribe({ next: (context) => this.context.set(context), error: () => undefined });
      },
      error: () => {
        if (!quiet || !this.set()) void this.router.navigate(['/old-results']);
      },
    });
  }
}
