export interface LayoutPhoto {
  id: string;
  /** width / height of the display image */
  aspect: number;
  featured?: boolean;
}

export interface LayoutOptions {
  /** viewport in CSS pixels */
  width: number;
  height: number;
  /** outer padding in px */
  padding: number;
  /** gap between photos in px */
  gap: number;
  /** px reserved at the bottom (ticker / QR) that photos never occupy */
  insetBottom?: number;
  /** logo edge length in px (square) */
  logoSize: number;
  /** drawn frame, when the logo is not square (default: logoSize) */
  logoWidth?: number;
  logoHeight?: number;
  /** visible distance from the logo frame to the nearest photo (default: logoClearance) */
  logoMargin?: number;
  /** logo center as fractions of the viewport (default 0.5, 0.5) */
  logoX?: number;
  logoY?: number;
  /** extra clearance around the logo in px (ring / glow). default = gap * 2 */
  logoClearance?: number;
  /** Do not go below this many rows (hint from previous layout so cells only ever shrink) */
  minRows?: number;
  /** Maximum rows before older photos are dropped from the wall (render cap). */
  maxRows?: number;
  /** Cap on how many photos are laid out at once (newest kept). */
  maxPhotos?: number;
  /** Fill leftover empty cells by growing neighbouring photos. default true */
  fillHoles?: boolean;
}

export interface Footprint {
  /** width in cells */
  w: number;
  /** height in cells */
  h: number;
}

export interface PlacedRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  col: number;
  row: number;
  cols: number;
  rows: number;
}

export interface LogoRect {
  x: number;
  y: number;
  size: number;
  /** frame dimensions when not square */
  width?: number;
  height?: number;
}

export interface MosaicLayout {
  rects: PlacedRect[];
  /** ids that did not fit (dropped by cap) */
  overflow: string[];
  grid: { cols: number; rows: number };
  cell: { width: number; height: number };
  logo: LogoRect;
  /** share of non-logo cells covered by a photo, 0..1 */
  coverage: number;
}
