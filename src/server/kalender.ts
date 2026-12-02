import "server-only";
import { fromDbDate } from "@/lib/dates";
import {
  EMPFEHLUNGEN,
  FRISTENDEN_MIT_UHRZEIT,
  spaetesterErlass,
  ZUSATZ_FRISTEN,
  type IsoDate,
} from "@/lib/fristen";
import {
  pruefeTermin,
  spielraumFuer,
  terminRahmen,
  type Pruefung,
  type Rahmen,
  type RahmenKontext,
  type SpielraumDef,
} from "@/lib/fristen/spielraum";
import { prisma } from "@/lib/prisma";
import { parseAngaben } from "@/lib/wahlausschreiben";
import { gesetzlicherKalender, loadRules } from "@/server/elections";

export interface KalenderZeile {
  id: string;
  key: string;
  label: string;
  legalBasis: string;
  /** gegen den amtlichen Text geprüfte Regel */
  verified: boolean;
  empfehlung: boolean;
  datum: IsoDate;
  uhrzeit: string | null;
  /** gesetzlicher Termin (ohne Verschiebung) */
  gesetzlich: IsoDate | null;
  /** vom Wahlvorstand verschoben */
  verschoben: boolean;
  erledigtAm: Date | null;
  erledigtVon: string | null;
  mitUhrzeit: boolean;
  spielraum: SpielraumDef;
  rahmen: Rahmen;
  pruefung: Pruefung;
}

/**
 * Wahlkalender einer Wahl mit Spielraum und Prüfung je Termin.
 * `aenderung` simuliert einen geänderten Termin (für die Prüfung vor dem Speichern).
 */
export async function ladeKalender(
  electionId: string,
  aenderung?: { key: string; datum: IsoDate },
) {
  const election = await prisma.election.findUniqueOrThrow({
    where: { id: electionId },
    include: {
      deadlines: true,
      result: { select: { festgestelltAm: true } },
    },
  });
  const rules = await loadRules(election.verfahren);
  const ruleByKey = new Map(rules.map((r) => [r.key, r]));
  const wahltag = fromDbDate(election.wahltag);
  const gesetzlich = Object.fromEntries(
    gesetzlicherKalender(election, rules).map((e) => [e.key, e.date]),
  );
  const geplant: Record<string, IsoDate> = Object.fromEntries(
    election.deadlines.map((d) => [d.ruleKey, fromDbDate(d.datum)]),
  );
  if (aenderung) geplant[aenderung.key] = aenderung.datum;
  const ctx: RahmenKontext = {
    wahltag,
    gesetzlich,
    geplant,
    spaetesterErlass:
      election.verfahren === "regulaer"
        ? spaetesterErlass(wahltag, rules)
        : undefined,
    wahlvorstandBestelltAm: parseAngaben(election.wahlausschreibenAngaben)
      .wahlvorstandBestelltAm,
  };

  const zeilen: KalenderZeile[] = election.deadlines
    .map((d) => {
      const rule = ruleByKey.get(d.ruleKey);
      const zusatz = ZUSATZ_FRISTEN[d.ruleKey];
      const datum = geplant[d.ruleKey]!;
      const rahmen = terminRahmen(d.ruleKey, ctx);
      return {
        id: d.id,
        key: d.ruleKey,
        label: rule?.label ?? zusatz?.label ?? d.ruleKey,
        legalBasis: rule?.legalBasis ?? zusatz?.legalBasis ?? "",
        verified: rule?.verified ?? Boolean(zusatz),
        empfehlung: EMPFEHLUNGEN.includes(d.ruleKey),
        datum,
        uhrzeit: d.uhrzeit,
        gesetzlich:
          (d.ruleKey === "wahlausschreiben"
            ? ctx.spaetesterErlass
            : gesetzlich[d.ruleKey]) ?? null,
        // Das Wahlausschreiben ist „verschoben“, wenn es vor dem spätesten Termin erlassen wird
        verschoben:
          d.ruleKey === "wahlausschreiben"
            ? Boolean(ctx.spaetesterErlass && datum !== ctx.spaetesterErlass)
            : d.manuellUeberschrieben ||
              (gesetzlich[d.ruleKey] !== undefined &&
                gesetzlich[d.ruleKey] !== datum),
        erledigtAm: d.erledigtAm,
        erledigtVon: d.erledigtVon,
        mitUhrzeit: FRISTENDEN_MIT_UHRZEIT.includes(d.ruleKey),
        spielraum: spielraumFuer(d.ruleKey),
        rahmen,
        // Erledigte Termine sind Geschichte – nur offene werden geprüft
        pruefung: d.erledigtAm
          ? { hinweise: [] }
          : pruefeTermin(d.ruleKey, datum, rahmen),
      };
    })
    .sort((a, b) => a.datum.localeCompare(b.datum));

  return { election, wahltag, zeilen };
}
