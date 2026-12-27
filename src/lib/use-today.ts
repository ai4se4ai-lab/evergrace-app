"use client";

import { useEffect, useState } from "react";

/**
 * The day where the viewer is. The server can only go by the timezone last seen
 * while they practised, which staff may never have done.
 */
export function useToday(serverDay: string): string {
  const [today, setToday] = useState(serverDay);
  useEffect(() => {
    const read = () => {
      const now = new Date();
      const two = (value: number) => String(value).padStart(2, "0");
      setToday(`${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`);
    };
    read();
    // A calendar left open on a wall moves on at midnight.
    const timer = setInterval(read, 60_000);
    return () => clearInterval(timer);
  }, []);
  return today;
}
