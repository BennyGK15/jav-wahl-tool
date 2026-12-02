import { describe, expect, it } from "vitest";
import {
  aktuelleMitglieder,
  naechstesErsatzmitglied,
  offeneNachfolge,
  type Eintrag,
} from "./nachruecken";

const e = (
  candidateId: string,
  nominationId: string,
  ergebnis: Eintrag["ergebnis"],
  rang: number | null,
  extra: Partial<Eintrag> = {},
): Eintrag => ({
  candidateId,
  nominationId,
  ergebnis,
  rang,
  annahme: null,
  eingetretenFuer: null,
  ...extra,
});

const liste: Eintrag[] = [
  e("a1", "A", "gewaehlt", 1),
  e("b1", "B", "gewaehlt", 2),
  e("a2", "A", "ersatz", 1),
  e("b2", "B", "ersatz", 2),
  e("a3", "A", "ersatz", 3),
];

describe("Nachrücken (§ 27 LPVG)", () => {
  it("Verhältniswahl: nächster derselben Liste", () => {
    expect(
      naechstesErsatzmitglied(liste, "a1", "verhaeltnis")?.candidateId,
    ).toBe("a2");
    expect(
      naechstesErsatzmitglied(liste, "b1", "verhaeltnis")?.candidateId,
    ).toBe("b2");
  });
  it("Mehrheitswahl: nächsthöhere Stimmenzahl, listenunabhängig", () => {
    expect(naechstesErsatzmitglied(liste, "b1", "mehrheit")?.candidateId).toBe(
      "a2",
    );
  });
  it("überspringt Eingetretene und Ablehnende", () => {
    const l = liste.map((x) =>
      x.candidateId === "a2" ? { ...x, annahme: "abgelehnt" as const } : x,
    );
    expect(naechstesErsatzmitglied(l, "a1", "verhaeltnis")?.candidateId).toBe(
      "a3",
    );
    const l2 = liste.map((x) =>
      x.candidateId === "b2" ? { ...x, eingetretenFuer: "x" } : x,
    );
    expect(naechstesErsatzmitglied(l2, "b1", "verhaeltnis")).toBeNull();
  });
  it("aktuelle Mitglieder und offene Nachfolge", () => {
    const l = liste.map((x) =>
      x.candidateId === "a1"
        ? { ...x, annahme: "abgelehnt" as const }
        : x.candidateId === "a2"
          ? { ...x, eingetretenFuer: "a1" }
          : x,
    );
    expect(
      aktuelleMitglieder(l)
        .map((x) => x.candidateId)
        .sort(),
    ).toEqual(["a2", "b1"]);
    expect(offeneNachfolge(l)).toEqual([]);
    const ohne = liste.map((x) =>
      x.candidateId === "b1" ? { ...x, annahme: "abgelehnt" as const } : x,
    );
    expect(offeneNachfolge(ohne).map((x) => x.candidateId)).toEqual(["b1"]);
  });
});
