import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { merge } from 'rxjs';
import {
  MAX_TITLE_LENGTH,
  MAX_TITLES,
  TITLE_SUGGESTIONS,
  cleanTitles,
  officialName,
} from '../core/official-name';

/** The form group every name form shares (2026-12-08). */
export type NameGroup = FormGroup<{
  titles: FormControl<string[]>;
  firstname: FormControl<string>;
  middlename: FormControl<string>;
  lastname: FormControl<string>;
}>;

/**
 * Titles, first name, middle name and surname — the name documents sign
 * with. Titles are chips: pick one of the common ones or type your own, and
 * EVERY title is kept, in order ("Prof. Engr."). Titles matter to the people
 * who hold them (the user's words). Styled to match the sign-in pages' fields
 * so it sits beside them and in a dialog alike.
 */
@Component({
  selector: 'app-name-fields',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule],
  template: `
    <div class="nf" [formGroup]="group()">
      <div class="nf-field">
        <span class="nf-label" id="nf-titles-label">
          Titles{{ titlesRequired() ? '' : ' (optional)' }}
        </span>
        <div class="nf-control nf-chips" [class.nf-control--error]="titlesError()">
          @for (title of titles(); track title) {
            <span class="nf-chip">
              {{ title }}
              <button type="button" class="nf-chip__x" [attr.aria-label]="'Remove ' + title" (click)="remove(title)">
                ×
              </button>
            </span>
          }
          @if (titles().length < max) {
            <input
              type="text"
              list="nf-title-list"
              aria-labelledby="nf-titles-label"
              [placeholder]="titles().length ? 'Add another' : 'e.g. Prof.'"
              [maxLength]="maxLength"
              [value]="draft()"
              (input)="onDraft($any($event.target).value)"
              (keydown.enter)="$event.preventDefault(); add()"
              (keydown.backspace)="onBackspace()"
              (blur)="add(); touched.set(true)"
            />
            <datalist id="nf-title-list">
              @for (option of suggestions(); track option) {
                <option [value]="option"></option>
              }
            </datalist>
          }
        </div>
        <span class="nf-hint" [class.nf-hint--error]="titlesError()">
          @if (titlesError()) {
            Add your title — it is printed with your name.
          } @else {
            Add every title you use, in order. Press Enter after each.
          }
        </span>
      </div>

      <div class="nf-row">
        <label class="nf-field">
          <span class="nf-label">First name</span>
          <span class="nf-control" [class.nf-control--error]="error('firstname')">
            <input type="text" formControlName="firstname" autocomplete="given-name" maxlength="40" />
          </span>
        </label>
        <label class="nf-field">
          <span class="nf-label">Middle name (optional)</span>
          <span class="nf-control">
            <input type="text" formControlName="middlename" autocomplete="additional-name" maxlength="40" />
          </span>
        </label>
      </div>

      <label class="nf-field">
        <span class="nf-label">Surname</span>
        <span class="nf-control" [class.nf-control--error]="error('lastname')">
          <input type="text" formControlName="lastname" autocomplete="family-name" maxlength="40" />
        </span>
      </label>

      @if (signature()) {
        <p class="nf-sign">
          Documents will be signed <span class="nf-sign__name">{{ signature() }}</span>
        </p>
      }
    </div>
  `,
  styles: `
    :host { display: block; }
    .nf { display: flex; flex-direction: column; gap: 16px; }
    .nf-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; }
    .nf-field { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
    .nf-label { font-size: 0.875rem; font-weight: 500; color: #374151; }
    .nf-control {
      display: flex; align-items: center; gap: 8px; padding: 0 14px; min-height: 52px;
      border: 1px solid #d2d1d1; border-radius: 10px; background: #fff; transition: border-color 0.15s;
    }
    .nf-control:focus-within { border-color: var(--brand-primary); }
    .nf-control--error { border-color: #d8315b; }
    .nf-control input {
      flex: 1; min-width: 80px; height: 50px; border: none; outline: none; background: transparent;
      font: inherit; font-size: 1rem; color: #1f2937;
    }
    .nf-chips { flex-wrap: wrap; padding: 6px 10px; }
    .nf-chip {
      display: inline-flex; align-items: center; gap: 4px; padding: 4px 4px 4px 12px; border-radius: 999px;
      background: color-mix(in srgb, var(--brand-secondary) 20%, transparent); color: var(--brand-primary); font-size: 0.875rem; font-weight: 500;
    }
    .nf-chip__x {
      display: inline-grid; place-items: center; width: 28px; height: 28px; border: 0; border-radius: 50%;
      background: none; color: inherit; font-size: 1rem; cursor: pointer;
    }
    .nf-chip__x:hover { background: color-mix(in srgb, var(--brand-primary) 15%, transparent); }
    .nf-hint { font-size: 0.75rem; color: #6b7280; }
    .nf-hint--error { color: #d8315b; }
    .nf-sign {
      margin: 0; padding: 12px 14px; border-radius: 10px; background: color-mix(in srgb, var(--brand-secondary) 12%, transparent);
      font-size: 0.875rem; color: #4b5563;
    }
    .nf-sign__name { color: #1f2937; font-weight: 500; }
  `,
})
export class NameFields implements OnInit {
  readonly group = input.required<NameGroup>();
  /** The DVC signs in the office's name, so a title is required there. */
  readonly titlesRequired = input(false);

  readonly max = MAX_TITLES;
  readonly maxLength = MAX_TITLE_LENGTH;
  readonly draft = signal('');
  readonly touched = signal(false);

  private readonly destroyRef = inject(DestroyRef);
  /** The group's value, re-read on every form event (value, touched) — zoneless. */
  private readonly value = signal<ReturnType<NameGroup['getRawValue']> | null>(null);
  private readonly tick = signal(0);

  ngOnInit(): void {
    const group = this.group();
    this.value.set(group.getRawValue());
    // Each control's events as well as the group's: `markAllAsTouched` on a
    // group that is already touched emits only on the children.
    merge(group.events, ...Object.values(group.controls).map((control) => control.events))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
      this.value.set(group.getRawValue());
      this.tick.update((n) => n + 1);
    });
  }

  readonly titles = computed(() => cleanTitles(this.value()?.titles ?? []));
  readonly signature = computed(() => officialName(this.value()));
  readonly suggestions = computed(() => {
    const chosen = new Set(this.titles().map((title) => title.toLowerCase()));
    return TITLE_SUGGESTIONS.filter((title) => !chosen.has(title.toLowerCase()));
  });
  readonly titlesError = computed(
    () =>
      this.tick() >= 0 &&
      this.titlesRequired() &&
      this.titles().length === 0 &&
      (this.touched() || this.group().controls.titles.touched),
  );

  error(field: 'firstname' | 'lastname'): boolean {
    this.tick(); // re-check on every form event
    const control = this.group().controls[field];
    return control.invalid && (control.touched || control.dirty);
  }

  onDraft(value: string): void {
    // A comma ends a title, as Enter does.
    if (value.includes(',')) {
      for (const part of value.split(',').slice(0, -1)) this.push(part);
      this.draft.set(value.split(',').at(-1) ?? '');
      return;
    }
    this.draft.set(value);
  }

  add(): void {
    this.push(this.draft());
    this.draft.set('');
  }

  remove(title: string): void {
    this.set(this.titles().filter((each) => each !== title));
  }

  onBackspace(): void {
    if (this.draft()) return;
    const titles = this.titles();
    if (titles.length) this.set(titles.slice(0, -1));
  }

  private push(raw: string): void {
    const titles = cleanTitles([...this.titles(), raw.slice(0, MAX_TITLE_LENGTH)]).slice(0, MAX_TITLES);
    this.set(titles);
  }

  private set(titles: string[]): void {
    const control = this.group().controls.titles;
    control.setValue(titles);
    control.markAsTouched();
    control.markAsDirty();
  }
}
