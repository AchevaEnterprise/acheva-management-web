import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { keepFresh } from '../core/live-data';
import { displayName } from '../core/official-name';
import { AuthService } from '../core/services/auth.service';
import { MessagingService } from '../features/messages/messaging.service';
import { SheetBadgeService } from '../core/services/sheet-badge.service';
import { FeaturesService } from '../core/features/features.service';
import { FeatureKey } from '../core/features/feature-catalogue';
import { ViewportService } from '../core/services/viewport';
import { AccountSheet } from './account-sheet';
import { NotificationBell } from './notification-bell';
import { BrandService } from '../core/brand/brand.service';
import { BrandLogo } from '../shared/brand-logo';

interface INavItem {
  label: string;
  /** Sheets waiting on this office — shown on the item. */
  badge?: boolean;
  /** Unread messages — shown on the item. */
  messages?: boolean;
  /** The phone tab's one or two words. */
  short: string;
  route: string;
  activeIcon: string;
  inactiveIcon: string;
  /** The university switch it belongs to (white-label §7). */
  feature?: FeatureKey;
}

/**
 * The management portal's shell (management.acheva.app, 2026-11-13): the
 * same light sidebar as the other Acheva apps, showing only what the office
 * signed in uses — the head of Exams & Records also sees their Team.
 *
 * On a phone (2026-11-30) it is an app: a 56 px top bar with the page's name
 * (and a back arrow on a sheet), the same places as tabs at the foot, and an
 * Account tab for who is signed in and signing out.
 */
@Component({
  selector: 'app-layout',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrandLogo, RouterOutlet, RouterLink, RouterLinkActive, NotificationBell],
  templateUrl: './layout.html',
  styleUrl: './layout.scss',
})
export class Layout {
  protected readonly brand = inject(BrandService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly sheet = inject(MatBottomSheet);
  readonly account = this.auth.account;
  private readonly viewport = inject(ViewportService);
  readonly isMobile = this.viewport.isMobile;
  /** An open chat on a phone hides the bars. */
  readonly hideChrome = this.viewport.hideChrome;
  /** Unread messages: the Messages item's badge. The stream runs for the session. */
  readonly messaging = inject(MessagingService);
  /** Sheets waiting on this office: the Results item's badge. */
  readonly badge = inject(SheetBadgeService);
  /** What the university has switched on (white-label §7). */
  private readonly features = inject(FeaturesService);

  private readonly path = signal(this.router.url.split('?')[0]);

  constructor() {
    // The office or the head flag may have changed since sign-in.
    this.auth.refreshAccount();
    keepFresh(() => this.auth.refreshAccount());
    const destroyRef = inject(DestroyRef);
    // The stream also says when someone else changed something, so every
    // office holds it. The sheets badge and the Messages page are the DVC's
    // and Exams & Records'; a Department Office (2026-12-13) has neither yet.
    this.messaging.start();
    destroyRef.onDestroy(() => this.messaging.stop());
    if (!this.auth.isDepartmentOffice()) this.badge.start(destroyRef, this.router);
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.path.set(this.router.url.split('?')[0]);
        this.features.refreshIfStale();
      });
    this.followFeatures();
  }

  /** Asked once per account, then on a page change once a minute old. */
  private followFeatures(): void {
    let accountId: string | undefined;
    effect(() => {
      const id = this.account()?.id;
      untracked(() => {
        if (id === accountId) return;
        accountId = id;
        this.features.forget();
        if (id) this.features.refresh().subscribe();
      });
    });
  }

  /** The office's places, less what the university has switched off. */
  readonly nav = computed<INavItem[]>(() =>
    (this.auth.isDepartmentOffice() ? this.departmentNav() : this.sheetNav()).filter((item) =>
      this.features.allows(item.feature),
    ),
  );

  /** A Department Office (2026-12-13): its old results, then the account. */
  private departmentNav(): INavItem[] {
    return [
      {
        label: 'Old Results',
        short: 'Old results',
        route: '/old-results',
        activeIcon: 'icons/menu/result-management-active.svg',
        inactiveIcon: 'icons/menu/result-management-inactive.svg',
      },
    ];
  }

  private sheetNav(): INavItem[] {
    return [
    {
      label: 'Dashboard',
      short: 'Home',
      route: '/dashboard',
      activeIcon: 'icons/menu/dashboard-active.svg',
      inactiveIcon: 'icons/menu/dashboard-inactive.svg',
    },
    {
      // The DVC's page has two sections, In progress and Approved (2026-12-08).
      label: this.auth.isDvc() ? 'Results' : 'Approved results',
      short: 'Results',
      badge: true,
      route: '/results',
      activeIcon: 'icons/menu/result-management-active.svg',
      inactiveIcon: 'icons/menu/result-management-inactive.svg',
    },
    {
      label: 'Messages',
      short: 'Messages',
      messages: true,
      route: '/messages',
      feature: 'messaging',
      activeIcon: 'icons/menu/messages-active.svg',
      inactiveIcon: 'icons/menu/messages-inactive.svg',
    },
    // Exams & Records also bring in old results, for any department (2026-12-21).
    ...(this.auth.isRecords()
      ? [
          {
            label: 'Old Results',
            short: 'Old results',
            route: '/old-results',
            feature: 'old-results' as const,
            activeIcon: 'icons/menu/history-active.svg',
            inactiveIcon: 'icons/menu/history-inactive.svg',
          },
        ]
      : []),
    ...(this.auth.isTeamHead()
      ? [
          {
            label: 'Team',
            short: 'Team',
            route: '/team',
            activeIcon: 'icons/menu/students-active.svg',
            inactiveIcon: 'icons/menu/students-inactive.svg',
          },
        ]
      : []),
    ];
  }

  /** Every title, first name, surname (2026-12-08). */
  readonly name = computed(() => displayName(this.account()) || this.account()?.email || '');

  readonly initial = computed(() => (this.account()?.firstname ?? 'A').charAt(0).toUpperCase());

  /** A sheet or a set sits below its list: the phone's top bar offers the way back. */
  readonly onSheet = computed(() => /^\/(results|old-results\/(sets|sheets))\/[^/]+$/.test(this.path()));

  /** The phone's top bar names the page; the sidebar's label for it. */
  readonly title = computed(() => {
    const path = this.path();
    if (path.startsWith('/old-results/sets/')) return 'Set';
    if (path.startsWith('/old-results/sheets/')) return 'Old result sheet';
    if (this.onSheet()) return 'Result sheet';
    if (path.startsWith('/profile')) return 'My profile';
    return this.nav().find((item) => path.startsWith(item.route))?.label ?? '';
  });

  back(): void {
    // An old result sheet goes back to the page it came from (its set), when there is one.
    if (this.path().startsWith('/old-results/sheets/') && history.length > 1) {
      this.location.back();
      return;
    }
    void this.router.navigate([this.path().startsWith('/old-results') ? '/old-results' : '/results']);
  }

  /** The phone's Account sheet has no place on a wide screen: close it. */
  private readonly closeSheetOnDesktop = effect(() => {
    if (!this.isMobile()) this.sheet.dismiss();
  });

  openAccount(): void {
    this.sheet.open(AccountSheet, { panelClass: 'account-sheet-panel', ariaLabel: 'Account' });
  }

  logout(): void {
    this.auth.signOut();
  }
}
