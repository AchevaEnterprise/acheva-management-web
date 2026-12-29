import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { LiveData } from '../live-data';
import { liveInterceptor } from './live.interceptor';

describe('live interceptor', () => {
  let http: HttpClient;
  let server: HttpTestingController;
  let changed: jasmine.Spy;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([liveInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    server = TestBed.inject(HttpTestingController);
    changed = spyOn(TestBed.inject(LiveData), 'changed');
  });

  afterEach(() => server.verify());

  it('reports each kind of save, and only once it has gone through', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      changed.calls.reset();
      http.request(method, '/api/schools/1').subscribe();
      expect(changed).not.toHaveBeenCalled();
      server.expectOne('/api/schools/1').flush({});
      expect(changed).toHaveBeenCalledTimes(1);
    }
  });

  it('stays quiet for a read and for a save that was refused', () => {
    http.get('/api/schools').subscribe();
    server.expectOne('/api/schools').flush({});

    http.post('/api/schools', {}).subscribe({ error: () => undefined });
    server.expectOne('/api/schools').flush({}, { status: 409, statusText: 'Conflict' });
    expect(changed).not.toHaveBeenCalled();
  });

  it('stays quiet for writes that change nothing on screen', () => {
    http.post('/api/management/team/invites', { dryRun: true }).subscribe();
    server.expectOne('/api/management/team/invites').flush({});

    for (const url of [
      '/api/auth/management/login',
      '/api/auth/management/refresh-token',
      '/api/auth/device-code/verify',
      '/api/auth/logout',
      '/api/messaging/conversations/1/messages',
      '/api/notifications/read-all',
      '/api/management/submissions/1/issue',
      '/api/old-results/sets/1/sheets/scan',
    ]) {
      http.post(url, {}).subscribe();
      server.expectOne(url).flush({});
    }
    expect(changed).not.toHaveBeenCalled();
  });

  it('reports a changed name and a changed password', () => {
    for (const url of ['/api/auth/management/me', '/api/auth/management/password']) {
      http.patch(url, {}).subscribe();
      server.expectOne(url).flush({});
    }
    expect(changed).toHaveBeenCalledTimes(2);
  });
});
