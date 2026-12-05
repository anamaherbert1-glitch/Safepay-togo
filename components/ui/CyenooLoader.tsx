"use client";

export function CyenooLoader({
  size = 56,
  label,
}: {
  size?: number;
  label?: string;
}) {
  const dotSize = Math.max(8, Math.round(size * 0.2));

  return (
    <div className="cy-loader-wrap" role="status" aria-label={label || "Chargement"}>
      <div className="cy-dots-loader" aria-hidden="true">
        <span
          className="cy-dot cy-dot-1"
          style={{ width: dotSize, height: dotSize }}
        />
        <span
          className="cy-dot cy-dot-2"
          style={{ width: dotSize, height: dotSize }}
        />
        <span
          className="cy-dot cy-dot-3"
          style={{ width: dotSize, height: dotSize }}
        />
      </div>
      {label && <span className="sp-muted">{label}</span>}
    </div>
  );
}
