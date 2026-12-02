import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { fromDbDate } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/rbac";
import { requireSession } from "@/lib/session";
import { loadRules } from "@/server/elections";
import { ElectionForm } from "../../neu/election-form";
import { updateElectionAction } from "./actions";

export const metadata = { title: "Wahl bearbeiten" };

export default async function WahlBearbeitenPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const session = await requireSession();
  if (!hasPermission(session.user.role, "election.manage")) notFound();
  const { id } = await params;
  const election = await prisma.election.findUnique({
    where: { id },
    include: { result: true },
  });
  if (!election) notFound();
  const erlassMonate =
    (await loadRules("regulaer")).find((r) => r.key === "wahlausschreiben")
      ?.amount ?? 2;
  const gesperrt =
    election.status === "abgeschlossen" ||
    Boolean(election.result?.festgestelltAm);
  const ausschreibenFreigegeben =
    election.verfahren === "regulaer" &&
    (await prisma.document.count({
      where: { electionId: id, typ: "wahlausschreiben" },
    })) > 0;

  return (
    <div className="grid max-w-3xl gap-6">
      <p className="text-sm text-muted-foreground">
        <Link href={`/wahl/${id}`} className="hover:underline">
          Wahlkalender
        </Link>{" "}
        / Bearbeiten
      </p>
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl">Wahl bearbeiten</CardTitle>
          <CardDescription>
            Nach dem Speichern werden der Wahlkalender neu berechnet und – bei
            geändertem Wahltag – Wahlberechtigung und Wählbarkeit aller Personen
            neu geprüft. Verschobene Termine bleiben erhalten; liegen sie danach
            außerhalb des rechtlichen Rahmens, zeigt der Wahlkalender das an.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {gesperrt ? (
            <p className="text-sm text-muted-foreground">
              Nach Feststellung des Ergebnisses kann die Wahl nicht mehr
              geändert werden.
            </p>
          ) : (
            <ElectionForm
              action={updateElectionAction}
              submitLabel="Änderungen speichern"
              erlassMonate={erlassMonate}
              wahltagGesperrt={
                ausschreibenFreigegeben
                  ? "Das Wahlausschreiben ist freigegeben und nennt diesen Wahltag. Nach dem Erlass dürfen nur offenbare Unrichtigkeiten berichtigt werden (§ 9 Abs. 5 LPVGWO) – eine Verschiebung bitte mit Rechtsamt oder Gewerkschaft klären."
                  : undefined
              }
              defaults={{
                electionId: election.id,
                dienststelle: election.dienststelle,
                wahlberechtigte: election.wahlberechtigteSchaetzung,
                verfahren: election.verfahren,
                wahltag: fromDbDate(election.wahltag),
                letzterWahltag: election.letzterWahltag
                  ? fromDbDate(election.letzterWahltag)
                  : null,
                amtszeitEnde: election.amtszeitEnde
                  ? fromDbDate(election.amtszeitEnde)
                  : null,
              }}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
