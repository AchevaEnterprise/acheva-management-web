import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { atLeastOneTitle, cleanTitles } from '../../../core/official-name';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { NameFields, NameGroup } from '../../../shared/name-fields';
import { BrandService } from '../../../core/brand/brand.service';
import { BrandLogo } from '../../../shared/brand-logo';

/** At least 8 characters with an upper-case letter, a number and a symbol — the API's rule. */
const STRONG = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

const messageOf = (err: unknown, fallback: string): string => {
  const message = (err as { error?: { message?: unknown } })?.error?.message;
  if (Array.isArray(message)) return String(message[0]);
  return typeof message === 'string' ? message : fallback;
};

/**
 * A sign-in held for the holder's details (2026-12-08). The DVC's account
 * belongs to the office — its email stays with the post — so when Acheva
 * records a new DVC, the next sign-in must give the new holder's titles and
 * name, and a new password the outgoing holder never knew. A DVC account
 * that never had a name gives one the same way (no new password).
 */
@Component({
  selector: 'app-complete-profile',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrandLogo, ReactiveFormsModule, NameFields],
  templateUrl: './complete-profile.html',
  styleUrls: ['../login/login.scss', './complete-profile.scss'],
})
export class CompleteProfile {
  protected readonly brand = inject(BrandService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly held = this.auth.held;
  readonly newHolder = computed(() => this.held()?.reason === 'NEW_HOLDER');
  /**
   * A new holder chooses a password here, unless they already chose one
   * from an emailed reset link since Acheva recorded the change (2026-12-24).
   */
  readonly needsPassword = computed(() => this.newHolder() && this.held()?.passwordRequired !== false);
  readonly saving = signal(false);
  readonly showPassword = signal(false);

  readonly name: NameGroup = new FormGroup({
    titles: new FormControl<string[]>([...(this.held()?.account.titles ?? [])], {
      nonNullable: true,
      validators: atLeastOneTitle,
    }),
    firstname: new FormControl(this.held()?.account.firstname ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    middlename: new FormControl(this.held()?.account.middlename ?? '', { nonNullable: true }),
    lastname: new FormControl(this.held()?.account.lastname ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
  });

  readonly passwords = new FormGroup({
    password: new FormControl('', { nonNullable: true }),
    confirmPassword: new FormControl('', { nonNullable: true }),
  });

  constructor() {
    if (!this.held()) {
      void this.router.navigate(['/login']);
      return;
    }
    if (this.needsPassword()) {
      this.passwords.controls.password.setValidators([Validators.required, Validators.pattern(STRONG)]);
      this.passwords.controls.confirmPassword.setValidators(Validators.required);
      this.passwords.updateValueAndValidity();
    }
  }

  showError(field: 'password' | 'confirmPassword'): boolean {
    const control = this.passwords.controls[field];
    const seen = control.touched || control.dirty;
    if (field === 'confirmPassword') {
      return seen && (control.invalid || control.value !== this.passwords.controls.password.value);
    }
    return seen && control.invalid;
  }

  submit(): void {
    const name = this.name.getRawValue();
    const passwords = this.passwords.getRawValue();
    const mismatch = this.needsPassword() && passwords.password !== passwords.confirmPassword;
    if (this.name.invalid || this.passwords.invalid || mismatch) {
      this.name.markAllAsTouched();
      this.passwords.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.auth
      .completeProfile({
        titles: cleanTitles(name.titles),
        firstname: name.firstname.trim(),
        ...(name.middlename.trim() ? { middlename: name.middlename.trim() } : {}),
        lastname: name.lastname.trim(),
        ...(this.needsPassword() ? passwords : {}),
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.toast.success('Welcome. Your details are saved.');
          void this.router.navigate([this.auth.homeRoute()]);
        },
        error: (err: { status?: number }) => {
          // The hold lasts 30 minutes; after that, sign in again.
          if (err?.status === 401) {
            this.auth.releaseHeld();
            this.toast.error('That took a while — sign in again to finish.');
            void this.router.navigate(['/login']);
            return;
          }
          this.toast.error(messageOf(err, 'Your details could not be saved.'));
        },
      });
  }

  cancel(): void {
    this.auth.releaseHeld();
    void this.router.navigate(['/login']);
  }
}
