import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ToastService } from '../../core/services/toast.service';
import { messageOf } from './old-results-format';
import {
  defaultLevels,
  IAlumniSet,
  IArchiveLevel,
  levelKey,
  levelLabel,
} from './old-results.model';
import { OldResultsService } from './old-results.service';

export interface ISetDialogData {
  finalLevel: number | null;
  /** Exams & Records: the department the new set is for (2026-12-21). */
  department?: string | null;
  /** Editing an existing set's levels; absent for a new set. */
  set?: Pick<IAlumniSet, '_id' | 'admissionYear' | 'levels'>;
  /** Level keys that already have sheets: their sessions stay. */
  usedLevels?: string[];
}

const SESSION = /^(\d{4})\/(\d{4})$/;

/**
 * A set is one admission year (the user, 2026-12-13: "they will create the
 * admission year and the set, and then create the levels"). The levels come
 * filled in, 100 Level in the admission year's session and one a session
 * after that up to the department's final level; the office changes a
 * session where the set ran late and adds extra years.
 */
@Component({
  selector: 'app-set-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="mg-dialog" (submit)="$event.preventDefault(); save()">
      <h2>{{ data.set ? 'The ' + data.set.admissionYear + ' set’s levels' : 'New set' }}</h2>
      <p>
        @if (data.set) {
          Change a session where this set’s year ran differently, or add an extra year for students who stayed on.
        } @else {
          A set is everyone admitted in one year. Each level gets its session; change one if the set’s years ran
          differently.
        }
      </p>

      @if (!data.set) {
        <label class="mg-field year">
          <span class="mg-field__label">Admission year</span>
          <input
            class="mg-input"
            inputmode="numeric"
            maxlength="4"
            placeholder="e.g. 2017"
            data-testid="set-year"
            [value]="year()"
            (input)="typeYear($any($event.target).value)"
            cdkFocusInitial
          />
        </label>
      }

      @if (levels().length) {
        <div class="levels" data-testid="set-levels">
          <div class="levels__head"><span>Level</span><span>Session</span><span></span></div>
          @for (entry of levels(); track key(entry); let i = $index) {
            <div class="levels__row">
              <span>{{ label(entry) }}</span>
              <input
                class="mg-input"
                [attr.aria-label]="label(entry) + ' session'"
                placeholder="2017/2018"
                maxlength="9"
                [disabled]="used(entry)"
                [value]="entry.session"
                (input)="setSession(i, $any($event.target).value)"
              />
              @if (!used(entry) && removable(i)) {
                <button type="button" class="mg-link" (click)="remove(i)">Remove</button>
              } @else {
                <span class="levels__note">{{ used(entry) ? 'Has sheets' : '' }}</span>
              }
            </div>
          }
        </div>
        <button type="button" class="mg-link add" (click)="addExtraYear()" [disabled]="extraYears() >= 6">
          Add an extra year
        </button>
      }

      @if (problem(); as problem) {
        <p class="mg-hint">{{ problem }}</p>
      }

      <div class="mg-dialog__actions">
        <button type="button" class="mg-btn mg-btn--outline" (click)="ref.close(null)">Cancel</button>
        <button type="submit" class="mg-btn" [disabled]="saving() || !!problem()">
          {{ saving() ? 'Saving…' : data.set ? 'Save levels' : 'Create set' }}
        </button>
      </div>
    </form>
  `,
  styles: `
    .year { max-width: 200px; }
    .levels { display: flex; flex-direction: column; gap: 8px; }
    .levels__head,
    .levels__row {
      display: grid;
      grid-template-columns: minmax(96px, 1fr) minmax(120px, 1.4fr) minmax(90px, auto);
      gap: 12px;
      align-items: center;
      font-size: 0.875rem;
    }
    .levels__head { color: #6b7280; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.05em; }
    .levels__note { color: #6b7280; font-size: 0.8125rem; }
    .add { align-self: flex-start; }
    /* A phone gives the three columns about 320px, less than their minimums. */
    @media (width <= 999px) {
      .levels__head,
      .levels__row { grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) auto; gap: 8px; }
    }
  `,
})
export class SetDialog {
  readonly ref = inject(MatDialogRef<SetDialog, IAlumniSet | null>);
  readonly data = inject<ISetDialogData>(MAT_DIALOG_DATA);
  private readonly api = inject(OldResultsService);
  private readonly toast = inject(ToastService);

  readonly year = signal(this.data.set?.admissionYear ?? '');
  readonly levels = signal<IArchiveLevel[]>(
    this.data.set ? this.data.set.levels.map(({ level, extraYear, session }) => ({ level, extraYear, session })) : [],
  );
  readonly saving = signal(false);
  readonly extraYears = computed(() => this.levels().filter((entry) => entry.extraYear).length);

  readonly problem = computed<string | null>(() => {
    if (!this.data.set) {
      const year = this.year();
      if (!/^\d{4}$/.test(year)) return year ? 'Give the year as four digits, e.g. 2017.' : null;
      if (Number(year) < 1960 || Number(year) > new Date().getFullYear()) {
        return `The admission year must be between 1960 and ${new Date().getFullYear()}.`;
      }
    }
    const levels = this.levels();
    if (!levels.length) return 'Add at least one level.';
    const seen = new Set<string>();
    for (const entry of levels) {
      const match = SESSION.exec(entry.session.trim());
      if (!match || Number(match[2]) !== Number(match[1]) + 1) {
        return `Write ${levelLabel(entry)}’s session like 2017/2018.`;
      }
      if (seen.has(entry.session.trim())) return `${entry.session.trim()} is given to two levels.`;
      seen.add(entry.session.trim());
    }
    return null;
  });

  readonly key = levelKey;
  readonly label = levelLabel;

  typeYear(value: string): void {
    const year = value.replace(/\D/g, '').slice(0, 4);
    this.year.set(year);
    this.levels.set(/^\d{4}$/.test(year) ? defaultLevels(Number(year), this.data.finalLevel) : []);
  }

  setSession(index: number, value: string): void {
    this.levels.update((levels) => levels.map((entry, i) => (i === index ? { ...entry, session: value } : entry)));
  }

  used(entry: IArchiveLevel): boolean {
    return (this.data.usedLevels ?? []).includes(levelKey(entry));
  }

  /** Extra years go from the end; a numeric level can go too (a set whose papers start later). */
  removable(index: number): boolean {
    const entry = this.levels()[index];
    if (entry.extraYear) return entry.extraYear === this.extraYears();
    return this.levels().length > 1;
  }

  remove(index: number): void {
    this.levels.update((levels) => levels.filter((_, i) => i !== index));
  }

  addExtraYear(): void {
    const levels = this.levels();
    const last = levels[levels.length - 1];
    const match = last ? SESSION.exec(last.session.trim()) : null;
    const start = match ? Number(match[2]) : Number(this.year()) + levels.length;
    this.levels.set([...levels, { level: null, extraYear: this.extraYears() + 1, session: `${start}/${start + 1}` }]);
  }

  save(): void {
    if (this.problem() || this.saving()) return;
    this.saving.set(true);
    const request = this.data.set
      ? this.api.updateSet(this.data.set._id, this.levels())
      : this.api.createSet(this.year(), this.levels(), this.data.department);
    request.subscribe({
      next: (set) => this.ref.close(set),
      error: (err) => {
        this.saving.set(false);
        this.toast.error(messageOf(err, 'The set could not be saved.'));
      },
    });
  }
}
