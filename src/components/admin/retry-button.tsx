"use client";

import { useState, useTransition } from "react";

import { retryDelivery } from "@/actions/admin-people";
import { useDataRefresh } from "@/components/admin/use-data-refresh";
import { Button } from "@/components/ui/button";

export function RetryButton({ eventId }: { eventId: string }) {
  const refresh = useDataRefresh();
  const [message, setMessage] = useState<string>();
  const [pending, startTransition] = useTransition();
  return (
    <span className="flex items-center gap-3">
      {message ? <span role="status">{message}</span> : null}
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setMessage((await retryDelivery(eventId)).message);
            refresh();
          })
        }
      >
        Try again
      </Button>
    </span>
  );
}
