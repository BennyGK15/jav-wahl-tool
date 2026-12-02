# 06 · Briefwahl und Wahltag (Phase 4)

[← Übersicht](README.md)

|              |                                                                                                      |
| ------------ | ---------------------------------------------------------------------------------------------------- |
| **Rollen**   | `vorsitz`, `mitglied` (Briefwahl, Stimmzettel, Korrekturen), `wahlhelfer` (Stimmabgabe am Wahltisch) |
| **Auslöser** | Die Wahlvorschläge sind bekanntgemacht, der Wahltag naht                                             |
| **Ergebnis** | Jede Stimmabgabe ist genau einmal im Wählerverzeichnis vermerkt, Wahlbriefe sind erfasst             |

## Teil A – Vor dem Wahltag (Wahlvorstand)

```mermaid
flowchart LR
    A[Stimmzettel erzeugen<br/>und drucken] --> B[Briefwahl:<br/>Antrag erfassen<br/>oder anordnen]
    B --> C[Unterlagen + Merkblatt<br/>drucken und versenden]
    C --> D[Eingang des<br/>Wahlbriefs erfassen]
    D --> E{Prüfung<br/>§ 23 LPVGWO}
    E -- zugelassen --> F[ungeöffnet in die Urne,<br/>Stimmabgabe „Brief“]
    E -- zurückgewiesen --> G[versiegelt als Anlage<br/>zur Niederschrift]
```

| #   | Was                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Wo                                                                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1   | Stimmzettel aus den zugelassenen Vorschlägen erzeugen und drucken                                                                                                                                                                                                                                                                                                                                                                                                | _Wählen → Stimmzettel_ (`/wahl/:id/stimmzettel`)                        |
| 2   | Alles zur Briefwahl auf einer Seite mit Schrittleiste: Antrag erfassen (§ 23) oder Briefwahl **anordnen** – für Außenstellen (§ 24, steht dann im Wahlausschreiben) bzw. für Personen, die längere Zeit außerhalb der Dienststelle sind (§ 25). Danach je Person **versandt → eingegangen → geprüft**                                                                                                                                                            | _Wählen → Briefwahl_ (`/wahl/:id/wahltag/briefwahl`)                    |
| 3   | Anschriften der Antragstellenden erfassen (verschlüsselt, nur bei Briefwahl; wird bei Rücknahme des Antrags gelöscht) und den Absender des Wahlvorstands eintragen                                                                                                                                                                                                                                                                                               | _Anschriften für Briefwahl_ (`/wahl/:id/wahltag/briefwahl/anschriften`) |
| 3a  | Briefwahlunterlagen als Fensterbrief nach DIN 5008 drucken (Form B, wahlweise A): Anschrift im Fenster (DIN lang gefaltet oder C4), Falz- und Lochmarken am linken Rand; je Person Anschreiben, Erklärung und **Merkblatt zur Briefwahl** (Sollvorschrift § 23 Abs. 1; nennt Rückgabefrist und die Gründe, aus denen ein Wahlbrief zurückgewiesen wird) (Erklärung mit Anschrift des Wahlvorstands für Fenster-Rückumschläge). Drucken mit 100 % und ohne Ränder | _Unterlagen_ (`/wahl/:id/wahltag/briefwahl/unterlagen`)                 |
| 3b  | Vordrucke für die Umschläge drucken – direkt auf den Umschlag oder auf Aufkleber (A6/A7 auf A4): **Stimmzettelumschlag** (für alle gleich, ohne Personendaten, Hinweis „bei Briefwahl nicht zukleben“) und **Wahlbriefumschlag** (Wahlvorstand als Empfänger, Name und Anschrift der Person als Absender, Vermerk „Briefwahl“, Vertraulichkeit, Frist, Porto). Passprüfung je nach Versandumschlag (C4, C5, DIN lang)                                            | _Umschläge_ (`/wahl/:id/wahltag/briefwahl/umschlaege`)                  |
| 4   | Wahlhelferinnen und Wahlhelfer einteilen; Konten mit Rolle `wahlhelfer` bei der Administration anfordern                                                                                                                                                                                                                                                                                                                                                         | [Journey 01](01-zugang-und-konten.md)                                   |

## Teil B – Am Wahltisch (Wahlhelfer/in)

```mermaid
sequenceDiagram
    actor W as Wählende Person
    actor H as Wahlhelfer/in
    participant U as Wahltag-Ansicht (/urne/:id)
    W->>H: Nennt Namen
    H->>U: Suche: Nachname, Vorname oder Nr.
    U-->>H: Treffer mit Status
    alt noch nicht gewählt
        H->>U: Stimmabgabe vermerken
        U->>H: Bestätigungsdialog
        H->>U: Bestätigen
        U-->>H: Vermerkt
        H->>W: Stimmzettel aushändigen
    else bereits gewählt
        U-->>H: „… hat bereits gewählt.“
        H->>W: An den Wahlvorstand verweisen
    else nicht im Verzeichnis
        U-->>H: „nicht wahlberechtigt“
        H->>W: An den Wahlvorstand verweisen
    end
```

| #   | Was                                                                            | Wo          |
| --- | ------------------------------------------------------------------------------ | ----------- |
| 1   | Anmelden; die Übersicht zeigt für `wahlhelfer` direkt „Wahltag-Ansicht öffnen“ | `/`         |
| 2   | Tablet-Ansicht am Wahltisch öffnen                                             | `/urne/:id` |
| 3   | Person suchen, Stimmabgabe vermerken, im Dialog bestätigen                     | `/urne/:id` |

## Teil C – Wahlvorstand am Wahltag

| #   | Was                                                                                                                                                                                                                                                                                                                                                                                            | Wo                                       |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| 1   | Stimmabgaben mit Suche und Filtern überblicken; ebenfalls vermerken                                                                                                                                                                                                                                                                                                                            | _Wählen → Wahltag_ (`/wahl/:id/wahltag`) |
| 2   | Versehentlichen Vermerk zurücknehmen (nur Wahlvorstand, nicht `wahlhelfer`)                                                                                                                                                                                                                                                                                                                    | Wahltag                                  |
| 3   | Eingegangene Wahlbriefe vor Ende der Wahlzeit **ungeöffnet prüfen** (§ 23 Abs. 3 LPVGWO): zulassen → Umschlag ungeöffnet in die Urne, Stimmabgabe „Brief“ wird vermerkt; sonst mit Grund zurückweisen (verspätet, Wahlbrief unverschlossen, nicht amtlich, Stimmzettelumschlag zugeklebt, ohne Stimmzettelumschlag, ohne Erklärung). Zurückgewiesene versiegeln und der Niederschrift beifügen | Briefwahl                                |
| 3a  | Bei Unterbrechung oder mehrtägiger Wahl die Urne verschließen und vor dem Weiterwählen den Verschluss prüfen (§ 22 Abs. 5); Einträge erscheinen in der Wahlniederschrift                                                                                                                                                                                                                       | Wahltag, Karte „Wahlurne“                |
| 3b  | Vertrauensperson (§ 22 Abs. 2): Die Wahltag-Seite nennt die Regeln (nicht Bewerber, Wahlvorstand oder Wahlhelfer). Wer Hilfe in Anspruch nimmt, wird bewusst nicht gespeichert                                                                                                                                                                                                                 | Wahltag                                  |
| 4   | Checkliste _Wahltag_ abarbeiten (Urne leer vorgezeigt, Unregelmäßigkeiten dokumentiert …)                                                                                                                                                                                                                                                                                                      | _Checklisten_                            |

## Schutzmechanismen

- Ein Vermerk ist nur möglich, solange noch keiner besteht – auch bei gleichzeitigen Klicks an zwei Tablets
- Vermerke nur für wahlberechtigte Personen
- Jeder Vermerk und jede Rücknahme steht mit Benutzer im Audit-Log
- `wahlhelfer` sieht keine verschlüsselten Personenangaben und kann nichts zurücknehmen

## Stolpersteine

- Später eingehende Wahlbriefe werden nicht berücksichtigt; sie werden mit Grund „nicht rechtzeitig eingegangen“ zurückgewiesen.
- Zurückgewiesene Wahlbriefe sind einen Monat nach Bekanntgabe des Ergebnisses ungeöffnet zu vernichten (bei Anfechtung: nach deren Abschluss) – der Wahlkalender zeigt den Termin.
- Eine Prüfung lässt sich bis zur Feststellung des Ergebnisses zurücknehmen (nur Vorsitz).
