"use client";

import { useState, type ComponentProps } from "react";

import { Input } from "@/components/ui/field";

/** A password box whose contents can be shown, because long ones are easy to mistype. */
export function PasswordInput(props: ComponentProps<"input">) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <Input {...props} type={shown ? "text" : "password"} autoCapitalize="none" spellCheck={false} className="pr-[5.5em]" />
      <button
        type="button"
        onClick={() => setShown(!shown)}
        className="absolute inset-y-[2px] right-[2px] min-w-[4.6em] rounded-control px-3 font-bold text-accent-dark hover:bg-accent-soft"
      >
        {shown ? "Hide" : "Show"}
        <span className="sr-only"> what you typed</span>
      </button>
    </span>
  );
}
