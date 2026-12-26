import { cn } from "@/lib/utils";

/**
 * A picture filling its box, or the woven texture when there is none. Plain
 * <img>: staff may link to any host, which next/image would refuse.
 */
export function Poster({
  src,
  alt = "",
  className,
  children,
}: {
  src: string | null;
  alt?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn("placeholder-art relative overflow-hidden", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      ) : null}
      {children}
    </div>
  );
}
