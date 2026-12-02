/**
 * Briefwahl nach §§ 23–25 LPVGWO und Wahlhandlung nach § 22 – reine Funktionen und Bezeichnungen.
 */
import { z } from "zod";
import { addDays, type IsoDate } from "./fristen";

export type BriefwahlArt = "antrag" | "aussenstelle" | "ausserhalb";

export const BRIEFWAHL_ART: Record<
  BriefwahlArt,
  { label: string; kurz: string; grundlage: string }
> = {
  antrag: {
    label: "auf Antrag",
    kurz: "Antrag",
    grundlage: "§ 23 Abs. 1 LPVGWO",
  },
  aussenstelle: {
    label: "angeordnet – Außenstelle/Nebenstelle",
    kurz: "Anordnung § 24",
    grundlage: "§ 24 LPVGWO",
  },
  ausserhalb: {
    label: "angeordnet – längere Zeit außerhalb der Dienststelle",
    kurz: "Anordnung § 25",
    grundlage: "§ 25 LPVGWO",
  },
};

export type Zurueckweisung =
  | "verspaetet"
  | "unverschlossen"
  | "nichtamtlich"
  | "umschlag_verschlossen"
  | "ohne_umschlag"
  | "ohne_erklaerung";

/** Zurückweisungsgründe in der Reihenfolge von § 23 Abs. 3 LPVGWO. */
export const ZURUECKWEISUNG: Record<Zurueckweisung, string> = {
  verspaetet: "nicht rechtzeitig eingegangen",
  unverschlossen: "Wahlbriefumschlag unverschlossen eingegangen",
  nichtamtlich:
    "nicht amtlicher oder gekennzeichneter Stimmzettelumschlag bzw. Gegenstand im Umschlag",
  umschlag_verschlossen: "Stimmzettelumschlag im Wahlbrief verschlossen",
  ohne_umschlag: "Stimmzettel ohne Stimmzettelumschlag",
  ohne_erklaerung: "vorgedruckte Erklärung fehlt oder ist unvollständig",
};

export const ZURUECKWEISUNG_KEYS = Object.keys(ZURUECKWEISUNG) as [
  Zurueckweisung,
  ...Zurueckweisung[],
];

export type BriefwahlSchritt =
  | "anschrift"
  | "versand"
  | "eingang"
  | "pruefung"
  | "zugelassen"
  | "zurueckgewiesen"
  | "urne";

export interface BriefwahlStand {
  versandt: boolean;
  eingegangen: boolean;
  /** Stimmabgabe vermerkt (Wahlbrief zugelassen oder doch an der Urne gewählt) */
  stimmabgabe: "brief" | "urne" | null;
  zurueckgewiesen: boolean;
  /** Anschrift hinterlegt – nur nötig, wenn die Unterlagen verschickt werden */
  anschrift: boolean;
}

/** Nächster offener Schritt einer Person mit Briefwahl. */
export function briefwahlSchritt(s: BriefwahlStand): BriefwahlSchritt {
  if (s.stimmabgabe === "urne") return "urne";
  if (s.stimmabgabe === "brief") return "zugelassen";
  if (s.zurueckgewiesen) return "zurueckgewiesen";
  if (s.eingegangen) return "pruefung";
  if (s.versandt) return "eingang";
  return s.anschrift ? "versand" : "anschrift";
}

export const SCHRITT_LABEL: Record<BriefwahlSchritt, string> = {
  anschrift: "Anschrift fehlt",
  versand: "Unterlagen versenden",
  eingang: "Wahlbrief erwartet",
  pruefung: "Wahlbrief prüfen",
  zugelassen: "zugelassen – Stimmabgabe vermerkt",
  zurueckgewiesen: "zurückgewiesen",
  urne: "an der Urne gewählt",
};

/**
 * Vernichtung zurückgewiesener Wahlbriefe (§ 23 Abs. 5 LPVGWO): ein Monat nach Bekanntmachung des
 * Wahlergebnisses bzw. nach rechtskräftigem Abschluss eines Anfechtungsverfahrens.
 * Monatsfrist nach § 188 Abs. 2, 3 BGB: gleicher Tag im Folgemonat, sonst letzter Tag des Monats.
 */
export function vernichtungZurueckgewiesen(bezug: IsoDate): IsoDate {
  const [y, m, d] = bezug.split("-").map(Number) as [number, number, number];
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  const letzter = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const tag = Math.min(d, letzter);
  return `${ny}-${String(nm).padStart(2, "0")}-${String(tag).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Wahlurne: Verschluss und Prüfung (§ 22 Abs. 5 LPVGWO)
// ---------------------------------------------------------------------------

export const urnenEintragSchema = z.object({
  art: z.enum(["verschlossen", "geprueft"]),
  /** Zeitpunkt (ISO) */
  am: z.string(),
  von: z.string().optional(),
  /** Nur bei „geprueft“: Verschluss unversehrt? */
  unversehrt: z.boolean().optional(),
  bemerkung: z.string().max(500).optional(),
});
export type UrnenEintrag = z.infer<typeof urnenEintragSchema>;

export function parseUrnenprotokoll(v: unknown): UrnenEintrag[] {
  const r = z.array(urnenEintragSchema).safeParse(v ?? []);
  return r.success ? r.data : [];
}

/** Ist die Urne derzeit verschlossen (letzter Eintrag „verschlossen“ ohne anschließende Prüfung)? */
export function urneVerschlossen(p: readonly UrnenEintrag[]): boolean {
  return p.at(-1)?.art === "verschlossen";
}

/** Tag nach dem letzten Wahltag – Hinweis, dass die Prüfung der Wahlbriefe vorher geschehen muss. */
export function nachWahlhandlung(letzterWahltag: IsoDate, heute: IsoDate) {
  return heute >= addDays(letzterWahltag, 1);
}
