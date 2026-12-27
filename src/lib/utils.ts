import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * A search for text as typed. Unescaped, `%` and `_` would match anything.
 * Without a text it filters nothing, as in Prisma.
 */
export const containing = (text: string | undefined) => ({
  contains: text?.replace(/[\\%_]/g, "\\$&"),
  mode: "insensitive" as const,
});
