"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { anschriftSchema } from "@/lib/anschrift";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { ForbiddenError, requirePermission } from "@/lib/session";
import { parseAngaben } from "@/lib/wahlausschreiben";
import { setAnschrift } from "@/server/voters";

export type AnschriftState = { error?: string; ok?: boolean; message?: string };

const uuid = z.uuid();

function refresh(electionId: string) {
  revalidatePath(`/wahl/${electionId}/wahltag`);
  revalidatePath(`/wahl/${electionId}/wahltag/briefwahl`);
  revalidatePath(`/wahl/${electionId}/wahltag/briefwahl/anschriften`);
}

async function berechtigt(permission: "voters.edit" | "election.manage") {
  try {
    return await requirePermission(permission);
  } catch (e) {
    if (e instanceof ForbiddenError) return null;
    throw e;
  }
}

const leerZuUndefined = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s === "" ? undefined : s;
};

/** Anschrift einer Person mit Briefwahlantrag speichern. Inhalt landet nicht im Audit-Log. */
export async function saveAnschriftAction(
  _prev: AnschriftState,
  formData: FormData,
): Promise<AnschriftState> {
  const session = await berechtigt("voters.edit");
  if (!session) return { error: "Keine Berechtigung." };
  const voterId = uuid.safeParse(formData.get("voterId"));
  if (!voterId.success) return { error: "Person nicht gefunden." };
  const parsed = anschriftSchema.safeParse({
    zusatz: leerZuUndefined(formData.get("zusatz")),
    strasse: leerZuUndefined(formData.get("strasse")) ?? "",
    plz: leerZuUndefined(formData.get("plz")) ?? "",
    ort: leerZuUndefined(formData.get("ort")) ?? "",
    land: leerZuUndefined(formData.get("land")),
  });
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Anschrift ungültig" };

  const voter = await prisma.voter.findUnique({
    where: { id: voterId.data },
    select: {
      electionId: true,
      wahlberechtigt: true,
      briefwahlBeantragtAm: true,
      anschriftEnc: true,
    },
  });
  if (!voter) return { error: "Person nicht gefunden." };
  if (!voter.wahlberechtigt || !voter.briefwahlBeantragtAm)
    return {
      error:
        "Anschriften werden nur für die Briefwahl gespeichert – bitte zuerst den Antrag erfassen.",
    };
  await setAnschrift(voterId.data, parsed.data);
  await writeAudit({
    userId: session.user.id,
    action: voter.anschriftEnc
      ? "briefwahl.anschrift.changed"
      : "briefwahl.anschrift.set",
    objectType: "voter",
    objectId: voterId.data,
    fields: ["anschrift"],
  });
  refresh(voter.electionId);
  return { ok: true, message: "Gespeichert." };
}

/** Anschrift löschen (z. B. nach dem Versand, wenn sie nicht mehr gebraucht wird). */
export async function deleteAnschriftAction(formData: FormData): Promise<void> {
  const session = await requirePermission("voters.edit");
  const voterId = uuid.parse(formData.get("voterId"));
  const voter = await prisma.voter.findUniqueOrThrow({
    where: { id: voterId },
    select: { electionId: true },
  });
  await setAnschrift(voterId, null);
  await writeAudit({
    userId: session.user.id,
    action: "briefwahl.anschrift.deleted",
    objectType: "voter",
    objectId: voterId,
    fields: ["anschrift"],
  });
  refresh(voter.electionId);
}

/** Postanschrift des Wahlvorstands (Rücksendeangabe und Empfänger der Wahlbriefe). */
export async function saveRuecksendeAction(
  _prev: AnschriftState,
  formData: FormData,
): Promise<AnschriftState> {
  const session = await berechtigt("election.manage");
  if (!session) return { error: "Nur der Vorsitz kann das ändern." };
  const electionId = uuid.safeParse(formData.get("electionId"));
  if (!electionId.success) return { error: "Wahl nicht gefunden." };
  const wert = z
    .string()
    .trim()
    .max(150, "Höchstens 150 Zeichen")
    .safeParse(formData.get("ruecksendeAnschrift") ?? "");
  if (!wert.success) return { error: wert.error.issues[0]?.message };
  const election = await prisma.election.findUniqueOrThrow({
    where: { id: electionId.data },
    select: { wahlausschreibenAngaben: true },
  });
  const angaben = {
    ...parseAngaben(election.wahlausschreibenAngaben),
    ruecksendeAnschrift: wert.data || undefined,
  };
  await prisma.election.update({
    where: { id: electionId.data },
    data: { wahlausschreibenAngaben: angaben },
  });
  await writeAudit({
    userId: session.user.id,
    action: "election.ruecksendeanschrift",
    objectType: "election",
    objectId: electionId.data,
    fields: ["ruecksendeAnschrift"],
  });
  refresh(electionId.data);
  return { ok: true, message: "Gespeichert." };
}
