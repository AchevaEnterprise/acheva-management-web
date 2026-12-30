import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { JwtHelperService } from '@auth0/angular-jwt';
import { map, Observable, shareReplay, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { IAPIResponse } from '../models/api-response.model';
import {
  deviceKey,
  IDeviceCodeRequired,
  IDeviceCodeResent,
  isDeviceCodeRequired,
} from '../security/device-sign-in';
import {
  IHeldSignIn,
  IInviteInfo,
  IManagementAccount,
  IProfileActivity,
  IProfileName,
  IResetLinkInfo,
  isHeldSignIn,
} from '../models/management.model';

const TOKEN_KEY = 'acheva-mgmt-token';
const REFRESH_KEY = 'acheva-mgmt-refresh';
const ACCOUNT_KEY = 'acheva-mgmt-account';
/** A held sign-in lives only as long as the tab (2026-12-08). */
const HELD_KEY = 'acheva-mgmt-held';

interface ISignInResponse extends IManagementAccount {
  accessToken: string;
  refreshToken: string;
}

export interface IRegistration {
  token: string;
  email: string;
  titles: string[];
  firstname: string;
  middlename?: string;
  lastname: string;
  password: string;
  confirmPassword: string;
}

/** Storage can be refused (private windows); nothing here may throw because of it. */
const store = {
  get: (key: string): string | null => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key: string, value: string): void => {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* the session lasts this tab */
    }
  },
  remove: (key: string): void => {
    try {
      localStorage.removeItem(key);
    } catch {
      /* nothing to clear */
    }
  },
};

function readHeld(): IHeldSignIn | null {
  try {
    const raw = sessionStorage.getItem(HELD_KEY);
    return raw ? (JSON.parse(raw) as IHeldSignIn) : null;
  } catch {
    return null;
  }
}

/**
 * The management portal's session — the DVC and Exams & Records
 * (2026-11-13). Unlike the admin console it KEEPS the refresh token and
 * renews: the DVC works through a queue over days, and being signed out
 * every morning would be the first thing they noticed.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly jwt = new JwtHelperService();
  private renewal: Observable<string> | null = null;

  readonly account = signal<IManagementAccount | null>(null);
  readonly isDvc = computed(() => this.account()?.office === 'DVC');
  readonly isRecords = computed(() => this.account()?.office === 'EXAMS_RECORDS');
  readonly isTeamHead = computed(() => this.isRecords() && this.account()?.isTeamHead === true);
  /** A department's own office (2026-12-13): old results, not the DVC's sheets. */
  readonly isDepartmentOffice = computed(() => this.account()?.office === 'DEPARTMENT_OFFICE');

  /** Where this office starts: the Department Office has no Dashboard of sheets. */
  homeRoute(): string {
    return this.isDepartmentOffice() ? '/old-results' : '/dashboard';
  }

  get token(): string | null {
    return store.get(TOKEN_KEY);
  }

  get isAuthenticated(): boolean {
    const token = this.token;
    if (!token) return false;
    try {
      // An expired access token still counts while a refresh token can renew it.
      return !this.jwt.isTokenExpired(token) || !!store.get(REFRESH_KEY);
    } catch {
      return false;
    }
  }

  /** A sign-in waiting on the holder's details — see `IHeldSignIn`. */
  readonly held = signal<IHeldSignIn | null>(readHeld());

  /**
   * Either a session, or — for a DVC account whose holder has changed or
   * never gave a name — a held sign-in the complete-profile page finishes.
   */
  signIn(
    email: string,
    password: string,
  ): Observable<IManagementAccount | IHeldSignIn | IDeviceCodeRequired> {
    return this.http
      .post<IAPIResponse<ISignInResponse | IHeldSignIn | IDeviceCodeRequired>>(
        `${environment.BASE_URL}/auth/management/login`,
        { email, password, deviceKey: deviceKey() },
      )
      .pipe(map((resp) => (isDeviceCodeRequired(resp.data) ? resp.data : this.settle(resp.data))));
  }

  /**
   * The second step on a browser the account has not remembered
   * (2026-12-20): the code from the email. Its answer is what the password
   * alone would have given — a session, or a held sign-in.
   */
  verifyDeviceCode(
    challengeId: string,
    code: string,
    rememberDevice: boolean,
  ): Observable<IManagementAccount | IHeldSignIn> {
    return this.http
      .post<IAPIResponse<ISignInResponse | IHeldSignIn>>(
        `${environment.BASE_URL}/auth/device-code/verify`,
        { challengeId, code, rememberDevice, deviceKey: deviceKey() },
      )
      .pipe(map((resp) => this.settle(resp.data)));
  }

  /** A new code to the same address, at most once a minute. */
  resendDeviceCode(challengeId: string): Observable<IDeviceCodeResent> {
    return this.http
      .post<IAPIResponse<IDeviceCodeResent>>(`${environment.BASE_URL}/auth/device-code/resend`, {
        challengeId,
        deviceKey: deviceKey(),
      })
      .pipe(map((resp) => resp.data));
  }

  /** Finish a held sign-in: the details, and for a new holder a new password. */
  completeProfile(body: IProfileName & { password?: string; confirmPassword?: string }): Observable<IManagementAccount> {
    const held = this.held();
    return this.http
      .post<IAPIResponse<ISignInResponse>>(`${environment.BASE_URL}/auth/management/complete-profile`, {
        ...body,
        completionToken: held?.completionToken ?? '',
      })
      .pipe(map((resp) => this.settle(resp.data) as IManagementAccount));
  }

  /** Drop a held sign-in (back to the sign-in page). */
  releaseHeld(): void {
    this.held.set(null);
    try {
      sessionStorage.removeItem(HELD_KEY);
    } catch {
      /* nothing kept */
    }
  }

  updateName(name: IProfileName): Observable<IManagementAccount> {
    return this.http
      .patch<IAPIResponse<IManagementAccount>>(`${environment.BASE_URL}/auth/management/me`, name)
      .pipe(
        map((resp) => resp.data),
        tap((account) => this.remember(account)),
      );
  }

  /** Every other device is signed out; this one keeps its refresh token. */
  changePassword(body: { currentPassword: string; password: string; confirmPassword: string }): Observable<unknown> {
    return this.http.patch(`${environment.BASE_URL}/auth/management/password`, {
      ...body,
      refreshToken: store.get(REFRESH_KEY) ?? undefined,
    });
  }

  activity(): Observable<IProfileActivity[]> {
    return this.http
      .get<IAPIResponse<IProfileActivity[]>>(`${environment.BASE_URL}/auth/management/me/activity`)
      .pipe(map((resp) => resp.data ?? []));
  }

  private settle(data: ISignInResponse | IHeldSignIn): IManagementAccount | IHeldSignIn {
    if (isHeldSignIn(data)) {
      this.held.set(data);
      try {
        sessionStorage.setItem(HELD_KEY, JSON.stringify(data));
      } catch {
        /* the hold lasts this page */
      }
      return data;
    }
    const { accessToken, refreshToken, ...account } = data;
    store.set(TOKEN_KEY, accessToken);
    store.set(REFRESH_KEY, refreshToken);
    this.remember(account);
    this.releaseHeld();
    return account;
  }

  lookupInvite(token: string, email: string): Observable<IInviteInfo> {
    return this.http
      .get<IAPIResponse<IInviteInfo>>(`${environment.BASE_URL}/auth/management/invite`, {
        params: { token, email },
      })
      .pipe(map((resp) => resp.data));
  }

  /** The browser that accepts the invite is remembered: no code on the sign-in after it. */
  register(registration: IRegistration): Observable<unknown> {
    return this.http.post(`${environment.BASE_URL}/auth/management/register`, {
      ...registration,
      deviceKey: deviceKey(),
    });
  }

  // ── Forgot password (2026-12-24) ──────────────────────────────────────

  /** Ask for a reset link. The answer is the same whether or not the address has an account. */
  requestPasswordReset(email: string): Observable<string> {
    return this.http
      .post<IAPIResponse<{ message: string }>>(`${environment.BASE_URL}/auth/management/forgot-password`, { email })
      .pipe(map((resp) => resp.data.message));
  }

  /** Whether an emailed link still works, and for which account. */
  checkResetLink(token: string): Observable<IResetLinkInfo> {
    return this.http
      .post<IAPIResponse<IResetLinkInfo>>(`${environment.BASE_URL}/auth/management/reset-password/check`, { token })
      .pipe(map((resp) => resp.data));
  }

  /** Choose the new password. Every session ends; this browser is trusted for the next sign-in. */
  resetPassword(token: string, password: string, confirmPassword: string): Observable<{ message: string; email: string }> {
    return this.http
      .post<IAPIResponse<{ message: string; email: string }>>(`${environment.BASE_URL}/auth/management/reset-password`, {
        token,
        password,
        confirmPassword,
        deviceKey: deviceKey(),
      })
      .pipe(map((resp) => resp.data));
  }

  /** Re-read the account — the office or the head flag may have changed. */
  refreshAccount(): void {
    this.http
      .get<IAPIResponse<IManagementAccount>>(`${environment.BASE_URL}/auth/management/me`)
      .subscribe({
        next: (resp) => {
          // Signed out while it was on its way: there is no account to keep.
          if (this.token) this.remember(resp.data);
        },
        error: () => undefined,
      });
  }

  /**
   * One renewal at a time: a page firing four requests with a stale token
   * must not spend the single-use refresh token four times.
   */
  renew(): Observable<string> {
    const refreshToken = store.get(REFRESH_KEY);
    if (!refreshToken) throw new Error('No refresh token');
    this.renewal ??= this.http
      .post<IAPIResponse<{ accessToken: string; refreshToken: string }>>(
        `${environment.BASE_URL}/auth/management/refresh-token`,
        { refreshToken },
      )
      .pipe(
        map((resp) => {
          store.set(TOKEN_KEY, resp.data.accessToken);
          store.set(REFRESH_KEY, resp.data.refreshToken);
          this.renewal = null;
          return resp.data.accessToken;
        }),
        // A refused renewal must not stay cached for the next attempt.
        tap({ error: () => (this.renewal = null) }),
        shareReplay(1),
      );
    return this.renewal;
  }

  loadInitialSession(): void {
    const raw = store.get(ACCOUNT_KEY);
    if (!raw) return;
    try {
      this.account.set(JSON.parse(raw) as IManagementAccount);
    } catch {
      store.remove(ACCOUNT_KEY);
    }
  }

  /** Local state first and unconditionally — see the admin console's note. */
  signOut(): void {
    const token = this.token;
    const refreshToken = store.get(REFRESH_KEY);
    store.remove(TOKEN_KEY);
    store.remove(REFRESH_KEY);
    store.remove(ACCOUNT_KEY);
    this.renewal = null;
    this.account.set(null);
    void this.router.navigate(['/login']);
    if (!token) return;
    this.http
      .post(
        `${environment.BASE_URL}/auth/logout`,
        refreshToken ? { refreshToken } : {},
        { headers: { Authorization: `Bearer ${token}` } },
      )
      .subscribe({ error: () => undefined });
  }

  private remember(account: IManagementAccount): void {
    store.set(ACCOUNT_KEY, JSON.stringify(account));
    this.account.set(account);
  }
}
