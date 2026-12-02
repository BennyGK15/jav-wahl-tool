/**
 * Annahme bzw. Ablehnung der Wahl und Eintritt von Ersatzmitgliedern – reine Funktionen.
 *
 * Die LPVGWO regelt nur die Benachrichtigung der Gewählten (§ 30) – keine Frist und keine Folgen einer
 * Ablehnung. Wer an die Stelle tritt, folgt aus § 27 LPVG (für die JAV über die Verweisung in § 62 LPVG):
 * - Verhältniswahl: die nicht gewählten Bewerber derselben Vorschlagsliste der Reihe nach (Abs. 2 Satz 1),
 * - Mehrheitswahl: der nicht Gewählte mit der nächsthöheren Stimmenzahl (Abs. 2 Satz 2).
 */

export interface Eintrag {
  candidateId: string;
  nominationId: string;
  ergebnis: "gewaehlt" | "ersatz" | "nicht_gewaehlt";
  /** Reihenfolge innerhalb von „gewählt“ bzw. „Ersatz“ */
  rang: number | null;
  annahme: "angenommen" | "abgelehnt" | null;
  /** Für wen dieses Ersatzmitglied eingetreten ist */
  eingetretenFuer: string | null;
}

/** Aktuelle Mitglieder: Gewählte und eingetretene Ersatzmitglieder, die nicht abgelehnt haben. */
export function aktuelleMitglieder(eintraege: readonly Eintrag[]): Eintrag[] {
  return eintraege.filter(
    (e) =>
      (e.ergebnis === "gewaehlt" || e.eingetretenFuer) &&
      e.annahme !== "abgelehnt",
  );
}

/** Personen, die die Wahl abgelehnt haben und für die noch niemand eingetreten ist. */
export function offeneNachfolge(eintraege: readonly Eintrag[]): Eintrag[] {
  const ersetzt = new Set(
    eintraege.map((e) => e.eingetretenFuer).filter(Boolean),
  );
  return eintraege.filter(
    (e) =>
      (e.ergebnis === "gewaehlt" || e.eingetretenFuer) &&
      e.annahme === "abgelehnt" &&
      !ersetzt.has(e.candidateId),
  );
}

/**
 * Nächstes Ersatzmitglied für eine ausscheidende Person. Ersatzmitglieder, die bereits eingetreten sind
 * oder abgelehnt haben, werden übersprungen. null = kein Ersatzmitglied (mehr) vorhanden.
 */
export function naechstesErsatzmitglied(
  eintraege: readonly Eintrag[],
  fuer: string,
  wahlverfahren: "verhaeltnis" | "mehrheit",
): Eintrag | null {
  const person = eintraege.find((e) => e.candidateId === fuer);
  if (!person) return null;
  const kandidaten = eintraege
    .filter(
      (e) =>
        e.ergebnis === "ersatz" &&
        !e.eingetretenFuer &&
        e.annahme !== "abgelehnt" &&
        (wahlverfahren === "mehrheit" ||
          e.nominationId === person.nominationId),
    )
    .sort((a, b) => (a.rang ?? Infinity) - (b.rang ?? Infinity));
  return kandidaten[0] ?? null;
}
