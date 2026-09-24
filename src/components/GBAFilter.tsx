export default function GBAFilter() {
  return (
    <div
      aria-hidden="true"
      class="fixed inset-0 z-[2000] pointer-events-none overflow-hidden"
      style={{ transform: "translateZ(0)", contain: "strict" }}
    >
      {/* Color wash: soften contrast and lift brightness for an LCD-like appearance. */}
      <div
        class="absolute inset-0"
        style={{
          "backdrop-filter": "saturate(0.94) contrast(0.96) brightness(1.025)",
          "-webkit-backdrop-filter":
            "saturate(0.94) contrast(0.96) brightness(1.025)",
        }}
      />

      {/* Warm tint: multiply blends cream and amber without lifting dark borders. */}
      <div
        class="absolute inset-0 mix-blend-multiply"
        style={{
          background:
            "linear-gradient(180deg, color-mix(in srgb, var(--filter-light) 8%, transparent), color-mix(in srgb, var(--accent-yellow) 3%, transparent))",
        }}
      />

      {/* Pixel grid: the center mask reduces texture over the main reading area. */}
      <div
        class="absolute inset-0"
        style={{
          "background-image":
            "linear-gradient(color-mix(in srgb, var(--ink) 7%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--ink) 5%, transparent) 1px, transparent 1px)",
          "background-size": "4px 4px",
          "mask-image":
            "radial-gradient(ellipse at center, rgba(0,0,0,0.55) 0%, black 100%)",
          "-webkit-mask-image":
            "radial-gradient(ellipse at center, rgba(0,0,0,0.55) 0%, black 100%)",
        }}
      />

      {/* Center glow: screen blending brightens the middle without darkening the edges. */}
      <div
        class="absolute inset-0 mix-blend-screen"
        style={{
          background:
            "radial-gradient(ellipse closest-side at center, color-mix(in srgb, var(--filter-light) 5%, transparent) 0%, color-mix(in srgb, var(--filter-light) 2%, transparent) 50%, transparent 100%)",
        }}
      />

      {/* Red fringe: a left-offset edge tint suggests chromatic separation. */}
      <div
        class="absolute inset-0 mix-blend-screen"
        style={{
          opacity: 0.3,
          background:
            "radial-gradient(ellipse at center, transparent 50%, color-mix(in srgb, #ff2b2b 40%, transparent) 100%)",
          "mask-image":
            "radial-gradient(ellipse at center, transparent 45%, black 100%)",
          "-webkit-mask-image":
            "radial-gradient(ellipse at center, transparent 45%, black 100%)",
          transform: "translateX(-1px)",
        }}
      />
      {/* Blue fringe: the opposite offset complements the red edge tint. */}
      <div
        class="absolute inset-0 mix-blend-screen"
        style={{
          opacity: 0.3,
          background:
            "radial-gradient(ellipse at center, transparent 50%, color-mix(in srgb, #2b6bff 40%, transparent) 100%)",
          "mask-image":
            "radial-gradient(ellipse at center, transparent 45%, black 100%)",
          "-webkit-mask-image":
            "radial-gradient(ellipse at center, transparent 45%, black 100%)",
          transform: "translateX(1px)",
        }}
      />
    </div>
  );
}
