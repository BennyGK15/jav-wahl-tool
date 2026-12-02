import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { fromDbDate, todayBerlin } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/rbac";
import { requireSession } from "@/lib/session";
import { formatWahltage, wahltage } from "@/lib/planung";
import { parseUrnenprotokoll, urneVerschlossen } from "@/lib/briefwahl";
import { urnenEintragAction } from "./actions";
import { VoteList, type VoteRow } from "./vote-list";

export const metadata = { title: "Wahltag" };

const zeit = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
});

export default async function WahltagPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const session = await requireSession();
  const role = session.user.role;
  if (!hasPermission(role, "voters.markVoted")) notFound();
  const canCorrect = hasPermission(role, "voters.edit");

  const { id } = await params;
  const election = await prisma.election.findUnique({ where: { id } });
  if (!election) notFound();

  // Nur, was am Wahltag nötig ist – keine Geburtsdaten oder sonstigen Merkmale.
  const voters = await prisma.voter.findMany({
    where: { electionId: id, wahlberechtigt: true },
    orderBy: { lfdNr: "asc" },
    select: {
      id: true,
      lfdNr: true,
      nachname: true,
      vorname: true,
      votedAt: true,
      stimmabgabeArt: true,
      briefwahlBeantragtAm: true,
      briefwahlVersandtAm: true,
      briefwahlEingangAm: true,
      // nur zur Anzeige „Anschrift fehlt“ – entschlüsselt wird hier nichts
      anschriftEnc: true,
      wahlbriefGeprueftAm: true,
      wahlbriefZurueckgewiesen: true,
    },
  });

  const rows: VoteRow[] = voters.map((v) => ({
    id: v.id,
    lfdNr: v.lfdNr,
    nachname: v.nachname,
    vorname: v.vorname,
    votedAt: v.votedAt ? zeit.format(v.votedAt) : null,
    art: v.stimmabgabeArt,
    briefBeantragt: Boolean(v.briefwahlBeantragtAm),
    briefVersandt: Boolean(v.briefwahlVersandtAm),
    briefEingegangen: Boolean(v.briefwahlEingangAm),
    briefAnschrift: Boolean(v.anschriftEnc),
    briefZurueckgewiesen: Boolean(v.wahlbriefZurueckgewiesen),
  }));

  const urne = parseUrnenprotokoll(election.urnenprotokoll);
  const urneZu = urneVerschlossen(urne);
  const gesamt = rows.length;
  const briefZuPruefen = voters.filter(
    (v) => v.briefwahlEingangAm && !v.wahlbriefGeprueftAm,
  ).length;
  const gewaehlt = rows.filter((r) => r.votedAt).length;
  const brief = rows.filter((r) => r.art === "brief").length;
  const briefOffen = rows.filter(
    (r) => r.briefVersandt && !r.briefEingegangen,
  ).length;
  const beteiligung = gesamt ? Math.round((gewaehlt / gesamt) * 1000) / 10 : 0;
  const wahltag = fromDbDate(election.wahltag);
  const letzter = election.letzterWahltag
    ? fromDbDate(election.letzterWahltag)
    : null;
  const heute = todayBerlin();
  const heuteWahltag = wahltage(wahltag, letzter).includes(heute);

  return (
    <div className="grid gap-6">
      <div>
        <p className="text-sm text-muted-foreground">
          <Link href={`/wahl/${id}`} className="hover:underline">
            Wahlkalender
          </Link>{" "}
          / Wahltag
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl">Wahltag – Stimmabgabe vermerken</h1>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm">
              <Link href={`/urne/${id}`}>Tablet-Ansicht für den Wahltisch</Link>
            </Button>
            {canCorrect && (
              <Button asChild size="sm" variant="outline">
                <Link href={`/wahl/${id}/wahltag/briefwahl`}>
                  Briefwahl
                  {briefZuPruefen ? ` (${briefZuPruefen} zu prüfen)` : ""}
                </Link>
              </Button>
            )}
          </div>
        </div>
        <p className="text-muted-foreground">
          {election.dienststelle} · {formatWahltage(wahltag, letzter)}
        </p>
      </div>

      {!heuteWahltag && (
        <p
          role="note"
          className="rounded-md border border-l-4 border-l-foreground border-y-0 border-r-0 bg-highlight p-3 text-sm text-foreground"
        >
          Heute ist kein Wahltag. Stimmabgaben an der Urne bitte nur am Wahltag
          vermerken; Briefwahl-Anträge und -Versand können vorher erfasst
          werden.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Wahlurne verschließen und prüfen (§ 22 Abs. 5 LPVGWO)
            </CardTitle>
            <CardDescription>
              Bei einer Unterbrechung
              {letzter && letzter > wahltag
                ? ", zwischen den Wahltagen"
                : ""}{" "}
              und vor der Stimmenzählung: Urne so verschließen und aufbewahren,
              dass nichts eingeworfen oder entnommen werden kann; vor dem
              Wiederöffnen bzw. Auszählen den Verschluss prüfen.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            {urne.length > 0 && (
              <ol className="grid gap-1">
                {urne.map((e, i) => (
                  <li key={i}>
                    <span className="tabular-nums">
                      {zeit.format(new Date(e.am))}
                    </span>{" "}
                    –{" "}
                    {e.art === "verschlossen"
                      ? "verschlossen"
                      : e.unversehrt
                        ? "Verschluss geprüft: unversehrt"
                        : "Verschluss geprüft: NICHT unversehrt"}
                    {e.von && ` (${e.von})`}
                    {e.bemerkung && ` – ${e.bemerkung}`}
                  </li>
                ))}
              </ol>
            )}
            <form
              action={urnenEintragAction}
              className="flex flex-wrap items-end gap-2"
            >
              <input type="hidden" name="electionId" value={id} />
              <input
                type="hidden"
                name="art"
                value={urneZu ? "geprueft" : "verschlossen"}
              />
              {urneZu && (
                <label className="grid gap-1 text-xs">
                  <span className="font-medium">Verschluss</span>
                  <select
                    name="unversehrt"
                    defaultValue="ja"
                    className="h-8 rounded-sm border border-input bg-card px-2 text-sm"
                  >
                    <option value="ja">unversehrt</option>
                    <option value="nein">beschädigt / geöffnet</option>
                  </select>
                </label>
              )}
              <label className="grid gap-1 text-xs">
                <span className="font-medium">Bemerkung (optional)</span>
                <input
                  name="bemerkung"
                  maxLength={500}
                  placeholder={
                    urneZu
                      ? "z. B. Siegel-Nr. 123 geprüft"
                      : "z. B. Siegel-Nr. 123, im Tresor"
                  }
                  className="h-8 w-64 rounded-sm border border-input bg-card px-2 text-sm"
                />
              </label>
              <Button
                type="submit"
                size="sm"
                variant={urneZu ? "default" : "outline"}
              >
                {urneZu ? "Verschluss geprüft" : "Urne verschlossen"}
              </Button>
            </form>
            {urneZu && (
              <p className="font-semibold">
                Die Urne ist derzeit verschlossen.
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Hilfe durch eine Vertrauensperson (§ 22 Abs. 2 LPVGWO)
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <p>
              Wer wegen eines körperlichen Gebrechens bei der Stimmabgabe
              behindert ist, bestimmt eine Person seines Vertrauens und teilt
              das dem Wahlvorstand mit. Sie darf – soweit nötig – mit in die
              Wahlkabine, hilft nur nach den Wünschen der wählenden Person und
              muss darüber schweigen.
            </p>
            <p>
              Nicht helfen dürfen Bewerberinnen und Bewerber, Mitglieder des
              Wahlvorstands und Wahlhelfende.
            </p>
            <p className="text-muted-foreground">
              Die App speichert dazu bewusst nichts pro Person – das würde auf
              eine Behinderung schließen lassen (Art. 9 DSGVO). Besonderheiten
              gehören, ohne Namen, in die „Besonderen Vorkommnisse“ der
              Niederschrift.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Gewählt</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {gewaehlt} / {gesamt}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Wahlbeteiligung {beteiligung.toLocaleString("de-DE")} %
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Davon per Brief</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{brief}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Wahlbriefe vor Schluss der Wahl in die Urne
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Briefwahl ausstehend</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {briefOffen}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Unterlagen versandt, Wahlbrief noch nicht da
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-6">
          <VoteList
            rows={rows}
            canCorrect={canCorrect}
            briefwahlHref={
              canCorrect ? `/wahl/${id}/wahltag/briefwahl` : undefined
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
