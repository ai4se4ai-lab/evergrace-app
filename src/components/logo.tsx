import { cn } from "@/lib/utils";

/** The EverGrace mark. The name always stands beside it as text, so it is decorative. */
export function LogoMark({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/logo-mark.svg" alt="" width={44} height={44} className={cn("h-11 w-11 flex-none", className)} />;
}
