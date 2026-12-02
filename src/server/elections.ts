import "server-only";
import {
  ANFECHTUNGSFRIST,
  anfechtungsfristEnde,
  AUSHANG_ERGEBNIS,
  aushangErgebnisEnde,
  computeSchedule,
  DEFAULT_RULES,
  ENTFALLENE_REGELN,
  FRISTENDEN_MIT_UHRZEIT,
  NACHFRIST,
  nachfristEnde,
  PRUEFER_LANDESRECHT,
  VERNICHTUNG_WAHLBRIEFE,
  type DeadlineRule,
  type IsoDate,
  type ScheduleEntry,
  type Verfahren,
} from "@/lib/fristen";
import { istVerschiebbar } from "@/lib/fristen/spielraum";
import { vernichtungZurueckgewiesen } from "@/lib/briefwahl";
import { dienstschlussAm, type DienstschlussAngaben } from "@/lib/planung";
import { parseAngaben } from "@/lib/wahlausschreiben";
import { fromDbDate, toBerlinLocal, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

let abgeglichen = false;

/**
 * Legt fehlende Standardregeln an und gleicht unveränderte, noch ungeprüfte Standardregeln mit dem
 * aktuellen Rechtsstand ab (Bezeichnung, Rechtsgrundlage, Prüfstatus). Vom Wahlvorstand angepasste
 * (andere Berechnung) oder selbst geprüfte Regeln bleiben unverändert. Entfallene Standardregeln werden entfernt.
 */
export async function ensureDefaultRules(): Promise<void> {
  if (!abgeglichen) {
    const jetzt = new Date();
    await prisma.$transaction([
      prisma.deadlineRule.deleteMany({
        where: { key: { in: [...ENTFALLENE_REGELN] } },
      }),
      ...DEFAULT_RULES.map((r) =>
        prisma.deadlineRule.updateMany({
          where: {
            key: r.key,
            anchor: r.anchor,
            direction: r.direction,
            unit: r.unit,
            amount: r.amount,
            verifiedBy: null,
          },
          data: {
            label: r.label,
            legalBasis: r.legalBasis,
            verified: r.verified,
            verifiedBy: r.verified ? PRUEFER_LANDESRECHT : null,
            verifiedAt: r.verified ? jetzt : null,
          },
        }),
      ),
    ]);
    abgeglichen = true;
  }
  await prisma.deadlineRule.createMany({
    data: DEFAULT_RULES.map((r) => ({
      key: r.key,
      label: r.label,
      verfahren: r.verfahren,
      anchor: r.anchor,
      direction: r.direction,
      unit: r.unit,
      amount: r.amount,
      legalBasis: r.legalBasis,
      verified: r.verified,
      verifiedBy: r.verified ? PRUEFER_LANDESRECHT : null,
      verifiedAt: r.verified ? new Date() : null,
    })),
    skipDuplicates: true,
  });
}

export async function loadRules(
  verfahren?: Verfahren,
): Promise<DeadlineRule[]> {
  await ensureDefaultRules();
  const rows = await prisma.deadlineRule.findMany({
    where: verfahren ? { verfahren } : undefined,
    orderBy: [{ verfahren: "asc" }, { key: "asc" }],
  });
  return rows.map((r) => ({
    key: r.key,
    label: r.label,
    verfahren: r.verfahren,
    anchor: r.anchor,
    direction: r.direction,
    unit: r.unit,
    amount: r.amount,
    legalBasis: r.legalBasis,
    verified: r.verified,
  }));
}

/** Die laufende Wahl (eine Dienststelle → höchstens eine nicht abgeschlossene Wahl). */
export async function getActiveElection() {
  return prisma.election.findFirst({
    where: { status: { not: "abgeschlossen" } },
    orderBy: { createdAt: "desc" },
  });
}

type ElectionForSchedule = {
  wahltag: Date;
  wahlausschreibenAm: Date | null;
  amtszeitEnde: Date | null;
  nachfristBekanntgemachtAm: Date | null;
  result?: {
    festgestelltAm: Date | null;
    bekanntgegebenAm?: Date | null;
  } | null;
  anfechtungAm?: Date | null;
  anfechtungErledigtAm?: Date | null;
  /** Anzahl zurückgewiesener Wahlbriefe – nur dann gibt es eine Vernichtungsfrist */
  zurueckgewieseneWahlbriefe?: number;
};

/**
 * Gesetzlicher Wahlkalender einer Wahl (ohne manuelle Änderungen): Regeln ab Wahltag bzw. Erlass des
 * Wahlausschreibens, dazu ereignisbezogene Fristen (Nachfrist, Aushang des Ergebnisses, Anfechtung).
 */
export function gesetzlicherKalender(
  election: ElectionForSchedule,
  rules: readonly DeadlineRule[],
): ScheduleEntry[] {
  const schedule = computeSchedule(fromDbDate(election.wahltag), rules, {
    wahlausschreibenAm: election.wahlausschreibenAm
      ? fromDbDate(election.wahlausschreibenAm)
      : undefined,
    amtszeitEnde: election.amtszeitEnde
      ? fromDbDate(election.amtszeitEnde)
      : undefined,
  });

  // Ereignisbezogene Frist: Nachfrist für Wahlvorschläge (§ 16 LPVGWO)
  if (election.nachfristBekanntgemachtAm) {
    schedule.push({
      key: NACHFRIST.key,
      label: NACHFRIST.label,
      date: nachfristEnde(fromDbDate(election.nachfristBekanntgemachtAm)),
      legalBasis: NACHFRIST.legalBasis,
      verified: true,
    });
  }

  // Nach der Feststellung: Aushang des Ergebnisses (§ 31 LPVGWO) und Anfechtungsfrist (§ 21 LPVG).
  // Beide laufen ab der Bekanntgabe; solange sie nicht eingetragen ist, gilt der Tag der Feststellung.
  if (election.result?.festgestelltAm) {
    const bekanntgabe = election.result.bekanntgegebenAm
      ? fromDbDate(election.result.bekanntgegebenAm)
      : toBerlinLocal(election.result.festgestelltAm).slice(0, 10);
    schedule.push(
      {
        key: AUSHANG_ERGEBNIS.key,
        label: AUSHANG_ERGEBNIS.label,
        date: aushangErgebnisEnde(bekanntgabe),
        legalBasis: AUSHANG_ERGEBNIS.legalBasis,
        verified: true,
      },
      {
        key: ANFECHTUNGSFRIST.key,
        label: ANFECHTUNGSFRIST.label,
        date: anfechtungsfristEnde(bekanntgabe),
        legalBasis: ANFECHTUNGSFRIST.legalBasis,
        verified: true,
      },
    );
    // Zurückgewiesene Wahlbriefe: ein Monat nach Bekanntmachung; bei laufender Anfechtung erst nach deren Abschluss
    if ((election.zurueckgewieseneWahlbriefe ?? 0) > 0) {
      const bezug = election.anfechtungAm
        ? election.anfechtungErledigtAm
          ? fromDbDate(election.anfechtungErledigtAm)
          : null
        : bekanntgabe;
      if (bezug)
        schedule.push({
          key: VERNICHTUNG_WAHLBRIEFE.key,
          label: VERNICHTUNG_WAHLBRIEFE.label,
          date: vernichtungZurueckgewiesen(bezug),
          legalBasis: VERNICHTUNG_WAHLBRIEFE.legalBasis,
          verified: true,
        });
    }
  }
  return schedule;
}

/**
 * Berechnet den Wahlkalender neu und speichert ihn.
 * Vom Wahlvorstand verschobene Termine bleiben erhalten (feste Fristen werden immer neu berechnet);
 * ob sie noch im rechtlichen Rahmen liegen, zeigt der Wahlkalender an. Erledigte behalten ihren Status.
 * Termine von Regeln, die nicht mehr gelten (z. B. nach Verfahrenswechsel), werden entfernt, sofern nicht erledigt.
 */
export async function recalculateDeadlines(electionId: string) {
  const election = await prisma.election.findUniqueOrThrow({
    where: { id: electionId },
    include: {
      result: { select: { festgestelltAm: true, bekanntgegebenAm: true } },
    },
  });
  const rules = await loadRules(election.verfahren);
  const zurueckgewieseneWahlbriefe = await prisma.voter.count({
    where: { electionId, wahlbriefZurueckgewiesen: { not: null } },
  });
  const schedule = gesetzlicherKalender(
    { ...election, zurueckgewieseneWahlbriefe },
    rules,
  );

  const angaben = parseAngaben(election.wahlausschreibenAngaben);
  const existing = await prisma.deadline.findMany({ where: { electionId } });
  const byKey = new Map(existing.map((d) => [d.ruleKey, d]));
  const validKeys = new Set(schedule.map((s) => s.key));

  await prisma.$transaction([
    ...schedule
      .filter(
        (s) =>
          !(byKey.get(s.key)?.manuellUeberschrieben && istVerschiebbar(s.key)),
      )
      .map((s) =>
        prisma.deadline.upsert({
          where: { electionId_ruleKey: { electionId, ruleKey: s.key } },
          create: {
            electionId,
            ruleKey: s.key,
            datum: toDbDate(s.date),
            uhrzeit: FRISTENDEN_MIT_UHRZEIT.includes(s.key)
              ? (dienstschlussAm(angaben, s.date) ?? null)
              : null,
          },
          update: {
            datum: toDbDate(s.date),
            manuellUeberschrieben: false,
            ...uhrzeitNachVerschiebung(byKey.get(s.key), s.date, angaben),
          },
        }),
      ),
    prisma.deadline.deleteMany({
      where: {
        electionId,
        ruleKey: { notIn: [...validKeys] },
        erledigtAm: null,
      },
    }),
  ]);

  return schedule;
}

/**
 * Uhrzeit eines Fristendes, wenn sich sein Datum ändert: Stand die Uhrzeit auf dem Dienstschluss des alten
 * Tages (oder fehlte sie), gilt der Dienstschluss des neuen Tages. Eine Uhrzeit vor dem Dienstschluss des
 * neuen Tages wäre unzulässig (§ 55 Abs. 2 LPVGWO) und wird angehoben.
 */
function uhrzeitNachVerschiebung(
  vorher: { ruleKey: string; datum: Date; uhrzeit: string | null } | undefined,
  neu: IsoDate,
  angaben: DienstschlussAngaben,
): { uhrzeit?: string } {
  if (!vorher || !FRISTENDEN_MIT_UHRZEIT.includes(vorher.ruleKey)) return {};
  const soll = dienstschlussAm(angaben, neu);
  if (!soll) return {};
  const alt = dienstschlussAm(angaben, fromDbDate(vorher.datum));
  if (!vorher.uhrzeit || vorher.uhrzeit === alt || vorher.uhrzeit < soll)
    return vorher.uhrzeit === soll ? {} : { uhrzeit: soll };
  return {};
}

/**
 * Trägt bei offenen Fristenden den Dienstschluss des jeweiligen Tages als Uhrzeit ein (§ 55 Abs. 2 LPVGWO).
 * `alle: true` überschreibt abweichende Uhrzeiten. Sonst werden nur fehlende Uhrzeiten gesetzt sowie solche,
 * die dem bisherigen Dienstschluss (`vorher`) entsprachen oder vor dem jetzigen liegen.
 */
export async function uhrzeitenAufDienstschluss(
  electionId: string,
  { alle, vorher }: { alle: boolean; vorher?: DienstschlussAngaben },
): Promise<number> {
  const election = await prisma.election.findUniqueOrThrow({
    where: { id: electionId },
    select: { wahlausschreibenAngaben: true },
  });
  const angaben = parseAngaben(election.wahlausschreibenAngaben);
  const deadlines = await prisma.deadline.findMany({
    where: {
      electionId,
      ruleKey: { in: [...FRISTENDEN_MIT_UHRZEIT] },
      erledigtAm: null,
    },
  });
  let n = 0;
  for (const d of deadlines) {
    const iso = fromDbDate(d.datum);
    const soll = dienstschlussAm(angaben, iso);
    const anpassen =
      alle ||
      !d.uhrzeit ||
      (vorher && d.uhrzeit === dienstschlussAm(vorher, iso)) ||
      (soll && d.uhrzeit < soll);
    if (soll && anpassen && soll !== d.uhrzeit) {
      await prisma.deadline.update({
        where: { id: d.id },
        data: { uhrzeit: soll },
      });
      n++;
    }
  }
  return n;
}

/** Fristende einer gespeicherten Frist als Berliner Ortszeit "YYYY-MM-DD HH:MM" (ohne Uhrzeit: 23:59). */
export async function getDeadlineEnd(
  electionId: string,
  ruleKey: string,
): Promise<string | null> {
  const d = await prisma.deadline.findUnique({
    where: { electionId_ruleKey: { electionId, ruleKey } },
  });
  return d ? `${fromDbDate(d.datum)} ${d.uhrzeit || "23:59"}` : null;
}
