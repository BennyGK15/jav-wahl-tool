"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { terminAendernAction, type TerminState } from "./actions";

const initial: TerminState = {};

/** Übernimmt das vorgeschlagene Erlassdatum; Fehler erscheinen direkt am Knopf statt als Fehlerseite. */
export function ErlassVorschlag({
  deadlineId,
  datum,
}: Readonly<{ deadlineId: string; datum: string }>) {
  const [state, action, pending] = useActionState(terminAendernAction, initial);
  return (
    <form action={action} className="grid gap-1">
      <input type="hidden" name="deadlineId" value={deadlineId} />
      <input type="hidden" name="datum" value={datum} />
      <div>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Wird übernommen …" : "Erlassdatum übernehmen"}
        </Button>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.hinweise?.map((h) => (
        <p key={h} className="text-sm text-muted-foreground">
          {h}
        </p>
      ))}
    </form>
  );
}
