"use client";
import { Button, Empty } from "@/components/ui";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <Empty title="Something broke">
      <p className="num break-words text-xs">{error.message}</p>
      <Button variant="ghost" className="mt-4" onClick={reset}>
        Try again
      </Button>
    </Empty>
  );
}
