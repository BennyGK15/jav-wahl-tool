import "server-only";
import { fromDbDate, todayBerlin } from "@/lib/dates";
import {
  EMPFEHLUNGEN,
  FRISTENDEN_MIT_UHRZEIT,
  spaetesterErlass,
  weekday,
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
import {
  beteiligungsFenster,
  dienstschlussAm,
  erlassVorschlag,
  ueberschneidungen,
  type ErlassVorschlag,
  type Ueberschneidung,
} from "@/lib/planung";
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
  /** Dienstschluss der Mehrheit an diesem Tag (§ 55 Abs. 2 LPVGWO) */
  dienstschlussTag?: string;
  /** Fristende an einem Freitag mit früherem Dienstschluss */
  kurzerFreitag: boolean;
  spielraum: SpielraumDef;
  rahmen: Rahmen;
  pruefung: Pruefung;
}

/**
 * Wahlkalender einer Wahl mit Spielraum und Prüfung je Termin sowie Planungshinweisen.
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
      result: { select: { festgestelltAm: true, bekanntgegebenAm: true } },
    },
  });
  const rules = await loadRules(election.verfahren);
  const ruleByKey = new Map(rules.map((r) => [r.key, r]));
  const angaben = parseAngaben(election.wahlausschreibenAngaben);
  const wahltag = fromDbDate(election.wahltag);
  const letzterWahltag = election.letzterWahltag
    ? fromDbDate(election.letzterWahltag)
    : null;
  const zurueckgewieseneWahlbriefe = await prisma.voter.count({
    where: { electionId, wahlbriefZurueckgewiesen: { not: null } },
  });
  const gesetzlich = Object.fromEntries(
    gesetzlicherKalender(
      { ...election, zurueckgewieseneWahlbriefe },
      rules,
    ).map((e) => [e.key, e.date]),
  );
  const geplant: Record<string, IsoDate> = Object.fromEntries(
    election.deadlines.map((d) => [d.ruleKey, fromDbDate(d.datum)]),
  );
  if (aenderung) geplant[aenderung.key] = aenderung.datum;
  const ctx: RahmenKontext = {
    wahltag,
    letzterWahltag,
    gesetzlich,
    geplant,
    spaetesterErlass:
      election.verfahren === "regulaer"
        ? spaetesterErlass(wahltag, rules)
        : undefined,
    wahlvorstandBestelltAm: angaben.wahlvorstandBestelltAm,
  };
  const kurzFreitag = Boolean(
    angaben.dienstschlussFreitag &&
    angaben.dienstschluss &&
    angaben.dienstschlussFreitag < angaben.dienstschluss,
  );

  const zeilen: KalenderZeile[] = election.deadlines
    .map((d) => {
      const rule = ruleByKey.get(d.ruleKey);
      const zusatz = ZUSATZ_FRISTEN[d.ruleKey];
      const datum = geplant[d.ruleKey]!;
      const rahmen = terminRahmen(d.ruleKey, ctx);
      const mitUhrzeit = FRISTENDEN_MIT_UHRZEIT.includes(d.ruleKey);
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
        mitUhrzeit,
        dienstschlussTag: mitUhrzeit
          ? dienstschlussAm(angaben, datum)
          : undefined,
        kurzerFreitag: mitUhrzeit && kurzFreitag && weekday(datum) === 5,
        spielraum: spielraumFuer(d.ruleKey),
        rahmen,
        // Erledigte Termine sind Geschichte – nur offene werden geprüft
        pruefung: d.erledigtAm
          ? { hinweise: [] }
          : pruefeTermin(d.ruleKey, datum, rahmen),
      };
    })
    .sort((a, b) => a.datum.localeCompare(b.datum));

  // Planung: Überschneidungen mit Abwesenheitszeiten, Vorschlag für das Erlassdatum
  const abwesenheiten = angaben.abwesenheiten ?? [];
  const heute = todayBerlin();
  const fenster = beteiligungsFenster(geplant, wahltag, letzterWahltag).filter(
    (f) => f.bis >= heute,
  );
  const konflikte: Ueberschneidung[] = ueberschneidungen(
    fenster,
    abwesenheiten,
  );
  const ausschreiben = zeilen.find((z) => z.key === "wahlausschreiben");
  const freigegeben =
    (await prisma.document.count({
      where: { electionId, typ: "wahlausschreiben" },
    })) > 0;
  let vorschlag: ErlassVorschlag | null = null;
  if (
    ausschreiben &&
    !freigegeben &&
    !ausschreiben.erledigtAm &&
    ctx.spaetesterErlass
  ) {
    const bestellt = ctx.wahlvorstandBestelltAm;
    vorschlag = erlassVorschlag({
      wahltag,
      rules,
      aktuell: ausschreiben.datum,
      fruehestens: bestellt && bestellt > heute ? bestellt : heute,
      spaetestens: ctx.spaetesterErlass,
      zeitraeume: abwesenheiten,
      dienstschluss: angaben,
    });
  }

  return {
    election,
    angaben,
    wahltag,
    letzterWahltag,
    zeilen,
    planung: {
      abwesenheiten,
      konflikte,
      vorschlag,
      ausschreibenId: ausschreiben?.id ?? null,
      ausschreibenFreigegeben: freigegeben,
    },
  };
}
