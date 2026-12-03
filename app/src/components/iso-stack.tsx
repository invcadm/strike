/**
 * Isometric stack of four plates — Trade, Observe, Median, Settle — rendered with
 * CSS 3D (perspective + preserve-3d). Purely decorative; the steps are in the copy.
 */
export function IsoStack({ className = "" }: { className?: string }) {
  return (
    <div className={`iso-stage ${className}`} aria-hidden>
      <div className="iso-stack">
        <span className="iso-plate" style={{ transform: "translateZ(0px)" }} />
        <span className="iso-plate" style={{ transform: "translateZ(34px)" }} />
        <span className="iso-plate" style={{ transform: "translateZ(68px)" }} />
        <span className="iso-plate iso-plate-top" style={{ transform: "translateZ(102px)" }} />
        <span className="iso-core" />
      </div>
    </div>
  );
}