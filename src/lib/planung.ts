/**
 * Planungshilfen für den Wahlkalender – reine Funktionen.
 *
 * Rechtlicher Rahmen (LPVGWO BW):
 * - Arbeitstage sind Mo–Fr ohne gesetzliche Feiertage, Heiligabend und Silvester (§ 55 Abs. 1). Urlaub,
 *   Betriebsruhe „zwischen den Jahren“, Berufsschule oder Prüfungen ändern daran NICHTS: Diese Tage zählen
 *   mit. Feste Fristen lassen sich deshalb nicht „um die Ferien herum“ verlängern.
 * - Das Fristende darf nicht vor dem Ende der Dienststunden der Mehrheit der Wahlberechtigten AN DIESEM TAG
 *   liegen (§ 55 Abs. 2). Endet eine Frist an einem Freitag mit frühem Dienstschluss, ist dieser maßgeblich –
 *   ein Verschieben auf Montag wäre eine unzulässige Verlängerung.
 * - Spielraum besteht nur bei der Wahl der Termine VOR dem Erlass des Wahlausschreibens: Wahltag (§ 3, mit
 *   Rücksicht auf die Beschäftigten, bis zu vier aufeinanderfolgende Tage) und Erlassdatum (§ 9 Abs. 1,
 *   „spätestens“). Danach ergeben sich die festen Fristen von selbst.
 */
import {
  addDays,
  computeSchedule,
  isWorkday,
  type DeadlineRule,
  type IsoDate,
} from "./fristen";
import { formatIsoDate } from "./utils";

// ---------------------------------------------------------------------------
// Dienstschluss je Tag (§ 55 Abs. 2 LPVGWO)
// ---------------------------------------------------------------------------

export interface DienstschlussAngaben {
  /** Dienstschluss der Mehrheit, Montag bis Donnerstag (bzw. allgemein) */
  dienstschluss?: string;
  /** Abweichender Dienstschluss am Freitag */
  dienstschlussFreitag?: string;
}

/** Dienstschluss der Mehrheit an einem bestimmten Tag. */
export function dienstschlussAm(
  a: DienstschlussAngaben,
  iso: IsoDate,
): string | undefined {
  const freitag = new Date(`${iso}T00:00:00Z`).getUTCDay() === 5;
  return (freitag && a.dienstschlussFreitag) || a.dienstschluss;
}

// ---------------------------------------------------------------------------
// Mehrtägige Wahl (§ 3 Satz 3 LPVGWO)
// ---------------------------------------------------------------------------

/** Höchstens vier aufeinanderfolgende Tage: der letzte Tag liegt höchstens 3 Tage nach dem ersten. */
export const MAX_WAHLTAGE = 4;

export function pruefeLetzterWahltag(
  wahltag: IsoDate,
  letzter: IsoDate | null | undefined,
): string | undefined {
  if (!letzter || letzter === wahltag) return undefined;
  if (letzter < wahltag)
    return "Der letzte Wahltag darf nicht vor dem ersten liegen.";
  if (letzter > addDays(wahltag, MAX_WAHLTAGE - 1))
    return "Die Wahl darf sich über höchstens vier aufeinanderfolgende Tage erstrecken (§ 3 LPVGWO).";
  return undefined;
}

/** Alle Tage der Stimmabgabe. */
export function wahltage(
  wahltag: IsoDate,
  letzter?: IsoDate | null,
): IsoDate[] {
  const tage = [wahltag];
  if (letzter)
    for (let d = addDays(wahltag, 1); d <= letzter; d = addDays(d, 1))
      tage.push(d);
  return tage;
}

/** Letzter Tag der Stimmabgabe (bei eintägiger Wahl der Wahltag). */
export function letzterTag(
  wahltag: IsoDate,
  letzter?: IsoDate | null,
): IsoDate {
  return letzter && letzter > wahltag ? letzter : wahltag;
}

/** „Mi., 20.01.2027“ bzw. „Mi., 20.01.2027 bis Fr., 22.01.2027“ */
export function formatWahltage(
  wahltag: IsoDate,
  letzter?: IsoDate | null,
): string {
  const ende = letzterTag(wahltag, letzter);
  return ende === wahltag
    ? formatIsoDate(wahltag)
    : `${formatIsoDate(wahltag)} bis ${formatIsoDate(ende)}`;
}

// ---------------------------------------------------------------------------
// Abwesenheitszeiträume (Urlaub, Betriebsruhe, Berufsschule, Prüfungen)
// ---------------------------------------------------------------------------

export interface Zeitraum {
  von: IsoDate;
  bis: IsoDate;
  bezeichnung: string;
}

export interface Fenster {
  key: string;
  label: string;
  von: IsoDate;
  bis: IsoDate;
  /** Was die Überschneidung für die Beschäftigten bedeutet */
  folge: string;
}

/** Zeitfenster, in denen Wahlberechtigte selbst etwas tun können oder müssen. */
export function beteiligungsFenster(
  geplant: Readonly<Record<string, IsoDate>>,
  wahltag: IsoDate,
  letzterWahltag?: IsoDate | null,
): Fenster[] {
  const f: Fenster[] = [];
  const g = geplant;
  if (g.wahlausschreiben && g.wahlvorschlaege_ende)
    f.push({
      key: "einreichung",
      label: "Einreichungsfrist für Wahlvorschläge",
      von: g.wahlausschreiben,
      bis: g.wahlvorschlaege_ende,
      folge:
        "weniger Zeit, Kandidierende und Stützunterschriften zu sammeln – die Frist verlängert sich dadurch nicht",
    });
  if (g.wahlvorschlaege_ende && g.berichtigung_ende)
    f.push({
      key: "berichtigung",
      label: "Frist für berichtigte Wahlvorschläge",
      von: addDays(g.wahlvorschlaege_ende, 1),
      bis: g.berichtigung_ende,
      folge: "Mängel können womöglich nicht rechtzeitig behoben werden",
    });
  if (g.auslage_beginn && g.auslage_ende)
    f.push({
      key: "auslage",
      label: "Auslage des Wählerverzeichnisses und Einspruchsfrist",
      von: g.auslage_beginn,
      bis: g.auslage_ende,
      folge: "weniger Gelegenheit zur Einsicht und zum Einspruch",
    });
  f.push({
    key: "wahl",
    label: letzterWahltag && letzterWahltag > wahltag ? "Wahltage" : "Wahltag",
    von: wahltag,
    bis: letzterTag(wahltag, letzterWahltag),
    folge: "Abwesende können nur per Briefwahl wählen",
  });
  return f;
}

function arbeitstageIn(von: IsoDate, bis: IsoDate): IsoDate[] {
  const tage: IsoDate[] = [];
  for (let d = von; d <= bis; d = addDays(d, 1)) if (isWorkday(d)) tage.push(d);
  return tage;
}

export interface Ueberschneidung {
  fenster: Fenster;
  zeitraum: Zeitraum;
  /** Arbeitstage des Fensters, die in den Zeitraum fallen */
  betroffen: number;
  /** Arbeitstage des Fensters insgesamt */
  gesamt: number;
}

export function ueberschneidungen(
  fenster: readonly Fenster[],
  zeitraeume: readonly Zeitraum[],
): Ueberschneidung[] {
  const out: Ueberschneidung[] = [];
  for (const f of fenster) {
    const tage = arbeitstageIn(f.von, f.bis);
    for (const z of zeitraeume) {
      // Bei der Wahl zählen alle Tage, auch ein Samstag als Wahltag
      const relevant = f.key === "wahl" ? wahltage(f.von, f.bis) : tage;
      const betroffen = relevant.filter((d) => d >= z.von && d <= z.bis).length;
      if (betroffen > 0)
        out.push({
          fenster: f,
          zeitraum: z,
          betroffen,
          gesamt: relevant.length,
        });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Vorschlag für das Erlassdatum
// ---------------------------------------------------------------------------

export interface ErlassVorschlag {
  datum: IsoDate;
  /** Arbeitstage der Einreichungs- und Berichtigungsfrist in Abwesenheitszeiträumen */
  betroffen: number;
  /** Fristende Einreichung bzw. Berichtigung an einem Freitag mit früherem Dienstschluss */
  freitagsende: boolean;
  gruende: string[];
}

function bewerte(
  erlass: IsoDate,
  wahltag: IsoDate,
  rules: readonly DeadlineRule[],
  zeitraeume: readonly Zeitraum[],
  ds: DienstschlussAngaben,
): { betroffen: number; freitagsende: boolean; ende: IsoDate } {
  const s = Object.fromEntries(
    computeSchedule(wahltag, rules, { wahlausschreibenAm: erlass }).map((e) => [
      e.key,
      e.date,
    ]),
  );
  const tage = arbeitstageIn(erlass, s.berichtigung_ende ?? erlass);
  const betroffen = tage.filter((d) =>
    zeitraeume.some((z) => d >= z.von && d <= z.bis),
  ).length;
  const kurz = (iso?: IsoDate) =>
    Boolean(
      iso &&
      ds.dienstschlussFreitag &&
      ds.dienstschluss &&
      ds.dienstschlussFreitag < ds.dienstschluss &&
      dienstschlussAm(ds, iso) === ds.dienstschlussFreitag,
    );
  return {
    betroffen,
    freitagsende: kurz(s.wahlvorschlaege_ende) || kurz(s.berichtigung_ende),
    ende: s.wahlvorschlaege_ende ?? erlass,
  };
}

/**
 * Sucht zwischen frühestem und spätestem zulässigen Erlass den spätesten Tag, an dem die Einreichungs- und
 * Berichtigungsfrist möglichst wenig Abwesenheitstage enthält und nicht an einem Freitag mit kurzem
 * Dienstschluss endet. Liefert nichts, wenn der aktuelle Plan bereits optimal ist.
 */
export function erlassVorschlag(args: {
  wahltag: IsoDate;
  rules: readonly DeadlineRule[];
  aktuell: IsoDate;
  fruehestens: IsoDate;
  spaetestens: IsoDate;
  zeitraeume: readonly Zeitraum[];
  dienstschluss: DienstschlussAngaben;
}): ErlassVorschlag | null {
  const { wahltag, rules, aktuell, fruehestens, spaetestens, zeitraeume } =
    args;
  if (fruehestens > spaetestens) return null;
  const score = (b: { betroffen: number; freitagsende: boolean }) =>
    b.betroffen * 10 + (b.freitagsende ? 1 : 0);
  const jetzt = bewerte(
    aktuell,
    wahltag,
    rules,
    zeitraeume,
    args.dienstschluss,
  );
  if (score(jetzt) === 0) return null;

  let best: { datum: IsoDate; b: ReturnType<typeof bewerte> } | null = null;
  // Höchstens ein halbes Jahr zurück – mehr ist nicht sinnvoll
  for (
    let d = spaetestens, i = 0;
    d >= fruehestens && i < 183;
    d = addDays(d, -1), i++
  ) {
    if (!isWorkday(d)) continue;
    const b = bewerte(d, wahltag, rules, zeitraeume, args.dienstschluss);
    if (!best || score(b) < score(best.b)) best = { datum: d, b };
    if (score(b) === 0) break;
  }
  if (!best || score(best.b) >= score(jetzt) || best.datum === aktuell)
    return null;
  const gruende: string[] = [];
  if (best.b.betroffen < jetzt.betroffen)
    gruende.push(
      best.b.betroffen === 0
        ? "Einreichungs- und Berichtigungsfrist liegen dann vollständig außerhalb der eingetragenen Abwesenheitszeiten."
        : `Nur noch ${best.b.betroffen} statt ${jetzt.betroffen} Arbeitstage der Einreichungs- und Berichtigungsfrist fallen in Abwesenheitszeiten.`,
    );
  if (jetzt.freitagsende && !best.b.freitagsende)
    gruende.push(
      "Die Fristen enden dann nicht an einem Freitag mit frühem Dienstschluss.",
    );
  return {
    datum: best.datum,
    betroffen: best.b.betroffen,
    freitagsende: best.b.freitagsende,
    gruende,
  };
}
