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
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/rbac";
import { requireSession } from "@/lib/session";
import { parseAngaben } from "@/lib/wahlausschreiben";
import { anschriftenLesen } from "@/server/voters";
import { AnschriftForm, RuecksendeForm } from "../forms";

export const metadata = { title: "Anschriften für die Briefwahl" };

/** Anschriften der Personen mit Briefwahlantrag erfassen – Grundlage für den Fensterbrief. */
export default async function AnschriftenPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const session = await requireSession();
  const role = session.user.role;
  if (!hasPermission(role, "voters.edit")) notFound();
  const { id } = await params;
  const election = await prisma.election.findUnique({ where: { id } });
  if (!election) notFound();

  const personen = await prisma.voter.findMany({
    where: {
      electionId: id,
      wahlberechtigt: true,
      briefwahlBeantragtAm: { not: null },
    },
    orderBy: [{ nachname: "asc" }, { vorname: "asc" }],
    select: {
      id: true,
      lfdNr: true,
      nachname: true,
      vorname: true,
      briefwahlVersandtAm: true,
      anschriftEnc: true,
    },
  });
  const anschriften = anschriftenLesen(personen);
  if (anschriften.size > 0)
    await writeAudit({
      userId: session.user.id,
      action: "briefwahl.anschriften.viewed",
      objectType: "election",
      objectId: id,
      fields: [`anzahl:${anschriften.size}`],
    });
  const fehlend = personen.filter((p) => !anschriften.has(p.id)).length;
  const ruecksende = parseAngaben(
    election.wahlausschreibenAngaben,
  ).ruecksendeAnschrift;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            <Link
              href={`/wahl/${id}/wahltag/briefwahl`}
              className="hover:underline"
            >
              Briefwahl
            </Link>{" "}
            / Anschriften
          </p>
          <h1 className="text-3xl">Anschriften für die Briefwahl</h1>
          <p className="text-muted-foreground">
            {personen.length} Anträge ·{" "}
            {fehlend ? `${fehlend} ohne Anschrift` : "alle Anschriften erfasst"}
          </p>
        </div>
        <Button asChild>
          <Link href={`/wahl/${id}/wahltag/briefwahl/unterlagen`}>
            Briefwahlunterlagen drucken
          </Link>
        </Button>
      </div>

      <p
        role="note"
        className="rounded-md border border-l-4 border-l-foreground border-y-0 border-r-0 bg-highlight p-3 text-sm"
      >
        Anschriften werden nur für Personen mit Briefwahlantrag gespeichert,
        verschlüsselt abgelegt und nicht im Audit-Log protokolliert. Wird der
        Antrag zurückgenommen, löscht die Anwendung die Anschrift; spätestens
        mit den übrigen Wahldaten wird sie gelöscht. Wer die Unterlagen
        persönlich abholt, braucht keine Anschrift.
      </p>

      {hasPermission(role, "election.manage") ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Absender</CardTitle>
            <CardDescription>
              Erscheint als Rücksendeangabe im Fenster des Umschlags, im
              Anschreiben und als Empfänger auf dem Wahlbriefumschlag.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <RuecksendeForm electionId={id} wert={ruecksende} />
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm">
          Absender: <strong>{ruecksende ?? "nicht festgelegt"}</strong>
        </p>
      )}

      {personen.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Noch keine Briefwahl erfasst. Anträge und Anordnungen werden auf der{" "}
          <Link href={`/wahl/${id}/wahltag/briefwahl`} className="underline">
            Briefwahl-Seite
          </Link>{" "}
          erfasst.
        </p>
      ) : (
        <Card>
          <CardContent className="p-0">
            <ol className="divide-y">
              {personen.map((p) => {
                const name = `${p.vorname} ${p.nachname}`;
                return (
                  <li
                    key={p.id}
                    className="grid gap-2 px-6 py-4 lg:grid-cols-[14rem_1fr]"
                  >
                    <div>
                      <p className="font-semibold">{name}</p>
                      <p className="flex flex-wrap gap-1 text-xs text-muted-foreground">
                        Nr. {p.lfdNr}
                        {anschriften.has(p.id) ? (
                          <Badge variant="secondary">Anschrift ✓</Badge>
                        ) : (
                          <Badge variant="warning">Anschrift fehlt</Badge>
                        )}
                        {p.briefwahlVersandtAm && (
                          <Badge variant="outline">versandt</Badge>
                        )}
                      </p>
                    </div>
                    <AnschriftForm
                      voterId={p.id}
                      name={name}
                      anschrift={anschriften.get(p.id) ?? null}
                    />
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
