import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { debounceTime, distinctUntilChanged, Subject, Subscription } from 'rxjs';
import { keepFresh } from '../../core/live-data';
import { ISheetFilters, ISheetList, ManagementBox, SheetStatus } from '../../core/models/sheet.model';
import { AuthService } from '../../core/services/auth.service';
import { ManagementApiService } from '../../core/services/management-api.service';
import { ToastService } from '../../core/services/toast.service';
import {
  formatDate,
  kindLabel,
  pageCode,
  statusLabel,
  statusTone,
  titleCase,
  whenLabel,
} from '../../core/sheet-format';
import { INoteDialogData, NoteDialog } from '../../shared/note-dialog';
import { Pager } from '../../shared/pager';
import { Skeleton } from '../../shared/skeleton';

interface ITab {
  box: ManagementBox;
  label: string;
}

const LIMIT = 25;

/**
 * Every sheet that has reached the office, in boxes. The DVC has two
 * sections (the user, 2026-12-08): In progress — what waits on them, marked
 * and listed first, and what they returned to a Dean — and Approved.
 * Exams & Records: To file / Filed. Filters and the search live in the
 * address bar, so a link to a filtered list works.
 */
@Component({
  selector: 'app-results',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Pager, Skeleton, MatFormFieldModule, MatSelectModule],
  templateUrl: './results.html',
  styles: `
    .bulk { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
    .check { width: 40px; }
    .check input { width: 16px; height: 16px; accent-color: var(--brand-primary); cursor: pointer; }
    .check__hit { display: inline-grid; place-items: center; cursor: pointer; }
    .mg-chip--muted { margin-left: 6px; }
    .row-skeleton { margin-bottom: 8px; }
    /* What waits on the DVC: open it now (2026-12-08). */
    .row--mine td { background: color-mix(in srgb, var(--brand-primary) 4.5%, #fff); }
    .row--mine td:first-child { box-shadow: inset 3px 0 0 var(--brand-primary); }
    .waiting-pill {
      display: inline-block;
      margin-left: 6px;
      padding: 1px 8px;
      border-radius: 999px;
      background: var(--brand-primary);
      color: #fff;
      font-size: 0.75rem;
      font-weight: 500;
      line-height: 18px;
      vertical-align: middle;
    }
    /* A light pill, so it reads on the blue active tab and the white one. */
    .tab-waiting {
      margin-left: 6px;
      padding: 1px 8px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--brand-secondary) 17%, #fff);
      color: var(--brand-primary);
      font-size: 0.75rem;
      font-weight: 500;
    }
    .filters-toggle { display: none; }
    .select-all { display: none; }

    /* Phone (2026-11-30): search, a Filters button for the rest, each sheet
       a card, and approving several from a bar above the tabs. */
    @media (width <= 999px) {
      .filters-toggle { display: inline-flex; justify-self: start; }
      .select-all { display: inline-flex; margin-bottom: 4px; }
      .mg-filters { grid-template-columns: 1fr 1fr; }
      .mg-filters .mg-field:first-child { grid-column: 1 / -1; }
      .mg-filters:not(.mg-filters--open) .mg-field:not(:first-child) { display: none; }
      section.mg-card { padding: 0; border: 0; background: transparent; box-shadow: none; }

      .bulk {
        position: fixed;
        z-index: 10;
        right: 0;
        bottom: calc(65px + env(safe-area-inset-bottom));
        left: 0;
        margin: 0;
        padding: 12px 16px;
        border: 0;
        border-top: 1px solid #e5e7eb;
        border-radius: 0;
        background: #fff;
        box-shadow: 0 -4px 16px rgb(0 0 0 / 6%);
      }
      :host:has(.bulk) { display: block; padding-bottom: 88px; }

      .check input { width: 22px; height: 22px; }
      .check__hit { min-width: 44px; min-height: 44px; margin: -11px 0 -11px -11px; }
    }
  `,
})
export class Results {
  private readonly api = inject(ManagementApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly searches = new Subject<string>();
  private request?: Subscription;

  readonly isDvc = this.auth.isDvc;
  readonly list = signal<ISheetList | null>(null);
  readonly loading = signal(true);
  readonly filters = signal<ISheetFilters>({ faculties: [], departments: [], sessions: [] });
  readonly selected = signal<Set<string>>(new Set());
  readonly approving = signal(false);

  // The query, read from and written to the address bar.
  readonly box = signal<ManagementBox>('in-progress');
  readonly faculty = signal('');
  readonly department = signal('');
  readonly session = signal('');
  readonly semester = signal('');
  readonly kind = signal('');
  readonly search = signal('');
  readonly page = signal(1);
  readonly limit = LIMIT;

  readonly tabs = computed<ITab[]>(() =>
    this.isDvc()
      ? [
          { box: 'in-progress', label: 'In progress' },
          { box: 'approved', label: 'Approved' },
        ]
      : [
          { box: 'to-file', label: 'To file' },
          { box: 'filed', label: 'Filed' },
          { box: 'all', label: 'All' },
        ],
  );

  readonly departments = computed(() =>
    this.filters().departments.filter((department) => !this.faculty() || department.faculty === this.faculty()),
  );

  /** Sheets waiting on the DVC — the In progress tab says how many. */
  readonly waitingCount = computed(() => (this.isDvc() ? (this.list()?.counts?.['to-review'] ?? 0) : 0));

  /** The DVC approves several at a time — only what waits on them can be ticked. */
  readonly selectable = computed(() => this.isDvc() && this.box() === 'in-progress' && this.waitingCount() > 0);
  readonly selectableSheets = computed(() => (this.list()?.sheets ?? []).filter((sheet) => sheet.waitingOnMe));
  readonly allSelected = computed(() => {
    const sheets = this.selectableSheets();
    return sheets.length > 0 && sheets.every((sheet) => this.selected().has(sheet._id));
  });

  readonly kindLabel = kindLabel;
  readonly whenLabel = whenLabel;
  readonly statusLabel = statusLabel;
  readonly formatDate = formatDate;
  readonly pageCode = pageCode;
  readonly titleCase = titleCase;

  constructor() {
    this.api.filters().subscribe({ next: (filters) => this.filters.set(filters), error: () => undefined });
    this.route.queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      const asked = params.get('box') as ManagementBox | null;
      // Links from before the two sections (To review, Returned) open In progress.
      const box = asked === 'to-review' || asked === 'returned' ? 'in-progress' : asked;
      const allowed = this.tabs().map((tab) => tab.box);
      this.box.set(box && allowed.includes(box) ? box : allowed[0]);
      this.faculty.set(params.get('faculty') ?? '');
      this.department.set(params.get('department') ?? '');
      this.session.set(params.get('session') ?? '');
      this.semester.set(params.get('semester') ?? '');
      this.kind.set(params.get('kind') ?? '');
      this.search.set(params.get('search') ?? '');
      this.page.set(Math.max(1, Number(params.get('page')) || 1));
      this.load();
    });
    keepFresh(() => this.load(true));
    this.searches
      .pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((search) => this.navigate({ search: search || null, page: null }));
  }

  tone(sheet: { status: SheetStatus; waitingOnMe: boolean }): string {
    return `mg-chip--${statusTone(sheet.status, sheet.waitingOnMe)}`;
  }

  setBox(box: ManagementBox): void {
    this.navigate({ box, page: null });
  }

  setFilter(name: 'faculty' | 'department' | 'session' | 'semester' | 'kind', value: string): void {
    this.navigate({
      [name]: value || null,
      ...(name === 'faculty' ? { department: null } : {}),
      page: null,
    });
  }

  typeSearch(value: string): void {
    this.searches.next(value.trim());
  }

  setPage(page: number): void {
    this.navigate({ page });
  }

  clearFilters(): void {
    void this.router.navigate([], { queryParams: { box: this.box() } });
  }

  readonly hasFilters = computed(
    () => !!(this.faculty() || this.department() || this.session() || this.semester() || this.kind() || this.search()),
  );

  /** Filters set besides the search — the phone's Filters button counts them. */
  readonly filterCount = computed(
    () => [this.faculty(), this.department(), this.session(), this.semester(), this.kind()].filter(Boolean).length,
  );

  /** Phone: the five pickers fold away under the search until asked for. */
  readonly filtersOpen = signal(false);

  open(id: string): void {
    void this.router.navigate(['/results', id]);
  }

  toggle(id: string, event: Event): void {
    event.stopPropagation();
    this.selected.update((selected) => {
      const next = new Set(selected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  toggleAll(): void {
    const sheets = this.selectableSheets();
    this.selected.set(this.allSelected() ? new Set() : new Set(sheets.map((sheet) => sheet._id)));
  }

  approveSelected(): void {
    const ids = [...this.selected()];
    if (!ids.length) return;
    const data: INoteDialogData = {
      title: `Approve ${ids.length} ${ids.length === 1 ? 'sheet' : 'sheets'}?`,
      message:
        'Each becomes the official record of its results, with an APPROVED mark and your name. It goes to its Dean, the HOD, the Course Advisor and Exams & Records. This cannot be undone.',
      label: 'A note on your approval',
      confirmLabel: 'Approve',
      required: false,
    };
    this.dialog
      .open(NoteDialog, { data, width: '520px', maxWidth: '92vw' })
      .afterClosed()
      .subscribe((comment: string | null | undefined) => {
        if (comment === null || comment === undefined) return;
        this.approving.set(true);
        this.api.approve(ids, comment || undefined).subscribe({
          next: (approved) => {
            this.approving.set(false);
            this.toast.success(`${approved.length} ${approved.length === 1 ? 'sheet' : 'sheets'} approved.`);
            this.selected.set(new Set());
          },
          error: (err: { error?: { message?: string } }) => {
            this.approving.set(false);
            this.toast.error(err?.error?.message ?? 'The sheets could not be approved.');
            this.load();
          },
        });
      });
  }

  private navigate(changes: Record<string, string | number | null>): void {
    void this.router.navigate([], { queryParams: changes, queryParamsHandling: 'merge' });
  }

  /**
   * The newest answer wins. A quiet load keeps the ticks that still wait on
   * the DVC, and leaves what is on screen when it fails.
   */
  private load(quiet = false): void {
    const loud = !quiet || this.loading();
    this.loading.set(loud);
    if (loud) this.selected.set(new Set());
    this.request?.unsubscribe();
    this.request = this.api
      .sheets({
        box: this.box(),
        faculty: this.faculty() || undefined,
        department: this.department() || undefined,
        session: this.session() || undefined,
        semester: this.semester() || undefined,
        kind: this.kind() || undefined,
        search: this.search() || undefined,
        page: this.page(),
        limit: LIMIT,
      })
      .subscribe({
        next: (list) => {
          this.list.set(list);
          this.loading.set(false);
          const waiting = new Set(this.selectableSheets().map((sheet) => sheet._id));
          this.selected.update((ids) => new Set([...ids].filter((id) => waiting.has(id))));
        },
        error: () => {
          if (!loud) return;
          this.list.set({ desk: this.isDvc() ? 'DVC' : 'EXAMS_RECORDS', counts: {}, page: 1, limit: LIMIT, total: 0, sheets: [] });
          this.loading.set(false);
        },
      });
  }
}
