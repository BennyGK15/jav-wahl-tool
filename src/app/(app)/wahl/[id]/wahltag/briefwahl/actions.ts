"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { anschriftSchema } from "@/lib/anschrift";
import { ZURUECKWEISUNG_KEYS } from "@/lib/briefwahl";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { ForbiddenError, requirePermission } from "@/lib/session";
import { parseAngaben } from "@/lib/wahlausschreiben";
import { setAnschrift } from "@/server/voters";

export type AnschriftState = { error?: string; ok?: boolean; message?: string };

const uuid = z.uuid();

function refresh(electionId: string) {
  revalidatePath(`/wahl/${electionId}`);
  revalidatePath(`/urne/${electionId}`);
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

// ---------------------------------------------------------------------------
// Briefwahl erfassen, anordnen, Versand, Eingang, Prüfung (§§ 23–25 LPVGWO)
// ---------------------------------------------------------------------------

async function waehler(voterId: string) {
  return prisma.voter.findUnique({
    where: { id: voterId },
    select: {
      id: true,
      electionId: true,
      wahlberechtigt: true,
      votedAt: true,
      stimmabgabeArt: true,
      briefwahlBeantragtAm: true,
      briefwahlVersandtAm: true,
      briefwahlEingangAm: true,
      wahlbriefGeprueftAm: true,
      wahlbriefZurueckgewiesen: true,
    },
  });
}

/** Antrag einer Person auf Briefwahl erfassen (§ 23 Abs. 1). */
export async function antragErfassenAction(
  _prev: AnschriftState,
  formData: FormData,
): Promise<AnschriftState> {
  const session = await berechtigt("voters.edit");
  if (!session) return { error: "Keine Berechtigung." };
  const voterId = uuid.safeParse(formData.get("voterId"));
  if (!voterId.success) return { error: "Bitte eine Person auswählen." };
  const v = await waehler(voterId.data);
  if (!v?.wahlberechtigt)
    return { error: "Nur Wahlberechtigte können Briefwahl beantragen." };
  if (v.votedAt) return { error: "Die Person hat bereits gewählt." };
  if (v.briefwahlBeantragtAm)
    return { error: "Für diese Person ist die Briefwahl bereits erfasst." };
  await prisma.voter.update({
    where: { id: v.id },
    data: { briefwahlBeantragtAm: new Date(), briefwahlArt: "antrag" },
  });
  await writeAudit({
    userId: session.user.id,
    action: "briefwahl.beantragt.set",
    objectType: "voter",
    objectId: v.id,
    fields: ["briefwahlBeantragtAm", "briefwahlArt"],
  });
  refresh(v.electionId);
  return { ok: true, message: "Antrag erfasst." };
}

/**
 * Briefwahl anordnen: für alle Wahlberechtigten einer Außenstelle (§ 24) oder für einzelne Personen, die
 * für längere Dauer außerhalb der Dienststelle beschäftigt sind (§ 25, Ermessen des Wahlvorstands).
 */
export async function anordnenAction(
  _prev: AnschriftState,
  formData: FormData,
): Promise<AnschriftState> {
  const session = await berechtigt("election.manage");
  if (!session)
    return { error: "Die Anordnung beschließt der Wahlvorstand (Vorsitz)." };
  const electionId = uuid.safeParse(formData.get("electionId"));
  if (!electionId.success) return { error: "Wahl nicht gefunden." };
  const art = z
    .enum(["aussenstelle", "ausserhalb"])
    .safeParse(formData.get("art"));
  if (!art.success) return { error: "Bitte die Art der Anordnung wählen." };

  let ids: string[] = [];
  if (art.data === "aussenstelle") {
    const oe = String(formData.get("organisationseinheit") ?? "").trim();
    if (!oe) return { error: "Bitte die Außenstelle auswählen." };
    ids = (
      await prisma.voter.findMany({
        where: {
          electionId: electionId.data,
          wahlberechtigt: true,
          organisationseinheit: oe,
          votedAt: null,
          briefwahlBeantragtAm: null,
        },
        select: { id: true },
      })
    ).map((v) => v.id);
  } else {
    const ids2 = z
      .array(uuid)
      .safeParse(formData.getAll("voterId").map(String));
    if (!ids2.success || ids2.data.length === 0)
      return { error: "Bitte mindestens eine Person auswählen." };
    ids = (
      await prisma.voter.findMany({
        where: {
          id: { in: ids2.data },
          electionId: electionId.data,
          wahlberechtigt: true,
          votedAt: null,
          briefwahlBeantragtAm: null,
        },
        select: { id: true },
      })
    ).map((v) => v.id);
  }
  if (ids.length === 0)
    return {
      error:
        "Keine passenden Personen – sie haben schon Briefwahl oder bereits gewählt.",
    };
  await prisma.voter.updateMany({
    where: { id: { in: ids } },
    data: { briefwahlBeantragtAm: new Date(), briefwahlArt: art.data },
  });
  await writeAudit({
    userId: session.user.id,
    action: `briefwahl.angeordnet.${art.data}`,
    objectType: "election",
    objectId: electionId.data,
    fields: [`anzahl:${ids.length}`],
  });
  refresh(electionId.data);
  revalidatePath(`/wahl/${electionId.data}/wahlausschreiben`);
  return {
    ok: true,
    message: `Briefwahl für ${ids.length} ${ids.length === 1 ? "Person" : "Personen"} angeordnet.`,
  };
}

/** Briefwahl einer Person aufheben (Antrag zurückgenommen bzw. Anordnung aufgehoben) – nur vor dem Versand. */
export async function briefwahlAufhebenAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("voters.edit");
  const v = await waehler(uuid.parse(formData.get("voterId")));
  if (!v || v.briefwahlVersandtAm) return;
  await prisma.voter.update({
    where: { id: v.id },
    data: {
      briefwahlBeantragtAm: null,
      briefwahlArt: null,
      // Die Anschrift wird nur für die Briefwahl gebraucht
      anschriftEnc: null,
    },
  });
  await writeAudit({
    userId: session.user.id,
    action: "briefwahl.beantragt.unset",
    objectType: "voter",
    objectId: v.id,
    fields: ["briefwahlBeantragtAm", "briefwahlArt", "anschrift"],
  });
  refresh(v.electionId);
}

/** Aushändigung bzw. Versand der Unterlagen samt Merkblatt vermerken (§ 23 Abs. 1) – oder zurücknehmen. */
export async function versandAction(formData: FormData): Promise<void> {
  const session = await requirePermission("voters.edit");
  const v = await waehler(uuid.parse(formData.get("voterId")));
  if (!v || !v.briefwahlBeantragtAm || v.briefwahlEingangAm) return;
  const setzen = !v.briefwahlVersandtAm;
  await prisma.voter.update({
    where: { id: v.id },
    data: { briefwahlVersandtAm: setzen ? new Date() : null },
  });
  await writeAudit({
    userId: session.user.id,
    action: `briefwahl.versandt.${setzen ? "set" : "unset"}`,
    objectType: "voter",
    objectId: v.id,
    fields: ["briefwahlVersandtAm"],
  });
  refresh(v.electionId);
}

/** Eingang des Wahlbriefs vermerken – oder zurücknehmen (nur vor der Prüfung). */
export async function eingangAction(formData: FormData): Promise<void> {
  const session = await requirePermission("voters.edit");
  const v = await waehler(uuid.parse(formData.get("voterId")));
  if (!v || !v.briefwahlVersandtAm || v.wahlbriefGeprueftAm) return;
  const setzen = !v.briefwahlEingangAm;
  await prisma.voter.update({
    where: { id: v.id },
    data: { briefwahlEingangAm: setzen ? new Date() : null },
  });
  await writeAudit({
    userId: session.user.id,
    action: `briefwahl.eingegangen.${setzen ? "set" : "unset"}`,
    objectType: "voter",
    objectId: v.id,
    fields: ["briefwahlEingangAm"],
  });
  refresh(v.electionId);
}

/**
 * Prüfung des Wahlbriefs (§ 23 Abs. 3–6): zulassen → Stimmabgabe vermerken (der Stimmzettelumschlag kommt
 * ungeöffnet in die Urne); zurückweisen → mit Grund, keine Stimmabgabe.
 */
export async function wahlbriefPruefenAction(
  _prev: AnschriftState,
  formData: FormData,
): Promise<AnschriftState> {
  const session = await berechtigt("voters.edit");
  if (!session) return { error: "Keine Berechtigung." };
  const voterId = uuid.safeParse(formData.get("voterId"));
  const entscheidung = z
    .enum(["zulassen", ...ZURUECKWEISUNG_KEYS])
    // „Zulassen“ kommt vom Knopf, ein Zurückweisungsgrund aus der Auswahl
    .safeParse(formData.get("entscheidung") ?? formData.get("grund"));
  if (!voterId.success || !entscheidung.success)
    return { error: "Bitte eine Entscheidung wählen." };
  const v = await waehler(voterId.data);
  if (!v) return { error: "Person nicht gefunden." };
  if (!v.briefwahlEingangAm)
    return { error: "Bitte zuerst den Eingang des Wahlbriefs vermerken." };
  if (v.wahlbriefGeprueftAm)
    return { error: "Der Wahlbrief ist bereits geprüft." };

  if (entscheidung.data === "zulassen") {
    // Bedingtes Update: keine doppelte Stimmabgabe (z. B. wenn die Person doch an der Urne gewählt hat)
    const { count } = await prisma.voter.updateMany({
      where: { id: v.id, votedAt: null },
      data: {
        wahlbriefGeprueftAm: new Date(),
        votedAt: new Date(),
        votedMarkedBy: session.user.id,
        stimmabgabeArt: "brief",
      },
    });
    if (count === 0)
      return {
        error:
          "Für diese Person ist bereits eine Stimmabgabe vermerkt – der Wahlbrief ist zurückzuweisen bzw. als Vorkommnis festzuhalten.",
      };
  } else {
    await prisma.voter.update({
      where: { id: v.id },
      data: {
        wahlbriefGeprueftAm: new Date(),
        wahlbriefZurueckgewiesen: entscheidung.data,
      },
    });
  }
  await writeAudit({
    userId: session.user.id,
    action:
      entscheidung.data === "zulassen"
        ? "briefwahl.zugelassen"
        : "briefwahl.zurueckgewiesen",
    objectType: "voter",
    objectId: v.id,
    fields:
      entscheidung.data === "zulassen"
        ? ["wahlbriefGeprueftAm", "votedAt", "stimmabgabeArt"]
        : ["wahlbriefGeprueftAm", `grund:${entscheidung.data}`],
  });
  refresh(v.electionId);
  return {
    ok: true,
    message:
      entscheidung.data === "zulassen"
        ? "Zugelassen – Stimmabgabe vermerkt. Stimmzettelumschlag ungeöffnet in die Urne."
        : "Zurückgewiesen – Wahlbrief aussondern und der Niederschrift beifügen.",
  };
}

/** Prüfung zurücknehmen (nur bei Fehleingabe, Vorsitz) – hebt auch den Vermerk der Stimmabgabe auf. */
export async function pruefungZuruecknehmenAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("election.manage");
  const v = await waehler(uuid.parse(formData.get("voterId")));
  if (!v?.wahlbriefGeprueftAm) return;
  const result = await prisma.result.findUnique({
    where: { electionId: v.electionId },
    select: { festgestelltAm: true },
  });
  if (result?.festgestelltAm) return;
  await prisma.voter.update({
    where: { id: v.id },
    data: {
      wahlbriefGeprueftAm: null,
      wahlbriefZurueckgewiesen: null,
      ...(v.stimmabgabeArt === "brief"
        ? { votedAt: null, votedMarkedBy: null, stimmabgabeArt: null }
        : {}),
    },
  });
  await writeAudit({
    userId: session.user.id,
    action: "briefwahl.pruefung.reopened",
    objectType: "voter",
    objectId: v.id,
    fields: ["wahlbriefGeprueftAm", "wahlbriefZurueckgewiesen", "votedAt"],
  });
  refresh(v.electionId);
}
