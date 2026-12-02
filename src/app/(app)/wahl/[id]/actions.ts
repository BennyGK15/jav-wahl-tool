"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { toDbDate } from "@/lib/dates";
import { FRISTENDEN_MIT_UHRZEIT } from "@/lib/fristen";
import { istVerschiebbar } from "@/lib/fristen/spielraum";
import { hasPermission } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { ForbiddenError, requirePermission } from "@/lib/session";
import { parseAngaben } from "@/lib/wahlausschreiben";
import { recalculateDeadlines } from "@/server/elections";
import { ladeKalender } from "@/server/kalender";

const id = z.uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum ungültig");
const timeSchema = z.union([
  z.literal(""),
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Uhrzeit ungültig"),
]);

function refresh(electionId: string) {
  revalidatePath(`/wahl/${electionId}`);
  // Phasenstatus in der Navigation und „Jetzt zu tun“ auf der Übersicht aktualisieren
  revalidatePath("/", "layout");
}

export async function toggleDeadlineDone(formData: FormData): Promise<void> {
  const session = await requirePermission("deadlines.edit");
  const deadlineId = id.parse(formData.get("deadlineId"));
  const deadline = await prisma.deadline.findUniqueOrThrow({
    where: { id: deadlineId },
  });
  const done = deadline.erledigtAm == null;
  await prisma.deadline.update({
    where: { id: deadlineId },
    data: done
      ? { erledigtAm: new Date(), erledigtVon: session.user.id }
      : { erledigtAm: null, erledigtVon: null },
  });
  await writeAudit({
    userId: session.user.id,
    action: done ? "deadline.done" : "deadline.reopened",
    objectType: "deadline",
    objectId: deadlineId,
  });
  refresh(deadline.electionId);
}

export type TerminState = {
  error?: string;
  ok?: boolean;
  message?: string;
  hinweise?: string[];
};

/**
 * Termin im rechtlichen Rahmen verschieben und/oder die Uhrzeit des Fristendes festlegen.
 * Datum: nur der Vorsitz (Beschluss des Wahlvorstands); Uhrzeit: alle mit Bearbeitungsrecht.
 */
export async function terminAendernAction(
  _prev: TerminState,
  formData: FormData,
): Promise<TerminState> {
  let session;
  try {
    session = await requirePermission("deadlines.edit");
  } catch (e) {
    if (e instanceof ForbiddenError)
      return { error: "Keine Berechtigung, Termine zu ändern." };
    throw e;
  }
  const parsed = z
    .object({
      deadlineId: id,
      datum: isoDate.optional(),
      uhrzeit: timeSchema.optional(),
    })
    .safeParse({
      deadlineId: formData.get("deadlineId"),
      datum: formData.get("datum") ?? undefined,
      uhrzeit: formData.get("uhrzeit") ?? undefined,
    });
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Eingabe ungültig" };
  const { deadlineId, datum, uhrzeit } = parsed.data;

  const deadline = await prisma.deadline.findUnique({
    where: { id: deadlineId },
    include: { election: true },
  });
  if (!deadline) return { error: "Termin nicht gefunden." };
  if (deadline.erledigtAm)
    return {
      error:
        "Erledigte Termine bleiben unverändert. Bei Bedarf zuerst den Haken entfernen.",
    };
  const { election } = deadline;
  const key = deadline.ruleKey;
  const angaben = parseAngaben(election.wahlausschreibenAngaben);

  // Uhrzeit: Fristen enden nicht vor Dienstschluss der Mehrheit (§ 55 Abs. 2 Satz 2 LPVGWO)
  const uhrzeitGeaendert =
    uhrzeit !== undefined && (uhrzeit || null) !== deadline.uhrzeit;
  if (uhrzeitGeaendert && uhrzeit) {
    if (!FRISTENDEN_MIT_UHRZEIT.includes(key))
      return { error: "Für diesen Termin gibt es keine Uhrzeit." };
    if (angaben.dienstschluss && uhrzeit < angaben.dienstschluss)
      return {
        error: `Ein Fristende darf nicht vor dem Dienstschluss der Mehrheit (${angaben.dienstschluss} Uhr) liegen (§ 55 Abs. 2 Satz 2 LPVGWO).`,
      };
  }

  const aktuell = deadline.datum.toISOString().slice(0, 10);
  const datumGeaendert = datum !== undefined && datum !== aktuell;
  let hinweise: string[] = [];
  if (datumGeaendert) {
    if (!hasPermission(session.user.role, "election.manage"))
      return { error: "Termine verschieben kann nur der Vorsitz." };
    if (!istVerschiebbar(key))
      return {
        error:
          "Dieser Termin ist gesetzlich festgelegt und lässt sich nicht verschieben.",
      };
    const { zeilen } = await ladeKalender(election.id, { key, datum });
    const zeile = zeilen.find((z) => z.key === key);
    if (zeile?.pruefung.fehler) return { error: zeile.pruefung.fehler };
    hinweise = zeile?.pruefung.hinweise ?? [];

    if (key === "wahlausschreiben") {
      const freigegeben = await prisma.document.count({
        where: { electionId: election.id, typ: "wahlausschreiben" },
      });
      if (freigegeben)
        return {
          error:
            "Das Wahlausschreiben ist bereits freigegeben – das Datum des Erlasses steht fest.",
        };
      await prisma.election.update({
        where: { id: election.id },
        data: { wahlausschreibenAm: toDbDate(datum) },
      });
      // Stichtag, Einreichungs- und Berichtigungsfrist hängen am Erlass
      await recalculateDeadlines(election.id);
    } else {
      await prisma.deadline.update({
        where: { id: deadline.id },
        data: {
          datum: toDbDate(datum),
          manuellUeberschrieben: zeile?.gesetzlich !== datum,
        },
      });
    }
  }
  if (uhrzeitGeaendert) {
    await prisma.deadline.update({
      where: { id: deadline.id },
      data: { uhrzeit: uhrzeit || null },
    });
  }
  if (!datumGeaendert && !uhrzeitGeaendert)
    return { ok: true, message: "Keine Änderung." };

  await writeAudit({
    userId: session.user.id,
    action: datumGeaendert ? "deadline.moved" : "deadline.time",
    objectType: "deadline",
    objectId: deadline.id,
    fields: [
      key,
      ...(datumGeaendert ? ["datum"] : []),
      ...(uhrzeitGeaendert ? ["uhrzeit"] : []),
    ],
  });
  refresh(election.id);
  return { ok: true, message: "Gespeichert.", hinweise };
}

/** Verschobenen Termin auf den gesetzlichen (spätesten bzw. Mindest-)Termin zurücksetzen. */
export async function terminZuruecksetzenAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("election.manage");
  const deadlineId = id.parse(formData.get("deadlineId"));
  const deadline = await prisma.deadline.findUniqueOrThrow({
    where: { id: deadlineId },
  });
  if (deadline.erledigtAm) return;
  if (deadline.ruleKey === "wahlausschreiben") {
    const freigegeben = await prisma.document.count({
      where: { electionId: deadline.electionId, typ: "wahlausschreiben" },
    });
    if (freigegeben) return;
    await prisma.election.update({
      where: { id: deadline.electionId },
      data: { wahlausschreibenAm: null },
    });
  } else {
    await prisma.deadline.update({
      where: { id: deadlineId },
      data: { manuellUeberschrieben: false },
    });
  }
  await recalculateDeadlines(deadline.electionId);
  await writeAudit({
    userId: session.user.id,
    action: "deadline.reset",
    objectType: "deadline",
    objectId: deadlineId,
    fields: [deadline.ruleKey],
  });
  refresh(deadline.electionId);
}

/** Dienstschluss speichern und bei Fristenden ohne Uhrzeit eintragen. */
export async function setDienstschlussAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("election.manage");
  const electionId = id.parse(formData.get("electionId"));
  const dienstschluss = z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .parse(formData.get("dienstschluss"));
  const election = await prisma.election.findUniqueOrThrow({
    where: { id: electionId },
  });
  await prisma.$transaction([
    prisma.election.update({
      where: { id: electionId },
      data: {
        wahlausschreibenAngaben: {
          ...parseAngaben(election.wahlausschreibenAngaben),
          dienstschluss,
        },
      },
    }),
    prisma.deadline.updateMany({
      where: {
        electionId,
        ruleKey: { in: [...FRISTENDEN_MIT_UHRZEIT] },
        uhrzeit: null,
      },
      data: { uhrzeit: dienstschluss },
    }),
  ]);
  await writeAudit({
    userId: session.user.id,
    action: "election.dienstschluss",
    objectType: "election",
    objectId: electionId,
    fields: ["dienstschluss"],
  });
  revalidatePath(`/wahl/${electionId}`);
}

/** Dienstschluss bei ALLEN offenen Fristenden mit Uhrzeit eintragen (überschreibt abweichende Uhrzeiten). */
export async function applyDienstschlussAllAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("deadlines.edit");
  const electionId = id.parse(formData.get("electionId"));
  const election = await prisma.election.findUniqueOrThrow({
    where: { id: electionId },
  });
  const dienstschluss = parseAngaben(
    election.wahlausschreibenAngaben,
  ).dienstschluss;
  if (!dienstschluss) throw new Error("Kein Dienstschluss festgelegt");
  await prisma.deadline.updateMany({
    where: {
      electionId,
      ruleKey: { in: [...FRISTENDEN_MIT_UHRZEIT] },
      erledigtAm: null,
    },
    data: { uhrzeit: dienstschluss },
  });
  await writeAudit({
    userId: session.user.id,
    action: "deadline.time",
    objectType: "election",
    objectId: electionId,
    fields: ["uhrzeit"],
  });
  revalidatePath(`/wahl/${electionId}`);
}
