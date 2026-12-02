import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { PrintButton } from "@/components/print-button";
import { anschriftZeilen, zeilenAusEinzeiler } from "@/lib/anschrift";
import { writeAudit } from "@/lib/audit";
import { fromDbDate } from "@/lib/dates";
import { formatWahltage, letzterTag } from "@/lib/planung";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/rbac";
import { requireSession } from "@/lib/session";
import {
  BOEGEN,
  FORMATE,
  formatAus,
  inBoegen,
  pruefeSatz,
  SAETZE,
  type Etikettenbogen,
} from "@/lib/umschlaege";
import { formatIsoDate } from "@/lib/utils";
import { parseAngaben } from "@/lib/wahlausschreiben";
import { anschriftenLesen } from "@/server/voters";

export const metadata = { title: "Umschläge für die Briefwahl" };

const mm = (n: number) => `${n}mm`;

type Porto = "frankiert" | "empfaenger";

interface WahlbriefDaten {
  key: string;
  absender: string[] | null;
}

/** Vorderseite des Wahlbriefumschlags (§ 23 Abs. 1 Nr. 3 LPVGWO). */
function WahlbriefSeite({
  breite,
  hoehe,
  absender,
  empfaenger,
  rueckgabe,
  abgabe,
  porto,
}: Readonly<{
  breite: number;
  hoehe: number;
  absender: string[] | null;
  empfaenger: string[];
  rueckgabe: string;
  abgabe?: string;
  porto: Porto;
}>) {
  const klein = hoehe < 100;
  const rand = klein ? 5 : 9;
  const gross = hoehe >= 150;
  return (
    <div
      className="relative overflow-hidden bg-white text-black"
      style={{ width: mm(breite), height: mm(hoehe) }}
    >
      {/* Absender oben links */}
      <div
        className="absolute leading-tight"
        style={{
          top: mm(rand),
          left: mm(rand),
          width: mm(breite * 0.45),
          fontSize: klein ? "6pt" : "7.5pt",
        }}
      >
        <p className="font-bold">Absender</p>
        {absender ? (
          absender.map((z, i) =>
            z ? (
              <p key={i}>{z}</p>
            ) : (
              // Anschrift nicht hinterlegt: Zeile zum Ausfüllen
              <span
                key={i}
                className="mt-[3.5mm] block border-b border-black"
              />
            ),
          )
        ) : (
          <div className="grid gap-[3mm] pt-[2mm]">
            <span className="block border-b border-black" />
            <span className="block border-b border-black" />
            <span className="block border-b border-black" />
          </div>
        )}
      </div>

      {/* Frankierzone oben rechts */}
      <div
        className={`absolute flex items-center justify-center text-center leading-tight ${porto === "frankiert" ? "border border-dashed border-neutral-500 text-neutral-500" : "border-2 border-black font-bold"}`}
        style={{
          top: mm(rand),
          right: mm(rand),
          width: mm(klein ? 24 : 36),
          height: mm(klein ? 16 : 24),
          fontSize: klein ? "5.5pt" : "7pt",
        }}
      >
        {porto === "frankiert" ? "Frankierung" : "Entgelt zahlt Empfänger"}
      </div>

      {/* Vermerk „Briefwahl“ und Vertraulichkeit links */}
      <div
        className="absolute grid content-start gap-[1.5mm]"
        style={{
          top: mm(hoehe * (klein ? 0.36 : 0.4)),
          left: mm(rand),
          width: mm(breite * 0.42),
        }}
      >
        <p
          className="w-fit border-2 border-black px-[2mm] font-bold tracking-[0.12em] uppercase"
          style={{ fontSize: klein ? "11pt" : gross ? "22pt" : "16pt" }}
        >
          Briefwahl
        </p>
        <p
          className="font-bold leading-tight"
          style={{ fontSize: klein ? "6pt" : "8pt" }}
        >
          Vertraulich – Wahlgeheimnis. Nur vom Wahlvorstand zu öffnen.
        </p>
        {!klein && (
          <p className="leading-tight" style={{ fontSize: "7pt" }}>
            Inhalt: Stimmzettelumschlag (nicht zugeklebt) mit Stimmzettel und
            die unterschriebene Erklärung. Diesen Umschlag zukleben.
          </p>
        )}
      </div>

      {/* Frist und persönliche Abgabe unten links */}
      <div
        className="absolute leading-tight"
        style={{
          bottom: mm(rand),
          left: mm(rand),
          width: mm(breite * 0.42),
          fontSize: klein ? "5.5pt" : "7pt",
        }}
      >
        <p>
          Muss spätestens am <strong>{rueckgabe}</strong> beim Wahlvorstand
          vorliegen.
        </p>
        {abgabe && !klein && <p>Persönliche Abgabe: {abgabe}</p>}
      </div>

      {/* Empfänger rechts unten */}
      <div
        className="absolute leading-snug"
        style={{
          top: mm(hoehe * (klein ? 0.42 : 0.46)),
          left: mm(breite * 0.5),
          right: mm(rand),
          fontSize: klein ? "8pt" : gross ? "12pt" : "10.5pt",
        }}
      >
        {empfaenger.length ? (
          empfaenger.map((z, i) => (
            <p key={i} className={i === 0 ? "font-bold" : undefined}>
              {z}
            </p>
          ))
        ) : (
          <p className="rounded bg-destructive/10 px-1 font-medium text-destructive">
            [Anschrift des Wahlvorstands fehlt]
          </p>
        )}
      </div>
    </div>
  );
}

/** Vorderseite des Stimmzettelumschlags – für alle gleich, ohne personenbezogene Angaben. */
function StimmzettelSeite({
  breite,
  hoehe,
  dienststelle,
  wahltage,
}: Readonly<{
  breite: number;
  hoehe: number;
  dienststelle: string;
  wahltage: string;
}>) {
  const klein = hoehe < 100;
  return (
    <div
      className="relative flex flex-col items-center justify-center gap-[2.5mm] overflow-hidden bg-white px-[8mm] text-center text-black"
      style={{ width: mm(breite), height: mm(hoehe) }}
    >
      <p
        className="font-bold tracking-[0.08em] uppercase"
        style={{ fontSize: klein ? "12pt" : "18pt" }}
      >
        Stimmzettelumschlag
      </p>
      <p
        className="leading-tight"
        style={{ fontSize: klein ? "6.5pt" : "8.5pt" }}
      >
        Wahl der Jugend- und Auszubildendenvertretung
        <br />
        {dienststelle} · {wahltage}
      </p>
      <p
        className="border-y border-black py-[1.5mm] font-bold leading-tight"
        style={{ fontSize: klein ? "7pt" : "9pt" }}
      >
        Nur den Stimmzettel einlegen. Nichts auf den Umschlag schreiben.
        <br />
        Bei Briefwahl nicht zukleben.
      </p>
      <p
        className="leading-tight"
        style={{ fontSize: klein ? "5.5pt" : "7pt" }}
      >
        Vertraulich – Wahlgeheimnis: Der Umschlag wird ungeöffnet in die
        Wahlurne gelegt und erst bei der Auszählung geöffnet.
      </p>
    </div>
  );
}

function Bogen({
  bogen,
  children,
}: Readonly<{ bogen: Etikettenbogen; children: ReactNode[] }>) {
  return (
    <section
      className="umschlag-blatt grid content-start"
      style={{
        width: mm(bogen.bogen === "quer" ? 297 : 210),
        height: mm(bogen.bogen === "quer" ? 210 : 297),
        gridTemplateColumns: `repeat(${bogen.spalten}, ${mm(bogen.breite)})`,
        gridAutoRows: mm(bogen.hoehe),
      }}
    >
      {children.map((c, i) => (
        <div
          key={i}
          className="overflow-hidden outline outline-1 -outline-offset-1 outline-neutral-300 outline-dotted"
        >
          {c}
        </div>
      ))}
    </section>
  );
}

/**
 * Vordrucke für Stimmzettelumschlag und Wahlbriefumschlag – direkt auf den Umschlag oder auf
 * Aufkleberbögen. Einstellungen per URL, damit sich jeder Druck wiederholen lässt.
 */
export default async function UmschlaegePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireSession();
  if (!hasPermission(session.user.role, "voters.edit")) notFound();
  const { id } = await params;
  const sp = await searchParams;
  const election = await prisma.election.findUnique({ where: { id } });
  if (!election) notFound();

  const typ = sp.typ === "stimmzettel" ? "stimmzettel" : "wahlbrief";
  const versandKey =
    sp.versand === "c4" || sp.versand === "dl" ? sp.versand : "c5";
  const satz = SAETZE[versandKey];
  const versand = FORMATE[satz.versand];
  const wahlbrief = formatAus(sp.wahlbrief, satz.wahlbrief);
  const stimmzettel = formatAus(sp.stimmzettel, satz.stimmzettel);
  const format = typ === "wahlbrief" ? wahlbrief : stimmzettel;
  const modus = sp.modus === "aufkleber" ? "aufkleber" : "umschlag";
  const porto: Porto = sp.porto === "empfaenger" ? "empfaenger" : "frankiert";
  const alle = sp.alle === "1";
  const pruefung = pruefeSatz(versand, wahlbrief, stimmzettel);

  const a = parseAngaben(election.wahlausschreibenAngaben);
  const letzter = election.letzterWahltag
    ? fromDbDate(election.letzterWahltag)
    : null;
  const wahltag = fromDbDate(election.wahltag);
  const rueckgabe = `${formatIsoDate(letzterTag(wahltag, letzter))}${a.wahlzeitBis ? `, ${a.wahlzeitBis} Uhr` : ""}`;
  const empfaenger = zeilenAusEinzeiler(a.ruecksendeAnschrift);

  const personen = await prisma.voter.findMany({
    where: {
      electionId: id,
      wahlberechtigt: true,
      briefwahlBeantragtAm: { not: null },
      ...(alle ? {} : { briefwahlVersandtAm: null }),
    },
    orderBy: { lfdNr: "asc" },
    select: { id: true, nachname: true, vorname: true, anschriftEnc: true },
  });
  const anschriften =
    typ === "wahlbrief" ? anschriftenLesen(personen) : new Map<string, never>();
  const wahlbriefe: WahlbriefDaten[] = personen.map((p) => {
    const name = `${p.vorname} ${p.nachname}`;
    const an = anschriften.get(p.id);
    return {
      key: p.id,
      absender: an ? anschriftZeilen(name, an) : [name, "", ""],
    };
  });
  const anzahl = Math.min(
    500,
    Math.max(1, Number(sp.anzahl) || personen.length || 1),
  );

  if (typ === "wahlbrief")
    await writeAudit({
      userId: session.user.id,
      action: "briefwahl.umschlaege.printed",
      objectType: "election",
      objectId: id,
      fields: [`anzahl:${personen.length}`, `format:${format.key}`],
    });

  // Querformat des Umschlags bzw. des Aufkleberbogens als Seitengröße
  const bogen = typ === "wahlbrief" ? BOEGEN.a6 : BOEGEN.a7;
  const seite =
    modus === "umschlag"
      ? `${format.breite}mm ${format.hoehe}mm`
      : bogen.bogen === "quer"
        ? "297mm 210mm"
        : "210mm 297mm";

  const flaechen: ReactNode[] =
    typ === "wahlbrief"
      ? wahlbriefe.map((w) => (
          <WahlbriefSeite
            key={w.key}
            breite={modus === "umschlag" ? format.breite : bogen.breite}
            hoehe={modus === "umschlag" ? format.hoehe : bogen.hoehe}
            absender={w.absender}
            empfaenger={empfaenger}
            rueckgabe={rueckgabe}
            abgabe={a.einreichungsstelle}
            porto={porto}
          />
        ))
      : Array.from({ length: anzahl }, (_, i) => (
          <StimmzettelSeite
            key={i}
            breite={modus === "umschlag" ? format.breite : bogen.breite}
            hoehe={modus === "umschlag" ? format.hoehe : bogen.hoehe}
            dienststelle={election.dienststelle}
            wahltage={formatWahltage(wahltag, letzter)}
          />
        ));

  const sel = (
    name: string,
    wert: string,
    optionen: [string, string][],
    label: string,
  ) => (
    <label className="grid gap-1 text-xs">
      <span className="font-medium">{label}</span>
      <select
        name={name}
        defaultValue={wert}
        className="h-8 rounded-sm border bg-card px-2 text-sm"
      >
        {optionen.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
  const formatOptionen = (Object.values(FORMATE) as (typeof FORMATE)["c4"][])
    .filter((f) => f.key !== "c4")
    .map(
      (f) =>
        [f.key, `${f.name} (${f.breite} × ${f.hoehe} mm)`] as [string, string],
    );

  return (
    <div className="grid gap-6">
      {/* Seitengröße nur für diese Druckseite */}
      <style>{`@page { size: ${seite}; margin: 0; }`}</style>

      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <p className="text-sm text-muted-foreground">
          <Link href={`/wahl/${id}/wahltag`} className="hover:underline">
            Wahltag
          </Link>{" "}
          /{" "}
          <Link
            href={`/wahl/${id}/wahltag/briefwahl`}
            className="hover:underline"
          >
            Briefwahlunterlagen
          </Link>{" "}
          / Umschläge
        </p>
        <PrintButton />
      </div>

      <form
        method="get"
        className="grid gap-4 rounded-md border bg-card p-4 text-sm print:hidden"
      >
        <div className="flex flex-wrap items-end gap-3">
          {sel(
            "typ",
            typ,
            [
              ["wahlbrief", "Wahlbriefumschlag (Rücksendung)"],
              ["stimmzettel", "Stimmzettelumschlag"],
            ],
            "Umschlag",
          )}
          {sel(
            "versand",
            versandKey,
            [
              ["c4", "C4 – A4 ungefaltet"],
              ["c5", "C5 – A4 einmal gefaltet"],
              ["dl", "DIN lang – A4 zweimal gefaltet"],
            ],
            "Versandumschlag an die Person",
          )}
          {sel("wahlbrief", wahlbrief.key, formatOptionen, "Wahlbriefumschlag")}
          {sel(
            "stimmzettel",
            stimmzettel.key,
            formatOptionen,
            "Stimmzettelumschlag",
          )}
          {sel(
            "modus",
            modus,
            [
              ["umschlag", "direkt auf den Umschlag"],
              ["aufkleber", "auf Aufkleber (A4-Bogen)"],
            ],
            "Drucken",
          )}
          {typ === "wahlbrief" ? (
            sel(
              "porto",
              porto,
              [
                ["frankiert", "Wahlvorstand frankiert"],
                ["empfaenger", "„Entgelt zahlt Empfänger“"],
              ],
              "Porto",
            )
          ) : (
            <label className="grid gap-1 text-xs">
              <span className="font-medium">Anzahl</span>
              <input
                name="anzahl"
                type="number"
                min={1}
                max={500}
                defaultValue={anzahl}
                className="h-8 w-24 rounded-sm border bg-card px-2 text-sm"
              />
            </label>
          )}
          {alle && <input type="hidden" name="alle" value="1" />}
          <button
            type="submit"
            className="h-8 rounded-sm bg-foreground px-3 text-sm font-semibold text-background"
          >
            Übernehmen
          </button>
        </div>

        <p className="text-muted-foreground">{satz.hinweis}</p>
        {!pruefung.ok && (
          <ul className="grid gap-1 font-semibold text-destructive">
            {pruefung.meldungen.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        )}
        {typ === "wahlbrief" ? (
          <div className="grid gap-1">
            <p>
              {personen.length} Wahlbriefumschläge (
              {alle ? "alle Anträge" : "nur ohne erfassten Versand"} ·{" "}
              <Link
                href={`?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v != null) as [string, string][]), alle: alle ? "0" : "1" })}`}
                className="underline"
              >
                {alle ? "nur offene" : "alle"}
              </Link>
              ). Pflichtangaben nach § 23 Abs. 1 LPVGWO: Anschrift des
              Wahlvorstands, als Absender Name und Anschrift der wählenden
              Person, Vermerk „Briefwahl“. Der Umschlag muss für die Person
              kostenfrei sein – also frankieren oder „Entgelt zahlt Empfänger“
              (nur mit entsprechender Vereinbarung mit der Post).
            </p>
            {empfaenger.length === 0 && (
              <p className="font-semibold text-destructive">
                Die Anschrift des Wahlvorstands fehlt –{" "}
                <Link
                  href={`/wahl/${id}/wahltag/briefwahl/anschriften`}
                  className="underline"
                >
                  Absender eintragen
                </Link>
                .
              </p>
            )}
          </div>
        ) : (
          <p>
            Stimmzettelumschläge sind amtlich, für alle gleich und ohne
            Kennzeichen; sie müssen undurchsichtig sein (blickdichte Umschläge
            verwenden). Bei der Briefwahl kommen sie unverschlossen in den
            Wahlbriefumschlag – ein zugeklebter Stimmzettelumschlag führt zur
            Zurückweisung des Wahlbriefs. Es werden keine Personendaten
            gedruckt.
          </p>
        )}
        <p className="text-muted-foreground">
          {modus === "umschlag"
            ? `Druckeinstellungen: Papierformat „${format.name}“ bzw. benutzerdefiniert ${format.breite} × ${format.hoehe} mm (Querformat), Skalierung 100 %, Ränder „Keine“. Umschlag mit der Vorderseite nach oben einlegen – vorher einen Probedruck machen.`
            : `Aufkleber: ${bogen.name}. Druckeinstellungen: A4 ${bogen.bogen === "quer" ? "quer" : "hoch"}, Skalierung 100 %, Ränder „Keine“. Die gepunkteten Linien dienen nur zum Ausschneiden.`}
        </p>
      </form>

      {flaechen.length === 0 ? (
        <p className="text-sm">Keine Anträge auf Briefwahl vorhanden.</p>
      ) : (
        <div className="umschlaege overflow-x-auto print:overflow-visible">
          {modus === "umschlag"
            ? flaechen.map((f, i) => (
                <section key={i} className="umschlag-blatt">
                  {f}
                </section>
              ))
            : inBoegen(flaechen, bogen.spalten * bogen.zeilen).map((b, i) => (
                <Bogen key={i} bogen={bogen}>
                  {b}
                </Bogen>
              ))}
        </div>
      )}
    </div>
  );
}
