import { describe, expect, it } from "vitest";
import { computeSchedule, rulesFor } from "./fristen";
import {
  beteiligungsFenster,
  dienstschlussAm,
  erlassVorschlag,
  formatWahltage,
  pruefeLetzterWahltag,
  ueberschneidungen,
  wahltage,
} from "./planung";

const WAHLTAG = "2027-01-20"; // Mittwoch
const WEIHNACHTEN = {
  von: "2026-12-24",
  bis: "2027-01-06",
  bezeichnung: "Weihnachten und Neujahr",
};

describe("Dienstschluss je Tag (§ 55 Abs. 2 LPVGWO)", () => {
  const ds = { dienstschluss: "16:00", dienstschlussFreitag: "12:00" };
  it("nimmt freitags den Freitags-Dienstschluss", () => {
    expect(dienstschlussAm(ds, "2026-12-04")).toBe("12:00"); // Freitag
    expect(dienstschlussAm(ds, "2026-12-03")).toBe("16:00"); // Donnerstag
  });
  it("fällt ohne Freitagsangabe auf den allgemeinen Dienstschluss zurück", () => {
    expect(dienstschlussAm({ dienstschluss: "16:00" }, "2026-12-04")).toBe(
      "16:00",
    );
  });
});

describe("Mehrtägige Wahl (§ 3 LPVGWO)", () => {
  it("erlaubt höchstens vier aufeinanderfolgende Tage", () => {
    expect(pruefeLetzterWahltag(WAHLTAG, "2027-01-23")).toBeUndefined();
    expect(pruefeLetzterWahltag(WAHLTAG, "2027-01-24")).toMatch(/vier/);
    expect(pruefeLetzterWahltag(WAHLTAG, "2027-01-19")).toMatch(/nicht vor/);
    expect(pruefeLetzterWahltag(WAHLTAG, null)).toBeUndefined();
  });
  it("listet und formatiert die Wahltage", () => {
    expect(wahltage(WAHLTAG, "2027-01-22")).toEqual([
      "2027-01-20",
      "2027-01-21",
      "2027-01-22",
    ]);
    expect(formatWahltage(WAHLTAG, "2027-01-22")).toMatch(/ bis /);
    expect(formatWahltage(WAHLTAG, null)).not.toMatch(/ bis /);
  });
});

describe("Abwesenheiten und Fristen", () => {
  it("findet Überschneidungen der Einreichungsfrist mit Weihnachten", () => {
    // Wahltag 15.02.2027 (Planspiel), Erlass Mo 14.12.2026
    const geplant = Object.fromEntries(
      computeSchedule("2027-02-15", undefined, {
        wahlausschreibenAm: "2026-12-14",
      }).map((e) => [e.key, e.date]),
    );
    const k = ueberschneidungen(
      beteiligungsFenster(geplant, "2027-02-15", null),
      [WEIHNACHTEN],
    );
    const einreichung = k.find((x) => x.fenster.key === "einreichung");
    // 28.–30.12. und 4.–5.1. sind Arbeitstage im Zeitraum (24./31.12., Feiertage, 6.1. nicht)
    expect(einreichung?.betroffen).toBe(5);
    expect(einreichung?.gesamt).toBeGreaterThan(5);
  });

  it("schlägt ein früheres Erlassdatum vor, damit die Fristen vor Weihnachten enden", () => {
    // Wahltag 05.02.2027 → spätester Erlass Fr 04.12.2026 → Berichtigungsfrist bis 29.12. (2 Tage im Urlaub)
    const v = erlassVorschlag({
      wahltag: "2027-02-05",
      rules: rulesFor("regulaer"),
      aktuell: "2026-12-04",
      fruehestens: "2026-11-02",
      spaetestens: "2026-12-04",
      zeitraeume: [WEIHNACHTEN],
      dienstschluss: { dienstschluss: "16:00" },
    });
    expect(v?.datum).toBe("2026-12-02");
    expect(v?.betroffen).toBe(0);
  });

  it("macht keinen Vorschlag, wenn der Plan schon passt", () => {
    const v = erlassVorschlag({
      wahltag: WAHLTAG,
      rules: rulesFor("regulaer"),
      aktuell: "2026-11-20",
      fruehestens: "2026-11-02",
      spaetestens: "2026-11-20",
      zeitraeume: [WEIHNACHTEN],
      dienstschluss: { dienstschluss: "16:00" },
    });
    expect(v).toBeNull();
  });

  it("vermeidet Fristenden an Freitagen mit frühem Dienstschluss", () => {
    const ds = { dienstschluss: "16:00", dienstschlussFreitag: "12:00" };
    // Erlass Mi 18.11.2026 → Einreichungsfrist endet Fr 04.12.; Erlass Do 19.11. → Mo 07.12. / Do 10.12.
    const v = erlassVorschlag({
      wahltag: WAHLTAG,
      rules: rulesFor("regulaer"),
      aktuell: "2026-11-18",
      fruehestens: "2026-11-02",
      spaetestens: "2026-11-20",
      zeitraeume: [],
      dienstschluss: ds,
    });
    expect(v?.datum).toBe("2026-11-19");
    expect(v!.freitagsende).toBe(false);
    expect(v!.gruende.join(" ")).toMatch(/Freitag/);
  });
});
