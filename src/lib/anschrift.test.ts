import { describe, expect, it } from "vitest";
import {
  anschriftSchema,
  anschriftZeilen,
  BRIEF_MASSE,
  briefForm,
  parseAnschrift,
} from "./anschrift";

describe("Anschrift", () => {
  it("prüft Pflichtfelder und Postleitzahl", () => {
    expect(
      anschriftSchema.safeParse({
        strasse: "Marktplatz 1",
        plz: "70173",
        ort: "Stuttgart",
      }).success,
    ).toBe(true);
    expect(
      anschriftSchema.safeParse({ strasse: "", plz: "70173", ort: "Stuttgart" })
        .success,
    ).toBe(false);
    expect(
      anschriftSchema.safeParse({ strasse: "A 1", plz: "7!", ort: "X" })
        .success,
    ).toBe(false);
  });

  it("baut die Zeilen der Anschriftzone ohne Leerzeilen, Land in Großbuchstaben", () => {
    expect(
      anschriftZeilen("Lea Muster", {
        zusatz: "c/o Familie Beispiel",
        strasse: "Hauptstraße 5",
        plz: "8001",
        ort: "Zürich",
        land: "Schweiz",
      }),
    ).toEqual([
      "Lea Muster",
      "c/o Familie Beispiel",
      "Hauptstraße 5",
      "8001 Zürich",
      "SCHWEIZ",
    ]);
    expect(
      anschriftZeilen("Lea Muster", {
        strasse: "Hauptstraße 5",
        plz: "70173",
        ort: "Stuttgart",
      }),
    ).toHaveLength(3);
  });

  it("liest gespeicherte Anschriften robust", () => {
    expect(parseAnschrift(null)).toBeNull();
    expect(parseAnschrift("kein json")).toBeNull();
    expect(parseAnschrift('{"strasse":"A 1"}')).toBeNull();
    expect(
      parseAnschrift('{"strasse":"A 1","plz":"12345","ort":"B"}')?.ort,
    ).toBe("B");
  });
});

describe("Fensterbrief nach DIN 5008", () => {
  it("Form B: Anschriftfeld 45 mm, Faltmarken 105/210 mm, Lochmarke 148,5 mm", () => {
    const b = BRIEF_MASSE.b;
    expect(b.anschriftOben).toBe(45);
    expect(b.falz).toEqual([105, 210]);
    expect(b.loch).toBe(148.5);
    // Anschriftfeld liegt im obersten Drittel – sichtbar im Fenster eines DIN-lang-Umschlags
    expect(b.anschriftOben + b.anschriftHoehe).toBeLessThanOrEqual(b.falz[0]);
  });

  it("Form A: Anschriftfeld 27 mm, Faltmarken 87/192 mm", () => {
    const a = BRIEF_MASSE.a;
    expect(a.anschriftOben).toBe(27);
    expect(a.falz).toEqual([87, 192]);
    expect(a.anschriftOben + a.anschriftHoehe).toBeLessThanOrEqual(a.falz[0]);
  });

  it("nimmt Form B als Standard", () => {
    expect(briefForm(undefined)).toBe("b");
    expect(briefForm("a")).toBe("a");
    expect(briefForm("x")).toBe("b");
  });
});
