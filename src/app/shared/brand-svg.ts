import { Directive, ElementRef, OnInit, inject } from '@angular/core';
import { brandNow } from '../core/brand/brand-now';
import { brandedSvgSrc } from '../core/brand/svg-brand-colours';

/**
 * An `<img>` of one of Acheva's SVG drawings, in the partner's colours on a
 * partner's address (white-label §3); nothing changes on Acheva's. It stays
 * hidden until it is re-coloured, so Acheva's blues never show first.
 */
@Directive({ selector: 'img[appBrandSvg]' })
export class BrandSvg implements OnInit {
  private readonly img: HTMLImageElement =
    inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;

  ngOnInit(): void {
    if (brandNow().default) return;
    const src = this.img.getAttribute('src') ?? '';
    this.img.style.visibility = 'hidden';
    void brandedSvgSrc(src).then((url) => {
      this.img.src = url;
      this.img.style.visibility = '';
    });
  }
}
