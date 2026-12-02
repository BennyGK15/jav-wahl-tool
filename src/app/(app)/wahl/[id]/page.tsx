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
import { todayBerlin } from "@/lib/dates";
import { SPIELRAUM_LABEL } from "@/lib/fristen/spielraum";
import { imRegelWahlzeitraum, schwellenHinweise } from "@/lib/jav";
import { formatWahltage } from "@/lib/planung";
import { hasPermission } from "@/lib/rbac";
import { requireSession } from "@/lib/session";
import { formatIsoDate } from "@/lib/utils";
import { phasenFuer, SCHRITTE, seiteHref, type PhaseKey } from "@/lib/ablauf";
import { AUTO_ERLEDIGT, AUTO_HINWEIS } from "@/lib/auto-erledigt";
import { syncErledigt } from "@/server/auto-erledigt";
import { ladeKalender, type KalenderZeile } from "@/server/kalender";
import { voterCounts } from "@/server/voters";
import { applyDienstschlussAllAction, toggleDeadlineDone } from "./actions";
import { ErlassVorschlag } from "./erlass-vorschlag";
import { PlanungForm } from "./planung-form";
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
  const { election, angaben, wahltag, letzterWahltag, zeilen, planung } =
    kalender;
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
  const mehrtaegig = Boolean(letzterWahltag && letzterWahltag > wahltag);
  const wahltagLabel = versammlung
    ? "Wahlversammlung"
    : mehrtaegig
      ? "Wahltage"
      : "Erster Wahltag";

  const offen = zeilen.filter((r) => !r.erledigtAm);
  const ueberfaellig = offen.filter((r) => r.datum < today);
  const verschoben = offen.filter((r) => r.verschoben);
  const verstoesse = offen.filter((r) => r.pruefung.fehler);
  const ungeprueft = zeilen.filter((r) => !r.verified && !r.empfehlung);
  const mitUhrzeit = offen.filter((r) => r.mitUhrzeit);
  const abweichend = mitUhrzeit.filter(
    (r) => r.dienstschlussTag && r.uhrzeit !== r.dienstschlussTag,
  );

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
  if (!angaben.dienstschluss)
    hinweise.push(
      "Der Dienstschluss der Mehrheit ist noch nicht eingetragen – ohne ihn haben die Fristenden keine Uhrzeit.",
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
            {wahltagLabel} {formatWahltage(wahltag, letzterWahltag)}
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
        <div className="flex flex-wrap gap-2">
          {canManage && (
            <Button asChild size="sm" variant="outline">
              <a href="#planung">Dienstschluss & Abwesenheiten</a>
            </Button>
          )}
          {canManage && (
            <Button asChild size="sm" variant="outline">
              <Link href={`${base}/bearbeiten`}>Wahltag & Wahl bearbeiten</Link>
            </Button>
          )}
        </div>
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

      {(planung.konflikte.length > 0 || planung.vorschlag) && (
        <section
          aria-labelledby="planungshinweise"
          className="grid gap-3 rounded-md border border-l-4 border-l-brand-yellow bg-card p-4 text-sm"
        >
          <h2 id="planungshinweise" className="text-base font-bold">
            Planungshinweise: Abwesenheiten
          </h2>
          {planung.konflikte.length > 0 && (
            <ul className="grid gap-1">
              {planung.konflikte.map((k) => (
                <li key={`${k.fenster.key}-${k.zeitraum.von}`}>
                  <strong>{k.fenster.label}</strong> (
                  {formatIsoDate(k.fenster.von)} –{" "}
                  {formatIsoDate(k.fenster.bis)}):{" "}
                  {k.fenster.key === "wahl"
                    ? `${k.betroffen} von ${k.gesamt} Wahltagen`
                    : `${k.betroffen} von ${k.gesamt} Arbeitstagen`}{" "}
                  fallen in „{k.zeitraum.bezeichnung}“ – {k.fenster.folge}.
                </li>
              ))}
            </ul>
          )}
          {planung.vorschlag && (
            <div className="grid gap-2 border-t pt-3">
              <p>
                <strong>Vorschlag:</strong> Wahlausschreiben am{" "}
                <strong>{formatIsoDate(planung.vorschlag.datum)}</strong>{" "}
                erlassen. {planung.vorschlag.gruende.join(" ")} Früher erlassen
                ist zulässig (§ 9 Abs. 1 LPVGWO); alle festen Fristen rücken
                mit.
              </p>
              {canManage && planung.ausschreibenId && (
                <ErlassVorschlag
                  deadlineId={planung.ausschreibenId}
                  datum={planung.vorschlag.datum}
                />
              )}
            </div>
          )}
          {planung.konflikte.some((k) => k.fenster.key === "wahl") && (
            <p className="text-muted-foreground">
              Abwesende können Briefwahl beantragen (§ 23 LPVGWO). Für
              Beurlaubte kann der Wahlvorstand die Briefwahl auch von sich aus
              anordnen (§ 25). Vor dem Erlass des Wahlausschreibens lässt sich
              der Wahltag noch verlegen oder auf bis zu vier Tage ausdehnen (§
              3).
            </p>
          )}
          {planung.ausschreibenFreigegeben &&
            planung.konflikte.some((k) => k.fenster.key !== "wahl") && (
              <p className="text-muted-foreground">
                Das Wahlausschreiben ist erlassen – die festen Fristen lassen
                sich nicht mehr verlängern. Sinnvoll ist, rechtzeitig auf die
                Fristen hinzuweisen (Aushang, E-Mail, Ausbildungsleitung).
              </p>
            )}
        </section>
      )}

      {election.result?.festgestelltAm && !election.result.bekanntgegebenAm && (
        <div
          role="note"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-l-4 border-l-foreground border-y-0 border-r-0 bg-highlight p-4 text-sm text-foreground"
        >
          <p>
            <strong>Ergebnis festgestellt – Bekanntgabe fehlt.</strong> Nach dem
            Aushang den Tag der Bekanntgabe eintragen; bis dahin rechnen Aushang
            und Anfechtungsfrist ab der Feststellung.
          </p>
          <Button asChild size="sm" variant="outline">
            <Link href={`${base}/ergebnis/bekanntmachung`}>
              Bekanntmachung drucken und eintragen
            </Link>
          </Button>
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
          {ungeprueft.length > 0 && canManage && (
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
          letzterWahltag={letzterWahltag}
          wahltagLabel={wahltagLabel}
          heute={today}
          zeitraeume={planung.abwesenheiten}
        />
        {planung.abwesenheiten.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Schraffierte Tage: eingetragene Abwesenheitszeiten.
          </p>
        )}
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
            <strong className="text-foreground">Ferien und Urlaub:</strong> Auch
            Tage „zwischen den Jahren“, Betriebsruhe oder Berufsschule zählen
            als Arbeitstage (§ 55 Abs. 1 LPVGWO). Eine feste Frist wird dadurch
            nicht länger. Steuern lässt sich das nur vorher – über den Wahltag
            (§ 3) und ein früheres Wahlausschreiben. Dafür gibt es unten die
            Abwesenheitszeiträume und oben den Vorschlag für das Erlassdatum.
          </p>
          <p>
            <strong className="text-foreground">
              Freitags früher Schluss:
            </strong>{" "}
            Endet eine Frist an einem Freitag, darf sie mit dem Dienstschluss
            der Mehrheit an diesem Freitag enden (§ 55 Abs. 2). Sie auf Montag
            zu legen, wäre eine Verlängerung – und die macht die Wahl
            anfechtbar. Wer Fristenden am Freitag vermeiden will, wählt ein
            anderes Erlassdatum.
          </p>
          <p>
            Den Wahltag selbst bestimmt der Wahlvorstand (§ 3 LPVGWO) – aber nur
            bis zum Erlass des Wahlausschreibens, denn dieses nennt den Wahltag.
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
                          {formatWahltage(e.datum, letzterWahltag)}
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
                      />
                    ),
                  )}
                </ol>
              </CardContent>
            </Card>
          </section>
        );
      })}

      <Card id="planung" className="scroll-mt-24">
        <CardHeader>
          <CardTitle className="text-lg">
            Dienstschluss und Abwesenheiten
          </CardTitle>
          <CardDescription>
            Grundlage für die Uhrzeit der Fristenden und für die
            Planungshinweise.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {canManage ? (
            <PlanungForm
              electionId={election.id}
              dienstschluss={angaben.dienstschluss}
              dienstschlussFreitag={angaben.dienstschlussFreitag}
              abwesenheiten={planung.abwesenheiten}
              wahltag={wahltag}
            />
          ) : (
            <div className="grid gap-1 text-sm">
              <p>
                Dienstschluss der Mehrheit:{" "}
                <strong>
                  {angaben.dienstschluss
                    ? `${angaben.dienstschluss} Uhr`
                    : "nicht festgelegt"}
                </strong>
                {angaben.dienstschlussFreitag &&
                  `, freitags ${angaben.dienstschlussFreitag} Uhr`}
              </p>
              {planung.abwesenheiten.map((a) => (
                <p key={`${a.von}-${a.bezeichnung}`}>
                  {a.bezeichnung}: {formatIsoDate(a.von)} –{" "}
                  {formatIsoDate(a.bis)}
                </p>
              ))}
            </div>
          )}
          {canEdit && abweichend.length > 0 && (
            <form
              action={applyDienstschlussAllAction}
              className="border-t pt-4"
            >
              <input type="hidden" name="electionId" value={election.id} />
              <Button type="submit" size="sm" variant="outline">
                Dienstschluss bei allen {abweichend.length} abweichenden
                Fristenden eintragen
              </Button>
            </form>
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
}: Readonly<{
  z: KalenderZeile;
  base: string;
  today: string;
  canEdit: boolean;
  canManage: boolean;
}>) {
  const schritt = SCHRITTE[z.key];
  const erledigt = Boolean(z.erledigtAm);
  const vorDienstschluss = Boolean(
    z.dienstschlussTag && z.uhrzeit && z.uhrzeit < z.dienstschlussTag,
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
        {z.kurzerFreitag && !erledigt && (
          <p className="mt-1 text-xs text-muted-foreground">
            Endet an einem Freitag: maßgeblich ist der Dienstschluss an diesem
            Tag ({z.dienstschlussTag} Uhr, § 55 Abs. 2 LPVGWO). Ein Verschieben
            auf Montag wäre eine unzulässige Verlängerung.
          </p>
        )}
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
            dienstschluss={z.dienstschlussTag}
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
