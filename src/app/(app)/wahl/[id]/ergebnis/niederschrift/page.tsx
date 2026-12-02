import { notFound } from "next/navigation";
import { NochNichtVerfuegbar } from "@/components/noch-nicht-verfuegbar";
import { DruckRahmen } from "@/components/druck-rahmen";
import { ErgebnisTabellen } from "@/components/ergebnis-tabellen";
import { writeAudit } from "@/lib/audit";
import { formatBerlinDateTime, fromDbDate, todayBerlin } from "@/lib/dates";
import { hasPermission } from "@/lib/rbac";
import { requireSession } from "@/lib/session";
import { formatIsoDate } from "@/lib/utils";
import { formatWahltage } from "@/lib/planung";
import { parseAngaben } from "@/lib/wahlausschreiben";
import { loadErgebnis, wahlvorstandNamen } from "@/server/ergebnis";
import {
  parseUrnenprotokoll,
  ZURUECKWEISUNG,
  type Zurueckweisung,
} from "@/lib/briefwahl";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Wahlniederschrift" };

export default async function NiederschriftPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  if (!hasPermission(session.user.role, "voters.edit")) notFound();
  const { id } = await params;
  const d = await loadErgebnis(id).catch(() => null);
  if (!d) notFound();
  if (!d.result) {
    return (
      <NochNichtVerfuegbar
        titel="Wahlniederschrift"
        text="Die Wahlniederschrift (§ 29 LPVGWO) entsteht aus dem Wahlergebnis. Sie ist verfügbar, sobald nach dem Wahltag auf der Seite „Ergebnis“ die Auszählung erfasst ist."
        ziel={{ href: `/wahl/${id}/ergebnis`, label: "Zum Ergebnis" }}
      />
    );
  }
  const r = d.result;
  const a = parseAngaben(d.election.wahlausschreibenAngaben);
  const vorstand = await wahlvorstandNamen(id);
  const briefwaehler = await prisma.voter.findMany({
    where: {
      electionId: id,
      wahlberechtigt: true,
      briefwahlBeantragtAm: { not: null },
    },
    select: {
      briefwahlArt: true,
      briefwahlVersandtAm: true,
      briefwahlEingangAm: true,
      wahlbriefGeprueftAm: true,
      wahlbriefZurueckgewiesen: true,
      stimmabgabeArt: true,
    },
  });
  const zurueck = new Map<Zurueckweisung, number>();
  for (const v of briefwaehler)
    if (v.wahlbriefZurueckgewiesen)
      zurueck.set(
        v.wahlbriefZurueckgewiesen,
        (zurueck.get(v.wahlbriefZurueckgewiesen) ?? 0) + 1,
      );
  const zurueckGesamt = [...zurueck.values()].reduce((x, y) => x + y, 0);
  const urne = parseUrnenprotokoll(d.election.urnenprotokoll);
  const losNamen = d.losReihenfolge.map((x) =>
    d.wahlverfahren === "verhaeltnis"
      ? (d.nominations.find((n) => n.id === x)?.kennwort ?? "Wahlvorschlag")
      : (d.bewerber.get(x)?.name ?? "?"),
  );
  await writeAudit({
    userId: session.user.id,
    action: "result.minutes.generated",
    objectType: "election",
    objectId: id,
  });

  const zeile = (k: string, v: string | number) => (
    <tr className="border-b">
      <td className="py-1 pr-4">{k}</td>
      <td className="py-1 text-right tabular-nums">{v}</td>
    </tr>
  );

  return (
    <DruckRahmen
      zurueck={{ href: `/wahl/${id}/ergebnis`, label: "Ergebnis" }}
      titel="Niederschrift"
      kopf={{
        dienststelle: d.election.dienststelle,
        art: "Wahlniederschrift",
        datum: `Stand: ${formatIsoDate(todayBerlin())}`,
      }}
      entwurf={!d.festgestellt}
      hinweis="Muster – Pflichtinhalte nach § 29 und § 39 bzw. § 43 LPVGWO prüfen und ergänzen."
    >
      <article className="grid gap-5 text-sm">
        <header className="text-center">
          <h1 className="text-xl font-bold">Wahlniederschrift</h1>
          <p>über die Wahl der Jugend- und Auszubildendenvertretung</p>
          <p className="mt-1">Dienststelle: {d.election.dienststelle}</p>
        </header>

        <section className="grid gap-1">
          <p>
            Wahltag:{" "}
            <strong>
              {formatWahltage(
                fromDbDate(d.election.wahltag),
                d.election.letzterWahltag
                  ? fromDbDate(d.election.letzterWahltag)
                  : null,
              )}
            </strong>
            {a.wahlzeitVon && a.wahlzeitBis && (
              <>
                , Wahlzeit {a.wahlzeitVon}–{a.wahlzeitBis} Uhr
              </>
            )}
            {a.wahlraum && <>, Wahlraum {a.wahlraum}</>}
          </p>
          <p>
            Öffentliche Stimmenauszählung:{" "}
            {a.auszaehlungZeit ? `${a.auszaehlungZeit} Uhr` : "____ Uhr"},{" "}
            {a.auszaehlungOrt ?? "________________"}
          </p>
          <p>
            Verfahren:{" "}
            {d.election.verfahren === "wahlversammlung"
              ? "Wahlversammlung, "
              : ""}
            {d.wahlverfahren === "verhaeltnis"
              ? "Verhältniswahl (Höchstzahlverfahren nach d'Hondt)"
              : "Mehrheitswahl"}{" "}
            · zu wählen: {d.sitze} {d.sitze === 1 ? "Mitglied" : "Mitglieder"}
          </p>
        </section>

        <section>
          <h2 className="mb-1 font-semibold">
            Anwesende Mitglieder des Wahlvorstands
          </h2>
          <ul className="grid gap-1">
            {vorstand.map((m) => (
              <li key={m.name}>
                ☐ {m.name} ({m.rolle})
              </li>
            ))}
            <li>☐ ________________________</li>
          </ul>
        </section>

        <section>
          <h2 className="mb-1 font-semibold">Zahlen</h2>
          <table className="w-full max-w-md border-collapse">
            <tbody>
              {zeile(
                "Wahlberechtigte laut Wählerverzeichnis",
                d.wahlberechtigte,
              )}
              {zeile(
                "Stimmabgaben laut Vermerk im Wählerverzeichnis",
                d.vermerkt,
              )}
              {zeile("davon schriftliche Stimmabgabe (Briefwahl)", d.brief)}
              {zeile("Abgegebene Stimmzettel", r.stimmzettelGesamt)}
              {zeile("gültige Stimmzettel", r.stimmzettelGueltig)}
              {zeile("ungültige Stimmzettel", r.stimmzettelUngueltig)}
              {r.stimmenUngueltig != null &&
                zeile(
                  "ungültige Stimmen auf gültigen Stimmzetteln",
                  r.stimmenUngueltig,
                )}
            </tbody>
          </table>
        </section>

        {briefwaehler.length > 0 && (
          <section>
            <h2 className="mb-1 font-semibold">Briefwahl (§§ 23–25 LPVGWO)</h2>
            <table className="w-full max-w-md border-collapse">
              <tbody>
                {zeile(
                  "Briefwahl auf Antrag",
                  briefwaehler.filter(
                    (v) => !v.briefwahlArt || v.briefwahlArt === "antrag",
                  ).length,
                )}
                {briefwaehler.some((v) => v.briefwahlArt === "aussenstelle") &&
                  zeile(
                    "Briefwahl angeordnet (§ 24, Außenstellen)",
                    briefwaehler.filter(
                      (v) => v.briefwahlArt === "aussenstelle",
                    ).length,
                  )}
                {briefwaehler.some((v) => v.briefwahlArt === "ausserhalb") &&
                  zeile(
                    "Briefwahl angeordnet (§ 25)",
                    briefwaehler.filter((v) => v.briefwahlArt === "ausserhalb")
                      .length,
                  )}
                {zeile(
                  "Unterlagen ausgehändigt bzw. versandt",
                  briefwaehler.filter((v) => v.briefwahlVersandtAm).length,
                )}
                {zeile(
                  "eingegangene Wahlbriefe",
                  briefwaehler.filter((v) => v.briefwahlEingangAm).length,
                )}
                {zeile(
                  "davon zugelassen und ungeöffnet in die Urne",
                  briefwaehler.filter(
                    (v) => v.wahlbriefGeprueftAm && !v.wahlbriefZurueckgewiesen,
                  ).length,
                )}
                {zeile("davon zurückgewiesen", zurueckGesamt)}
              </tbody>
            </table>
            {zurueckGesamt > 0 && (
              <>
                <ul className="mt-1 list-disc pl-5">
                  {[...zurueck.entries()].map(([g, n]) => (
                    <li key={g}>
                      {n} × {ZURUECKWEISUNG[g]}
                    </li>
                  ))}
                </ul>
                <p className="mt-1">
                  Die zurückgewiesenen Wahlbriefe sind ausgesondert, versiegelt
                  und dieser Niederschrift als Anlage beigefügt; eine
                  Stimmabgabe liegt bei ihnen nicht vor (§ 23 LPVGWO).
                </p>
              </>
            )}
          </section>
        )}

        {urne.length > 0 && (
          <section>
            <h2 className="mb-1 font-semibold">
              Verschluss der Wahlurne (§ 22 Abs. 5 LPVGWO)
            </h2>
            <ul className="grid gap-0.5">
              {urne.map((e, i) => (
                <li key={i}>
                  {formatBerlinDateTime(new Date(e.am))}:{" "}
                  {e.art === "verschlossen"
                    ? "Urne verschlossen"
                    : e.unversehrt
                      ? "Verschluss geprüft – unversehrt"
                      : "Verschluss geprüft – NICHT unversehrt"}
                  {e.von && ` (${e.von})`}
                  {e.bemerkung && ` – ${e.bemerkung}`}
                </li>
              ))}
            </ul>
          </section>
        )}

        <ErgebnisTabellen d={d} mitHoechstzahlen />

        {losNamen.length > 0 && (
          <section>
            <h2 className="mb-1 font-semibold">Losentscheid</h2>
            <p>
              Bei Stimmengleichheit wurde durch Los entschieden. Gezogene
              Reihenfolge: {losNamen.join(" vor ")}.
            </p>
          </section>
        )}

        <section>
          <h2 className="mb-1 font-semibold">Besondere Vorkommnisse</h2>
          <p className="whitespace-pre-line">{r.vorkommnisse || "Keine."}</p>
        </section>

        <p>
          {d.festgestellt && r.festgestelltAm
            ? `Das Wahlergebnis wurde am ${formatBerlinDateTime(r.festgestelltAm)} Uhr festgestellt.`
            : "Das Wahlergebnis ist noch nicht festgestellt."}
        </p>

        <footer className="unterschrift mt-8 grid grid-cols-3 gap-6 text-xs">
          {["Vorsitz", "Mitglied", "Mitglied"].map((r2, i) => (
            <span key={i} className="border-t pt-1">
              {r2}
            </span>
          ))}
        </footer>
      </article>
    </DruckRahmen>
  );
}
