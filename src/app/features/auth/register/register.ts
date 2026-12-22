import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize, switchMap } from 'rxjs';
import { IInviteInfo, isHeldSignIn } from '../../../core/models/management.model';
import { atLeastOneTitle, cleanTitles } from '../../../core/official-name';
import { NameFields, NameGroup } from '../../../shared/name-fields';
import { isDeviceCodeRequired } from '../../../core/security/device-sign-in';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { BrandService } from '../../../core/brand/brand.service';
import { BrandLogo } from '../../../shared/brand-logo';
import { BrandSvg } from '../../../shared/brand-svg';
import { BrandFooter } from '../../../shared/brand-footer';

/** At least 8 characters with an upper-case letter, a number and a symbol — the API's rule. */
const STRONG = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

const messageOf = (err: unknown, fallback: string): string => {
  const message = (err as { error?: { message?: unknown } })?.error?.message;
  if (Array.isArray(message)) return String(message[0]);
  return typeof message === 'string' ? message : fallback;
};

/**
 * Accepting an invite (2026-11-13). The invite already says who this is —
 * the DVC, the head of Exams & Records or a member of the team, and of which
 * university — so the page shows that first and asks only for a name and a
 * password. The email is the one the invite was sent to.
 */
@Component({
  selector: 'app-register',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrandFooter, BrandLogo, BrandSvg, ReactiveFormsModule, RouterLink, NameFields],
  templateUrl: './register.html',
  styleUrl: '../login/login.scss',
})
export class Register {
  protected readonly brand = inject(BrandService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;

  readonly token = this.params.get('token') ?? '';
  readonly email = this.params.get('email') ?? '';
  readonly invite = signal<IInviteInfo | null>(null);
  readonly problem = signal<string | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly showPassword = signal(false);

  /** Titles, first, middle, surname — the DVC must give a title (they sign as the office). */
  readonly name: NameGroup = new FormGroup({
    titles: new FormControl<string[]>([], { nonNullable: true }),
    firstname: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2)] }),
    middlename: new FormControl('', { nonNullable: true }),
    lastname: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2)] }),
  });

  readonly form = new FormGroup({
    password: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(STRONG)] }),
    confirmPassword: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  constructor() {
    if (!this.token || !this.email) {
      this.problem.set('This link is incomplete. Open the invitation email again, or ask for a new invite.');
      this.loading.set(false);
      return;
    }
    this.auth
      .lookupInvite(this.token, this.email)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (invite) => {
          if (invite.office === 'DVC') {
            this.name.controls.titles.setValidators(atLeastOneTitle);
            this.name.controls.titles.updateValueAndValidity();
          }
          this.invite.set(invite);
        },
        error: (err) => this.problem.set(messageOf(err, 'This invite cannot be used.')),
      });
  }

  showError(field: 'password' | 'confirmPassword'): boolean {
    const control = this.form.controls[field];
    if (field === 'confirmPassword') {
      return (control.touched || control.dirty) && (control.invalid || control.value !== this.form.controls.password.value);
    }
    return control.invalid && (control.touched || control.dirty);
  }

  submit(): void {
    const value = this.form.getRawValue();
    const name = this.name.getRawValue();
    if (this.form.invalid || this.name.invalid || value.password !== value.confirmPassword) {
      this.form.markAllAsTouched();
      this.name.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.auth
      .register({
        token: this.token,
        email: this.email,
        titles: cleanTitles(name.titles),
        firstname: name.firstname.trim(),
        ...(name.middlename.trim() ? { middlename: name.middlename.trim() } : {}),
        lastname: name.lastname.trim(),
        password: value.password,
        confirmPassword: value.confirmPassword,
      })
      .pipe(
        switchMap(() => this.auth.signIn(this.email, value.password)),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (outcome) => {
          // The invite's browser is remembered, so this should not happen;
          // if it does, the account exists and sign-in asks for the code.
          if (isDeviceCodeRequired(outcome)) {
            this.toast.success('Your account is ready. Sign in to continue.');
            void this.router.navigate(['/login']);
            return;
          }
          if (isHeldSignIn(outcome)) {
            void this.router.navigate(['/complete-profile']);
            return;
          }
          this.toast.success(`Welcome to ${this.brand.name()}.`);
          void this.router.navigate([this.auth.homeRoute()]);
        },
        error: (err) => this.toast.error(messageOf(err, 'Your account could not be created.')),
      });
  }
}
