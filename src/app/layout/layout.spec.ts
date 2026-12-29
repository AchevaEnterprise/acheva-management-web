import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { BrandService } from '../core/brand/brand.service';
import { FeaturesService } from '../core/features/features.service';
import { AuthService } from '../core/services/auth.service';
import { SheetBadgeService } from '../core/services/sheet-badge.service';
import { ViewportService } from '../core/services/viewport';
import { MessagingService } from '../features/messages/messaging.service';
import { Layout } from './layout';

describe('the shell and the live stream', () => {
  let messaging: jasmine.SpyObj<MessagingService>;
  let badge: jasmine.SpyObj<SheetBadgeService>;

  const open = (departmentOffice: boolean) => {
    messaging = jasmine.createSpyObj('MessagingService', ['start', 'stop']);
    badge = jasmine.createSpyObj('SheetBadgeService', ['start']);
    TestBed.configureTestingModule({
      imports: [Layout],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: MessagingService, useValue: messaging },
        { provide: SheetBadgeService, useValue: badge },
        { provide: BrandService, useValue: {} },
        { provide: MatBottomSheet, useValue: { dismiss: () => undefined } },
        {
          provide: ViewportService,
          useValue: { isMobile: signal(false), hideChrome: signal(false) },
        },
        {
          provide: AuthService,
          useValue: {
            account: signal(null),
            isDepartmentOffice: signal(departmentOffice),
            refreshAccount: () => undefined,
          },
        },
        {
          provide: FeaturesService,
          useValue: {
            allows: () => true,
            forget: () => undefined,
            refresh: () => of(null),
            refreshIfStale: () => undefined,
          },
        },
      ],
    });
    TestBed.overrideComponent(Layout, { set: { template: '', imports: [] } });
    return TestBed.createComponent(Layout);
  };

  it("holds the stream open for a Department Office, without the other offices' badge", () => {
    const shell = open(true);
    expect(messaging.start).toHaveBeenCalledTimes(1);
    expect(badge.start).not.toHaveBeenCalled();
    shell.destroy();
    expect(messaging.stop).toHaveBeenCalledTimes(1);
  });

  it('holds it open for the other offices, with their badge', () => {
    open(false);
    expect(messaging.start).toHaveBeenCalledTimes(1);
    expect(badge.start).toHaveBeenCalledTimes(1);
  });
});
