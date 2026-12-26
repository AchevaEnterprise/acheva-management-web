import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, finalize, take } from 'rxjs';
import { BrandService } from '../../../core/brand/brand.service';
import { IResetLinkInfo } from '../../../core/models/management.model';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { formatDateTime } from '../../../core/sheet-format';
import { BrandFooter } from '../../../shared/brand-footer';
import { BrandLogo } from '../../../shared/brand-logo';

/** The API's shape for an emailed token (`INVITE_TOKEN_SHAPE`). */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

/** At least 8 characters with a capital, a small letter, a number and a symbol: the API's rule. */
const STRONG = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

const messageOf = (err: unknown, fallback: string): string => {
  const message = (err as { error?: { message?: unknown } })?.error?.message;
  if (Array.isArray(message)) return String(message[0]);
  return typeof message === 'string' ? message : fallback;
};

/**
 * Choosing a new password from an emailed link (2026-12-24). The token
 * arrives in the address's fragment, which no server receives; it is taken
 * out of the address bar at once and kept in memory only.
 *
 * The reset ends every session of the account and forgets every browser
 * but this one, so the page sends the person to sign in afresh. A new
 * holder of the DVC's office who resets here is then asked only for their
 * titles and name.
 */
@Component({
  selector: 'app-reset-password',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrandFooter, BrandLogo, ReactiveFormsModule, RouterLink],
  templateUrl: './reset-password.html',
  styleUrl: '../login/login.scss',
})
export class ResetPassword {
  protected readonly brand = inject(BrandService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  private readonly token: string;
  readonly link = signal<IResetLinkInfo | null>(null);
  readonly problem = signal<string | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly showPassword = signal(false);

  readonly form = new FormGroup({
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(50), Validators.pattern(STRONG)],
    }),
    confirmPassword: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  private readonly password = toSignal(this.form.controls.password.valueChanges, { initialValue: '' });
  /** The rule, ticked as it is met. */
  readonly checks = computed(() => {
    const value = this.password();
    return [
      { label: 'At least 8 characters', met: value.length >= 8 },
      { label: 'A capital letter', met: /[A-Z]/.test(value) },
      { label: 'A small letter', met: /[a-z]/.test(value) },
      { label: 'A number', met: /\d/.test(value) },
      { label: 'A symbol', met: /[^A-Za-z0-9]/.test(value) },
    ];
  });
  /** A link lasts 30 minutes, so the time matters more than the day. */
  readonly expires = computed(() => formatDateTime(this.link()?.expiresAt));

  constructor() {
    const fragment = new URLSearchParams(location.hash.replace(/^#/, ''));
    this.token = fragment.get('token') ?? '';
    // Out of the address bar, history and bookmarks at once, and again once
    // the router has written the address it navigated to.
    if (location.hash) history.replaceState(history.state, '', location.pathname);
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        take(1),
      )
      .subscribe(() => {
        if (location.hash) void this.router.navigateByUrl('/reset-password', { replaceUrl: true });
      });

    if (!TOKEN_SHAPE.test(this.token)) {
      this.problem.set('This link is not complete. Open it from the email again, or ask for another one.');
      this.loading.set(false);
      return;
    }
    this.auth
      .checkResetLink(this.token)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (link) => this.link.set(link),
        error: (err: unknown) => this.problem.set(messageOf(err, 'This link can no longer be used. Ask for another one.')),
      });
  }

  showError(field: 'password' | 'confirmPassword'): boolean {
    const control = this.form.controls[field];
    if (!(control.touched || control.dirty)) return false;
    if (field === 'confirmPassword') return control.value !== this.form.controls.password.value;
    return control.invalid;
  }

  submit(): void {
    const value = this.form.getRawValue();
    if (this.form.invalid || value.password !== value.confirmPassword || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.auth
      .resetPassword(this.token, value.password, value.confirmPassword)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (answer) => {
          this.form.reset();
          // Signed in here (perhaps as someone else)? That session has ended
          // too: the sign-in page is where this goes on.
          if (this.auth.isAuthenticated) this.auth.signOut();
          else void this.router.navigate(['/login']);
          this.toast.success(`${answer.message} Every browser that was signed in has been signed out.`);
        },
        error: (err: unknown) => {
          const message = messageOf(err, 'Your password could not be changed. Please try again.');
          // A link that stopped working while the page was open says so in place.
          if ((err as { error?: { code?: string } })?.error?.code === 'RESET_LINK_INVALID') {
            this.problem.set(message);
            return;
          }
          this.toast.error(message);
        },
      });
  }
}
