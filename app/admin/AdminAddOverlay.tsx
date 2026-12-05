"use client";
import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function AdminAddOverlay() {
  const [active, setActive] = useState(false);
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState("admin");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const check = () => {
      const buttons = Array.from(document.querySelectorAll(".adm-sidebar nav button"));
      setActive(
        buttons.some((b) => b.classList.contains("active") && b.textContent?.includes("Administrateurs"))
      );
    };
    check();
    const obs = new MutationObserver(check);
    obs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);

  if (!active) return null;

  async function add() {
    if (!userId.trim()) return;
    setBusy(true);
    setMessage("");
    const s = createClient();
    const gate = await s.rpc("is_admin");
    if (gate.error || !gate.data) {
      setMessage("Accès administrateur requis.");
      setBusy(false);
      return;
    }
    const r = await s.rpc("admin_manage_admin_users", {
      p_target_user_id: userId.trim(),
      p_action: "add",
      p_role: role,
      p_reason: reason.trim() || "Ajout depuis Administrateurs",
    });
    if (r.error) setMessage(r.error.message);
    else {
      setMessage("Administrateur ajouté avec succès.");
      setUserId("");
      setReason("");
      setOpen(false);
    }
    setBusy(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{
          position: "fixed",
          right: 28,
          top: 90,
          zIndex: 60,
          background: "transparent",
          color: "#f3f4f6",
          border: "1.75px solid #f3f4f6",
          borderRadius: 10,
          padding: "10px 14px",
          fontWeight: 700,
          fontSize: 13,
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
          gap: 7,
        }}
      >
        <Plus size={18} strokeWidth={2.35} />
        <span>Ajouter un administrateur</span>
      </button>

      {open && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100,
            background: "rgba(2,8,18,.72)",
            display: "grid",
            placeItems: "center",
            padding: 20,
          }}
        >
          <div
            style={{
              width: "min(520px,100%)",
              background: "#12151d",
              color: "#f3f4f6",
              border: "1px solid rgba(243,244,246,.32)",
              borderRadius: 16,
              padding: 22,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <small style={{ color: "#9ca3af", fontWeight: 700, letterSpacing: ".12em" }}>
                  SÉCURITÉ &amp; ACCÈS
                </small>
                <h2 style={{ margin: "6px 0" }}>Ajouter un administrateur</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fermer"
                style={{
                  background: "transparent",
                  color: "#f3f4f6",
                  border: "1px solid rgba(243,244,246,.2)",
                  borderRadius: 8,
                  width: 36,
                  height: 36,
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                }}
              >
                <X size={20} strokeWidth={2.2} />
              </button>
            </div>
            <p style={{ color: "#9ca3af", fontSize: 13 }}>
              L&apos;utilisateur doit déjà exister dans Cyenoo.
            </p>
            <input
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              placeholder="UUID de l'utilisateur Cyenoo"
              style={input}
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              style={{ ...input, marginTop: 10 }}
            >
              <option value="admin">Admin</option>
              <option value="super_admin">Super Admin</option>
            </select>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Motif d'audit (optionnel)"
              style={{ ...input, minHeight: 90, marginTop: 10 }}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 12 }}>
              <button type="button" onClick={() => setOpen(false)} style={secondary}>
                Annuler
              </button>
              <button type="button" onClick={add} disabled={busy || !userId.trim()} style={primary}>
                {busy ? "Ajout…" : "Ajouter"}
              </button>
            </div>
            {message && (
              <p style={{ color: message.includes("succès") ? "#7fe0ac" : "#ff9c9c" }}>{message}</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}

const input: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  background: "#0b0d12",
  color: "#f3f4f6",
  border: "1px solid rgba(243,244,246,.16)",
  borderRadius: 10,
  padding: "11px 12px",
};
const primary: React.CSSProperties = {
  background: "transparent",
  color: "#f3f4f6",
  border: "1.75px solid #f3f4f6",
  borderRadius: 10,
  padding: "11px 15px",
  fontWeight: 700,
  cursor: "pointer",
};
const secondary: React.CSSProperties = {
  background: "transparent",
  color: "#d1d5db",
  border: "1px solid rgba(243,244,246,.22)",
  borderRadius: 10,
  padding: "11px 15px",
  cursor: "pointer",
};
