/**
 * Postanschriften für den Versand der Briefwahlunterlagen und Maße für Fensterbriefe nach DIN 5008.
 * Reine Funktionen ohne Datenbankzugriff.
 */
import { z } from "zod";

const feld = (max: number) => z.string().trim().max(max);

export const anschriftSchema = z.object({
  /** z. B. „c/o Familie Muster“, „Wohnheim, Zimmer 12“ */
  zusatz: feld(60).optional(),
  strasse: feld(60).min(1, "Straße und Hausnummer fehlen"),
  plz: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z -]{3,10}$/, "Postleitzahl ungültig"),
  ort: feld(60).min(1, "Ort fehlt"),
  /** Nur bei Auslandsanschriften, in Großbuchstaben gedruckt */
  land: feld(40).optional(),
});

export type Anschrift = z.infer<typeof anschriftSchema>;

/** Liest eine entschlüsselte Anschrift robust (ungültig → null). */
export function parseAnschrift(
  json: string | null | undefined,
): Anschrift | null {
  if (!json) return null;
  try {
    const r = anschriftSchema.safeParse(JSON.parse(json));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/**
 * Zeilen der Anschriftzone (DIN 5008: höchstens 6 Zeilen; ohne Leerzeile; Land in Großbuchstaben).
 * Der Zusatz steht unter dem Namen.
 */
export function anschriftZeilen(name: string, a: Anschrift): string[] {
  const zeilen = [
    name,
    a.zusatz,
    a.strasse,
    `${a.plz} ${a.ort}`,
    a.land ? a.land.toUpperCase() : undefined,
  ].filter((z): z is string => Boolean(z && z.trim()));
  return zeilen.slice(0, 6);
}

// ---------------------------------------------------------------------------
// Fensterbrief nach DIN 5008 (A4, alle Maße in mm ab der linken oberen Blattecke)
// ---------------------------------------------------------------------------

export type BriefForm = "a" | "b";

export interface BriefMasse {
  /** Oberkante des Anschriftfelds (Zusatz- und Vermerkzone + Anschriftzone, 85 × 45 mm) */
  anschriftOben: number;
  /** Höhe der Zusatz- und Vermerkzone (Rücksendeangabe) */
  zusatzzone: number;
  anschriftLinks: number;
  anschriftBreite: number;
  anschriftHoehe: number;
  /** Oberkante des Informationsblocks rechts (Datum, Zeichen) */
  infoOben: number;
  infoLinks: number;
  /** Beginn des Brieftextes (Betreff) */
  textOben: number;
  /** Faltmarken am linken Rand */
  falz: [number, number];
  /** Lochmarke (Blattmitte) */
  loch: number;
}

/**
 * Form B (Standard): Anschriftfeld 45 mm von oben, Faltmarken bei 105 und 210 mm – passt in
 * Fensterumschläge DIN lang (A4 zweimal gefaltet) und C4 (A4 ungefaltet).
 * Form A: kleiner Briefkopf, Anschriftfeld 27 mm von oben, Faltmarken bei 87 und 192 mm.
 */
export const BRIEF_MASSE: Record<BriefForm, BriefMasse> = {
  b: {
    anschriftOben: 45,
    zusatzzone: 17.7,
    anschriftLinks: 20,
    anschriftBreite: 85,
    anschriftHoehe: 45,
    infoOben: 50,
    infoLinks: 125,
    textOben: 103.4,
    falz: [105, 210],
    loch: 148.5,
  },
  a: {
    anschriftOben: 27,
    zusatzzone: 17.7,
    anschriftLinks: 20,
    anschriftBreite: 85,
    anschriftHoehe: 45,
    infoOben: 32,
    infoLinks: 125,
    textOben: 85.4,
    falz: [87, 192],
    loch: 148.5,
  },
};

export function briefForm(v: unknown): BriefForm {
  return v === "a" ? "a" : "b";
}

/**
 * Zerlegt eine einzeilige Anschrift („Wahlvorstand JAV · Marktplatz 1 · 12345 Musterstadt“) in Zeilen –
 * getrennt an „·“, „|“, „;“ oder an einem Komma vor der Postleitzahl.
 */
export function zeilenAusEinzeiler(s: string | null | undefined): string[] {
  if (!s) return [];
  return s
    .split(/\s*[·|;]\s*|\s*,\s+(?=\d{5}\b)/)
    .map((z) => z.trim())
    .filter(Boolean)
    .slice(0, 6);
}
