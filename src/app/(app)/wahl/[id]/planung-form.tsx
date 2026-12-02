"use client";

import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { savePlanungAction, type TerminState } from "./actions";

const initial: TerminState = {};

interface Zeitraum {
  von: string;
  bis: string;
  bezeichnung: string;
}

/** Dienstschluss (allgemein/freitags) und Abwesenheitszeiträume der Wahlberechtigten. */
export function PlanungForm({
  electionId,
  dienstschluss,
  dienstschlussFreitag,
  abwesenheiten,
  wahltag,
  nurAbwesenheiten = false,
}: Readonly<{
  electionId: string;
  dienstschluss?: string;
  dienstschlussFreitag?: string;
  abwesenheiten: readonly Zeitraum[];
  wahltag: string;
  /** Nur die Abwesenheitszeiten zeigen (Einrichtungsassistent); der Dienstschluss bleibt unverändert. */
  nurAbwesenheiten?: boolean;
}>) {
  const [state, action, pending] = useActionState(savePlanungAction, initial);
  const [zeilen, setZeilen] = useState<Zeitraum[]>(() => [...abwesenheiten]);
  const jahr = Number(wahltag.slice(0, 4));
  // Wahlzeitraum Herbst/Winter: Weihnachten liegt im Jahr vor einem Wahltag im Januar
  const weihnachtsJahr = Number(wahltag.slice(5, 7)) <= 2 ? jahr - 1 : jahr;
  const hatWeihnachten = zeilen.some((z) =>
    z.von.startsWith(`${weihnachtsJahr}-12`),
  );

  return (
    <form action={action} className="grid gap-6">
      <input type="hidden" name="electionId" value={electionId} />
      {nurAbwesenheiten && (
        <input type="hidden" name="nurAbwesenheiten" value="1" />
      )}
      {!nurAbwesenheiten && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 font-semibold">
            Dienstschluss der Mehrheit der Wahlberechtigten
          </legend>
          <div className="flex flex-wrap items-end gap-4">
            <label className="grid gap-1 text-sm">
              <span>Montag bis Donnerstag</span>
              <Input
                name="dienstschluss"
                type="time"
                required
                defaultValue={dienstschluss ?? ""}
                className="w-32"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span>Freitag (falls abweichend)</span>
              <Input
                name="dienstschlussFreitag"
                type="time"
                defaultValue={dienstschlussFreitag ?? ""}
                className="w-32"
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            Ein Fristende darf nicht vor dem Dienstschluss der Mehrheit an
            diesem Tag liegen (§ 55 Abs. 2 LPVGWO). Endet eine Frist an einem
            Freitag, gilt der Freitags-Dienstschluss – die Frist auf Montag zu
            verschieben, wäre eine unzulässige Verlängerung.
          </p>
        </fieldset>
      )}

      <fieldset className="grid gap-2">
        <legend className="mb-1 font-semibold">
          Zeiten, in denen viele Wahlberechtigte nicht da sind
        </legend>
        <p className="text-xs text-muted-foreground">
          Urlaub, Betriebsruhe, Berufsschulblock, Prüfungen. Diese Tage zählen
          rechtlich trotzdem als Arbeitstage – die App nutzt sie nur, um vor
          ungünstigen Terminen zu warnen und ein besseres Erlassdatum
          vorzuschlagen.
        </p>
        {zeilen.length > 0 && (
          <ul className="grid gap-2">
            {zeilen.map((z, i) => (
              <li key={i} className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-xs">
                  <span>Bezeichnung</span>
                  <Input
                    name="bezeichnung"
                    value={z.bezeichnung}
                    onChange={(e) =>
                      setZeilen((alt) =>
                        alt.map((x, j) =>
                          j === i ? { ...x, bezeichnung: e.target.value } : x,
                        ),
                      )
                    }
                    maxLength={80}
                    className="h-8 w-56"
                  />
                </label>
                <label className="grid gap-1 text-xs">
                  <span>von</span>
                  <Input
                    name="von"
                    type="date"
                    value={z.von}
                    onChange={(e) =>
                      setZeilen((alt) =>
                        alt.map((x, j) =>
                          j === i ? { ...x, von: e.target.value } : x,
                        ),
                      )
                    }
                    className="h-8 w-40"
                  />
                </label>
                <label className="grid gap-1 text-xs">
                  <span>bis</span>
                  <Input
                    name="bis"
                    type="date"
                    value={z.bis}
                    min={z.von || undefined}
                    onChange={(e) =>
                      setZeilen((alt) =>
                        alt.map((x, j) =>
                          j === i ? { ...x, bis: e.target.value } : x,
                        ),
                      )
                    }
                    className="h-8 w-40"
                  />
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setZeilen((alt) => alt.filter((_, j) => j !== i))
                  }
                  aria-label={`Zeitraum ${z.bezeichnung || i + 1} entfernen`}
                >
                  <Trash2 aria-hidden className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={zeilen.length >= 12}
            onClick={() =>
              setZeilen((alt) => [
                ...alt,
                { von: "", bis: "", bezeichnung: "" },
              ])
            }
          >
            <Plus aria-hidden className="size-4" /> Zeitraum hinzufügen
          </Button>
          {!hatWeihnachten && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={zeilen.length >= 12}
              onClick={() =>
                setZeilen((alt) => [
                  ...alt,
                  {
                    von: `${weihnachtsJahr}-12-24`,
                    bis: `${weihnachtsJahr + 1}-01-06`,
                    bezeichnung: "Weihnachten und Neujahr",
                  },
                ])
              }
            >
              <Plus aria-hidden className="size-4" /> Weihnachten/Neujahr{" "}
              {weihnachtsJahr}/{String(weihnachtsJahr + 1).slice(2)}
            </Button>
          )}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending
            ? "Speichere …"
            : nurAbwesenheiten
              ? "Abwesenheiten speichern"
              : "Planung speichern"}
        </Button>
        {state.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
        {state.ok && (
          <p role="status" className="text-sm text-success">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
