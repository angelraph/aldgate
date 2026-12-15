// Placeholder mark until the final logo arrives: a ring of member dots whose
// opening at the bottom is the gate. The last dot is brass, the one that
// completes the circle.

export function Mark({ size = 28, className = "" }: { size?: number; className?: string }) {
  const dots = 9;
  const r = 11;
  const pts = Array.from({ length: dots }, (_, i) => {
    // Spread over 300 degrees, leaving a 60 degree gate at the bottom.
    const a = ((120 + (i * 300) / (dots - 1)) * Math.PI) / 180;
    return { x: 16 + r * Math.cos(a), y: 16 + r * Math.sin(a), last: i === dots - 1 };
  });
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      {pts.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={p.last ? 2.6 : 2.1} fill={p.last ? "var(--color-brass)" : "currentColor"} />
      ))}
      <rect x="13.4" y="17" width="5.2" height="8.5" rx="2.6" fill="currentColor" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2 font-bold tracking-tight ${className}`}>
      <Mark />
      <span className="text-lg">Aldgate</span>
    </span>
  );
}
