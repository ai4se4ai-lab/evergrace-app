/** SVG icons lifted from the prototype so stroke weights stay consistent. */

type IconProps = { size?: number; className?: string };

function stroke(size: number, className?: string) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true,
  };
}

export function PlayIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

export function PauseIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}

export function LockIcon({ size = 24, className }: IconProps) {
  return (
    <svg {...stroke(size, className)}>
      <rect x="4" y="11" width="16" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </svg>
  );
}

export function BellIcon({ size = 24, className }: IconProps) {
  return (
    <svg {...stroke(size, className)}>
      <path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.7 21a2 2 0 01-3.4 0" />
    </svg>
  );
}

export function AccessibilityIcon({ size = 24, className }: IconProps) {
  return (
    <svg {...stroke(size, className)}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="7.4" r="1.5" fill="currentColor" stroke="none" />
      <path d="M7.8 10.6c2.8.8 5.600.8 8.400 0M12 11.200v2.800M12 14l-2 3.800M12 14l2 3.800" strokeWidth={1.8} />
    </svg>
  );
}

export function SunIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)}>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2v2.5M12 19.5V22M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8l1.8-1.8M18 6l1.8-1.8" />
    </svg>
  );
}

export function MoonIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)}>
      <path d="M20 14.5A8 8 0 019.5 4a7 7 0 100 16 8 8 0 0010.5-5.5z" />
    </svg>
  );
}

export function AutoThemeIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)}>
      <rect x="3" y="4" width="18" height="12" rx="1.5" />
      <path d="M8 20h8M12 16v4" />
    </svg>
  );
}

export function CheckIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2.8}>
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

export function ChevronRightIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={3}>
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

export function ChevronLeftIcon({ size = 24, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2.6}>
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

export function DownloadIcon({ size = 20, className }: IconProps) {
  return (
    <svg {...stroke(size, className)}>
      <path d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14" />
    </svg>
  );
}

export function UploadIcon({ size = 20, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <path d="M12 16V4m0 0L7 9m5-5l5 5M4 20h16" />
    </svg>
  );
}

export function PlusIcon({ size = 20, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2.4}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function ArrowUpIcon({ size = 20, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2.4}>
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}

export function RewindIcon({ size = 20, className }: IconProps) {
  return (
    <svg {...stroke(size, className)}>
      <path d="M11 4L4 9l7 5V4z" />
      <path d="M4 9h9a7 7 0 110 14H9" />
    </svg>
  );
}

export function ForwardIcon({ size = 20, className }: IconProps) {
  return (
    <svg {...stroke(size, className)}>
      <path d="M13 4l7 5-7 5V4z" />
      <path d="M20 9h-9a7 7 0 100 14h4" />
    </svg>
  );
}

export function VolumeIcon({ size = 20, className, off = false }: IconProps & { off?: boolean }) {
  return (
    <svg {...stroke(size, className)}>
      <path d="M4 9v6h4l5 4V5L8 9H4z" />
      {off ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M17 8a5 5 0 010 8" />}
    </svg>
  );
}

export function FullscreenIcon({ size = 20, className }: IconProps) {
  return (
    <svg {...stroke(size, className)}>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </svg>
  );
}

export function GridIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <rect x="3.5" y="3.5" width="7" height="8" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="5" rx="1.5" /><rect x="13.5" y="11.5" width="7" height="9" rx="1.5" /><rect x="3.5" y="14.5" width="7" height="6" rx="1.5" />
    </svg>
  );
}

export function ChartIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <path d="M4 4v16h16M8.5 16v-4M13 16V8M17.5 16v-6" />
    </svg>
  );
}

export function VideoIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M10.5 9.2v5.6l4.5-2.8z" />
    </svg>
  );
}

export function DocumentIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8zM14 3v5h5M9 13h6M9 17h4" />
    </svg>
  );
}

export function MegaphoneIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <path d="M4 10v4h3l9 4.5v-13L7 10zM8 14.5V19h2.5v-3.3M19.5 10a3 3 0 010 4" />
    </svg>
  );
}

export function PeopleIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0113 0M16 4.8a3.5 3.5 0 010 6.4M18 14.2a6.5 6.5 0 013.5 5.8" />
    </svg>
  );
}

export function ShieldIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <path d="M12 3l7.5 3v5.5c0 4.5-3.2 7.8-7.5 9.5-4.3-1.7-7.5-5-7.5-9.5V6zM9 12l2.2 2.2L15.2 10" />
    </svg>
  );
}

export function PulseIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <path d="M3 12h4l3-7 4 14 3-7h4" />
    </svg>
  );
}

export function SlidersIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" />
    </svg>
  );
}

export function PersonIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0115 0" />
    </svg>
  );
}

export function HeartIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <path d="M12 20.5C5 16 3 12.5 3 9a4.7 4.7 0 019-2 4.7 4.7 0 019 2c0 3.500-2 7-9 11.500z" />
    </svg>
  );
}

export function BookIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <path d="M12 6.500C10 5 7 4.500 3.500 4.500v14c3.500 0 6.500.500 8.500 2 2-1.500 5-2 8.500-2v-14c-3.500 0-6.500.500-8.500 2zM12 6.500v14" />
    </svg>
  );
}

export function InfoIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <circle cx="12" cy="12" r="9" /><path d="M12 11v5.500M12 7.500v.1" />
    </svg>
  );
}

export function SearchIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <circle cx="11" cy="11" r="6.500" /><path d="M16 16l4.500 4.500" />
    </svg>
  );
}

export function MenuIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

export function PanelIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <rect x="3.500" y="4.500" width="17" height="15" rx="2.500" /><path d="M9.500 4.500v15" />
    </svg>
  );
}

export function FlameIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <path d="M12 3c.5 4 5.500 6 5.500 11a5.500 5.500 0 01-11 0c0-2.200 1-3.500 2-4.500.3 1.500 1 2.200 1.800 2.500C10 8.500 10.500 5.500 12 3z" />
    </svg>
  );
}

export function ClockIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.500 2" />
    </svg>
  );
}

export function CardIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <rect x="3" y="5.500" width="18" height="13" rx="2.500" /><path d="M3 10h18M7 15h4" />
    </svg>
  );
}

export function AlertIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <path d="M12 4L2.800 19.500h18.400zM12 10v4.500M12 17v.1" />
    </svg>
  );
}

export function CalendarIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}

export function FeedbackIcon({ size = 22, className }: IconProps) {
  return (
    <svg {...stroke(size, className)} strokeWidth={2}>
      <path d="M5.500 4.500h13a2 2 0 012 2v8.500a2 2 0 01-2 2H11l-4.500 3.500V17h-1a2 2 0 01-2-2V6.500a2 2 0 012-2zM12 7.500v4M12 14v.1" />
    </svg>
  );
}
