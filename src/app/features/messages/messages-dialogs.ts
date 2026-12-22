import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { debounceTime, distinctUntilChanged, Subject, switchMap } from 'rxjs';

import { ISheetFilters } from '../../core/models/sheet.model';
import { ManagementApiService } from '../../core/services/management-api.service';
import { AudienceScope, IDirectoryGroup, IDirectoryPerson, RecipientClass } from './messaging.model';
import { MessagingService } from './messaging.service';

/** "SCHOOL OF ENGINEERING" reads as "School Of Engineering". */
const titleCase = (value: string): string =>
  value.toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());

/**
 * Pick who to write to (2026-12-09). The list comes from the server and is
 * already what the rules allow: the DVC sees Exams & Records and the Heads
 * and Deans, and a search reaches anyone on the staff; Exams & Records see
 * the DVC.
 */
@Component({
  selector: 'app-new-chat-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mg-dialog chat-pick">
      <h2>New chat</h2>
      @if (data.isDvc) {
        <p>Exams & Records and the Heads and Deans are listed. Search to reach any member of staff.</p>
      }
      <label class="mg-field">
        <span class="mg-field__label">Search</span>
        <input
          class="mg-input"
          type="search"
          placeholder="Name or email"
          [value]="term()"
          (input)="type($any($event.target).value)"
          cdkFocusInitial
        />
      </label>

      <div class="chat-pick__list" aria-live="polite">
        @if (loading()) {
          <p class="mg-hint">Looking…</p>
        } @else if (groups().length === 0) {
          <p class="mg-hint">{{ term() ? 'Nobody matches “' + term() + '”.' : 'Nobody to message yet.' }}</p>
        } @else {
          @for (group of groups(); track group.label) {
            <section class="chat-pick__group">
              <h3>{{ group.label }}</h3>
              @if (group.hint) {
                <p class="mg-hint">{{ group.hint }}</p>
              }
              <ul>
                @for (person of group.people; track person.id) {
                  <li>
                    <button type="button" class="chat-pick__person" (click)="ref.close(person)">
                      <span class="chat-pick__avatar" aria-hidden="true">{{ initial(person) }}</span>
                      <span class="chat-pick__who">
                        <span class="chat-pick__name">{{ person.name }}</span>
                        @if (person.subtitle) {
                          <span class="chat-pick__sub">{{ person.subtitle }}</span>
                        }
                      </span>
                    </button>
                  </li>
                }
              </ul>
            </section>
          }
        }
      </div>

      <div class="mg-dialog__actions">
        <button type="button" class="mg-btn mg-btn--outline" (click)="ref.close(null)">Cancel</button>
      </div>
    </div>
  `,
  styles: `
    .chat-pick__list { max-height: min(52vh, 420px); overflow-y: auto; margin: 0 -8px; padding: 0 8px; }
    .chat-pick__group { margin-bottom: 12px; }
    .chat-pick__group h3 { margin: 8px 0 4px; font-size: 0.8125rem; font-weight: 500; color: #4b5563; }
    .chat-pick__group ul { list-style: none; margin: 0; padding: 0; }
    .chat-pick__person {
      display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px;
      padding: 8px; border: 1px solid transparent; border-radius: 8px; background: #fff;
      font: inherit; text-align: left; cursor: pointer;
    }
    .chat-pick__person:hover, .chat-pick__person:focus-visible { background: color-mix(in srgb, var(--brand-secondary) 12%, transparent); border-color: var(--brand-secondary); }
    .chat-pick__avatar {
      display: grid; place-items: center; flex: none; width: 36px; height: 36px;
      border-radius: 50%; background: color-mix(in srgb, var(--brand-secondary) 17%, #fff); color: color-mix(in srgb, var(--brand-primary) 55%, #000); font-weight: 500;
    }
    .chat-pick__who { display: flex; flex-direction: column; min-width: 0; }
    .chat-pick__name { font-size: 0.875rem; color: #1f2937; }
    .chat-pick__sub { font-size: 0.75rem; color: #6b7280; }
    .mg-input { font-size: 16px; }
  `,
})
export class NewChatDialog implements OnInit {
  readonly ref = inject(MatDialogRef<NewChatDialog, IDirectoryPerson | null>);
  readonly data = inject<{ isDvc: boolean }>(MAT_DIALOG_DATA);
  private readonly messaging = inject(MessagingService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly terms = new Subject<string>();

  readonly term = signal('');
  readonly loading = signal(true);
  readonly groups = signal<readonly IDirectoryGroup[]>([]);

  ngOnInit(): void {
    this.terms
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((term) => {
          this.loading.set(true);
          return this.messaging.directory(term);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (resp) => {
          this.groups.set(resp.data.groups);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
    this.messaging
      .directory()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (resp) => {
          this.groups.set(resp.data.groups);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
  }

  type(value: string): void {
    this.term.set(value);
    this.terms.next(value.trim());
  }

  initial(person: IDirectoryPerson): string {
    return (person.name.replace(/^(\S+\.\s*)+/, '') || person.name).charAt(0).toUpperCase();
  }
}

/**
 * The DVC's announcement (the user, 2026-12-09): the whole university, or one
 * faculty or one department, then staff, students or everyone. The server
 * checks the unit is in the DVC's university and works out who receives it.
 */
@Component({
  selector: 'app-announce-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatFormFieldModule, MatSelectModule],
  template: `
    <form class="mg-dialog announce" (submit)="$event.preventDefault(); send()">
      <h2>New announcement</h2>
      <p>One notice to many people. Nobody can reply to it.</p>

      <div class="announce__row">
        <div class="mg-field mg-field--select">
          <span class="mg-field__label" id="announce-scope-label">Address</span>
          <div class="input-style-1 acheva-input">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-select aria-labelledby="announce-scope-label" [value]="scope()" (selectionChange)="setScope($event.value)">
                <mat-option value="SCHOOL">The whole university</mat-option>
                <mat-option value="FACULTY">One faculty</mat-option>
                <mat-option value="DEPARTMENT">One department</mat-option>
              </mat-select>
            </mat-form-field>
          </div>
        </div>

        <div class="mg-field mg-field--select">
          <span class="mg-field__label" id="announce-who-label">Send to</span>
          <div class="input-style-1 acheva-input">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-select aria-labelledby="announce-who-label" [value]="recipients()" (selectionChange)="recipients.set($event.value)">
                <mat-option value="EVERYONE">Everyone</mat-option>
                <mat-option value="STAFF">Staff</mat-option>
                <mat-option value="STUDENTS">Students</mat-option>
              </mat-select>
            </mat-form-field>
          </div>
        </div>
      </div>

      @if (scope() !== 'SCHOOL') {
        <div class="mg-field mg-field--select">
          <span class="mg-field__label" id="announce-unit-label">{{ scope() === 'FACULTY' ? 'Faculty' : 'Department' }}</span>
          <div class="input-style-1 acheva-input">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-select
                aria-labelledby="announce-unit-label"
                [value]="unit()"
                [placeholder]="scope() === 'FACULTY' ? 'Choose a faculty' : 'Choose a department'"
                (selectionChange)="unit.set($event.value)"
              >
                @for (option of units(); track option._id) {
                  <mat-option [value]="option._id">{{ option.label }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          </div>
        </div>
      }

      <label class="mg-field">
        <span class="mg-field__label">Subject</span>
        <input class="mg-input" maxlength="160" [value]="subject()" (input)="subject.set($any($event.target).value)" />
      </label>

      <label class="mg-field">
        <span class="mg-field__label">Message</span>
        <textarea
          class="mg-textarea"
          rows="6"
          maxlength="4000"
          [value]="body()"
          (input)="body.set($any($event.target).value)"
        ></textarea>
      </label>

      <p class="mg-hint">{{ summary() }}</p>
      @if (problem()) {
        <p class="announce__problem" role="alert">{{ problem() }}</p>
      }

      <div class="mg-dialog__actions">
        <button type="button" class="mg-btn mg-btn--outline" (click)="ref.close(null)">Cancel</button>
        <button type="submit" class="mg-btn" [disabled]="!ready() || sending()">
          {{ sending() ? 'Sending…' : 'Send announcement' }}
        </button>
      </div>
    </form>
  `,
  styles: `
    .announce__row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .announce__problem { margin: 0; color: #d8315b; font-size: 0.875rem; }
    .mg-input, .mg-textarea { font-size: 16px; }
    @media (max-width: 599px) { .announce__row { grid-template-columns: 1fr; } }
  `,
})
export class AnnounceDialog implements OnInit {
  readonly ref = inject(MatDialogRef<AnnounceDialog, { recipients: number; conversationId: string } | null>);
  private readonly messaging = inject(MessagingService);
  private readonly api = inject(ManagementApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly scope = signal<AudienceScope>('SCHOOL');
  readonly recipients = signal<RecipientClass>('EVERYONE');
  readonly unit = signal<string | null>(null);
  readonly subject = signal('');
  readonly body = signal('');
  readonly sending = signal(false);
  readonly problem = signal<string | null>(null);
  private readonly filters = signal<ISheetFilters | null>(null);

  readonly units = computed(() => {
    const filters = this.filters();
    if (!filters) return [];
    if (this.scope() === 'FACULTY') {
      return filters.faculties.map((f) => ({ _id: f._id, label: `${titleCase(f.name)} (${f.code})` }));
    }
    return filters.departments.map((d) => ({ _id: d._id, label: `${titleCase(d.name)} (${d.code})` }));
  });

  readonly ready = computed(
    () =>
      this.subject().trim().length > 0 &&
      this.body().trim().length > 0 &&
      (this.scope() === 'SCHOOL' || !!this.unit()),
  );

  /** What the DVC is about to do, in words. */
  readonly summary = computed(() => {
    const who = { EVERYONE: 'Everyone', STAFF: 'All staff', STUDENTS: 'All students' }[this.recipients()];
    if (this.scope() === 'SCHOOL') return `${who} in the university will receive it.`;
    const unit = this.units().find((option) => option._id === this.unit());
    return unit ? `${who} in ${unit.label} will receive it.` : 'Choose who receives it.';
  });

  ngOnInit(): void {
    this.api
      .filters()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (filters) => this.filters.set(filters), error: () => undefined });
  }

  setScope(scope: AudienceScope): void {
    this.scope.set(scope);
    this.unit.set(null);
  }

  send(): void {
    if (!this.ready() || this.sending()) return;
    this.sending.set(true);
    this.problem.set(null);
    this.messaging
      .announce({
        scope: this.scope(),
        ...(this.scope() === 'SCHOOL' ? {} : { scopeId: this.unit() ?? undefined }),
        recipientClass: this.recipients(),
        subject: this.subject().trim(),
        body: this.body().trim(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (resp) =>
          this.ref.close({ recipients: resp.data.recipients, conversationId: String(resp.data.conversation._id) }),
        error: (error: HttpErrorResponse) => {
          this.sending.set(false);
          const message = (error.error as { message?: string | string[] } | null)?.message;
          this.problem.set(
            (Array.isArray(message) ? message[0] : message) ?? 'The announcement did not send. Try again.',
          );
        },
      });
  }
}
