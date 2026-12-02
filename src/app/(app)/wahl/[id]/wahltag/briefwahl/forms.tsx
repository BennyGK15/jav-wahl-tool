"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Anschrift } from "@/lib/anschrift";
import { useState } from "react";
import { ZURUECKWEISUNG, type Zurueckweisung } from "@/lib/briefwahl";
import {
  antragErfassenAction,
  anordnenAction,
  deleteAnschriftAction,
  saveAnschriftAction,
  saveRuecksendeAction,
  wahlbriefPruefenAction,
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

const selectKlasse = "h-9 rounded-sm border border-input bg-card px-2 text-sm";

/** Antrag auf Briefwahl für eine Person erfassen. */
export function AntragForm({
  personen,
}: Readonly<{ personen: { id: string; label: string }[] }>) {
  const [state, action, pending] = useActionState(
    antragErfassenAction,
    initial,
  );
  return (
    <form action={action} className="grid gap-2">
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Person (Wählerverzeichnis)</span>
        <select
          name="voterId"
          required
          defaultValue=""
          className={selectKlasse}
        >
          <option value="" disabled>
            Bitte wählen …
          </option>
          {personen.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          Antrag erfassen
        </Button>
        <Meldung state={state} />
      </div>
    </form>
  );
}

/** Briefwahl anordnen (§ 24 Außenstelle, § 25 außerhalb der Dienststelle). */
export function AnordnenForm({
  electionId,
  organisationseinheiten,
  personen,
}: Readonly<{
  electionId: string;
  organisationseinheiten: { name: string; anzahl: number }[];
  personen: { id: string; label: string }[];
}>) {
  const [state, action, pending] = useActionState(anordnenAction, initial);
  const [art, setArt] = useState<"aussenstelle" | "ausserhalb">("aussenstelle");
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="electionId" value={electionId} />
      <fieldset className="grid gap-1 text-sm">
        <legend className="mb-1 font-medium">Grund</legend>
        <label className="flex items-start gap-2">
          <input
            type="radio"
            name="art"
            value="aussenstelle"
            checked={art === "aussenstelle"}
            onChange={() => setArt("aussenstelle")}
            className="mt-1"
          />
          <span>
            Räumlich weit entfernte Außen- oder Nebenstelle (§ 24 LPVGWO) – für
            alle Wahlberechtigten der Organisationseinheit
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input
            type="radio"
            name="art"
            value="ausserhalb"
            checked={art === "ausserhalb"}
            onChange={() => setArt("ausserhalb")}
            className="mt-1"
          />
          <span>
            Für längere Dauer beurlaubt, abgeordnet, zugewiesen oder aus
            sonstigen Gründen nicht in der Dienststelle beschäftigt (§ 25
            LPVGWO) – einzelne Personen
          </span>
        </label>
      </fieldset>
      {art === "aussenstelle" ? (
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Organisationseinheit</span>
          <select
            name="organisationseinheit"
            required
            defaultValue=""
            className={selectKlasse}
          >
            <option value="" disabled>
              Bitte wählen …
            </option>
            {organisationseinheiten.map((o) => (
              <option key={o.name} value={o.name}>
                {o.name} ({o.anzahl} ohne Briefwahl)
              </option>
            ))}
          </select>
        </label>
      ) : (
        <fieldset className="grid max-h-56 gap-1 overflow-y-auto rounded-sm border p-2 text-sm">
          <legend className="px-1 font-medium">Personen</legend>
          {personen.map((p) => (
            <label key={p.id} className="flex items-center gap-2">
              <input type="checkbox" name="voterId" value={p.id} />
              {p.label}
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          Briefwahl anordnen
        </Button>
        <Meldung state={state} />
      </div>
    </form>
  );
}

/** Prüfung eines eingegangenen Wahlbriefs: zulassen oder mit Grund zurückweisen. */
export function PruefenForm({
  voterId,
  name,
}: Readonly<{ voterId: string; name: string }>) {
  const [state, action, pending] = useActionState(
    wahlbriefPruefenAction,
    initial,
  );
  return (
    <form action={action} className="grid gap-1">
      <input type="hidden" name="voterId" value={voterId} />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          name="entscheidung"
          value="zulassen"
          size="sm"
          disabled={pending}
        >
          Zulassen
        </Button>
        <select
          name="grund"
          defaultValue=""
          aria-label={`Zurückweisungsgrund: ${name}`}
          className="h-8 max-w-64 rounded-sm border border-input bg-card px-2 text-xs"
          onChange={(e) => {
            const f = e.currentTarget.form;
            if (
              e.currentTarget.value &&
              f &&
              window.confirm(
                `Wahlbrief von ${name} zurückweisen: „${ZURUECKWEISUNG[e.currentTarget.value as Zurueckweisung]}“?`,
              )
            )
              f.requestSubmit();
            else e.currentTarget.value = "";
          }}
        >
          <option value="">Zurückweisen …</option>
          {(Object.keys(ZURUECKWEISUNG) as Zurueckweisung[]).map((k) => (
            <option key={k} value={k}>
              {ZURUECKWEISUNG[k]}
            </option>
          ))}
        </select>
      </div>
      <Meldung state={state} />
    </form>
  );
}
