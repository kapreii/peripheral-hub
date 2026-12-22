// The DPI slider is proportional: each step multiplies the DPI, so 400-3200 gets as much room as 5000-40000.
// The slider itself runs 0-1000; the number box beside it holds the exact DPI.
export const DPI_SLIDER_MIN = 50;
export const DPI_SLIDER_MAX = 40000;
export const DPI_POSITIONS = 1000;
const SPAN = Math.log(DPI_SLIDER_MAX / DPI_SLIDER_MIN);

export function dpiToPosition(dpi: number): number {
  const clamped = Math.min(DPI_SLIDER_MAX, Math.max(DPI_SLIDER_MIN, dpi));
  return (Math.log(clamped / DPI_SLIDER_MIN) / SPAN) * DPI_POSITIONS;
}
export function positionToDpi(position: number): number {
  return Math.round((DPI_SLIDER_MIN * Math.exp((position / DPI_POSITIONS) * SPAN)) / 50) * 50;
}
