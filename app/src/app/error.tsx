"use client";
import { useEffect } from "react";
import { Button, Empty } from "@/components/ui";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  // Log the real error for operators; never render internals in production.
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Empty title="Something broke">
      <p className="text-sm text-muted">The page could not load. Try again, or come back later.</p>
      {process.env.NODE_ENV !== "production" ? (
        <p className="num mt-2 break-words text-xs text-bad">{error.message}</p>
      ) : null}
      <Button variant="ghost" className="mt-4" onClick={reset}>
        Try again
      </Button>
    </Empty>
  );
}
