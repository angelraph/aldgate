import Image from "next/image";

// The Aldgate mark from the brand file: a ring of members around a brass gate.
export function Mark({ size = 30, className = "" }: { size?: number; className?: string }) {
  return <Image src="/brand/mark-256.png" alt="" width={size} height={size} className={className} priority />;
}

export function Wordmark({ className = "", light = false }: { className?: string; light?: boolean }) {
  return (
    <span className={`flex items-center gap-2.5 font-bold tracking-tight ${className}`}>
      <Mark />
      <span className={`text-[19px] ${light ? "text-white" : ""}`}>Aldgate</span>
    </span>
  );
}
