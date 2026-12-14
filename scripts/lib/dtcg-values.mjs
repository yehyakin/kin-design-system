export function colorHex(value) {
  if (!value || !/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(value.hex)) throw new Error("Expected a DTCG hex color.");
  if (value.alpha === undefined) return value.hex.toLowerCase();
  if (!Number.isFinite(value.alpha) || value.alpha < 0 || value.alpha > 1) throw new Error("Expected color alpha between 0 and 1.");
  const alpha = Math.round(value.alpha * 255);
  return `${value.hex.slice(0, 7).toLowerCase()}${alpha === 255 ? "" : alpha.toString(16).padStart(2, "0")}`;
}

export function lineHeightPx(value) {
  const size = value.fontSize;
  if (!Number.isFinite(value.lineHeight) || !Number.isFinite(size?.value) || !["px", "rem"].includes(size.unit)) {
    throw new Error("Expected a numeric DTCG line height and px/rem font size.");
  }
  return Number((value.lineHeight * size.value * (size.unit === "rem" ? 16 : 1)).toFixed(10));
}
