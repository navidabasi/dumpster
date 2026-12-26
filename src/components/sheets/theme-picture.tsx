import type { ThemePicture as Picture } from "@/lib/themes";

/** A little drawing of a theme. */
export function ThemePicture({ picture, radius, ring }: { picture: Picture; radius: string; ring?: string }) {
  const { bg, blob, card, corner, soil } = picture;
  return (
    <span className="themePicture" aria-hidden="true" style={{ borderRadius: radius, background: bg, boxShadow: ring }}>
      <i style={{ left: "6%", top: "-12%", width: "24%", height: "50%", borderRadius: "50%", background: blob }} />
      <i style={{ right: "-6%", bottom: "-10%", width: "34%", height: "62%", borderRadius: "50%", background: blob }} />
      <i
        style={{
          left: 0,
          right: 0,
          bottom: 0,
          height: soil,
          background: "#ec8d84",
          borderTop: `${soil === "0" ? "0" : "8px"} solid #ffb678`,
          boxSizing: "border-box",
        }}
      />
      <i style={{ left: "18%", top: "28%", width: "62%", height: "44%", borderRadius: corner, background: card }} />
    </span>
  );
}
