import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { WIDE_DIALOG } from '../../core/dialog';
import { Skeleton } from '../../shared/skeleton';
import { IAlumniSet, IArchiveContext } from './old-results.model';
import { OldResultsService } from './old-results.service';
import { ISetDialogData, SetDialog } from './set-dialog';

/**
 * A Department Office's home (the user, 2026-12-13): the results of students
 * who left before Acheva, one set (admission year) at a time. Each set has
 * its levels, and each level its sheets, uploaded here and approved by the
 * Head before they count.
 */
@Component({
  selector: 'app-old-results',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Skeleton],
  template: `
    <header class="mg-page-head">
      <div>
        <h1 class="page-title">Old Results</h1>
        <p>
          {{ context()?.officeName ?? 'Your office' }} brings in the results of students who left before Acheva. Make a
          set for each admission year, then upload its sheets. The Head approves each sheet before it counts.
        </p>
      </div>
      <button type="button" class="mg-btn" data-testid="new-set" [disabled]="!context()" (click)="newSet()">
        New set
      </button>
    </header>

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
  `,
})
export class OldResults {
  private readonly api = inject(OldResultsService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);

  readonly context = signal<IArchiveContext | null>(null);
  readonly sets = signal<IAlumniSet[] | null>(null);

  constructor() {
    this.api.context().subscribe({ next: (context) => this.context.set(context), error: () => undefined });
    this.load();
  }

  newSet(): void {
    const data: ISetDialogData = { finalLevel: this.context()?.finalLevel ?? null };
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

  private load(): void {
    this.api.sets().subscribe({ next: (sets) => this.sets.set(sets), error: () => this.sets.set([]) });
  }
}
