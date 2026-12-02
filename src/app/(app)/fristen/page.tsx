import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session";
import { getActiveElection } from "@/server/elections";

/**
 * Der frühere Fristenrechner ist im Wahlkalender aufgegangen (Termine verschieben, Planungshinweise).
 * Alte Links und Lesezeichen führen dorthin – ohne laufende Wahl zur Übersicht.
 */
export default async function FristenPage() {
  await requireSession();
  const election = await getActiveElection();
  redirect(election ? `/wahl/${election.id}` : "/");
}
