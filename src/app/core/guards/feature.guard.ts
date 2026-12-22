import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';

import { featureOffMessage, isFeatureKey } from '../features/feature-catalogue';
import { FeaturesService } from '../features/features.service';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';

/**
 * Closes a page whose feature the university has switched off (white-label
 * §7) and says so. The page names its feature once, in its route's
 * `data.feature`, which the error interceptor also reads. The API refuses
 * the page's requests anyway; this saves opening a page that can only fail.
 */
export const featureGuard: CanActivateFn = (route) => {
  const feature: unknown = route.data?.['feature'];
  if (!isFeatureKey(feature)) return true;
  const features = inject(FeaturesService);
  const router = inject(Router);
  const toast = inject(ToastService);
  const auth = inject(AuthService);
  return features.ready().pipe(
    map(() => {
      if (features.allows(feature)) return true;
      toast.error(featureOffMessage(feature));
      // Never the page itself: a Department Office's home is Old Results.
      return router.createUrlTree([auth.isDepartmentOffice() ? '/profile' : '/dashboard']);
    }),
  );
};
