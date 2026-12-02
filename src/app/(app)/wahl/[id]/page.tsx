import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { KalenderMonate } from "@/components/kalender-monate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { todayBerlin } from "@/lib/dates";
import { SPIELRAUM_LABEL } from "@/lib/fristen/spielraum";
import { imRegelWahlzeitraum, schwellenHinweise } from "@/lib/jav";
import { hasPermission } from "@/lib/rbac";
import { requireSession } from "@/lib/session";
import { formatIsoDate } from "@/lib/utils";
import { parseAngaben } from "@/lib/wahlausschreiben";
import { phasenFuer, SCHRITTE, seiteHref, type PhaseKey } from "@/lib/ablauf";
import { AUTO_ERLEDIGT, AUTO_HINWEIS } from "@/lib/auto-erledigt";
import { syncErledigt } from "@/server/auto-erledigt";
import { ladeKalender, type KalenderZeile } from "@/server/kalender";
import { voterCounts } from "@/server/voters";
import {
  applyDienstschlussAllAction,
  setDienstschlussAction,
  toggleDeadlineDone,
} from "./actions";
import { TerminBearbeiten } from "./termin-bearbeiten";

export const metadata = { title: "Wahlkalender" };

const VERFAHREN_LABEL = {
  regulaer: "Reguläres Verfahren",
  wahlversammlung: "Wahlversammlung",
} as const;

const ZURUECKSETZEN: Record<string, string> = {
  spaetestens: "Auf spätesten Termin zurücksetzen",
  mindestens: "Auf Mindestdauer zurücksetzen",
  frei: "Auf Vorschlag zurücksetzen",
};

type Eintrag =
  ({ art: "termin" } & KalenderZeile) | { art: "wahltag"; datum: string };

export default async function WahlPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const role = session.user.role;
  if (!hasPermission(role, "deadlines.read")) notFound();

  const { id } = await params;
  await syncErledigt(id);
  let kalender;
  try {
    kalender = await ladeKalender(id);
  } catch {
    notFound();
  }
  const { election, wahltag, zeilen } = kalender;
  if (election.einrichtungOffen)
    redirect(
      hasPermission(role, "election.manage") ? `/wahl/${id}/einrichtung` : "/",
    );

  const canEdit = hasPermission(role, "deadlines.edit");
  const canManage = hasPermission(role, "election.manage");
  const base = `/wahl/${election.id}`;
  const amtszeitEnde = election.amtszeitEnde
    ? election.amtszeitEnde.toISOString().slice(0, 10)
    : null;
  const today = todayBerlin();
  const versammlung = election.verfahren === "wahlversammlung";
  const wahltagLabel = versammlung ? "Wahlversammlung" : "Erster Wahltag";

  const offen = zeilen.filter((r) => !r.erledigtAm);
  const ueberfaellig = offen.filter((r) => r.datum < today);
  const verschoben = offen.filter((r) => r.verschoben);
  const verstoesse = offen.filter((r) => r.pruefung.fehler);
  const ungeprueft = zeilen.filter((r) => !r.verified && !r.empfehlung);
  const dienstschluss = parseAngaben(
    election.wahlausschreibenAngaben,
  ).dienstschluss;
  const mitUhrzeit = offen.filter((r) => r.mitUhrzeit);
  const abweichend = dienstschluss
    ? mitUhrzeit.filter((r) => r.uhrzeit !== dienstschluss)
    : [];

  const hinweise: string[] = [];
  if (amtszeitEnde && wahltag > amtszeitEnde)
    hinweise.push(
      `Der Wahltag liegt nach dem Ende der Amtszeit (${formatIsoDate(amtszeitEnde)}).`,
    );
  if (!imRegelWahlzeitraum(wahltag))
    hinweise.push(
      "Der Wahltag liegt außerhalb der regelmäßigen JAV-Wahlzeiträume (§ 62 Abs. 3 LPVG: zusammen mit den Personalratswahlen 1.4.–31.7. 2029, 2034 … und sonst 1.10.–31.1., z. B. 2026/27, 2031/32). Für eine Wahl außerhalb des Turnus kann das richtig sein.",
    );
  if (versammlung && !amtszeitEnde)
    hinweise.push(
      "Ohne Amtszeitende kann die Einladungsfrist zur Wahlversammlung nicht berechnet werden.",
    );
  const counts = await voterCounts(election.id);
  if (counts.wahlberechtigt > 0)
    hinweise.push(
      ...schwellenHinweise(
        election.wahlberechtigteSchaetzung,
        counts.wahlberechtigt,
        election.verfahren,
      ),
    );
  if (ungeprueft.length > 0)
    hinweise.push(
      `${ungeprueft.length} Fristregeln sind noch nicht gegen den Gesetzestext geprüft.`,
    );

  // Termine nach Phasen gruppieren – so, wie sie auch in der Navigation stehen
  const phasen = phasenFuer(election.verfahren);
  const phaseVon = (e: Eintrag): PhaseKey =>
    e.art === "wahltag"
      ? "waehlen"
      : (SCHRITTE[e.key]?.phase ??
        (e.datum <= wahltag ? "einleiten" : "abschliessen"));
  const eintraege: Eintrag[] = [
    ...zeilen.map((z) => ({ art: "termin" as const, ...z })),
    { art: "wahltag" as const, datum: wahltag },
  ].sort(
    (a, b) =>
      a.datum.localeCompare(b.datum) ||
      (a.art === "wahltag" ? 1 : b.art === "wahltag" ? -1 : 0),
  );

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl">Wahlkalender</h1>
          <p className="text-muted-foreground">
            {election.dienststelle} · {VERFAHREN_LABEL[election.verfahren]} ·{" "}
            {wahltagLabel} {formatIsoDate(wahltag)}
          </p>
          <p className="mt-1 text-sm">
            <strong className="tabular-nums">{offen.length}</strong> von{" "}
            {zeilen.length} Terminen offen
            {ueberfaellig.length > 0 && (
              <>
                {" "}
                ·{" "}
                <strong className="text-destructive tabular-nums">
                  {ueberfaellig.length} überfällig
                </strong>
              </>
            )}
            {verschoben.length > 0 && (
              <>
                {" "}
                · <span className="tabular-nums">{verschoben.length}</span>{" "}
                verschoben
              </>
            )}
          </p>
        </div>
        {canManage && (
          <Button asChild size="sm" variant="outline">
            <Link href={`${base}/bearbeiten`}>Wahltag & Wahl bearbeiten</Link>
          </Button>
        )}
      </div>

      {verstoesse.length > 0 && (
        <div
          role="alert"
          className="grid gap-1 rounded-md border border-l-4 border-destructive bg-card p-4 text-sm"
        >
          <p className="font-semibold text-destructive">
            {verstoesse.length === 1
              ? "Ein Termin liegt außerhalb des rechtlichen Rahmens"
              : `${verstoesse.length} Termine liegen außerhalb des rechtlichen Rahmens`}
          </p>
          <ul className="grid gap-1">
            {verstoesse.map((r) => (
              <li key={r.id}>
                <a href={`#frist-${r.key}`} className="font-semibold">
                  {r.label}
                </a>
                : {r.pruefung.fehler}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Meist hat sich ein Bezugstermin geändert (Wahltag, Erlass des
            Wahlausschreibens). Termin anpassen oder zurücksetzen.
          </p>
        </div>
      )}

      {hinweise.length > 0 && (
        <ul
          role="note"
          className="grid gap-1 rounded-md border border-l-4 border-l-foreground border-y-0 border-r-0 bg-highlight p-4 text-sm text-foreground"
        >
          {hinweise.map((h) => (
            <li key={h}>{h}</li>
          ))}
          {ungeprueft.length > 0 && (
            <li>
              <Link href="/fristen/regeln" className="underline">
                Fristregeln prüfen
              </Link>
            </li>
          )}
        </ul>
      )}

      <section aria-labelledby="kalender" className="grid gap-3">
        <h2 id="kalender" className="sr-only">
          Monatsübersicht
        </h2>
        <KalenderMonate
          termine={zeilen.map((r) => ({
            key: r.key,
            iso: r.datum,
            label: r.label,
            uhrzeit: r.uhrzeit,
            erledigt: Boolean(r.erledigtAm),
            href: `#frist-${r.key}`,
          }))}
          wahltag={wahltag}
          wahltagLabel={wahltagLabel}
          heute={today}
        />
      </section>

      <details className="rounded-md border bg-card p-4 text-sm">
        <summary className="cursor-pointer font-semibold">
          Welche Termine darf der Wahlvorstand verschieben?
        </summary>
        <div className="mt-3 grid gap-2 text-muted-foreground">
          <p>
            Die Wahlordnung erlaubt keine allgemeine Verlängerung oder
            Verkürzung von Fristen. Spielraum gibt es nur, wo die Vorschrift ihn
            lässt:
          </p>
          <ul className="grid gap-1">
            <li>
              <Badge variant="outline">{SPIELRAUM_LABEL.spaetestens}</Badge> –
              z. B. Wahlausschreiben, Auslage, Bekanntmachung: früher handeln
              ist zulässig, später nicht.
            </li>
            <li>
              <Badge variant="outline">{SPIELRAUM_LABEL.mindestens}</Badge> –
              Aushang des Ergebnisses: länger ist unschädlich.
            </li>
            <li>
              <Badge variant="secondary">{SPIELRAUM_LABEL.fest}</Badge> –
              Einreichungs-, Berichtigungs-, Einspruchs-, Nach- und
              Anfechtungsfrist: Sie folgen automatisch ihrem Bezugstermin
              (Erlass des Wahlausschreibens, Wahltag, Bekanntmachung).
            </li>
          </ul>
          <p>
            Den Wahltag selbst bestimmt der Wahlvorstand (§ 3 LPVGWO) – aber nur
            bis zum Erlass des Wahlausschreibens, denn dieses nennt den Wahltag.
            Uhrzeiten von Fristenden dürfen nicht vor dem Dienstschluss der
            Mehrheit liegen (§ 55 Abs. 2 LPVGWO).
          </p>
        </div>
      </details>

      {phasen.map((phase, i) => {
        const liste = eintraege.filter((e) => phaseVon(e) === phase.key);
        if (liste.length === 0) return null;
        return (
          <section
            key={phase.key}
            aria-labelledby={`phase-${phase.key}`}
            className="grid gap-2"
          >
            <h2 id={`phase-${phase.key}`} className="text-xl font-bold">
              <span className="mr-2 text-muted-foreground tabular-nums">
                {i + 1}
              </span>
              {phase.label}
            </h2>
            <Card>
              <CardContent className="p-0">
                <ol className="divide-y">
                  {liste.map((e) =>
                    e.art === "wahltag" ? (
                      <li
                        key="wahltag"
                        className="grid gap-x-6 gap-y-1 bg-muted/50 px-6 py-3 sm:grid-cols-[11rem_1fr_auto]"
                      >
                        <span className="font-semibold tabular-nums">
                          {formatIsoDate(e.datum)}
                        </span>
                        <span className="font-semibold">
                          <Link href={`${base}/wahltag`}>{wahltagLabel}</Link>
                          {canManage && (
                            <Link
                              href={`${base}/bearbeiten`}
                              className="ml-3 text-xs font-normal text-muted-foreground underline"
                            >
                              ändern
                            </Link>
                          )}
                        </span>
                      </li>
                    ) : (
                      <TerminZeile
                        key={e.id}
                        z={e}
                        base={base}
                        today={today}
                        canEdit={canEdit}
                        canManage={canManage}
                        dienstschluss={dienstschluss}
                      />
                    ),
                  )}
                </ol>
              </CardContent>
            </Card>
          </section>
        );
      })}

      <Card id="dienstschluss">
        <CardHeader>
          <CardTitle className="text-lg">Uhrzeit für Fristenden</CardTitle>
          <CardDescription>
            Fristen enden nicht vor Dienstschluss der Mehrheit der
            Wahlberechtigten (§ 55 Abs. 2 Satz 2 LPVGWO). Die Uhrzeit gilt für
            Einreichungs-, Berichtigungs-, Einspruchs- und Nachfrist.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-4">
          {canManage ? (
            <form
              action={setDienstschlussAction}
              className="flex items-end gap-2"
            >
              <input type="hidden" name="electionId" value={election.id} />
              <label className="grid gap-1 text-sm">
                <span className="font-medium">Dienstschluss der Mehrheit</span>
                <Input
                  name="dienstschluss"
                  type="time"
                  required
                  defaultValue={dienstschluss ?? ""}
                  className="w-32"
                />
              </label>
              <Button type="submit" size="sm">
                Speichern
              </Button>
            </form>
          ) : (
            <p className="text-sm">
              Dienstschluss der Mehrheit:{" "}
              <strong>
                {dienstschluss ? `${dienstschluss} Uhr` : "nicht festgelegt"}
              </strong>
            </p>
          )}
          {canEdit && dienstschluss && abweichend.length > 0 && (
            <form action={applyDienstschlussAllAction}>
              <input type="hidden" name="electionId" value={election.id} />
              <Button type="submit" size="sm" variant="outline">
                {dienstschluss} Uhr für alle {abweichend.length} abweichenden
                Fristenden übernehmen
              </Button>
            </form>
          )}
          {dienstschluss &&
            abweichend.length === 0 &&
            mitUhrzeit.length > 0 && (
              <p className="text-sm text-muted-foreground">
                Alle offenen Fristenden stehen auf {dienstschluss} Uhr.
              </p>
            )}
        </CardContent>
      </Card>
    </div>
  );
}

function TerminZeile({
  z,
  base,
  today,
  canEdit,
  canManage,
  dienstschluss,
}: Readonly<{
  z: KalenderZeile;
  base: string;
  today: string;
  canEdit: boolean;
  canManage: boolean;
  dienstschluss?: string;
}>) {
  const schritt = SCHRITTE[z.key];
  const erledigt = Boolean(z.erledigtAm);
  const vorDienstschluss = Boolean(
    dienstschluss && z.uhrzeit && z.uhrzeit < dienstschluss,
  );
  return (
    <li
      id={`frist-${z.key}`}
      className={`grid scroll-mt-24 gap-x-6 gap-y-1 px-6 py-3 sm:grid-cols-[11rem_1fr_auto] ${erledigt ? "text-muted-foreground" : ""}`}
    >
      <div className="tabular-nums">
        <span className="font-semibold">{formatIsoDate(z.datum)}</span>
        {z.uhrzeit && <span className="block text-xs">{z.uhrzeit} Uhr</span>}
        {!erledigt && z.datum < today && (
          <Badge
            variant="outline"
            className="mt-1 border-destructive text-destructive"
          >
            überfällig
          </Badge>
        )}
      </div>

      <div className="min-w-0">
        {schritt ? (
          <Link href={seiteHref(base, schritt.pfad)} className="font-semibold">
            {z.label}
          </Link>
        ) : (
          <span className="font-semibold">{z.label}</span>
        )}
        {schritt && !erledigt && (
          <span className="block text-xs text-muted-foreground">
            {schritt.aufgabe}
          </span>
        )}
        <span className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          {z.legalBasis && <span>{z.legalBasis}</span>}
          {!erledigt && (
            <Badge
              variant={z.spielraum.art === "fest" ? "secondary" : "outline"}
              title={z.spielraum.erklaerung}
            >
              {SPIELRAUM_LABEL[z.spielraum.art]}
            </Badge>
          )}
          {z.verschoben && z.gesetzlich && (
            <Badge variant="warning">
              {z.key === "wahlausschreiben" ? "geplant" : "verschoben"} ·
              gesetzlich {formatIsoDate(z.gesetzlich)}
            </Badge>
          )}
          {z.empfehlung && <Badge variant="outline">Empfehlung</Badge>}
          {!z.verified && !z.empfehlung && (
            <Badge variant="warning">ungeprüft</Badge>
          )}
          {vorDienstschluss && !erledigt && (
            <Badge
              variant="outline"
              className="border-destructive text-destructive"
            >
              vor Dienstschluss
            </Badge>
          )}
        </span>
        {z.pruefung.fehler && (
          <p role="alert" className="mt-1 text-xs text-destructive">
            {z.pruefung.fehler}
          </p>
        )}
        {canEdit && !erledigt && (
          <TerminBearbeiten
            deadlineId={z.id}
            label={z.label}
            datum={z.datum}
            uhrzeit={z.uhrzeit}
            mitUhrzeit={z.mitUhrzeit}
            verschiebbar={z.spielraum.art !== "fest"}
            darfDatum={canManage}
            fruehestens={z.rahmen.fruehestens}
            spaetestens={z.rahmen.spaetestens}
            erklaerung={z.spielraum.erklaerung}
            bestimmtDurch={
              z.spielraum.bestimmtDurch
                ? {
                    text: z.spielraum.bestimmtDurch.text,
                    href: seiteHref(base, z.spielraum.bestimmtDurch.pfad),
                  }
                : undefined
            }
            verschoben={z.verschoben}
            gesetzlich={z.gesetzlich}
            dienstschluss={dienstschluss}
            zuruecksetzenLabel={
              ZURUECKSETZEN[z.spielraum.art] ?? "Zurücksetzen"
            }
          />
        )}
      </div>

      <div className="sm:text-right">
        {z.erledigtVon === AUTO_ERLEDIGT ? (
          <Badge
            variant="secondary"
            title={`Automatisch abgehakt, ${AUTO_HINWEIS[z.key] ?? ""}`}
          >
            Erledigt ✓ · automatisch
          </Badge>
        ) : canEdit ? (
          <form action={toggleDeadlineDone}>
            <input type="hidden" name="deadlineId" value={z.id} />
            <Button
              type="submit"
              size="sm"
              variant={erledigt ? "secondary" : "outline"}
            >
              {erledigt ? "Erledigt ✓" : "Erledigt"}
            </Button>
          </form>
        ) : erledigt ? (
          "erledigt"
        ) : (
          "offen"
        )}
        {!erledigt && AUTO_HINWEIS[z.key] && (
          <span className="mt-1 block max-w-48 text-xs text-muted-foreground sm:ml-auto">
            wird automatisch abgehakt
          </span>
        )}
      </div>
    </li>
  );
}
