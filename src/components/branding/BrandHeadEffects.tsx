'use client';

import { useEffect } from 'react';
import { useBrand } from '@/hooks/useBrand';

export default function BrandHeadEffects() {
  const { faviconUrl } = useBrand();

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const head = document.head;
    let link: HTMLLinkElement | null = head.querySelector("link[rel='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      head.appendChild(link);
    }
    if (link) link.href = faviconUrl || '/favicon.ico';
  }, [faviconUrl]);

  return null;
}
