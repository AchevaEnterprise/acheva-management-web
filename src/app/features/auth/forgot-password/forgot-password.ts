import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { BrandService } from '../../../core/brand/brand.service';
import { AuthService } from '../../../core/services/auth.service';
import { BrandFooter } from '../../../shared/brand-footer';
import { BrandLogo } from '../../../shared/brand-logo';
import { emailPlaceholder } from '../../../shared/email-placeholder';

const messageOf = (err: unknown, fallback: string): string => {
  const message = (err as { error?: { message?: unknown } })?.error?.message;
  if (Array.isArray(message)) return String(message[0]);
  return typeof message === 'string' ? message : fallback;
};

/**
 * "Forgot password?" (2026-12-24): the DVC, Exams & Records and Department
 * Offices. The API answers the same sentence whether or not the address
 * has an account, so this page never confirms who does; it repeats that
 * sentence and says what to do next. For the DVC the link goes to the
 * office's mailbox, the address they sign in with.
 */
@Component({
  selector: 'app-forgot-password',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrandFooter, BrandLogo, ReactiveFormsModule, RouterLink],
  templateUrl: './forgot-password.html',
  styleUrl: '../login/login.scss',
})
export class ForgotPassword {
  protected readonly brand = inject(BrandService);
  private readonly auth = inject(AuthService);
  /** Nobody is signed in yet, so no university is known: a neutral example. */
  readonly emailExample = emailPlaceholder('you');

  readonly sending = signal(false);
  readonly sent = signal<string | null>(null);
  readonly problem = signal<string | null>(null);

  readonly form = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.maxLength(254)],
    }),
  });

  showError(): boolean {
    const control = this.form.controls.email;
    return control.invalid && (control.touched || control.dirty);
  }

  submit(): void {
    if (this.form.invalid || this.sending()) {
      this.form.markAllAsTouched();
      return;
    }
    this.sending.set(true);
    this.problem.set(null);
    this.auth
      .requestPasswordReset(this.form.getRawValue().email.trim().toLowerCase())
      .pipe(finalize(() => this.sending.set(false)))
      .subscribe({
        next: (message) => this.sent.set(message),
        error: (err: unknown) => {
          const status = (err as { status?: number })?.status;
          this.problem.set(
            status === 429
              ? 'Too many attempts. Wait a minute, then try again.'
              : status === 0
                ? `Could not reach ${this.brand.name()}. Check your connection and try again.`
                : messageOf(err, 'That did not go through. Please try again in a minute.'),
          );
        },
      });
  }

  again(): void {
    this.sent.set(null);
  }
}
