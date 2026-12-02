/**
 * Umschläge für die Briefwahl (§ 23 LPVGWO): Formate, Ineinanderpassen und Aufkleber.
 * Reine Funktionen. Maße in mm, Querformat (Breite ≥ Höhe).
 *
 * Begriffe wie in der LPVGWO:
 * - Stimmzettelumschlag: amtlich, undurchsichtig, für alle gleich, ohne Kennzeichen (§§ 20, 22). Bei der
 *   Briefwahl kommt er UNVERSCHLOSSEN in den Wahlbriefumschlag – ein verschlossener führt zur Zurückweisung.
 * - Wahlbriefumschlag: Anschrift des Wahlvorstands, Absender Name und Anschrift der wählenden Person,
 *   Vermerk „Briefwahl“; für die wählende Person kostenfrei (§ 23 Abs. 1).
 * - Versandumschlag: bringt die Unterlagen zur wählenden Person (Fensterbrief).
 */

export type FormatKey = "c4" | "c5" | "c6" | "dl" | "c7";

export interface Format {
  key: FormatKey;
  name: string;
  breite: number;
  hoehe: number;
  /** Wie ein A4-Blatt gefaltet werden muss, damit es hineinpasst */
  a4: string;
}

export const FORMATE: Record<FormatKey, Format> = {
  c4: { key: "c4", name: "C4", breite: 324, hoehe: 229, a4: "ungefaltet" },
  c5: {
    key: "c5",
    name: "C5",
    breite: 229,
    hoehe: 162,
    a4: "einmal gefaltet (A5)",
  },
  dl: {
    key: "dl",
    name: "DIN lang",
    breite: 220,
    hoehe: 110,
    a4: "zweimal quer gefaltet",
  },
  c6: {
    key: "c6",
    name: "C6",
    breite: 162,
    hoehe: 114,
    a4: "zweimal gefaltet (A6)",
  },
  c7: {
    key: "c7",
    name: "C7",
    breite: 114,
    hoehe: 81,
    a4: "passt nicht (nur Stimmzettel A7)",
  },
};

export function formatAus(v: unknown, fallback: FormatKey): Format {
  return typeof v === "string" && v in FORMATE
    ? FORMATE[v as FormatKey]
    : FORMATE[fallback];
}

/** Luft, die ein Umschlag ringsum braucht, damit ein anderer bequem hineinpasst (mm je Seite zusammen). */
const LUFT = 5;

/** Passt Umschlag `innen` (ggf. gedreht) in Umschlag `aussen`? */
export function passtHinein(innen: Format, aussen: Format): boolean {
  const w = aussen.breite - LUFT;
  const h = aussen.hoehe - LUFT;
  return (
    (innen.breite <= w && innen.hoehe <= h) ||
    (innen.hoehe <= w && innen.breite <= h)
  );
}

/** Kann die Erklärung (A4) gefaltet in den Wahlbriefumschlag? */
export function erklaerungPasst(wahlbrief: Format): boolean {
  return wahlbrief.key !== "c7";
}

export interface Satz {
  versand: FormatKey;
  wahlbrief: FormatKey;
  stimmzettel: FormatKey;
  hinweis: string;
}

/** Empfohlene Kombinationen je Versandumschlag (der größte Umschlag bestimmt alles Weitere). */
export const SAETZE: Record<"c4" | "c5" | "dl", Satz> = {
  c4: {
    versand: "c4",
    wahlbrief: "c5",
    stimmzettel: "c6",
    hinweis:
      "Unterlagen ungefaltet; Erklärung einmal falten (A5) für den Wahlbriefumschlag C5.",
  },
  c5: {
    versand: "c5",
    wahlbrief: "c6",
    stimmzettel: "c7",
    hinweis:
      "Anschreiben einmal falten; Erklärung zweimal falten (A6) für den Wahlbriefumschlag C6; Stimmzettel auf A7 falten.",
  },
  dl: {
    versand: "dl",
    wahlbrief: "c7",
    stimmzettel: "c7",
    hinweis:
      "DIN lang ist für den Versand zu klein: Ein Wahlbriefumschlag, in den die gefaltete Erklärung passt, passt nicht mehr hinein. Besser C5 oder C4 verwenden.",
  },
};

export interface Pruefung {
  ok: boolean;
  meldungen: string[];
}

/** Prüft, ob die gewählten Umschläge ineinanderpassen. */
export function pruefeSatz(
  versand: Format,
  wahlbrief: Format,
  stimmzettel: Format,
): Pruefung {
  const meldungen: string[] = [];
  if (!passtHinein(wahlbrief, versand))
    meldungen.push(
      `Der Wahlbriefumschlag ${wahlbrief.name} passt nicht in den Versandumschlag ${versand.name}.`,
    );
  if (!passtHinein(stimmzettel, wahlbrief))
    meldungen.push(
      `Der Stimmzettelumschlag ${stimmzettel.name} passt nicht in den Wahlbriefumschlag ${wahlbrief.name}.`,
    );
  if (!erklaerungPasst(wahlbrief))
    meldungen.push(
      `Die Erklärung (A4) passt gefaltet nicht in einen ${wahlbrief.name}-Umschlag.`,
    );
  return { ok: meldungen.length === 0, meldungen };
}

// ---------------------------------------------------------------------------
// Aufkleber auf A4-Bögen (für Umschläge, die der Drucker nicht bedrucken kann)
// ---------------------------------------------------------------------------

export interface Etikettenbogen {
  name: string;
  /** Maße eines Aufklebers im Querformat */
  breite: number;
  hoehe: number;
  spalten: number;
  zeilen: number;
  /** Ausrichtung des A4-Bogens */
  bogen: "hoch" | "quer";
}

/** A6-Aufkleber (4 je Bogen) für Wahlbriefumschläge, A7-Aufkleber (8 je Bogen) für Stimmzettelumschläge. */
export const BOEGEN: Record<"a6" | "a7", Etikettenbogen> = {
  a6: {
    name: "A6 (148 × 105 mm, 4 je Bogen)",
    breite: 148.5,
    hoehe: 105,
    spalten: 2,
    zeilen: 2,
    bogen: "quer",
  },
  a7: {
    name: "A7 (105 × 74 mm, 8 je Bogen)",
    breite: 105,
    hoehe: 74.25,
    spalten: 2,
    zeilen: 4,
    bogen: "hoch",
  },
};

/** Teilt eine Liste in Bögen zu je n Aufklebern. */
export function inBoegen<T>(liste: readonly T[], jeBogen: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < liste.length; i += jeBogen)
    out.push(liste.slice(i, i + jeBogen));
  return out;
}
