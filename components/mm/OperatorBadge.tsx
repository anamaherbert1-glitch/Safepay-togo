"use client";

import { useState } from "react";
import { type MmOperator } from "@/lib/mm-operators";

type Props = {
  operator: MmOperator;
  selected?: boolean;
  onClick?: () => void;
  size?: "sm" | "md";
};

export function OperatorBadge({ operator, selected, onClick, size = "sm" }: Props) {
  const isButton = typeof onClick === "function";
  const pad = size === "sm" ? "8px 10px" : "9px 12px";
  const fontSize = size === "sm" ? 12.5 : 13;
  const iconSize = size === "sm" ? 28 : 30;
  const [imgOk, setImgOk] = useState(true);

  const logo = (
    <span
      style={{
        width: iconSize,
        height: iconSize,
        borderRadius: 8,
        overflow: "hidden",
        flexShrink: 0,
        background: "transparent",
        display: "grid",
        placeItems: "center",
      }}
    >
      {imgOk ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={operator.logo}
          alt={operator.label}
          width={iconSize}
          height={iconSize}
          style={{ width: iconSize, height: iconSize, objectFit: "contain", borderRadius: 6 }}
          onError={() => setImgOk(false)}
        />
      ) : (
        <span
          style={{
            fontWeight: 700,
            fontSize: 10,
            color: "var(--sp-primary)",
          }}
        >
          {operator.short}
        </span>
      )}
    </span>
  );

  const content = (
    <>
      {logo}
      <span style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0, textAlign: "left" }}>
        <strong
          style={{
            fontSize,
            fontWeight: 700,
            color: selected ? "var(--sp-primary)" : "var(--sp-text)",
            lineHeight: 1.2,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {operator.label}
        </strong>
      </span>
    </>
  );

  const baseStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: pad,
    borderRadius: 13,
    border: selected ? "1.5px solid var(--sp-primary)" : "1.5px solid transparent",
    background: selected ? "var(--sp-blue-soft-bg)" : "var(--sp-card)",
    boxShadow: selected
      ? "0 4px 14px rgba(14, 165, 233, 0.16)"
      : "0 2px 8px rgba(15, 23, 42, 0.04)",
    color: "var(--sp-text)",
    cursor: isButton ? "pointer" : "default",
    width: "100%",
    minWidth: 0,
    transition: "border-color .15s ease, background-color .15s ease, box-shadow .15s ease",
  };

  if (isButton) {
    return (
      <button type="button" onClick={onClick} style={baseStyle} aria-pressed={selected}>
        {content}
      </button>
    );
  }

  return <div style={baseStyle}>{content}</div>;
}

type GridProps = {
  operators: MmOperator[];
  value: string;
  onChange: (code: string) => void;
};

export function OperatorBadgeGrid({ operators, value, onChange }: GridProps) {
  if (!operators.length) {
    return (
      <p className="sp-muted" style={{ fontSize: 13 }}>
        Aucun opérateur disponible pour ce pays.
      </p>
    );
  }
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        gap: 8,
        marginTop: 4,
      }}
      role="listbox"
      aria-label="Opérateurs Mobile Money"
    >
      {operators.map((op) => (
        <OperatorBadge
          key={op.code}
          operator={op}
          selected={value === op.code}
          onClick={() => onChange(op.code)}
          size="sm"
        />
      ))}
    </div>
  );
}
