import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { WIDE_DIALOG } from '../../core/dialog';
import { keepFresh } from '../../core/live-data';
import { Skeleton } from '../../shared/skeleton';
import { IAlumniSet, IArchiveContext, IArchiveDepartment } from './old-results.model';
import { OldResultsService } from './old-results.service';
import { ISetDialogData, SetDialog } from './set-dialog';
import { BrandService } from '../../core/brand/brand.service';

interface IFacultyGroup {
  name: string;
  departments: IArchiveDepartment[];
}

/**
 * Old Results (the user, 2026-12-13): the results of students who left
 * before Acheva, one set (admission year) at a time. Each set has its
 * levels, and each level its sheets, uploaded here and approved by the Head
 * before they count.
 *
 * A Department Office works on its own department. Exams & Records
 * (2026-12-21) work on any department of the university: they choose one
 * first, and the choice stays in the address (`?department=`).
 */
@Component({
  selector: 'app-old-results',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Skeleton, MatFormFieldModule, MatSelectModule],
  template: `
    <header class="mg-page-head">
      <div>
        <h1 class="page-title">Old Results</h1>
        <p>
          @if (universityWide()) {
            Bring in the results of students who left before {{ brand.name() }}, for any department. Choose the department, make
            a set for each admission year, then upload its sheets. That department's Head approves each sheet before
            it counts.
          } @else {
            {{ context()?.officeName ?? 'Your office' }} brings in the results of students who left before {{ brand.name() }}.
            Make a set for each admission year, then upload its sheets. The Head approves each sheet before it counts.
          }
        </p>
      </div>
      <button
        type="button"
        class="mg-btn"
        data-testid="new-set"
        [disabled]="!context()?.department"
        (click)="newSet()"
      >
        New set
      </button>
    </header>

    @if (universityWide()) {
      <section class="mg-card picker">
        <div class="mg-field mg-field--select">
          <span class="mg-field__label" id="or-department-label">Department</span>
          <div class="input-style-1 acheva-input">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-select
                aria-labelledby="or-department-label"
                data-testid="department-picker"
                placeholder="Choose a department"
                [value]="department()"
                (selectionChange)="choose($event.value)"
              >
                @for (group of faculties(); track group.name) {
                  <mat-optgroup [label]="group.name">
                    @for (option of group.departments; track option._id) {
                      <mat-option [value]="option._id">{{ option.name }}</mat-option>
                    }
                  </mat-optgroup>
                }
              </mat-select>
            </mat-form-field>
          </div>
        </div>
      </section>
    }

    @if (universityWide() && !department()) {
      <section class="mg-card">
        <p class="mg-empty">
          <strong>Choose a department</strong>
          Its sets are shared with its own Department Office, so either of you can carry on what the other started.
        </p>
      </section>
    } @else {
      <section class="mg-card">
        @if (!sets()) {
          <app-skeleton height="3rem" />
          <app-skeleton height="3rem" />
        } @else if (!sets()!.length) {
          <p class="mg-empty">
            <strong>No sets yet</strong>
            Start with the admission year of the students whose results you have, e.g. the 2017 set.
          </p>
        } @else {
          <div class="mg-table-wrap">
            <table class="mg-table mg-table--rows" data-testid="sets-table">
              <thead>
                <tr><th>Set</th><th>Levels</th><th>Sheets</th><th>Alumni</th></tr>
              </thead>
              <tbody>
                @for (set of sets(); track set._id) {
                  <tr (click)="open(set)" tabindex="0" (keydown.enter)="open(set)">
                    <td>
                      {{ set.admissionYear }} set
                      <span class="mg-cell-sub">Admitted {{ set.admissionYear }}</span>
                    </td>
                    <td data-label="Levels">{{ levelRange(set) }}</td>
                    <td data-label="Sheets">{{ sheetLine(set) }}</td>
                    <td data-label="Alumni" class="mg-aside">{{ set.alumni }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    }
  `,
  styles: [
    `
      .picker { margin-bottom: 16px; }
      .picker .mg-field { max-width: 420px; }
    `,
  ],
})
export class OldResults {
  protected readonly brand = inject(BrandService);
  private readonly api = inject(OldResultsService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly context = signal<IArchiveContext | null>(null);
  readonly sets = signal<IAlumniSet[] | null>(null);
  /** The department being worked on: Exams & Records' choice. */
  readonly department = signal<string | null>(this.route.snapshot.queryParamMap.get('department'));

  readonly universityWide = computed(() => this.context()?.universityWide ?? false);
  readonly faculties = computed<IFacultyGroup[]>(() => {
    const groups = new Map<string, IFacultyGroup>();
    for (const option of this.context()?.departments ?? []) {
      const name = option.faculty.name || 'Other';
      const group = groups.get(name) ?? { name, departments: [] };
      group.departments.push(option);
      groups.set(name, group);
    }
    return [...groups.values()];
  });

  private request?: Subscription;

  constructor() {
    this.load();
    keepFresh(() => this.load(true));
  }

  choose(department: string): void {
    this.department.set(department);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { department }, replaceUrl: true });
    this.load();
  }

  newSet(): void {
    const data: ISetDialogData = {
      finalLevel: this.context()?.finalLevel ?? null,
      department: this.universityWide() ? this.department() : null,
    };
    this.dialog
      .open(SetDialog, { ...WIDE_DIALOG, data })
      .afterClosed()
      .subscribe((set: IAlumniSet | null) => {
        if (set) void this.router.navigate(['/old-results/sets', set._id]);
      });
  }

  open(set: IAlumniSet): void {
    void this.router.navigate(['/old-results/sets', set._id]);
  }

  levelRange(set: IAlumniSet): string {
    if (!set.levels.length) return '—';
    const first = set.levels[0];
    const last = set.levels[set.levels.length - 1];
    return first === last ? first.label : `${first.label} to ${last.label}`;
  }

  sheetLine(set: IAlumniSet): string {
    const counts = set.sheets ?? {};
    const parts = [
      counts.APPROVED ? `${counts.APPROVED} approved` : '',
      counts.PENDING_HOD ? `${counts.PENDING_HOD} with the Head` : '',
      counts.RETURNED ? `${counts.RETURNED} returned` : '',
      counts.DRAFT ? `${counts.DRAFT} draft${counts.DRAFT === 1 ? '' : 's'}` : '',
    ].filter(Boolean);
    return parts.length ? parts.join(' · ') : 'None yet';
  }

  /**
   * The context says whether this is Exams & Records; they see sets only
   * once a department is chosen. A department no longer theirs to open
   * (another university's id in the address) drops back to the picker.
   *
   * The newest answer wins, and a failed quiet load leaves what is on screen.
   */
  private load(quiet = false): void {
    const department = this.department();
    const loud = !quiet || !this.sets();
    if (loud) this.sets.set(null);
    this.request?.unsubscribe();
    const request = new Subscription();
    this.request = request;
    request.add(
      this.api.context(department).subscribe({
        next: (context) => {
          this.context.set(context);
          if (context.universityWide && !context.department) return;
          request.add(
            this.api.sets(department).subscribe({
              next: (sets) => this.sets.set(sets),
              error: () => {
                if (loud) this.sets.set([]);
              },
            }),
          );
        },
        error: () => {
          if (!loud || !department) return;
          this.department.set(null);
          void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
          this.load();
        },
      }),
    );
  }
}
