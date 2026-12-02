import { describe, expect, it } from "vitest";
import {
  angabenVollstaendig,
  angabenStand,
  aufgabenStatus,
  einreichungStatus,
} from "./datenschutz";

describe("Einreichung der Datenschutz-Unterlagen", () => {
  it("ohne Einreichung offen", () => {
    expect(einreichungStatus(null, new Date())).toEqual({ art: "offen" });
  });
  it("eingereicht, solange die Angaben danach nicht geändert wurden", () => {
    const s = einreichungStatus(
      { eingereichtAm: "2026-11-24T10:00:00.000Z", von: "u1", anmerkung: "" },
      new Date("2026-11-24T09:59:00.000Z"),
    );
    expect(s.art).toBe("eingereicht");
    if (s.art !== "offen") {
      expect(s.von).toBe("u1");
      expect(s.anmerkung).toBeNull();
    }
  });
  it("geändert, wenn die Angaben nach der Einreichung gespeichert wurden", () => {
    const s = einreichungStatus(
      { eingereichtAm: "2026-11-24T10:00:00.000Z", anmerkung: "passt" },
      new Date("2026-11-24T10:05:00.000Z"),
    );
    expect(s.art).toBe("geaendert");
    if (s.art !== "offen") expect(s.anmerkung).toBe("passt");
  });
  it("aktuelle Einreichung erledigt die Abstimmung der Folgenabschätzung", () => {
    const dsfa = (eingereicht: boolean, stand = {}) =>
      aufgabenStatus({}, stand, eingereicht).find((x) => x.key === "dsfa")!;
    expect(dsfa(false).erledigt).toBe(false);
    expect(dsfa(true)).toMatchObject({
      erledigt: true,
      durchEinreichung: true,
    });
    expect(
      dsfa(false, { dsfa: { erledigtAm: "2026-11-24T10:00:00.000Z" } }),
    ).toMatchObject({ erledigt: true, durchEinreichung: false });
    expect(
      aufgabenStatus({}, {}, true).find((x) => x.key === "personalrat")!
        .erledigt,
    ).toBe(false);
  });
  it("Pflichtangaben ohne Vorgabe müssen ausgefüllt sein", () => {
    expect(angabenVollstaendig({})).toBe(false);
    expect(
      angabenVollstaendig({
        verantwortlicheStelle: "a",
        anschrift: "b",
        leitung: "c",
        ansprechperson: "d",
        dsbName: "e",
        dsbKontakt: "f",
      }),
    ).toBe(true);
  });
});

describe("Einreichung mit gespeichertem Stand", () => {
  const angaben = {
    verantwortlicheStelle: "Stadt Musterstadt",
    anschrift: "Marktplatz 1",
  };
  const e = {
    eingereichtAm: "2026-12-01T10:00:00.000Z",
    stand: angabenStand(angaben),
  };
  const spaeter = new Date("2026-12-02T10:00:00.000Z");

  it("bloßes erneutes Speichern ändert nichts", () => {
    expect(einreichungStatus(e, spaeter, { ...angaben }).art).toBe(
      "eingereicht",
    );
  });
  it("Reihenfolge und Leerzeichen spielen keine Rolle", () => {
    expect(
      einreichungStatus(e, spaeter, {
        anschrift: " Marktplatz 1 ",
        verantwortlicheStelle: "Stadt Musterstadt",
      }).art,
    ).toBe("eingereicht");
  });
  it("eine inhaltliche Änderung verlangt erneute Einreichung", () => {
    expect(
      einreichungStatus(e, spaeter, { ...angaben, anschrift: "Rathaus 2" }).art,
    ).toBe("geaendert");
  });
  it("ältere Einreichungen ohne Stand: Zeitpunkt entscheidet", () => {
    expect(
      einreichungStatus({ eingereichtAm: e.eingereichtAm }, spaeter, angaben)
        .art,
    ).toBe("geaendert");
  });
});
