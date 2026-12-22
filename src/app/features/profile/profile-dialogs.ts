import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { finalize } from 'rxjs';
import { IManagementAccount } from '../../core/models/management.model';
import { atLeastOneTitle, cleanTitles } from '../../core/official-name';
import { AuthService } from '../../core/services/auth.service';
import { NameFields, NameGroup } from '../../shared/name-fields';
import { BrandService } from '../../core/brand/brand.service';

/** At least 8 characters with an upper-case letter, a number and a symbol — the API's rule. */
const STRONG = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

const messageOf = (err: unknown, fallback: string): string => {
  const message = (err as { error?: { message?: unknown } })?.error?.message;
  if (Array.isArray(message)) return String(message[0]);
  return typeof message === 'string' ? message : fallback;
};

/** Correct one's titles and name — what the sheets you approve are signed with. */
@Component({
  selector: 'app-edit-name-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NameFields],
  template: `
    <form class="mg-dialog" (submit)="$event.preventDefault(); save()">
      <h2>Your name</h2>
      <p>
        @if (isDvc) {
          Sheets you approve as DVC (Acad) carry this name. Anything approved before you took office keeps the name of
          whoever held it then.
        } @else {
          This is how {{ brand.name() }} names you on the sheets you file.
        }
      </p>
      <app-name-fields [group]="name" [titlesRequired]="isDvc" />
      @if (problem()) {
        <p class="pd-error" role="alert">{{ problem() }}</p>
      }
      <div class="mg-dialog__actions">
        <button type="button" class="mg-btn mg-btn--outline" (click)="ref.close()">Cancel</button>
        <button type="submit" class="mg-btn" [disabled]="saving()">{{ saving() ? 'Saving…' : 'Save' }}</button>
      </div>
    </form>
  `,
  styles: `.pd-error { color: #b91c1c !important; }`,
})
export class EditNameDialog {
  protected readonly brand = inject(BrandService);
  readonly ref = inject(MatDialogRef<EditNameDialog, IManagementAccount>);
  private readonly account = inject<IManagementAccount>(MAT_DIALOG_DATA);
  private readonly auth = inject(AuthService);

  readonly isDvc = this.account.office === 'DVC';
  readonly saving = signal(false);
  readonly problem = signal<string | null>(null);

  readonly name: NameGroup = new FormGroup({
    titles: new FormControl<string[]>([...(this.account.titles ?? [])], {
      nonNullable: true,
      validators: this.isDvc ? atLeastOneTitle : [],
    }),
    firstname: new FormControl(this.account.firstname ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    middlename: new FormControl(this.account.middlename ?? '', { nonNullable: true }),
    lastname: new FormControl(this.account.lastname ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
  });

  save(): void {
    if (this.name.invalid) {
      this.name.markAllAsTouched();
      return;
    }
    const value = this.name.getRawValue();
    this.saving.set(true);
    this.problem.set(null);
    this.auth
      .updateName({
        titles: cleanTitles(value.titles),
        firstname: value.firstname.trim(),
        ...(value.middlename.trim() ? { middlename: value.middlename.trim() } : {}),
        lastname: value.lastname.trim(),
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (account) => this.ref.close(account),
        error: (err) => this.problem.set(messageOf(err, 'Your name could not be saved.')),
      });
  }
}

/** Change one's password; every other device is signed out. */
@Component({
  selector: 'app-change-password-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule],
  template: `
    <form class="mg-dialog" [formGroup]="form" (submit)="$event.preventDefault(); save()">
      <h2>Change password</h2>
      <p>Your other devices are signed out. This one stays signed in.</p>
      <label class="mg-field">
        <span class="mg-field__label">Current password</span>
        <input class="mg-input" type="password" formControlName="currentPassword" autocomplete="current-password" />
      </label>
      <label class="mg-field">
        <span class="mg-field__label">New password</span>
        <input class="mg-input" type="password" formControlName="password" autocomplete="new-password" />
        <span class="mg-hint" [class.pd-error]="weak()">
          At least 8 characters, with a capital letter, a small letter, a number and a symbol.
        </span>
      </label>
      <label class="mg-field">
        <span class="mg-field__label">Confirm new password</span>
        <input class="mg-input" type="password" formControlName="confirmPassword" autocomplete="new-password" />
        @if (mismatch()) {
          <span class="mg-hint pd-error">The passwords do not match.</span>
        }
      </label>
      @if (problem()) {
        <p class="pd-error" role="alert">{{ problem() }}</p>
      }
      <div class="mg-dialog__actions">
        <button type="button" class="mg-btn mg-btn--outline" (click)="ref.close(false)">Cancel</button>
        <button type="submit" class="mg-btn" [disabled]="saving()">{{ saving() ? 'Saving…' : 'Change password' }}</button>
      </div>
    </form>
  `,
  styles: `.pd-error { color: #b91c1c !important; }`,
})
export class ChangePasswordDialog {
  readonly ref = inject(MatDialogRef<ChangePasswordDialog, boolean>);
  private readonly auth = inject(AuthService);

  readonly saving = signal(false);
  readonly problem = signal<string | null>(null);
  readonly weak = signal(false);
  readonly mismatch = signal(false);

  readonly form = new FormGroup({
    currentPassword: new FormControl('', { nonNullable: true, validators: Validators.required }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(STRONG)] }),
    confirmPassword: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });

  save(): void {
    const value = this.form.getRawValue();
    this.weak.set(this.form.controls.password.invalid);
    this.mismatch.set(value.password !== value.confirmPassword);
    if (this.form.invalid || this.mismatch()) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.problem.set(null);
    this.auth
      .changePassword(value)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => this.ref.close(true),
        error: (err) => this.problem.set(messageOf(err, 'Your password could not be changed.')),
      });
  }
}
