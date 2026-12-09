import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, interval, merge, startWith, switchMap } from 'rxjs';
import { ManagementApiService } from './management-api.service';

const POLL_MS = 60_000;

/**
 * How many sheets wait on this office — the Results menu badge (the user,
 * 2026-12-08: "anytime a result is coming to an office … add an indicator
 * so that the involved staff will know to open it immediately"). The DVC
 * counts sheets to vet; Exams & Records, approved sheets not yet filed.
 *
 * This portal holds no live stream, so it asks every minute (as the bell
 * does) and after every navigation — an approval updates it at once.
 */
@Injectable({ providedIn: 'root' })
export class SheetBadgeService {
  private readonly api = inject(ManagementApiService);
  private started = false;

  readonly count = signal(0);
  readonly label = computed(() => {
    const n = this.count();
    if (n <= 0) return '';
    return n > 99 ? '99+' : String(n);
  });

  /** Called by the signed-in shell; polling stops with it. */
  start(destroyRef: DestroyRef, router: Router): void {
    if (this.started) return;
    this.started = true;
    destroyRef.onDestroy(() => (this.started = false));
    merge(interval(POLL_MS), router.events.pipe(filter((event) => event instanceof NavigationEnd)))
      .pipe(
        startWith(0),
        switchMap(() => this.api.waiting()),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe({ next: (count) => this.count.set(count), error: () => undefined });
  }

  refresh(): void {
    this.api.waiting().subscribe({ next: (count) => this.count.set(count), error: () => undefined });
  }
}
