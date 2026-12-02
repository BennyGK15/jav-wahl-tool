import { describe, expect, it } from "vitest";
import {
  briefwahlSchritt,
  parseUrnenprotokoll,
  urneVerschlossen,
  vernichtungZurueckgewiesen,
  ZURUECKWEISUNG_KEYS,
} from "./briefwahl";

const leer = {
  versandt: false,
  eingegangen: false,
  stimmabgabe: null,
  zurueckgewiesen: false,
  anschrift: false,
} as const;

describe("Briefwahl-Schritte", () => {
  it("führt vom Antrag bis zur Stimmabgabe", () => {
    expect(briefwahlSchritt(leer)).toBe("anschrift");
    expect(briefwahlSchritt({ ...leer, anschrift: true })).toBe("versand");
    expect(briefwahlSchritt({ ...leer, versandt: true })).toBe("eingang");
    expect(
      briefwahlSchritt({ ...leer, versandt: true, eingegangen: true }),
    ).toBe("pruefung");
    expect(
      briefwahlSchritt({ ...leer, eingegangen: true, stimmabgabe: "brief" }),
    ).toBe("zugelassen");
    expect(
      briefwahlSchritt({ ...leer, eingegangen: true, zurueckgewiesen: true }),
    ).toBe("zurueckgewiesen");
  });
  it("Stimmabgabe an der Urne geht vor", () => {
    expect(
      briefwahlSchritt({ ...leer, versandt: true, stimmabgabe: "urne" }),
    ).toBe("urne");
  });
  it("kennt die sechs Zurückweisungsgründe des § 23 LPVGWO", () => {
    expect(ZURUECKWEISUNG_KEYS).toHaveLength(6);
  });
});

describe("Vernichtung zurückgewiesener Wahlbriefe (ein Monat)", () => {
  it("gleicher Tag im Folgemonat", () => {
    expect(vernichtungZurueckgewiesen("2027-01-15")).toBe("2027-02-15");
  });
  it("Monatsende bei kürzerem Folgemonat (§ 188 Abs. 3 BGB)", () => {
    expect(vernichtungZurueckgewiesen("2027-01-31")).toBe("2027-02-28");
    expect(vernichtungZurueckgewiesen("2028-01-31")).toBe("2028-02-29");
  });
  it("Jahreswechsel", () => {
    expect(vernichtungZurueckgewiesen("2026-12-10")).toBe("2027-01-10");
  });
});

describe("Urnenprotokoll", () => {
  it("verschlossen, solange keine Prüfung folgt", () => {
    const p = parseUrnenprotokoll([
      { art: "verschlossen", am: "2027-01-12T16:00:00Z" },
    ]);
    expect(urneVerschlossen(p)).toBe(true);
    expect(
      urneVerschlossen([
        ...p,
        { art: "geprueft", am: "2027-01-13T07:00:00Z", unversehrt: true },
      ]),
    ).toBe(false);
  });
  it("verwirft ungültige Daten", () => {
    expect(parseUrnenprotokoll("kaputt")).toEqual([]);
    expect(parseUrnenprotokoll(null)).toEqual([]);
  });
});
