/** Connection-aware encoding profile: smaller files on weaker links, so photos land sooner. */
export interface UploadProfile {
  name: "fast" | "medium" | "slow";
  displayEdge: number;
  displayQuality: number;
  thumbEdge: number;
  thumbQuality: number;
  concurrency: number;
  stallMs: number;
}

interface NetworkInformationLike {
  effectiveType?: string;
  saveData?: boolean;
  downlink?: number;
}

export function connectionInfo(): NetworkInformationLike | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
}

export function pickProfile(): UploadProfile {
  const c = connectionInfo();
  const type = c?.effectiveType;
  if (c?.saveData || type === "slow-2g" || type === "2g") {
    return { name: "slow", displayEdge: 1100, displayQuality: 0.7, thumbEdge: 420, thumbQuality: 0.6, concurrency: 1, stallMs: 45_000 };
  }
  if (type === "3g" || (c?.downlink !== undefined && c.downlink < 1.5)) {
    return { name: "medium", displayEdge: 1400, displayQuality: 0.76, thumbEdge: 520, thumbQuality: 0.68, concurrency: 1, stallMs: 35_000 };
  }
  return { name: "fast", displayEdge: 1800, displayQuality: 0.82, thumbEdge: 640, thumbQuality: 0.74, concurrency: 2, stallMs: 25_000 };
}
