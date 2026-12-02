import { describe, expect, it } from "vitest";
import { computeSchedule, spaetesterErlass, type IsoDate } from "./index";
import {
  istVerschiebbar,
  pruefeTermin,
  spielraumFuer,
  terminRahmen,
  type RahmenKontext,
} from "./spielraum";

const WAHLTAG = "2027-01-20"; // Mittwoch

function kontext(
  opts: {
    wahlausschreibenAm?: IsoDate;
    geplant?: Record<string, IsoDate>;
    wahlvorstandBestelltAm?: IsoDate;
  } = {},
): RahmenKontext {
  const gesetzlich = Object.fromEntries(
    computeSchedule(WAHLTAG, undefined, {
      wahlausschreibenAm: opts.wahlausschreibenAm,
    }).map((e) => [e.key, e.date]),
  );
  return {
    wahltag: WAHLTAG,
    gesetzlich,
    geplant: { ...gesetzlich, ...opts.geplant },
    spaetesterErlass: spaetesterErlass(WAHLTAG),
    wahlvorstandBestelltAm: opts.wahlvorstandBestelltAm,
  };
}

describe("Spielraum der Termine", () => {
  it("unterscheidet feste und verschiebbare Termine", () => {
    for (const key of [
      "stichtag_feststellung",
      "wahlvorschlaege_ende",
      "berichtigung_ende",
      "auslage_ende",
      "nachfrist_ende",
      "anfechtung_ende",
    ])
      expect(istVerschiebbar(key), key).toBe(false);
    for (const key of [
      "wahlausschreiben",
      "maengel_mitteilung",
      "auslage_beginn",
      "bekanntmachung_vorschlaege",
      "einspruch_entscheidung",
      "aushang_ergebnis_ende",
      "konstituierende_sitzung",
      "wv_einladung",
    ])
      expect(istVerschiebbar(key), key).toBe(true);
  });

  it("behandelt eigene Regeln als „spätestens“", () => {
    expect(spielraumFuer("eigene_regel").art).toBe("spaetestens");
  });
});

describe("terminRahmen und pruefeTermin", () => {
  it("lässt feste Fristen nicht verschieben", () => {
    const ctx = kontext();
    const r = terminRahmen("wahlvorschlaege_ende", ctx);
    expect(r.fruehestens).toBe(ctx.gesetzlich.wahlvorschlaege_ende);
    expect(r.spaetestens).toBe(ctx.gesetzlich.wahlvorschlaege_ende);
    expect(
      pruefeTermin("wahlvorschlaege_ende", "2026-12-14", r).fehler,
    ).toMatch(/gesetzlich festgelegt/);
    expect(
      pruefeTermin("wahlvorschlaege_ende", r.fruehestens!, r).fehler,
    ).toBeUndefined();
  });

  it("erlaubt eine frühere Auslage ab Erlass des Wahlausschreibens", () => {
    const ctx = kontext({ wahlausschreibenAm: "2026-11-16" });
    const r = terminRahmen("auslage_beginn", ctx);
    expect(r.fruehestens).toBe("2026-11-16");
    expect(r.spaetestens).toBe(ctx.gesetzlich.auslage_beginn);
    expect(pruefeTermin("auslage_beginn", "2026-11-16", r).fehler).toBe(
      undefined,
    );
    expect(pruefeTermin("auslage_beginn", "2026-11-13", r).fehler).toMatch(
      /Zu früh/,
    );
    const zuSpaet = pruefeTermin("auslage_beginn", "2027-01-08", r);
    expect(zuSpaet.fehler).toMatch(/Zu spät/);
  });

  it("Bekanntmachung der Wahlvorschläge erst nach Berichtigungs- und Nachfrist", () => {
    const ctx = kontext({ wahlausschreibenAm: "2026-11-16" });
    const ohne = terminRahmen("bekanntmachung_vorschlaege", ctx);
    expect(ohne.fruehestens! > ctx.geplant.berichtigung_ende!).toBe(true);

    const mitNachfrist = terminRahmen(
      "bekanntmachung_vorschlaege",
      kontext({
        wahlausschreibenAm: "2026-11-16",
        geplant: { nachfrist_ende: "2027-01-05" },
      }),
    );
    expect(mitNachfrist.fruehestens).toBe("2027-01-06");
    expect(mitNachfrist.gruende[0]).toMatch(/Nachfrist/);
  });

  it("Einsprüche erst nach Ende der Einspruchsfrist abschließend entscheiden", () => {
    const ctx = kontext();
    const r = terminRahmen("einspruch_entscheidung", ctx);
    expect(r.fruehestens).toBe(ctx.geplant.auslage_ende);
    expect(r.spaetestens).toBe(ctx.gesetzlich.einspruch_entscheidung);
  });

  it("Wahlausschreiben: spätester Erlass bleibt die Obergrenze, auch wenn früher geplant", () => {
    const ctx = kontext({
      wahlausschreibenAm: "2026-11-02",
      wahlvorstandBestelltAm: "2026-10-15",
    });
    const r = terminRahmen("wahlausschreiben", ctx);
    expect(r.spaetestens).toBe(spaetesterErlass(WAHLTAG));
    expect(r.fruehestens).toBe("2026-10-15");
    expect(pruefeTermin("wahlausschreiben", "2026-10-14", r).fehler).toMatch(
      /Wahlvorstand/,
    );
  });

  it("Aushang des Ergebnisses: länger ist zulässig, kürzer nicht", () => {
    const ctx: RahmenKontext = {
      wahltag: WAHLTAG,
      gesetzlich: { aushang_ergebnis_ende: "2027-02-04" },
      geplant: { aushang_ergebnis_ende: "2027-02-04" },
    };
    const r = terminRahmen("aushang_ergebnis_ende", ctx);
    expect(pruefeTermin("aushang_ergebnis_ende", "2027-02-11", r).fehler).toBe(
      undefined,
    );
    expect(
      pruefeTermin("aushang_ergebnis_ende", "2027-02-03", r).fehler,
    ).toMatch(/Zu früh/);
  });

  it("konstituierende Sitzung frei, aber nach dem Wahltag", () => {
    const r = terminRahmen("konstituierende_sitzung", kontext());
    expect(r.fruehestens).toBe("2027-01-21");
    expect(r.spaetestens).toBeUndefined();
  });

  it("weist auf Tage hin, die keine Arbeitstage sind", () => {
    const ctx = kontext({ wahlausschreibenAm: "2026-11-16" });
    const r = terminRahmen("auslage_beginn", ctx);
    const p = pruefeTermin("auslage_beginn", "2026-12-05", r); // Samstag
    expect(p.fehler).toBeUndefined();
    expect(p.hinweise[0]).toMatch(/kein Arbeitstag/);
  });
});
