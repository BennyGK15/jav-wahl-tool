import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  BRIEFWAHL_ART,
  briefwahlSchritt,
  SCHRITT_LABEL,
  ZURUECKWEISUNG,
  type BriefwahlArt,
} from "@/lib/briefwahl";
import { formatBerlinDateTime, fromDbDate, todayBerlin } from "@/lib/dates";
import { formatWahltage, letzterTag, wahltage } from "@/lib/planung";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/rbac";
import { requireSession } from "@/lib/session";
import { cn, formatIsoDate } from "@/lib/utils";
import {
  briefwahlAufhebenAction,
  eingangAction,
  pruefungZuruecknehmenAction,
  versandAction,
} from "./actions";
import { AnordnenForm, AntragForm, PruefenForm } from "./forms";

export const metadata = { title: "Briefwahl" };

const zeit = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  day: "2-digit",
  month: "2-digit",
});

/**
 * Briefwahl an einem Ort: erfassen (Antrag oder Anordnung), Anschriften, Unterlagen und Umschläge
 * drucken, Versand und Eingang vermerken, Wahlbriefe prüfen (§§ 23–25 LPVGWO).
 */
export default async function BriefwahlPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const session = await requireSession();
  const role = session.user.role;
  if (!hasPermission(role, "voters.edit")) notFound();
  const canManage = hasPermission(role, "election.manage");
  const { id } = await params;
  const election = await prisma.election.findUnique({
    where: { id },
    include: { result: { select: { festgestelltAm: true } } },
  });
  if (!election) notFound();
  const festgestellt = Boolean(election.result?.festgestelltAm);

  const alle = await prisma.voter.findMany({
    where: { electionId: id, wahlberechtigt: true },
    orderBy: [{ nachname: "asc" }, { vorname: "asc" }],
    select: {
      id: true,
      lfdNr: true,
      nachname: true,
      vorname: true,
      organisationseinheit: true,
      votedAt: true,
      stimmabgabeArt: true,
      briefwahlArt: true,
      briefwahlBeantragtAm: true,
      briefwahlVersandtAm: true,
      briefwahlEingangAm: true,
      wahlbriefGeprueftAm: true,
      wahlbriefZurueckgewiesen: true,
      anschriftEnc: true,
    },
  });
  const brief = alle.filter((v) => v.briefwahlBeantragtAm);
  const ohne = alle.filter((v) => !v.briefwahlBeantragtAm && !v.votedAt);
  const oes = [
    ...ohne
      .reduce((m, v) => {
        if (v.organisationseinheit)
          m.set(
            v.organisationseinheit,
            (m.get(v.organisationseinheit) ?? 0) + 1,
          );
        return m;
      }, new Map<string, number>())
      .entries(),
  ]
    .map(([name, anzahl]) => ({ name, anzahl }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const personLabel = (v: (typeof alle)[number]) =>
    `${v.nachname}, ${v.vorname} (Nr. ${v.lfdNr}${v.organisationseinheit ? `, ${v.organisationseinheit}` : ""})`;

  const wahltag = fromDbDate(election.wahltag);
  const letzter = election.letzterWahltag
    ? fromDbDate(election.letzterWahltag)
    : null;
  const heute = todayBerlin();
  const istWahltag = wahltage(wahltag, letzter).includes(heute);
  const nachWahl = heute > letzterTag(wahltag, letzter);

  const zeilen = brief.map((v) => ({
    v,
    schritt: briefwahlSchritt({
      versandt: Boolean(v.briefwahlVersandtAm),
      eingegangen: Boolean(v.briefwahlEingangAm),
      stimmabgabe: v.votedAt ? (v.stimmabgabeArt ?? "urne") : null,
      zurueckgewiesen: Boolean(v.wahlbriefZurueckgewiesen),
      anschrift: Boolean(v.anschriftEnc),
    }),
  }));
  const zaehle = (s: string) => zeilen.filter((z) => z.schritt === s).length;
  const anschriftFehlt = zaehle("anschrift");
  const zuPruefen = zaehle("pruefung");
  const angeordnet = brief.filter(
    (v) => v.briefwahlArt && v.briefwahlArt !== "antrag",
  ).length;

  const schritte = [
    { n: 1, titel: "Erfassen", text: `${brief.length} mit Briefwahl` },
    {
      n: 2,
      titel: "Anschriften",
      text: anschriftFehlt ? `${anschriftFehlt} fehlen` : "vollständig",
      warn: anschriftFehlt > 0,
    },
    { n: 3, titel: "Drucken", text: "Unterlagen, Merkblatt, Umschläge" },
    {
      n: 4,
      titel: "Versand",
      text: `${brief.filter((v) => v.briefwahlVersandtAm).length} versandt`,
    },
    {
      n: 5,
      titel: "Eingang",
      text: `${brief.filter((v) => v.briefwahlEingangAm).length} eingegangen`,
    },
    {
      n: 6,
      titel: "Prüfung",
      text: zuPruefen ? `${zuPruefen} zu prüfen` : "nichts offen",
      warn: zuPruefen > 0 && istWahltag,
    },
  ];

  return (
    <div className="grid gap-6">
      <div>
        <p className="text-sm text-muted-foreground">
          <Link href={`/wahl/${id}/wahltag`} className="hover:underline">
            Wahltag
          </Link>{" "}
          / Briefwahl
        </p>
        <h1 className="text-3xl">Briefwahl</h1>
        <p className="text-muted-foreground">
          {election.dienststelle} · Wahlbriefe müssen bis zum Ende der
          Wahlhandlung am {formatWahltage(wahltag, letzter)} vorliegen (§ 23
          Abs. 2 LPVGWO).
        </p>
      </div>

      <ol className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {schritte.map((s) => (
          <li
            key={s.n}
            className={cn(
              "rounded-sm border bg-card p-3 text-sm",
              s.warn && "border-l-4 border-l-brand-yellow",
            )}
          >
            <p className="font-semibold">
              <span className="mr-1 text-muted-foreground tabular-nums">
                {s.n}
              </span>
              {s.titel}
            </p>
            <p className="text-xs text-muted-foreground">{s.text}</p>
          </li>
        ))}
      </ol>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">1 · Antrag erfassen</CardTitle>
            <CardDescription>
              Wahlberechtigte erhalten die Unterlagen auf Antrag (§ 23 Abs. 1
              LPVGWO). Wer persönlich abholt, braucht keine Anschrift.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {ohne.length ? (
              <AntragForm
                personen={ohne.map((v) => ({
                  id: v.id,
                  label: personLabel(v),
                }))}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                Alle Wahlberechtigten haben Briefwahl oder bereits gewählt.
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              1 · Briefwahl anordnen (§§ 24, 25)
            </CardTitle>
            <CardDescription>
              Beschluss des Wahlvorstands – bitte in der Sitzungsniederschrift
              festhalten. Das Wahlausschreiben muss auf die Anordnung hinweisen
              (§ 9 Abs. 2 LPVGWO); die App ergänzt den Hinweis dort automatisch.
              {angeordnet > 0 && ` Bisher angeordnet: ${angeordnet}.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canManage ? (
              <AnordnenForm
                electionId={id}
                organisationseinheiten={oes}
                personen={ohne.map((v) => ({
                  id: v.id,
                  label: personLabel(v),
                }))}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                Anordnen kann nur der Vorsitz.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            2 und 3 · Anschriften und Druck
          </CardTitle>
          <CardDescription>
            Je Person: Anschreiben (Fensterbrief), Erklärung, Merkblatt zur
            Briefwahl, dazu Stimmzettel, Stimmzettelumschlag und
            Wahlbriefumschlag.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild variant={anschriftFehlt ? "accent" : "outline"}>
            <Link href={`/wahl/${id}/wahltag/briefwahl/anschriften`}>
              Anschriften{anschriftFehlt ? ` (${anschriftFehlt} fehlen)` : ""}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/wahl/${id}/wahltag/briefwahl/unterlagen`}>
              Unterlagen und Merkblatt drucken
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/wahl/${id}/wahltag/briefwahl/umschlaege`}>
              Umschläge drucken
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/wahl/${id}/stimmzettel`}>Stimmzettel</Link>
          </Button>
        </CardContent>
      </Card>

      <section aria-labelledby="liste" className="grid gap-3">
        <h2 id="liste" className="text-xl font-bold">
          4–6 · Versand, Eingang, Prüfung
        </h2>
        <div
          role="note"
          className={cn(
            "rounded-md border border-l-4 border-y-0 border-r-0 p-3 text-sm",
            istWahltag && zuPruefen
              ? "border-l-brand-yellow bg-highlight"
              : "border-l-foreground bg-card",
          )}
        >
          <strong>Prüfung der Wahlbriefe (§ 23 Abs. 3–6 LPVGWO):</strong>{" "}
          Eingegangene Wahlbriefe bleiben bis zum Wahltag ungeöffnet unter
          Verschluss. Kurz vor Abschluss der Wahlhandlung prüft der Wahlvorstand
          sie – ohne den Stimmzettelumschlag zu öffnen. Zugelassene
          Stimmzettelumschläge kommen ungeöffnet in die Urne, die App vermerkt
          die Stimmabgabe. Zurückgewiesene Wahlbriefe werden ausgesondert,
          versiegelt und der Wahlniederschrift beigefügt; sie gelten nicht als
          Stimmabgabe.
          {nachWahl && zuPruefen > 0 && (
            <span className="mt-1 block font-semibold text-destructive">
              Die Wahlhandlung ist vorbei, aber {zuPruefen} Wahlbriefe sind noch
              nicht geprüft.
            </span>
          )}
        </div>

        {zeilen.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Noch keine Briefwahl erfasst.
          </p>
        ) : (
          <Card>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Person</th>
                    <th className="px-4 py-2 font-medium">Grund</th>
                    <th className="px-4 py-2 font-medium">Versand</th>
                    <th className="px-4 py-2 font-medium">Eingang</th>
                    <th className="px-4 py-2 font-medium">Prüfung</th>
                  </tr>
                </thead>
                <tbody>
                  {zeilen.map(({ v, schritt }) => {
                    const name = `${v.vorname} ${v.nachname}`;
                    return (
                      <tr key={v.id} className="border-t align-top">
                        <td className="px-4 py-2">
                          <p className="font-semibold">
                            {v.nachname}, {v.vorname}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Nr. {v.lfdNr}
                            {v.organisationseinheit &&
                              ` · ${v.organisationseinheit}`}
                          </p>
                          <Badge
                            variant={
                              schritt === "zurueckgewiesen" ||
                              schritt === "anschrift"
                                ? "warning"
                                : schritt === "zugelassen" || schritt === "urne"
                                  ? "secondary"
                                  : "outline"
                            }
                            className="mt-1"
                          >
                            {SCHRITT_LABEL[schritt]}
                          </Badge>
                        </td>
                        <td className="px-4 py-2 text-xs">
                          {
                            BRIEFWAHL_ART[
                              (v.briefwahlArt ?? "antrag") as BriefwahlArt
                            ].kurz
                          }
                          {!v.briefwahlVersandtAm && !v.votedAt && (
                            <form action={briefwahlAufhebenAction}>
                              <input
                                type="hidden"
                                name="voterId"
                                value={v.id}
                              />
                              <Button
                                type="submit"
                                size="sm"
                                variant="link"
                                className="h-auto p-0 text-xs"
                              >
                                aufheben
                              </Button>
                            </form>
                          )}
                        </td>
                        <td className="px-4 py-2">
                          {v.votedAt && !v.briefwahlVersandtAm ? (
                            "–"
                          ) : (
                            <form action={versandAction}>
                              <input
                                type="hidden"
                                name="voterId"
                                value={v.id}
                              />
                              <Button
                                type="submit"
                                size="sm"
                                variant={
                                  v.briefwahlVersandtAm
                                    ? "secondary"
                                    : "outline"
                                }
                                disabled={Boolean(v.briefwahlEingangAm)}
                                title="Aushändigung bzw. Versand der Unterlagen samt Merkblatt (Vermerk im Wählerverzeichnis, § 23 Abs. 1)"
                              >
                                {v.briefwahlVersandtAm
                                  ? `✓ ${zeit.format(v.briefwahlVersandtAm)}`
                                  : "Versandt"}
                              </Button>
                            </form>
                          )}
                        </td>
                        <td className="px-4 py-2">
                          {v.briefwahlVersandtAm && (
                            <form action={eingangAction}>
                              <input
                                type="hidden"
                                name="voterId"
                                value={v.id}
                              />
                              <Button
                                type="submit"
                                size="sm"
                                variant={
                                  v.briefwahlEingangAm ? "secondary" : "outline"
                                }
                                disabled={Boolean(v.wahlbriefGeprueftAm)}
                              >
                                {v.briefwahlEingangAm
                                  ? `✓ ${zeit.format(v.briefwahlEingangAm)}`
                                  : "Eingegangen"}
                              </Button>
                            </form>
                          )}
                        </td>
                        <td className="px-4 py-2">
                          {schritt === "pruefung" && !festgestellt ? (
                            <PruefenForm voterId={v.id} name={name} />
                          ) : v.wahlbriefGeprueftAm ? (
                            <div className="grid gap-1 text-xs">
                              <span>
                                {v.wahlbriefZurueckgewiesen
                                  ? `Zurückgewiesen: ${ZURUECKWEISUNG[v.wahlbriefZurueckgewiesen]}`
                                  : "Zugelassen"}{" "}
                                · {formatBerlinDateTime(v.wahlbriefGeprueftAm)}
                              </span>
                              {canManage && !festgestellt && (
                                <form action={pruefungZuruecknehmenAction}>
                                  <input
                                    type="hidden"
                                    name="voterId"
                                    value={v.id}
                                  />
                                  <Button
                                    type="submit"
                                    size="sm"
                                    variant="link"
                                    className="h-auto p-0 text-xs"
                                  >
                                    Prüfung zurücknehmen (Fehleingabe)
                                  </Button>
                                </form>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {v.votedAt ? "an der Urne gewählt" : "–"}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}
        <p className="text-xs text-muted-foreground">
          Stand {formatIsoDate(heute)}. Der Versand gilt als Vermerk der
          Aushändigung im Wählerverzeichnis; das Merkblatt liegt den gedruckten
          Unterlagen bei.
        </p>
      </section>
    </div>
  );
}
