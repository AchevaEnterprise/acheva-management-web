import { ActivatedRouteSnapshot, Router } from '@angular/router';

/**
 * The features the open page belongs to: every route on the way down that
 * names one in `data.feature`. A refusal for one of these means the page
 * itself cannot work, so the error interceptor leaves it and says why; any
 * other refusal was a background read and stays quiet.
 */
export function openPageFeatures(router: Router): ReadonlySet<string> {
  const found = new Set<string>();
  let node: ActivatedRouteSnapshot | null = router.routerState.snapshot.root;
  while (node) {
    const feature: unknown = node.data?.['feature'];
    if (typeof feature === 'string') found.add(feature);
    node = node.firstChild;
  }
  return found;
}
