import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppSettings } from '@/hooks/useAppSettings';

// sessionStorage key to keep session-scoped brand preview (expires with tab/session)
const PREVIEW_KEY = 'labadmin_brand_preview';

type BrandPreview = {
  logoDataUrl?: string | null;
  faviconDataUrl?: string | null;
};

function readPreview(): BrandPreview | null {
  try {
    const raw = sessionStorage.getItem(PREVIEW_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writePreview(p: BrandPreview | null) {
  try {
    if (!p || (!p.logoDataUrl && !p.faviconDataUrl)) sessionStorage.removeItem(PREVIEW_KEY);
    else sessionStorage.setItem(PREVIEW_KEY, JSON.stringify(p));
    // notify listeners (same tab)
    window.dispatchEvent(new CustomEvent('brand:preview-updated'));
  } catch {}
}

export function useBrand() {
  const { settings } = useAppSettings();
  const [preview, setPreviewState] = useState<BrandPreview | null>(null);

  // initial load
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setPreviewState(readPreview());
    const onStorage = (e: StorageEvent) => {
      if (e.key === PREVIEW_KEY) setPreviewState(readPreview());
    };
    const onCustom = () => setPreviewState(readPreview());
    window.addEventListener('storage', onStorage);
    window.addEventListener('brand:preview-updated', onCustom as EventListener);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('brand:preview-updated', onCustom as EventListener);
    };
  }, []);

  const logoUrl = useMemo(() => {
    return preview?.logoDataUrl || settings.logoDataUrl || null;
  }, [preview?.logoDataUrl, settings.logoDataUrl]);

  const faviconUrl = useMemo(() => {
    return preview?.faviconDataUrl || settings.faviconDataUrl || null;
  }, [preview?.faviconDataUrl, settings.faviconDataUrl]);

  const setPreview = useCallback((p: BrandPreview) => {
    writePreview({
      logoDataUrl: p.logoDataUrl ?? preview?.logoDataUrl ?? null,
      faviconDataUrl: p.faviconDataUrl ?? preview?.faviconDataUrl ?? null,
    });
  }, [preview?.logoDataUrl, preview?.faviconDataUrl]);

  const clearPreview = useCallback(() => {
    writePreview(null);
  }, []);

  return { logoUrl, faviconUrl, setPreview, clearPreview };
}
