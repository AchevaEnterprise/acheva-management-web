import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { CameraDialog, fitPhoto } from './camera-dialog';
import { OldResultsService } from './old-results.service';

/**
 * A grade report's photos, one per page, taken or chosen (2026-12-23). They
 * are read and never kept: the draft is made from the checked rows alone.
 */

describe('fitPhoto', () => {
  it('leaves a photo under 8 MB exactly as it is', async () => {
    const photo = new File([new Uint8Array(1024)], 'sheet.jpg', { type: 'image/jpeg' });
    expect(await fitPhoto(photo)).toBe(photo);
  });
});

describe('CameraDialog', () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  afterEach(() => {
    if (original) Object.defineProperty(navigator, 'mediaDevices', original);
  });

  async function mount(getUserMedia: () => Promise<MediaStream>) {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    await TestBed.configureTestingModule({
      imports: [CameraDialog],
      providers: [provideZonelessChangeDetection(), { provide: MatDialogRef, useValue: { close: () => undefined } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(CameraDialog);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  it('says how to allow the camera when it was refused, and offers no capture', async () => {
    const fixture = await mount(() => Promise.reject(new DOMException('no', 'NotAllowedError')));
    expect(fixture.componentInstance.state()).toBe('refused');
    expect(fixture.componentInstance.refusal()).toContain('Allow it in the browser');
    fixture.detectChanges();
    const capture = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '[data-testid="camera-capture"]',
    );
    expect(capture?.disabled).toBeTrue();
  });

  it('says so when there is no camera', async () => {
    const fixture = await mount(() => Promise.reject(new DOMException('no', 'NotFoundError')));
    expect(fixture.componentInstance.refusal()).toContain('No camera was found');
  });
});

describe('OldResultsService: scanning', () => {
  function setUp() {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()],
    });
    return { api: TestBed.inject(OldResultsService), http: TestBed.inject(HttpTestingController) };
  }
  const page = (n: number) => new File([new Uint8Array([0xff, 0xd8, 0xff])], `page-${n}.jpg`, { type: 'image/jpeg' });
  const which = { levelKey: '100', semester: '1ST SEMESTER' as const, courseCode: 'MTH 101' };

  it('sends every page, in order, to be read', () => {
    const { api, http } = setUp();
    api.scan('set1', { ...which, photos: [page(1), page(2), page(3)] }).subscribe();
    const request = http.expectOne((req) => req.url.endsWith('/old-results/sets/set1/sheets/scan'));
    const files = (request.request.body as FormData).getAll('file') as File[];
    expect(files.map((file) => file.name)).toEqual(['page-1.jpg', 'page-2.jpg', 'page-3.jpg']);
    request.flush({ data: {} });
  });

  it('makes the draft from the checked rows alone: no photo is sent to be kept', () => {
    const { api, http } = setUp();
    const rows = Array.from({ length: 35 }, (_, i) => ({
      regNo: String(20241486400 + i),
      name: 'UZOMA PRECIOUS',
      test: null,
      lab: null,
      exam: 54,
      total: 54,
      grade: 'C',
    }));

    api.createFromPhoto('set1', { ...which, photos: [page(1), page(2)] }, rows).subscribe();
    const request = http.expectOne((req) => req.url.endsWith('/old-results/sets/set1/sheets/photo'));
    expect(request.request.body instanceof FormData).toBeFalse();
    const body = request.request.body as { rows: unknown[]; courseCode: string; photos?: unknown };
    expect(body.rows.length).toBe(35);
    expect(body.courseCode).toBe('MTH 101');
    expect(JSON.stringify(body)).not.toContain('page-1.jpg');
    request.flush({ data: {} });
  });
});
