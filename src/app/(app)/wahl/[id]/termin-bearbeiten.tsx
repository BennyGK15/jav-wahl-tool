"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatIsoDate } from "@/lib/utils";
import {
  terminAendernAction,
  terminZuruecksetzenAction,
  type TerminState,
} from "./actions";

const initial: TerminState = {};

export interface TerminBearbeitenProps {
  deadlineId: string;
  label: string;
  datum: string;
  uhrzeit: string | null;
  mitUhrzeit: boolean;
  /** Datum ist rechtlich verschiebbar (nicht „fest“) */
  verschiebbar: boolean;
  /** Nutzer darf das Datum ändern (Vorsitz) */
  darfDatum: boolean;
  fruehestens?: string;
  spaetestens?: string;
  erklaerung: string;
  /** Bei festen Terminen: wodurch bestimmt und wo änderbar */
  bestimmtDurch?: { text: string; href: string };
  verschoben: boolean;
  gesetzlich: string | null;
  dienstschluss?: string;
  /** Text des Zurücksetzen-Knopfs, z. B. „Auf spätesten Termin zurücksetzen“ */
  zuruecksetzenLabel: string;
}

export function TerminBearbeiten(p: Readonly<TerminBearbeitenProps>) {
  const [state, action, pending] = useActionState(terminAendernAction, initial);
  const datumEditierbar = p.verschiebbar && p.darfDatum;
  if (!datumEditierbar && !p.mitUhrzeit && !p.bestimmtDurch) return null;

  return (
    <details className="group mt-2 text-sm" open={Boolean(state.error)}>
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        <Pencil aria-hidden className="size-3" />
        {datumEditierbar
          ? "Termin ändern"
          : p.mitUhrzeit
            ? "Uhrzeit ändern"
            : "Warum fest?"}
      </summary>
      <div className="mt-2 grid gap-3 border-l-2 border-border pl-3">
        <p className="text-xs text-muted-foreground">
          {p.erklaerung}
          {p.bestimmtDurch && (
            <>
              {" "}
              Ändert sich über{" "}
              <Link href={p.bestimmtDurch.href} className="underline">
                {p.bestimmtDurch.text}
              </Link>
              .
            </>
          )}
        </p>
        {(datumEditierbar || p.mitUhrzeit) && (
          <form action={action} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="deadlineId" value={p.deadlineId} />
            {datumEditierbar && (
              <label className="grid gap-1 text-xs">
                <span className="font-medium">Datum</span>
                <Input
                  name="datum"
                  type="date"
                  defaultValue={p.datum}
                  min={p.fruehestens}
                  max={p.spaetestens}
                  className="h-8 w-40"
                  aria-label={`Datum: ${p.label}`}
                />
              </label>
            )}
            {p.mitUhrzeit && (
              <label className="grid gap-1 text-xs">
                <span className="font-medium">Fristende um</span>
                <Input
                  name="uhrzeit"
                  type="time"
                  defaultValue={p.uhrzeit ?? ""}
                  min={p.dienstschluss}
                  className="h-8 w-28"
                  aria-label={`Uhrzeit: ${p.label}`}
                />
              </label>
            )}
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Prüfe …" : "Speichern"}
            </Button>
          </form>
        )}
        {datumEditierbar && (p.fruehestens || p.spaetestens) && (
          <p className="text-xs text-muted-foreground">
            Zulässig:{" "}
            {p.fruehestens && p.spaetestens
              ? `${formatIsoDate(p.fruehestens)} bis ${formatIsoDate(p.spaetestens)}`
              : p.spaetestens
                ? `bis ${formatIsoDate(p.spaetestens)}`
                : `ab ${formatIsoDate(p.fruehestens!)}`}
          </p>
        )}
        {p.verschiebbar && !p.darfDatum && (
          <p className="text-xs text-muted-foreground">
            Das Datum kann nur der Vorsitz verschieben.
          </p>
        )}
        {state.error && (
          <p role="alert" className="text-xs text-destructive">
            {state.error}
          </p>
        )}
        {state.ok && (
          <p role="status" className="text-xs text-success">
            {state.message}
            {state.hinweise?.map((h) => (
              <span key={h} className="block text-muted-foreground">
                Hinweis: {h}
              </span>
            ))}
          </p>
        )}
        {datumEditierbar && p.verschoben && p.gesetzlich && (
          <form action={terminZuruecksetzenAction}>
            <input type="hidden" name="deadlineId" value={p.deadlineId} />
            <Button
              type="submit"
              size="sm"
              variant="link"
              className="h-auto p-0 text-xs"
            >
              {p.zuruecksetzenLabel} ({formatIsoDate(p.gesetzlich)})
            </Button>
          </form>
        )}
      </div>
    </details>
  );
}
