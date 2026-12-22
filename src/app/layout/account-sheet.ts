import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { Router } from '@angular/router';
import { displayName } from '../core/official-name';
import { AuthService } from '../core/services/auth.service';

/**
 * The phone's Account sheet (2026-11-30): who is signed in, for which
 * office and university, and signing out — what the desktop top bar and
 * sidebar foot show.
 */
@Component({
  selector: 'app-account-sheet',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sheet">
      <span class="sheet__handle" aria-hidden="true"></span>
      <header class="sheet__who">
        <span class="sheet__avatar" aria-hidden="true">{{ initial() }}</span>
        <div>
          <p class="sheet__name">{{ name() }}</p>
          <p class="sheet__muted">{{ account()?.officeTitle }}</p>
          <p class="sheet__muted">{{ account()?.school?.name }}</p>
        </div>
      </header>
      <button type="button" class="sheet__profile" (click)="openProfile()">
        My profile
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
      </button>
      <button type="button" class="sheet__signout" (click)="signOut()">Sign out</button>
    </div>
  `,
  styles: `
    .sheet { padding: 8px 16px calc(16px + env(safe-area-inset-bottom)); }
    .sheet__handle {
      display: block;
      width: 36px;
      height: 4px;
      margin: 0 auto 16px;
      border-radius: 999px;
      background: #d1d5db;
    }
    .sheet__who { display: flex; align-items: center; gap: 12px; padding: 8px 0 16px; }
    .sheet__who p { margin: 0; }
    .sheet__avatar {
      display: grid;
      flex: 0 0 auto;
      place-items: center;
      width: 48px;
      height: 48px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--brand-secondary) 17%, #fff);
      color: color-mix(in srgb, var(--brand-primary) 55%, #000);
      font-weight: 500;
    }
    .sheet__name { font-size: 1rem; font-weight: 500; color: #1f2937; }
    .sheet__muted { font-size: 0.8125rem; color: #6b7280; }
    .sheet__profile {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      min-height: 48px;
      margin-bottom: 8px;
      padding: 0 16px;
      border: 1px solid #e5e7eb;
      border-radius: 12px;
      background: #fff;
      color: #1f2937;
      font: inherit;
      font-weight: 500;
      cursor: pointer;
    }
    .sheet__profile svg {
      width: 20px;
      height: 20px;
      fill: none;
      stroke: #9ca3af;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .sheet__signout {
      width: 100%;
      min-height: 48px;
      border: 1px solid #e5e7eb;
      border-radius: 12px;
      background: #fff;
      color: #d8315b;
      font: inherit;
      font-weight: 500;
      cursor: pointer;
    }
  `,
})
export class AccountSheet {
  private readonly ref = inject(MatBottomSheetRef<AccountSheet>);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly account = this.auth.account;

  readonly name = computed(() => displayName(this.account()) || this.account()?.email || '');

  openProfile(): void {
    this.ref.dismiss();
    void this.router.navigate(['/profile']);
  }

  readonly initial = computed(() => (this.account()?.firstname ?? 'A').charAt(0).toUpperCase());

  signOut(): void {
    this.ref.dismiss();
    this.auth.signOut();
  }
}
