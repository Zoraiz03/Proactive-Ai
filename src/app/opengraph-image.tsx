import { ImageResponse } from "next/og";

export const alt = "Proactive AI — AI-powered desktop IDE";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "#0d0e11",
          color: "#e7e9ee",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ width: 64, height: 64, borderRadius: 16, background: "#f2a65a", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ width: 22, height: 22, borderRadius: 22, border: "6px solid #1a1206" }} />
          </div>
          <div style={{ fontSize: 36, fontWeight: 600 }}>Proactive·AI</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>An IDE that understands your code.</div>
          <div style={{ marginTop: 28, fontSize: 30, color: "#9ba1ad" }}>AI-powered desktop IDE with project-aware assistance.</div>
        </div>
        <div style={{ display: "flex", height: 6, width: 160, background: "#f2a65a", borderRadius: 3 }} />
      </div>
    ),
    size,
  );
}
