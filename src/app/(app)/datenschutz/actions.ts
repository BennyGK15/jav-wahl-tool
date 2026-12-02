"use server";

import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import {
  ANMERKUNG_MAX,
  angabenVollstaendig,
  DATENSCHUTZ_FELDER,
  datenschutzAngabenSchema,
} from "@/lib/datenschutz";
import { ForbiddenError, requirePermission } from "@/lib/session";
import {
  deleteEinreichung,
  deleteRueckmeldung,
  loadDatenschutzAngaben,
  saveDatenschutzAngaben,
  saveEinreichung,
  saveRueckmeldung,
  toggleAufgabe,
} from "@/server/einstellungen";
import { z } from "zod";
import { DATENSCHUTZ_AUFGABEN } from "@/lib/datenschutz";

export type DatenschutzState = { error?: string; ok?: boolean };

export async function saveDatenschutzAction(
  _prev: DatenschutzState,
  formData: FormData,
): Promise<DatenschutzState> {
  try {
    const session = await requirePermission("privacy.manage");
    const roh = Object.fromEntries(
      DATENSCHUTZ_FELDER.map((f) => [
        f.key,
        String(formData.get(f.key) ?? "").trim(),
      ]).filter(([, v]) => v !== ""),
    );
    const r = datenschutzAngabenSchema.safeParse(roh);
    if (!r.success)
      return { error: r.error.issues[0]?.message ?? "Eingabe ungültig" };
    await saveDatenschutzAngaben(r.data, session.user.id);
    await writeAudit({
      userId: session.user.id,
      action: "privacy.settings",
      objectType: "einstellung",
      objectId: "datenschutz",
      fields: Object.keys(r.data),
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof ForbiddenError) return { error: "Keine Berechtigung." };
    throw e;
  }
}

/** Von Hand zu erledigende Aufgabe abhaken bzw. wieder öffnen. */
export async function toggleAufgabeAction(formData: FormData): Promise<void> {
  const session = await requirePermission("privacy.manage");
  const key = z
    .enum(
      DATENSCHUTZ_AUFGABEN.filter((a) => !("automatisch" in a)).map(
        (a) => a.key,
      ) as [string, ...string[]],
    )
    .parse(formData.get("aufgabe"));
  const erledigt = await toggleAufgabe(key, session.user.id);
  await writeAudit({
    userId: session.user.id,
    action: erledigt ? "privacy.task.done" : "privacy.task.reopened",
    objectType: "einstellung",
    objectId: key,
  });
  revalidatePath("/datenschutz", "layout");
}

export type EinreichungState = { error?: string; ok?: boolean };

/** Die/der Datenschutzbeauftragte reicht die Unterlagen als abgestimmt ein. */
export async function einreichenAction(
  _prev: EinreichungState,
  formData: FormData,
): Promise<EinreichungState> {
  try {
    const session = await requirePermission("privacy.submit");
    const anmerkung = z
      .string()
      .trim()
      .max(ANMERKUNG_MAX, `Anmerkung höchstens ${ANMERKUNG_MAX} Zeichen`)
      .safeParse(String(formData.get("anmerkung") ?? ""));
    if (!anmerkung.success)
      return {
        error: anmerkung.error.issues[0]?.message ?? "Eingabe ungültig",
      };
    const { angaben } = await loadDatenschutzAngaben();
    if (!angabenVollstaendig(angaben))
      return { error: "Bitte zuerst alle Angaben ausfüllen und speichern." };
    await saveEinreichung(
      anmerkung.data || undefined,
      session.user.id,
      angaben,
    );
    await writeAudit({
      userId: session.user.id,
      action: "privacy.submitted",
      objectType: "einstellung",
      objectId: "datenschutz-einreichung",
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof ForbiddenError) return { error: "Keine Berechtigung." };
    throw e;
  }
}

export async function zurueckziehenAction(): Promise<void> {
  const session = await requirePermission("privacy.submit");
  await deleteEinreichung();
  await writeAudit({
    userId: session.user.id,
    action: "privacy.withdrawn",
    objectType: "einstellung",
    objectId: "datenschutz-einreichung",
  });
  revalidatePath("/", "layout");
}

/**
 * Der Wahlvorstand (oder die Administration) bittet die/den Datenschutzbeauftragte(n), die Unterlagen
 * (erneut) zu prüfen und einzureichen – z. B. nach einer Änderung oder als Antwort auf eine Anmerkung.
 */
export async function pruefungAnfordernAction(
  _prev: EinreichungState,
  formData: FormData,
): Promise<EinreichungState> {
  try {
    const session = await requirePermission("privacy.manage");
    const text = z
      .string()
      .trim()
      .max(ANMERKUNG_MAX, `Nachricht höchstens ${ANMERKUNG_MAX} Zeichen`)
      .safeParse(String(formData.get("text") ?? ""));
    if (!text.success)
      return { error: text.error.issues[0]?.message ?? "Eingabe ungültig" };
    await saveRueckmeldung(text.data || undefined, session.user.id);
    await writeAudit({
      userId: session.user.id,
      action: "privacy.review.requested",
      objectType: "einstellung",
      objectId: "datenschutz-rueckmeldung",
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof ForbiddenError) return { error: "Keine Berechtigung." };
    throw e;
  }
}

/** Bitte um Prüfung zurücknehmen bzw. – durch die/den DSB – als gesehen schließen. */
export async function rueckmeldungSchliessenAction(): Promise<void> {
  const session = await requirePermission("privacy.manage");
  await deleteRueckmeldung();
  await writeAudit({
    userId: session.user.id,
    action: "privacy.review.closed",
    objectType: "einstellung",
    objectId: "datenschutz-rueckmeldung",
  });
  revalidatePath("/", "layout");
}
