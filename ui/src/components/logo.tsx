import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7 shrink-0", className)} aria-hidden="true">
      <defs>
        <linearGradient id="cairn-logo-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="oklch(64% 0.2 267.8)" />
          <stop offset="1" stopColor="oklch(45% 0.21 272)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#cairn-logo-gradient)" />
      <ellipse cx="16" cy="21.6" rx="9" ry="3.7" fill="#fff" />
      <ellipse cx="16" cy="15.4" rx="6.5" ry="3.1" fill="#fff" fillOpacity="0.93" />
      <ellipse cx="16" cy="9.9" rx="4" ry="2.5" fill="#fff" fillOpacity="0.86" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-[-0.025em] text-fg">Cairn</span>
    </span>
  );
}
