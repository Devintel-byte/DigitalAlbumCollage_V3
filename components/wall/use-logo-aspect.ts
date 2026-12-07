"use client";

import { useEffect, useState } from "react";

/**
 * width / height of the event logo. Uses the stored value when there is one; otherwise loads the
 * image once (giving up after 1.5s and treating it as square). Null while still unknown.
 */
export function useLogoAspect(url: string | null, stored: number | null | undefined): number | null {
  const [measured, setMeasured] = useState<{ url: string; aspect: number } | null>(null);
  const known = stored ? Number(stored) : null;

  useEffect(() => {
    if (!url || known) return;
    let settled = false;
    const done = (aspect: number) => {
      if (settled) return;
      settled = true;
      setMeasured({ url, aspect });
    };
    const img = new Image();
    img.onload = () => done(img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1);
    img.onerror = () => done(1);
    img.src = url;
    const timer = setTimeout(() => done(1), 1500);
    return () => { settled = true; clearTimeout(timer); };
  }, [url, known]);

  if (!url) return 1;
  if (known) return known;
  return measured?.url === url ? measured.aspect : null;
}
