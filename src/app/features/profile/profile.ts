import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { WIDE_DIALOG } from '../../core/dialog';
import { keepFresh } from '../../core/live-data';
import { IManagementAccount, IProfileActivity } from '../../core/models/management.model';
import { displayName, officialName } from '../../core/official-name';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { formatDate, kindLabel } from '../../core/sheet-format';
import { Skeleton } from '../../shared/skeleton';
import { DevicesCard } from './devices-card';
import { ChangePasswordDialog, EditNameDialog } from './profile-dialogs';
import { BrandService } from '../../core/brand/brand.service';

const ACTION_LABELS: Readonly<Record<IProfileActivity['action'], string>> = {
  SENT: 'Sent',
  RESENT: 'Sent again',
  RETURNED: 'Returned to the Dean',
  SENT_TO_DVC: 'Sent to the DVC (Acad)',
  APPROVED: 'Approved',
  RELEASED: 'Sent out',
  FILED: 'Filed',
  WITHDRAWN: 'Withdrawn',
};

/**
 * My profile (2026-12-08) — who is signed in, how they sign, what they did
 * last, and for the DVC the holders of the office before them.
 */
@Component({
  selector: 'app-profile',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Skeleton, DevicesCard],
  template: `
    <header class="mg-page-head">
      <div>
        <h1>My profile</h1>
        <p>{{ account()?.officeTitle }} · {{ account()?.school?.name }}</p>
      </div>
    </header>

    @if (account(); as me) {
      <section class="mg-card pf-head" aria-labelledby="pf-name">
        <span class="pf-avatar" aria-hidden="true">{{ initials() }}</span>
        <div class="pf-who">
          <h2 id="pf-name" class="pf-name">{{ name() }}</h2>
          <div class="pf-chips">
            <span class="mg-chip mg-chip--brand">{{ me.officeTitle }}</span>
            @if (me.school) {
              <span class="mg-chip mg-chip--tint">{{ me.school.acronym || me.school.name }}</span>
            }
          </div>
          <dl class="mg-dl pf-facts">
            <dt>Email</dt>
            <dd>{{ me.email }}</dd>
            @if (me.school) {
              <dt>University</dt>
              <dd>{{ me.school.name }}</dd>
            }
            @if (isDvc() && since()) {
              <dt>In office since</dt>
              <dd>{{ date(since()) }}</dd>
            }
            @if (me.createdAt) {
              <dt>On {{ brand.name() }} since</dt>
              <dd>{{ date(me.createdAt) }}</dd>
            }
          </dl>
        </div>
        <div class="pf-actions">
          <button type="button" class="mg-btn mg-btn--outline" (click)="editName()">Edit name</button>
          <button type="button" class="mg-btn mg-btn--quiet" (click)="changePassword()">Change password</button>
        </div>
      </section>

      <section class="pf-sign" aria-label="Your name on documents">
        <p class="pf-muted">
          {{ isDvc() ? 'Sheets you approve as DVC (Acad) carry' : 'Sheets you file carry' }}
        </p>
        <p class="pf-sign__name">{{ signature() || 'No name yet — add your name' }}</p>
        @if (isDvc()) {
          <p class="pf-muted">Anything approved before you took office keeps the name of whoever held it then.</p>
        }
      </section>

      <div class="pf-grid">
        <section class="mg-card" aria-labelledby="pf-activity">
          <div class="pf-card-head">
            <h2 id="pf-activity" class="mg-section-title">Recent activity</h2>
            <a class="mg-link" routerLink="/results">Results</a>
          </div>
          @if (activity() === null) {
            @for (row of [1, 2, 3]; track row) {
              <app-skeleton height="3rem" radius="8px" class="pf-skeleton" />
            }
          } @else if (activity()!.length === 0) {
            <div class="mg-empty">
              {{ isDvc() ? 'Sheets you approve or return show here.' : 'Sheets you file show here.' }}
            </div>
          } @else {
            <ul class="pf-rows">
              @for (item of activity(); track item.submissionId + item.at) {
                <li>
                  <a class="pf-row" [routerLink]="['/results', item.submissionId]">
                    <span class="pf-row__main">
                      <span class="pf-row__title">
                        {{ kind(item.kind) }}{{ item.sequence ? ' · IG ' + item.sequence : '' }}
                      </span>
                      <span class="pf-muted">
                        {{ item.department || '' }}{{ item.level ? ' · ' + item.level : '' }} ·
                        {{ item.session }}
                      </span>
                    </span>
                    <span class="pf-row__aside">
                      <span class="mg-chip" [class.mg-chip--tint]="item.action !== 'RETURNED'" [class.mg-chip--outline]="item.action === 'RETURNED'">
                        {{ actionLabel(item.action) }}
                      </span>
                      <span class="pf-muted">{{ date(item.at) }}</span>
                    </span>
                  </a>
                </li>
              }
            </ul>
          }
        </section>

        @if (isDvc()) {
          <section class="mg-card" aria-labelledby="pf-before">
            <h2 id="pf-before" class="mg-section-title">The office before you</h2>
            @if (formerHolders().length) {
              <ul class="pf-rows">
                @for (term of formerHolders(); track term.to) {
                  <li class="pf-row pf-row--static">
                    <span class="pf-row__main">
                      <span class="pf-row__title">{{ term.name || 'Name not recorded' }}</span>
                      <span class="pf-muted">{{ term.from ? date(term.from) : '—' }} to {{ date(term.to) }}</span>
                    </span>
                  </li>
                }
              </ul>
            } @else {
              <div class="mg-empty">
                No earlier DVC (Acad) recorded. When a new DVC (Acad) takes over, the change is recorded and this account
                asks them for their name and a new password.
              </div>
            }
          </section>
        }
      </div>

      <app-devices-card />
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 16px; max-width: 1080px; }
    .mg-page-head { margin-bottom: 8px; }
    .pf-head { display: flex; align-items: flex-start; gap: 24px; }
    .pf-avatar {
      display: grid; flex: none; place-items: center; width: 72px; height: 72px; border-radius: 50%;
      background: color-mix(in srgb, var(--brand-secondary) 20%, transparent); color: var(--brand-primary); font-size: 1.5rem; font-weight: 500;
    }
    .pf-who { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
    .pf-name { margin: 0; font-size: 1.375rem; font-weight: 500; color: #1f2937; overflow-wrap: anywhere; }
    .pf-chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .pf-facts { margin-top: 8px; }
    .pf-facts dd { overflow-wrap: anywhere; }
    .pf-actions { flex: none; display: flex; flex-direction: column; gap: 8px; }
    .pf-sign {
      display: flex; flex-direction: column; gap: 4px; padding: 16px 24px; border-radius: 12px;
      background: color-mix(in srgb, var(--brand-secondary) 12%, transparent); border: 1px solid color-mix(in srgb, var(--brand-primary) 25%, transparent);
    }
    .pf-sign p { margin: 0; }
    .pf-sign__name { font-size: 1rem; font-weight: 500; color: #1f2937; }
    .pf-muted { font-size: 0.8125rem; color: #6b7280; }
    .pf-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
    @media (min-width: 1024px) { .pf-grid { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); } }
    .pf-card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
    .pf-rows { margin: 0; padding: 0; list-style: none; }
    .pf-rows li + li { border-top: 1px solid #f1f3f5; }
    .pf-row {
      display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 56px;
      padding: 10px 0; color: inherit; text-decoration: none;
    }
    a.pf-row:hover .pf-row__title { color: var(--brand-primary); }
    .pf-row__main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .pf-row__title { font-size: 0.875rem; font-weight: 500; color: #1f2937; }
    .pf-row__aside { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
    .pf-skeleton { display: block; margin-bottom: 8px; }
    @media (width <= 999px) {
      .mg-card { padding: 16px; }
      .pf-head { flex-wrap: wrap; gap: 16px; }
      .pf-avatar { width: 56px; height: 56px; font-size: 1.25rem; }
      .pf-who { flex-basis: calc(100% - 72px); }
      .pf-actions { flex-direction: row; flex-wrap: wrap; width: 100%; }
      .pf-actions .mg-btn { min-height: 44px; }
    }
  `,
})
export class Profile {
  protected readonly brand = inject(BrandService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  readonly account = this.auth.account;
  readonly isDvc = this.auth.isDvc;
  readonly activity = signal<IProfileActivity[] | null>(null);
  private request?: Subscription;

  readonly name = computed(() => displayName(this.account()) || 'Name not added yet');
  readonly signature = computed(() => officialName(this.account()));
  readonly initials = computed(() => {
    const account = this.account();
    const letters = [account?.firstname, account?.lastname]
      .map((part) => (part ?? '').trim().charAt(0).toUpperCase())
      .join('');
    return letters || (account?.email ?? 'A').charAt(0).toUpperCase();
  });
  readonly since = computed(() => this.account()?.holderSince ?? this.account()?.createdAt ?? null);
  readonly formerHolders = computed(() => [...(this.account()?.formerHolders ?? [])].reverse());

  constructor() {
    // The holder history and dates come with `/me`, which the shell refreshes.
    this.auth.refreshAccount();
    this.loadActivity();
    keepFresh(() => this.loadActivity());
  }

  /** The newest answer wins; a failed one leaves what is on screen. */
  private loadActivity(): void {
    this.request?.unsubscribe();
    this.request = this.auth.activity().subscribe({
      next: (rows) => this.activity.set(rows),
      error: () => {
        if (!this.activity()) this.activity.set([]);
      },
    });
  }

  readonly date = (value: string | null | undefined) => formatDate(value);
  readonly kind = (value: IProfileActivity['kind']) => kindLabel(value);
  readonly actionLabel = (action: IProfileActivity['action']) => ACTION_LABELS[action] ?? action;

  editName(): void {
    const account = this.account();
    if (!account) return;
    this.dialog
      .open(EditNameDialog, { ...WIDE_DIALOG, data: account, autoFocus: false })
      .afterClosed()
      .subscribe((updated: IManagementAccount | undefined) => {
        if (updated) this.toast.success('Your name is saved.');
      });
  }

  changePassword(): void {
    this.dialog
      .open(ChangePasswordDialog, { ...WIDE_DIALOG, autoFocus: false })
      .afterClosed()
      .subscribe((changed: boolean | undefined) => {
        if (!changed) return;
        this.toast.success('Password changed. Your other devices are signed out and need a code to sign in again.');
      });
  }
}
