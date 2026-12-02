# 10 · Tägliche Arbeit mit Übersicht und Wahlkalender

[← Übersicht](README.md)

|              |                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------ |
| **Rollen**   | alle; was angezeigt wird, hängt von der Rolle ab                                           |
| **Auslöser** | Ein Mitglied des Wahlvorstands meldet sich an und will wissen, was als Nächstes zu tun ist |
| **Ergebnis** | Der nächste fällige Schritt ist erledigt oder abgehakt; keine Frist wird übersehen         |

## Ablauf

```mermaid
flowchart TD
    A[Anmelden] --> B[Übersicht: „Jetzt zu tun“<br/>Aufgabe, Phase, Termin,<br/>„in 5 Arbeitstagen“ / „überfällig“]
    B --> C{Wird automatisch<br/>abgehakt?}
    C -- ja --> D[„Jetzt erledigen“ → zur Seite,<br/>Aufgabe in der Anwendung ausführen]
    D --> E[Haken erscheint automatisch]
    C -- nein --> F[Aufgabe außerhalb erledigen<br/>z. B. aushängen, einladen]
    F --> G[„Als erledigt markieren“]
    E --> H[Nächster Schritt rückt nach]
    G --> H
    H --> B
```

## Was die Übersicht zeigt

| Rolle                             | Inhalt                                                                                                                                                                                  |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vorsitz`, `mitglied`             | Status der Wahl, Zahl der Wahlberechtigten, **Jetzt zu tun** mit Frist und Knopf „Jetzt erledigen“, darunter die nächsten vier offenen Schritte und eine kompakte Leiste mit den Phasen |
| `vorsitz` während der Einrichtung | Fortschritt des Einrichtungsassistenten, Knopf „Einrichtung fortsetzen“                                                                                                                 |
| `wahlhelfer`                      | Wahltag mit Datum und Knopf „Wahltag-Ansicht öffnen“                                                                                                                                    |
| `vorsitz`, `admin`                | Warnhinweis, wenn bei einer Wahl die Aufbewahrungsfrist abgelaufen ist                                                                                                                  |
| `datenschutz`                     | Stand der Datenschutz-Unterlagen (eingereicht, geändert, offen; Zahl der offenen Aufgaben) mit Knopf zu den Unterlagen                                                                  |

## Werkzeuge für den Überblick

| Seite             | Zweck                                                                                                                                                                                                                                                                                                                                                                                                                                         | Wo                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Wahlkalender      | Alle Termine nach Phasen gruppiert mit Datum, Uhrzeit des Fristendes, Rechtsgrundlage, Spielraum (fest / spätestens / mindestens / frei) und Erledigt-Status; „Termin ändern“: Datum im rechtlichen Rahmen verschieben (vorsitz) und Uhrzeit festlegen; Termine außerhalb des Rahmens werden rot gemeldet. Unten: Dienstschluss (Mo–Do und freitags) und Abwesenheitszeiträume; daraus Planungshinweise und ein Vorschlag für das Erlassdatum | `/wahl/:id`                           |
| Aushänge          | Welches Dokument hängt wann wo aus bzw. liegt zur Einsicht aus – Status _kommt_, _hängt_, _beendet_; ungeprüfte Zeiträume sind markiert                                                                                                                                                                                                                                                                                                       | `/wahl/:id/aushaenge` (Menü „Mehr“)   |
| Checklisten       | Standardpunkte je Phase (Vorbereitung, Wahltag, Abschluss), eigene Punkte ergänzen                                                                                                                                                                                                                                                                                                                                                            | `/wahl/:id/checklisten` (Menü „Mehr“) |
| Sitzungen         | Niederschrift über Sitzungen des Wahlvorstands                                                                                                                                                                                                                                                                                                                                                                                                | `/wahl/:id/sitzung` (Menü „Mehr“)     |
| Phasen-Navigation | Übersicht, die Phasen mit Status (erledigt ✓, aktuell hervorgehoben, offen) und der Wahlkalender; darunter die Seiten der aktiven Phase. Werkzeuge und Verwaltung stehen im Menü „Mehr“                                                                                                                                                                                                                                                       | Kopfzeile                             |

## Regeln hinter „Jetzt zu tun“

- Der nächste Schritt ist der erste nicht erledigte Termin in zeitlicher Reihenfolge; der Wahltag zählt mit.
- Automatisch abgehakt wird nur, was die Anwendung sicher erkennen kann: Freigaben, Entscheidungen und abgelaufene Fristen.
- Tätigkeiten außerhalb der Anwendung (aushängen, einladen) müssen von Hand abgehakt werden. Ist ein solcher Schritt überfällig, fragt die Übersicht: „Schon erledigt? Dann bitte abhaken.“
- Arbeitstage zählen nach § 55 LPVGWO: Montag bis Freitag ohne gesetzliche Feiertage in Baden-Württemberg, Heiligabend und Silvester.
