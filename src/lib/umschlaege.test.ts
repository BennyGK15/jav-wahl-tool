import { describe, expect, it } from "vitest";
import { zeilenAusEinzeiler } from "./anschrift";
import {
  BOEGEN,
  erklaerungPasst,
  FORMATE,
  inBoegen,
  passtHinein,
  pruefeSatz,
  SAETZE,
} from "./umschlaege";

describe("Umschläge ineinander", () => {
  it("kennt die üblichen Passungen", () => {
    expect(passtHinein(FORMATE.c5, FORMATE.c4)).toBe(true);
    expect(passtHinein(FORMATE.c6, FORMATE.c5)).toBe(true);
    expect(passtHinein(FORMATE.dl, FORMATE.c5)).toBe(true);
    expect(passtHinein(FORMATE.c7, FORMATE.c6)).toBe(true);
    // C6 ist 114 mm hoch, DIN lang nur 110 mm
    expect(passtHinein(FORMATE.c6, FORMATE.dl)).toBe(false);
    expect(passtHinein(FORMATE.c4, FORMATE.c5)).toBe(false);
  });

  it("die empfohlenen Sätze für C4 und C5 passen", () => {
    for (const k of ["c4", "c5"] as const) {
      const s = SAETZE[k];
      expect(
        pruefeSatz(
          FORMATE[s.versand],
          FORMATE[s.wahlbrief],
          FORMATE[s.stimmzettel],
        ).ok,
      ).toBe(true);
    }
  });

  it("warnt bei DIN lang als Versandumschlag", () => {
    const s = SAETZE.dl;
    const p = pruefeSatz(
      FORMATE[s.versand],
      FORMATE[s.wahlbrief],
      FORMATE[s.stimmzettel],
    );
    expect(p.ok).toBe(false);
    expect(erklaerungPasst(FORMATE.c7)).toBe(false);
  });
});

describe("Aufkleberbögen", () => {
  it("passen auf A4", () => {
    const a6 = BOEGEN.a6;
    expect(a6.breite * a6.spalten).toBeLessThanOrEqual(297);
    expect(a6.hoehe * a6.zeilen).toBeLessThanOrEqual(210);
    const a7 = BOEGEN.a7;
    expect(a7.breite * a7.spalten).toBeLessThanOrEqual(210);
    expect(a7.hoehe * a7.zeilen).toBeLessThanOrEqual(297);
  });
  it("teilt in Bögen", () => {
    expect(inBoegen([1, 2, 3, 4, 5], 4)).toEqual([[1, 2, 3, 4], [5]]);
  });
});

describe("Anschrift des Wahlvorstands aus einer Zeile", () => {
  it("trennt an Mittelpunkt und an Komma vor der PLZ", () => {
    expect(
      zeilenAusEinzeiler("Wahlvorstand JAV · Marktplatz 1 · 12345 Musterstadt"),
    ).toEqual(["Wahlvorstand JAV", "Marktplatz 1", "12345 Musterstadt"]);
    expect(zeilenAusEinzeiler("Marktplatz 1, 12345 Musterstadt")).toEqual([
      "Marktplatz 1",
      "12345 Musterstadt",
    ]);
    expect(zeilenAusEinzeiler(undefined)).toEqual([]);
  });
});
