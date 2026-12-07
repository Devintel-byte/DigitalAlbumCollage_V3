"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { getUploadEngine, type AddOptions } from "@/lib/upload/queue";

export function useUploadQueue(eventSlug: string) {
  const engine = getUploadEngine(eventSlug);
  const items = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getServerSnapshot);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    void engine.start();
    const update = () => setOnline(navigator.onLine !== false);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [engine]);

  const add = useCallback((files: File[], opts: AddOptions) => engine.add(files, opts), [engine]);
  return {
    items,
    online,
    add,
    retry: (id: string) => engine.retry(id),
    remove: (id: string) => void engine.remove(id),
    clearDone: () => engine.clearDone(),
  };
}
