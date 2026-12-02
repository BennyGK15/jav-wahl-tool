/**
 * Spielraum der Termine im Wahlkalender: Welche Termine darf der Wahlvorstand verschieben – und wohin?
 *
 * Die LPVGWO kennt keine allgemeine Befugnis, Fristen zu verlängern oder zu verkürzen. Spielraum ergibt sich
 * nur aus dem Wortlaut der einzelnen Vorschrift:
 * - „spätestens …“ / „mindestens …“ vor einem Ereignis → der Wahlvorstand darf FRÜHER handeln
 *   (Wahlausschreiben § 9 Abs. 1, Auslage § 6 Abs. 4, Mängel § 14 Abs. 2, Bekanntmachung § 18 Abs. 1,
 *   Entscheidung über Einsprüche § 6 Abs. 6, Einberufung der Wahlversammlung § 62 Abs. 2 LPVG)
 * - Dauer „von zwei Wochen“ (Aushang Ergebnis, § 31 Abs. 2) → länger ist unschädlich
 * - Fristen, die an ein Ereignis gekoppelt sind („innerhalb von zwölf Arbeitstagen nach Erlass“, „bis zum
 *   zweiten Arbeitstag vor dem Wahltag“, Nachfrist, Anfechtung) → FEST. Sie verschieben sich nur, wenn sich
 *   das auslösende Ereignis verschiebt (Erlass des Wahlausschreibens, Wahltag …).
 * - Empfehlungen ohne gesetzliche Frist → frei.
 *
 * Reine Funktionen ohne Datenbankzugriff.
 */
import {
  addDays,
  isWorkday,
  type IsoDate,
  NACHFRIST,
  type WorkdayOptions,
} from "./index";

export type SpielraumArt = "fest" | "spaetestens" | "mindestens" | "frei";

export interface SpielraumDef {
  art: SpielraumArt;
  /** Kurz und verständlich: was erlaubt ist */
  erklaerung: string;
  /** Nur bei „fest“: Wodurch der Termin bestimmt wird und wo man das ändert */
  bestimmtDurch?: { text: string; pfad: string };
}

const durchErlass = {
  text: "das Datum des Erlasses des Wahlausschreibens",
  pfad: "wahlausschreiben",
};
const durchWahltag = { text: "den Wahltag", pfad: "bearbeiten" };

export const SPIELRAUM: Record<string, SpielraumDef> = {
  stichtag_feststellung: {
    art: "fest",
    erklaerung:
      "Maßgebend ist der 10. Arbeitstag vor dem Erlass des Wahlausschreibens.",
    bestimmtDurch: durchErlass,
  },
  wahlausschreiben: {
    art: "spaetestens",
    erklaerung:
      "Früher erlassen ist zulässig. Das Datum verschiebt Stichtag, Einreichungs- und Berichtigungsfrist mit.",
  },
  wahlvorschlaege_ende: {
    art: "fest",
    erklaerung: "Genau 12 Arbeitstage nach dem Erlass des Wahlausschreibens.",
    bestimmtDurch: durchErlass,
  },
  maengel_mitteilung: {
    art: "spaetestens",
    erklaerung:
      "Mängel sind unverzüglich mitzuteilen – früher ist zulässig und sinnvoll.",
  },
  berichtigung_ende: {
    art: "fest",
    erklaerung: "3. Arbeitstag nach Ende der Einreichungsfrist.",
    bestimmtDurch: durchErlass,
  },
  auslage_beginn: {
    art: "spaetestens",
    erklaerung:
      "Mindestens ab dem 12. Arbeitstag vor dem Wahltag – früher auslegen ist zulässig und verlängert die Einspruchsfrist.",
  },
  bekanntmachung_vorschlaege: {
    art: "spaetestens",
    erklaerung:
      "Früher ist zulässig, aber erst nach Ablauf der Berichtigungsfrist (und einer Nachfrist).",
  },
  auslage_ende: {
    art: "fest",
    erklaerung:
      "Die Auslage und die Einspruchsfrist enden am 2. Arbeitstag vor dem Wahltag.",
    bestimmtDurch: durchWahltag,
  },
  einspruch_entscheidung: {
    art: "spaetestens",
    erklaerung:
      "Unverzüglich nach Eingang entscheiden; mitgeteilt sein muss alles spätestens am Arbeitstag vor dem Wahltag.",
  },
  konstituierende_sitzung: {
    art: "frei",
    erklaerung: "Für die JAV gesetzlich nicht geregelt – Termin frei wählbar.",
  },
  wv_einladung: {
    art: "spaetestens",
    erklaerung: "Früher einladen ist zulässig.",
  },
  [NACHFRIST.key]: {
    art: "fest",
    erklaerung: "6 Arbeitstage nach Bekanntmachung der Nachfrist.",
    bestimmtDurch: {
      text: "den Tag der Bekanntmachung der Nachfrist",
      pfad: "vorschlaege/nachfrist",
    },
  },
  aushang_ergebnis_ende: {
    art: "mindestens",
    erklaerung: "Mindestens zwei Wochen – länger aushängen ist unschädlich.",
  },
  vernichtung_wahlbriefe: {
    art: "fest",
    erklaerung:
      "Ein Monat nach Bekanntmachung des Ergebnisses bzw. nach Abschluss einer Anfechtung.",
    bestimmtDurch: {
      text: "die Bekanntgabe des Ergebnisses",
      pfad: "ergebnis",
    },
  },
  anfechtung_ende: {
    art: "fest",
    erklaerung: "12 Arbeitstage ab Bekanntgabe des Wahlergebnisses.",
    bestimmtDurch: {
      text: "die Bekanntgabe des Ergebnisses",
      pfad: "ergebnis",
    },
  },
};

/** Spielraum eines Termins; eigene (nicht mitgelieferte) Regeln gelten als „spätestens“. */
export function spielraumFuer(key: string): SpielraumDef {
  return (
    SPIELRAUM[key] ?? {
      art: "spaetestens",
      erklaerung: "Eigene Regel – früher ist zulässig.",
    }
  );
}

export function istVerschiebbar(key: string): boolean {
  return spielraumFuer(key).art !== "fest";
}

export const SPIELRAUM_LABEL: Record<SpielraumArt, string> = {
  fest: "fest",
  spaetestens: "spätestens – früher möglich",
  mindestens: "mindestens – später möglich",
  frei: "frei wählbar",
};

export interface Rahmen {
  /** frühester zulässiger Tag (einschließlich) */
  fruehestens?: IsoDate;
  /** spätester zulässiger Tag (einschließlich) */
  spaetestens?: IsoDate;
  /** Begründung der Grenzen, z. B. „nach Ablauf der Berichtigungsfrist“ */
  gruende: string[];
}

export interface RahmenKontext {
  wahltag: IsoDate;
  /** Letzter Tag der Stimmabgabe bei mehrtägiger Wahl (§ 3 LPVGWO) */
  letzterWahltag?: IsoDate | null;
  /** Gesetzlicher Termin je Regel (berechnet, ohne manuelle Änderungen) */
  gesetzlich: Readonly<Record<string, IsoDate>>;
  /** Tatsächlich geplanter Termin je Regel (mit manuellen Änderungen) */
  geplant: Readonly<Record<string, IsoDate>>;
  /** Spätester zulässiger Erlass des Wahlausschreibens (§ 9 Abs. 1) – unabhängig vom geplanten Erlass */
  spaetesterErlass?: IsoDate;
  /** Tag, an dem der Personalrat den Wahlvorstand bestimmt hat */
  wahlvorstandBestelltAm?: IsoDate;
}

const later = (a?: IsoDate, b?: IsoDate) => (!a ? b : !b ? a : a > b ? a : b);

/** Zulässiger Zeitraum für einen Termin. */
export function terminRahmen(key: string, ctx: RahmenKontext): Rahmen {
  const def = spielraumFuer(key);
  const gesetzlich =
    key === "wahlausschreiben"
      ? (ctx.spaetesterErlass ?? ctx.gesetzlich[key])
      : ctx.gesetzlich[key];
  const gruende: string[] = [];
  let fruehestens: IsoDate | undefined;
  let spaetestens: IsoDate | undefined;

  switch (def.art) {
    case "fest":
      return { fruehestens: gesetzlich, spaetestens: gesetzlich, gruende };
    case "mindestens":
      fruehestens = gesetzlich;
      break;
    case "spaetestens":
      spaetestens = gesetzlich;
      break;
    case "frei":
      break;
  }

  const g = ctx.geplant;
  const nachTag = (iso: IsoDate | undefined) =>
    iso ? addDays(iso, 1) : undefined;
  switch (key) {
    case "wahlausschreiben":
      if (ctx.wahlvorstandBestelltAm) {
        fruehestens = ctx.wahlvorstandBestelltAm;
        gruende.push("nicht vor Bestimmung des Wahlvorstands");
      }
      break;
    case "maengel_mitteilung":
      fruehestens = g.wahlausschreiben;
      if (fruehestens) gruende.push("nicht vor Erlass des Wahlausschreibens");
      break;
    case "auslage_beginn":
      fruehestens = g.wahlausschreiben;
      if (fruehestens) gruende.push("nicht vor Erlass des Wahlausschreibens");
      break;
    case "bekanntmachung_vorschlaege": {
      const ende = later(g.berichtigung_ende, g[NACHFRIST.key]);
      fruehestens = nachTag(ende);
      if (fruehestens)
        gruende.push(
          g[NACHFRIST.key]
            ? "erst nach Ablauf der Berichtigungsfrist und der Nachfrist"
            : "erst nach Ablauf der Berichtigungsfrist",
        );
      break;
    }
    case "einspruch_entscheidung":
      fruehestens = g.auslage_ende;
      if (fruehestens)
        gruende.push("erst wenn die Einspruchsfrist abgelaufen ist");
      break;
    case "konstituierende_sitzung":
      fruehestens = nachTag(
        ctx.letzterWahltag && ctx.letzterWahltag > ctx.wahltag
          ? ctx.letzterWahltag
          : ctx.wahltag,
      );
      gruende.push("nach dem (letzten) Wahltag");
      break;
  }
  if (spaetestens) gruende.push("gesetzlicher spätester Termin");
  if (def.art === "mindestens") gruende.push("gesetzliche Mindestdauer");
  return { fruehestens, spaetestens, gruende };
}

export interface Pruefung {
  /** Verstoß gegen den rechtlichen Rahmen – nicht speicherbar */
  fehler?: string;
  /** Zulässig, aber beachtenswert */
  hinweise: string[];
}

const fmt = (iso: IsoDate) =>
  `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/** Prüft einen geplanten Termin gegen seinen Rahmen. */
export function pruefeTermin(
  key: string,
  datum: IsoDate,
  rahmen: Rahmen,
  opts?: WorkdayOptions,
): Pruefung {
  const hinweise: string[] = [];
  const def = spielraumFuer(key);
  if (def.art === "fest" && rahmen.fruehestens && datum !== rahmen.fruehestens)
    return {
      fehler: `Dieser Termin ist gesetzlich festgelegt (${fmt(rahmen.fruehestens)}). Er ändert sich nur über ${def.bestimmtDurch?.text ?? "seinen Bezugspunkt"}.`,
      hinweise,
    };
  if (rahmen.spaetestens && datum > rahmen.spaetestens)
    return {
      fehler: `Zu spät: spätestens am ${fmt(rahmen.spaetestens)}.`,
      hinweise,
    };
  if (rahmen.fruehestens && datum < rahmen.fruehestens)
    return {
      fehler: `Zu früh: frühestens am ${fmt(rahmen.fruehestens)} (${rahmen.gruende[0] ?? "Bezugspunkt"}).`,
      hinweise,
    };
  if (!isWorkday(datum, opts))
    hinweise.push(
      "Der Tag ist kein Arbeitstag (§ 55 LPVGWO) – Aushänge und Mitteilungen werden dann oft nicht wahrgenommen.",
    );
  return { hinweise };
}
