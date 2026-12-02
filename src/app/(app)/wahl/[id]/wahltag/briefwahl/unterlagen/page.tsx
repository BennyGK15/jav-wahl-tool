import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Briefkopf } from "@/components/dokument";
import { PrintButton } from "@/components/print-button";
import {
  anschriftZeilen,
  BRIEF_MASSE,
  briefForm,
  type BriefMasse,
} from "@/lib/anschrift";
import { writeAudit } from "@/lib/audit";
import { fromDbDate, todayBerlin } from "@/lib/dates";
import { formatWahltage, letzterTag } from "@/lib/planung";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/rbac";
import { requireSession } from "@/lib/session";
import { ZURUECKWEISUNG } from "@/lib/briefwahl";
import { formatIsoDate } from "@/lib/utils";
import { parseAngaben } from "@/lib/wahlausschreiben";
import { anschriftenLesen } from "@/server/voters";

export const metadata = { title: "Briefwahlunterlagen" };

const mm = (n: number) => `${n}mm`;

/** Falz- und Lochmarken am linken Blattrand (DIN 5008). */
function Marken({ m }: Readonly<{ m: BriefMasse }>) {
  return (
    <>
      {m.falz.map((y) => (
        <span
          key={y}
          aria-hidden
          className="absolute border-t-[0.3mm] border-black"
          style={{ top: mm(y), left: mm(4), width: mm(6) }}
        />
      ))}
      <span
        aria-hidden
        className="absolute border-t-[0.3mm] border-black"
        style={{ top: mm(m.loch), left: mm(4), width: mm(9) }}
      />
    </>
  );
}

/** Anschriftfeld 85 × 45 mm: oben Zusatz- und Vermerkzone mit Rücksendeangabe, darunter die Anschrift. */
function Anschriftfeld({
  m,
  ruecksende,
  zeilen,
}: Readonly<{
  m: BriefMasse;
  ruecksende?: string;
  zeilen: ReactNode;
}>) {
  return (
    <div
      // Text ab der Fluchtlinie 25 mm (5 mm Innenabstand im 85 mm breiten Feld)
      className="absolute flex flex-col pl-[5mm]"
      style={{
        top: mm(m.anschriftOben),
        left: mm(m.anschriftLinks),
        width: mm(m.anschriftBreite),
        height: mm(m.anschriftHoehe),
      }}
    >
      <div
        className="flex flex-col justify-end overflow-hidden pb-[1mm]"
        style={{ height: mm(m.zusatzzone) }}
      >
        {ruecksende && (
          <p className="truncate text-[6.5pt] leading-tight underline">
            {ruecksende}
          </p>
        )}
      </div>
      <div className="overflow-hidden text-[10pt] leading-[4.23mm]">
        {zeilen}
      </div>
    </div>
  );
}

/** Briefkopf oberhalb des Anschriftfelds (bei Form A sehr knapp). */
function Kopf({
  m,
  dienststelle,
  art,
}: Readonly<{ m: BriefMasse; dienststelle: string; art: string }>) {
  return (
    <div
      className="absolute [&>div]:mb-0"
      style={{
        top: mm(m.anschriftOben > 30 ? 12 : 5),
        left: mm(25),
        right: mm(20),
      }}
    >
      <Briefkopf dienststelle={dienststelle} art={art} />
    </div>
  );
}

/** Ankreuzfeld für den Ausdruck (ca. 3,5 mm). */
function Ankreuzen({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <p className="grid grid-cols-[5mm_1fr] items-start">
      <span
        aria-hidden
        className="mt-[0.6mm] inline-block size-[3.5mm] border border-black"
      />
      <span>{children}</span>
    </p>
  );
}

const zeilenAus = (zeilen: string[]) =>
  zeilen.map((z, i) => (
    <span key={i} className={i === 0 ? "block font-semibold" : "block"}>
      {z}
    </span>
  ));

/**
 * Briefwahlunterlagen als Fensterbrief nach DIN 5008: Seite 1 Anschreiben (Anschrift im Fenster),
 * Seite 2 Erklärung zur schriftlichen Stimmabgabe (Anschrift des Wahlvorstands im Fenster – passt auch in
 * einen Wahlbriefumschlag mit Fenster). Faltmarken und Lochmarke am linken Rand.
 */
export default async function BriefwahlPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ alle?: string; form?: string }>;
}) {
  const session = await requireSession();
  if (!hasPermission(session.user.role, "voters.edit")) notFound();
  const { id } = await params;
  const sp = await searchParams;
  const alle = sp.alle === "1";
  const form = briefForm(sp.form);
  const m = BRIEF_MASSE[form];
  const election = await prisma.election.findUnique({ where: { id } });
  if (!election) notFound();
  const personen = await prisma.voter.findMany({
    where: {
      electionId: id,
      wahlberechtigt: true,
      briefwahlBeantragtAm: { not: null },
      ...(alle ? {} : { briefwahlVersandtAm: null }),
    },
    orderBy: { lfdNr: "asc" },
    select: {
      id: true,
      lfdNr: true,
      nachname: true,
      vorname: true,
      anschriftEnc: true,
    },
  });
  const anschriften = anschriftenLesen(personen);
  const ohneAnschrift = personen.filter((p) => !anschriften.has(p.id)).length;
  const a = parseAngaben(election.wahlausschreibenAngaben);
  const letzter = election.letzterWahltag
    ? fromDbDate(election.letzterWahltag)
    : null;
  const wahltag = formatWahltage(fromDbDate(election.wahltag), letzter);
  // Der Wahlbrief muss bis zum Ende der Wahlhandlung – am letzten Wahltag – eingehen (§ 23 LPVGWO)
  const rueckgabe = `${formatIsoDate(letzterTag(fromDbDate(election.wahltag), letzter))}${a.wahlzeitBis ? `, ${a.wahlzeitBis} Uhr` : ""}`;
  const datum = `${a.ausstellungsort ?? "________________"}, ${formatIsoDate(todayBerlin())}`;
  const wahlvorstandZeilen = a.ruecksendeAnschrift
    ? a.ruecksendeAnschrift
        .split(/\s*[·|;]\s*|\s*,\s+(?=\d{5}\b)/)
        .filter(Boolean)
    : null;
  await writeAudit({
    userId: session.user.id,
    action: "briefwahl.printed",
    objectType: "election",
    objectId: id,
    fields: [`anzahl:${personen.length}`, `form:${form}`],
  });

  const link = (p: { alle?: boolean; form?: string }) => {
    const q = new URLSearchParams();
    if (p.alle ?? alle) q.set("alle", "1");
    if ((p.form ?? form) === "a") q.set("form", "a");
    const s = q.toString();
    return s ? `?${s}` : "?";
  };

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <p className="text-sm text-muted-foreground">
          <Link
            href={`/wahl/${id}/wahltag/briefwahl`}
            className="hover:underline"
          >
            Briefwahl
          </Link>{" "}
          / Unterlagen drucken
        </p>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/wahl/${id}/wahltag/briefwahl/anschriften`}
            className="inline-flex h-9 items-center rounded-sm border px-3 text-sm font-semibold no-underline hover:bg-secondary"
          >
            Anschriften bearbeiten
          </Link>
          <PrintButton />
        </div>
      </div>

      <div
        role="note"
        className="grid gap-2 rounded-md border border-l-4 border-l-foreground border-y-0 border-r-0 bg-highlight p-3 text-sm print:hidden"
      >
        <p>
          {alle ? "Alle Anträge" : "Nur Anträge ohne erfassten Versand"} (
          {personen.length}) ·{" "}
          <Link href={link({ alle: !alle })} className="underline">
            {alle ? "nur offene" : "alle anzeigen"}
          </Link>{" "}
          · Anschriftfeld nach DIN 5008{" "}
          <strong>Form {form.toUpperCase()}</strong> (
          <Link
            href={link({ form: form === "a" ? "b" : "a" })}
            className="underline"
          >
            Form {form === "a" ? "B" : "A"} verwenden
          </Link>
          ).
        </p>
        {ohneAnschrift > 0 && (
          <p className="font-semibold text-destructive">
            {ohneAnschrift}{" "}
            {ohneAnschrift === 1 ? "Person hat" : "Personen haben"} noch keine
            Anschrift –{" "}
            <Link
              href={`/wahl/${id}/wahltag/briefwahl/anschriften`}
              className="underline"
            >
              jetzt erfassen
            </Link>{" "}
            (oder Unterlagen persönlich übergeben).
          </p>
        )}
        {!a.ruecksendeAnschrift && (
          <p>
            Ohne Absender fehlen Rücksendeangabe und Anschrift auf der Erklärung
            –{" "}
            <Link
              href={`/wahl/${id}/wahltag/briefwahl/anschriften`}
              className="underline"
            >
              Absender eintragen
            </Link>
            .
          </p>
        )}
        <p>
          <strong>Drucken:</strong> einseitig, Papierformat A4, Skalierung
          „Tatsächliche Größe“ bzw. 100 % und Ränder „Keine“ – sonst sitzt die
          Anschrift nicht im Fenster. Je Person drei Blätter: Anschreiben,
          Erklärung und Merkblatt (§ 23 Abs. 1 LPVGWO). Das Anschreiben passt in
          Fensterumschläge C4 (ungefaltet), C5 (einmal an der mittleren Marke
          gefaltet) und DIN lang (an den beiden Falzmarken gefaltet).
        </p>
        <p>
          <strong>Beilegen:</strong> Stimmzettel, Stimmzettelumschlag,
          Wahlbriefumschlag (für die Person kostenfrei), Wahlausschreiben –{" "}
          <Link
            href={`/wahl/${id}/wahltag/briefwahl/umschlaege`}
            className="underline"
          >
            Vordrucke für die Umschläge
          </Link>
          . Muster – Inhalt nach § 23 LPVGWO prüfen. Nach dem Versand auf der
          Briefwahl-Seite „Versand“ vermerken.
        </p>
      </div>

      {personen.length === 0 ? (
        <p className="text-sm">
          Keine Anträge auf Briefwahl {alle ? "" : "ohne erfassten Versand "}
          vorhanden.
        </p>
      ) : (
        <div className="fensterbrief overflow-x-auto print:overflow-visible">
          {personen.map((p) => {
            const name = `${p.vorname} ${p.nachname}`;
            const anschrift = anschriften.get(p.id);
            return [
              <section
                key={`${p.id}-brief`}
                className="fensterbrief-blatt text-[10.5pt] leading-snug"
                aria-label={`Anschreiben an ${name}`}
              >
                <Marken m={m} />
                <Kopf
                  m={m}
                  dienststelle={election.dienststelle}
                  art="Briefwahlunterlagen"
                />
                <Anschriftfeld
                  m={m}
                  ruecksende={a.ruecksendeAnschrift}
                  zeilen={
                    anschrift ? (
                      zeilenAus(anschriftZeilen(name, anschrift))
                    ) : (
                      <>
                        <span className="block font-semibold">{name}</span>
                        <span className="block rounded bg-destructive/10 px-1 font-medium text-destructive">
                          [Anschrift fehlt]
                        </span>
                      </>
                    )
                  }
                />
                <div
                  className="absolute text-[9pt] leading-snug"
                  style={{
                    top: mm(m.infoOben),
                    left: mm(m.infoLinks),
                    right: mm(20),
                  }}
                >
                  <p>Datum: {formatIsoDate(todayBerlin())}</p>
                  <p>Wählerverzeichnis Nr. {p.lfdNr}</p>
                </div>
                <div
                  className="absolute grid content-start gap-3"
                  style={{
                    top: mm(m.textOben),
                    left: mm(25),
                    right: mm(20),
                    bottom: mm(15),
                  }}
                >
                  <p className="font-bold">
                    Ihre Unterlagen für die schriftliche Stimmabgabe (Briefwahl)
                  </p>
                  <p>Guten Tag {name},</p>
                  <p>
                    anbei erhalten Sie die Unterlagen für die Wahl der Jugend-
                    und Auszubildendenvertretung ({election.dienststelle}) am{" "}
                    {wahltag}. So wählen Sie per Brief:
                  </p>
                  <ol className="list-decimal pl-6">
                    <li>
                      Stimmzettel unbeobachtet ausfüllen und in den
                      Stimmzettelumschlag legen.{" "}
                      <strong>Den Stimmzettelumschlag nicht zukleben</strong> –
                      ein zugeklebter Stimmzettelumschlag macht den Wahlbrief
                      ungültig.
                    </li>
                    <li>
                      Die beiliegende Erklärung ausfüllen und unterschreiben.
                      Wer wegen eines körperlichen Gebrechens nicht selbst
                      wählen kann, darf sich von einer Person des Vertrauens
                      helfen lassen – nicht von Bewerberinnen und Bewerbern,
                      Mitgliedern des Wahlvorstands oder Wahlhelfenden. Das wird
                      auf der Erklärung angekreuzt, die Vertrauensperson
                      unterschreibt mit.
                    </li>
                    <li>
                      Stimmzettelumschlag und Erklärung zusammen in den
                      Wahlbriefumschlag (Aufdruck „Briefwahl“) stecken und
                      diesen zukleben.
                    </li>
                    <li>
                      Wahlbriefumschlag so absenden (für Sie kostenfrei) oder
                      abgeben, dass er beim Wahlvorstand spätestens am{" "}
                      <strong>{rueckgabe}</strong> vorliegt. Später eingehende
                      Wahlbriefe werden nicht berücksichtigt.
                    </li>
                  </ol>
                  {a.ruecksendeAnschrift && (
                    <p>Anschrift des Wahlvorstands: {a.ruecksendeAnschrift}</p>
                  )}
                  <p>Mit freundlichen Grüßen</p>
                  <p className="unterschrift mt-6">Der Wahlvorstand</p>
                </div>
              </section>,
              <section
                key={`${p.id}-erklaerung`}
                className="fensterbrief-blatt text-[10.5pt] leading-snug"
                aria-label={`Erklärung von ${name}`}
              >
                <Marken m={m} />
                <Kopf
                  m={m}
                  dienststelle={election.dienststelle}
                  art="Erklärung zur Briefwahl"
                />
                {wahlvorstandZeilen && (
                  <Anschriftfeld m={m} zeilen={zeilenAus(wahlvorstandZeilen)} />
                )}
                <div
                  className="absolute grid content-start gap-4"
                  style={{
                    top: mm(m.textOben),
                    left: mm(25),
                    right: mm(20),
                    bottom: mm(15),
                  }}
                >
                  <p className="font-bold">
                    Erklärung zur schriftlichen Stimmabgabe (§ 23 LPVGWO)
                  </p>
                  <p>
                    Ich, {name} (Nr. {p.lfdNr} im Wählerverzeichnis), versichere
                    gegenüber dem Wahlvorstand, dass ich den beigefügten
                    Stimmzettel <em>(bitte genau eines ankreuzen)</em>
                  </p>
                  <div className="grid gap-2 pl-1">
                    <Ankreuzen>persönlich gekennzeichnet habe.</Ankreuzen>
                    <Ankreuzen>
                      wegen eines körperlichen Gebrechens durch eine Person
                      meines Vertrauens habe kennzeichnen lassen (§ 22 Abs. 2
                      LPVGWO).
                    </Ankreuzen>
                  </div>
                  <div className="mt-8 grid grid-cols-2 gap-8 text-[9pt]">
                    <span className="border-t border-black pt-1">
                      Ort, Datum
                    </span>
                    <span className="border-t border-black pt-1">
                      Unterschrift der wählenden Person
                    </span>
                  </div>

                  <div className="mt-2 grid gap-2 border border-black p-[4mm] text-[9.5pt]">
                    <p className="font-bold">
                      Nur bei Hilfe durch eine Vertrauensperson
                    </p>
                    <p>
                      Ich habe den Stimmzettel nach dem erklärten Willen der
                      wählenden Person gekennzeichnet. Ich bin weder Bewerberin
                      oder Bewerber noch Mitglied des Wahlvorstands oder
                      Wahlhelferin bzw. Wahlhelfer und bewahre über die
                      Stimmabgabe Stillschweigen (§ 22 Abs. 2 LPVGWO).
                    </p>
                    <div className="mt-7 grid grid-cols-2 gap-8 text-[9pt]">
                      <span className="border-t border-black pt-1">
                        Name der Vertrauensperson
                      </span>
                      <span className="border-t border-black pt-1">
                        Unterschrift der Vertrauensperson
                      </span>
                    </div>
                  </div>

                  <p className="mt-2 text-[9pt]">
                    Dieses Blatt mit Ort und Datum unterschreiben und zusammen
                    mit dem nicht zugeklebten Stimmzettelumschlag in den
                    Wahlbriefumschlag legen – nicht in den Stimmzettelumschlag.
                    Fehlt die Erklärung oder ist sie unvollständig, wird der
                    Wahlbrief zurückgewiesen.
                  </p>
                  <p className="text-[9pt] text-neutral-600">{datum}</p>
                </div>
              </section>,
              <section
                key={`${p.id}-merkblatt`}
                className="fensterbrief-blatt text-[10pt] leading-snug"
                aria-label={`Merkblatt für ${name}`}
              >
                <Marken m={m} />
                <Kopf
                  m={m}
                  dienststelle={election.dienststelle}
                  art="Merkblatt zur Briefwahl"
                />
                <div
                  className="absolute grid content-start gap-3"
                  style={{
                    top: mm(m.anschriftOben + 5),
                    left: mm(25),
                    right: mm(20),
                    bottom: mm(15),
                  }}
                >
                  <p className="text-[13pt] font-bold">
                    Merkblatt zur Briefwahl (§ 23 LPVGWO)
                  </p>
                  <div>
                    <p className="font-bold">Das erhalten Sie</p>
                    <p>
                      Stimmzettel, Stimmzettelumschlag, die vorgedruckte
                      Erklärung und den Wahlbriefumschlag (Aufdruck
                      „Briefwahl“). Die Rücksendung ist für Sie kostenfrei. Auf
                      Wunsch erhalten Sie auch einen Abdruck des
                      Wahlausschreibens.
                    </p>
                  </div>
                  <div>
                    <p className="font-bold">So wählen Sie</p>
                    <ol className="list-decimal pl-5">
                      <li>
                        Stimmzettel unbeobachtet und persönlich kennzeichnen.
                        Die Hinweise auf dem Stimmzettel zur Zahl der Stimmen
                        beachten.
                      </li>
                      <li>
                        Den Stimmzettel in den Stimmzettelumschlag legen.{" "}
                        <strong>Den Stimmzettelumschlag nicht zukleben</strong>{" "}
                        und nichts darauf schreiben.
                      </li>
                      <li>
                        Die Erklärung mit Ort, Datum und Unterschrift versehen.
                      </li>
                      <li>
                        Stimmzettelumschlag und Erklärung in den
                        Wahlbriefumschlag legen und{" "}
                        <strong>diesen zukleben</strong>.
                      </li>
                      <li>
                        Den Wahlbrief absenden oder abgeben
                        {a.einreichungsstelle
                          ? ` (${a.einreichungsstelle})`
                          : ""}
                        . Er muss spätestens am <strong>{rueckgabe}</strong>{" "}
                        beim Wahlvorstand vorliegen – später eingehende
                        Wahlbriefe zählen nicht.
                      </li>
                    </ol>
                  </div>
                  <div>
                    <p className="font-bold">
                      Hilfe durch eine Vertrauensperson
                    </p>
                    <p>
                      Wer wegen eines körperlichen Gebrechens nicht selbst
                      wählen kann, darf eine Person seines Vertrauens bestimmen
                      (§ 22 Abs. 2 LPVGWO). Sie hilft nur nach Ihren Wünschen
                      und muss darüber schweigen. Bewerberinnen und Bewerber,
                      Mitglieder des Wahlvorstands und Wahlhelfende dürfen nicht
                      helfen. Auf der Erklärung bitte ankreuzen.
                    </p>
                  </div>
                  <div>
                    <p className="font-bold">
                      Ihr Wahlbrief wird zurückgewiesen und zählt nicht, wenn
                    </p>
                    <ul className="list-disc pl-5">
                      {Object.values(ZURUECKWEISUNG).map((g) => (
                        <li key={g}>{g}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-bold">Wahlgeheimnis</p>
                    <p>
                      Der Wahlvorstand öffnet nur den Wahlbriefumschlag und
                      prüft die Erklärung. Der Stimmzettelumschlag wird
                      ungeöffnet in die Wahlurne gelegt und erst bei der
                      Auszählung zusammen mit allen anderen geöffnet.
                    </p>
                  </div>
                  {a.ruecksendeAnschrift && (
                    <p className="text-[9pt]">
                      Fragen? Wahlvorstand: {a.ruecksendeAnschrift}
                    </p>
                  )}
                </div>
              </section>,
            ];
          })}
        </div>
      )}
    </div>
  );
}
