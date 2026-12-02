import "server-only";
import {
  angabenStand,
  aufgabenStandSchema,
  einreichungSchema,
  rueckmeldungSchema,
  einreichungStatus,
  parseDatenschutzAngaben,
  type AufgabenStand,
  type DatenschutzAngaben,
  type Einreichung,
  type EinreichungStatus,
  type Rueckmeldung,
} from "@/lib/datenschutz";
import { prisma } from "@/lib/prisma";

const DATENSCHUTZ = "datenschutz";
const AUFGABEN = "datenschutz-aufgaben";
const EINREICHUNG = "datenschutz-einreichung";
const RUECKMELDUNG = "datenschutz-rueckmeldung";

export async function loadAufgabenStand(): Promise<AufgabenStand> {
  const e = await prisma.einstellung.findUnique({
    where: { schluessel: AUFGABEN },
  });
  const r = aufgabenStandSchema.safeParse(e?.wert ?? {});
  return r.success ? r.data : {};
}

/** Aufgabe abhaken bzw. wieder öffnen. */
export async function toggleAufgabe(
  key: string,
  userId: string,
): Promise<boolean> {
  const stand = await loadAufgabenStand();
  const erledigt = !stand[key];
  if (erledigt)
    stand[key] = { erledigtAm: new Date().toISOString(), von: userId };
  else delete stand[key];
  await prisma.einstellung.upsert({
    where: { schluessel: AUFGABEN },
    create: { schluessel: AUFGABEN, wert: stand, geaendertVon: userId },
    update: { wert: stand, geaendertVon: userId },
  });
  return erledigt;
}

export async function loadDatenschutzAngaben(): Promise<{
  angaben: DatenschutzAngaben;
  geaendertAm: Date | null;
}> {
  const e = await prisma.einstellung.findUnique({
    where: { schluessel: DATENSCHUTZ },
  });
  return {
    angaben: parseDatenschutzAngaben(e?.wert),
    geaendertAm: e?.geaendertAm ?? null,
  };
}

export async function saveDatenschutzAngaben(
  angaben: DatenschutzAngaben,
  userId: string,
): Promise<void> {
  await prisma.einstellung.upsert({
    where: { schluessel: DATENSCHUTZ },
    create: { schluessel: DATENSCHUTZ, wert: angaben, geaendertVon: userId },
    update: { wert: angaben, geaendertVon: userId },
  });
}

export async function loadEinreichung(): Promise<Einreichung | null> {
  const e = await prisma.einstellung.findUnique({
    where: { schluessel: EINREICHUNG },
  });
  if (!e) return null;
  const r = einreichungSchema.safeParse(e.wert);
  return r.success ? r.data : null;
}

/** Unterlagen als eingereicht vermerken (ersetzt eine frühere Einreichung). */
export async function saveEinreichung(
  anmerkung: string | undefined,
  userId: string,
  angaben: DatenschutzAngaben,
): Promise<void> {
  const wert: Einreichung = {
    eingereichtAm: new Date().toISOString(),
    von: userId,
    stand: angabenStand(angaben),
    ...(anmerkung ? { anmerkung } : {}),
  };
  await prisma.$transaction([
    prisma.einstellung.upsert({
      where: { schluessel: EINREICHUNG },
      create: { schluessel: EINREICHUNG, wert, geaendertVon: userId },
      update: { wert, geaendertVon: userId },
    }),
    // Eine offene Bitte um Prüfung ist mit der Einreichung beantwortet
    prisma.einstellung.deleteMany({ where: { schluessel: RUECKMELDUNG } }),
  ]);
}

export async function loadRueckmeldung(): Promise<Rueckmeldung | null> {
  const e = await prisma.einstellung.findUnique({
    where: { schluessel: RUECKMELDUNG },
  });
  if (!e) return null;
  const r = rueckmeldungSchema.safeParse(e.wert);
  return r.success ? r.data : null;
}

/** Bitte des Wahlvorstands um (erneute) Prüfung speichern (ersetzt eine frühere). */
export async function saveRueckmeldung(
  text: string | undefined,
  userId: string,
): Promise<void> {
  const wert: Rueckmeldung = {
    am: new Date().toISOString(),
    von: userId,
    ...(text ? { text } : {}),
  };
  await prisma.einstellung.upsert({
    where: { schluessel: RUECKMELDUNG },
    create: { schluessel: RUECKMELDUNG, wert, geaendertVon: userId },
    update: { wert, geaendertVon: userId },
  });
}

export async function deleteRueckmeldung(): Promise<void> {
  await prisma.einstellung.deleteMany({ where: { schluessel: RUECKMELDUNG } });
}

async function anzeigename(id: string | undefined | null) {
  if (!id) return undefined;
  const u = await prisma.user.findUnique({
    where: { id },
    select: { name: true, displayUsername: true, username: true },
  });
  return u ? u.name || u.displayUsername || u.username || undefined : undefined;
}

/** Offene Bitte des Wahlvorstands um Prüfung samt Anzeigename. */
export async function loadRueckmeldungStatus(): Promise<
  (Omit<Rueckmeldung, "am"> & { am: Date; name?: string }) | null
> {
  const r = await loadRueckmeldung();
  if (!r) return null;
  return { ...r, am: new Date(r.am), name: await anzeigename(r.von) };
}

export async function deleteEinreichung(): Promise<void> {
  await prisma.einstellung.deleteMany({ where: { schluessel: EINREICHUNG } });
}

/** Stand der Einreichung samt Anzeigename der einreichenden Person. */
export async function loadEinreichungStatus(
  angabenGeaendertAm: Date | null,
  aktuelleAngaben?: DatenschutzAngaben,
): Promise<EinreichungStatus & { name?: string }> {
  const status = einreichungStatus(
    await loadEinreichung(),
    angabenGeaendertAm,
    aktuelleAngaben,
  );
  if (status.art === "offen" || !status.von) return status;
  const u = await prisma.user.findUnique({
    where: { id: status.von },
    select: { name: true, displayUsername: true, username: true },
  });
  return {
    ...status,
    name: u
      ? u.name || u.displayUsername || u.username || undefined
      : undefined,
  };
}
