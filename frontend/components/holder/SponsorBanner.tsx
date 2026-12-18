"use client";

import { useState } from "react";
import { IconBolt, IconX } from "@tabler/icons-react";
import { isSponsorAvailable } from "@/lib/sponsor";

/**
 * Banner shown on the holder page when the gasless / sponsored submission
 * relay is configured. Tells the user they can submit proofs without XLM.
 */
export function SponsorBanner() {
  const [dismissed, setDismissed] = useState(false);
  if (!isSponsorAvailable() || dismissed) return null;

  return (
    <div
      style={{
        padding: "0.65rem 0.9rem",
        borderRadius: "var(--radius)",
        background: "rgba(99,162,255,0.06)",
        border: "1px solid rgba(99,162,255,0.2)",
        display: "flex",
        alignItems: "center",
        gap: "0.5rem",
        fontSize: "0.8125rem",
        color: "var(--text)",
      }}
    >
      <IconBolt size={15} stroke={2} style={{ color: "#63a2ff", flexShrink: 0 }} />
      <span style={{ flex: 1 }}>
        <strong>Gasless submission available.</strong>{" "}
        You can submit proofs without XLM — fees are covered by the protocol.
      </span>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        aria-label="Dismiss sponsor banner"
        onClick={() => setDismissed(true)}
        style={{ padding: "0.2rem", flexShrink: 0 }}
      >
        <IconX size={14} />
      </button>
    </div>
  );
}
