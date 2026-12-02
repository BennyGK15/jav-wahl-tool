"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Anschrift } from "@/lib/anschrift";
import {
  deleteAnschriftAction,
  saveAnschriftAction,
  saveRuecksendeAction,
  type AnschriftState,
} from "./actions";

const initial: AnschriftState = {};

function Meldung({ state }: Readonly<{ state: AnschriftState }>) {
  if (state.error)
    return (
      <p role="alert" className="text-xs text-destructive">
        {state.error}
      </p>
    );
  if (state.ok)
    return (
      <p role="status" className="text-xs text-success">
        {state.message}
      </p>
    );
  return null;
}

/** Anschrift einer Person – eine Zeile in der Liste der Briefwählerinnen und Briefwähler. */
export function AnschriftForm({
  voterId,
  name,
  anschrift,
}: Readonly<{ voterId: string; name: string; anschrift: Anschrift | null }>) {
  const [state, action, pending] = useActionState(saveAnschriftAction, initial);
  const feld = (
    n: keyof Anschrift,
    label: string,
    klasse: string,
    extra?: { required?: boolean; autoComplete?: string },
  ) => (
    <label className="grid gap-1 text-xs">
      <span>{label}</span>
      <Input
        name={n}
        defaultValue={anschrift?.[n] ?? ""}
        className={`h-8 ${klasse}`}
        aria-label={`${label}: ${name}`}
        {...extra}
      />
    </label>
  );
  return (
    <div className="grid gap-2">
      <form action={action} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="voterId" value={voterId} />
        {feld("strasse", "Straße, Hausnummer", "w-56", {
          required: true,
          autoComplete: "off",
        })}
        {feld("plz", "PLZ", "w-20", { required: true, autoComplete: "off" })}
        {feld("ort", "Ort", "w-40", { required: true, autoComplete: "off" })}
        {feld("zusatz", "Zusatz (optional)", "w-44")}
        {feld("land", "Land (nur Ausland)", "w-32")}
        <Button type="submit" size="sm" disabled={pending}>
          Speichern
        </Button>
      </form>
      <div className="flex items-center gap-3">
        <Meldung state={state} />
        {anschrift && (
          <form action={deleteAnschriftAction}>
            <input type="hidden" name="voterId" value={voterId} />
            <Button
              type="submit"
              size="sm"
              variant="link"
              className="h-auto p-0 text-xs"
            >
              Anschrift löschen
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

/** Postanschrift des Wahlvorstands für Rücksendeangabe und Wahlbriefumschlag. */
export function RuecksendeForm({
  electionId,
  wert,
}: Readonly<{ electionId: string; wert?: string }>) {
  const [state, action, pending] = useActionState(
    saveRuecksendeAction,
    initial,
  );
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="electionId" value={electionId} />
      <label className="grid gap-1 text-sm">
        <span className="font-medium">
          Postanschrift des Wahlvorstands (eine Zeile)
        </span>
        <Input
          name="ruecksendeAnschrift"
          defaultValue={wert ?? ""}
          maxLength={150}
          placeholder="Wahlvorstand JAV · Stadtverwaltung Musterstadt · Marktplatz 1 · 12345 Musterstadt"
        />
      </label>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          Speichern
        </Button>
        <Meldung state={state} />
      </div>
    </form>
  );
}
