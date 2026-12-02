-- Briefwahl: Art (Antrag/Anordnung), Prüfung und Zurückweisung der Wahlbriefe (§§ 23–25 LPVGWO)
ALTER TABLE `voter` ADD COLUMN `briefwahl_art` ENUM('antrag', 'aussenstelle', 'ausserhalb') NULL,
    ADD COLUMN `wahlbrief_geprueft_am` DATETIME(3) NULL,
    ADD COLUMN `wahlbrief_zurueckgewiesen` ENUM('verspaetet', 'unverschlossen', 'nichtamtlich', 'umschlag_verschlossen', 'ohne_umschlag', 'ohne_erklaerung') NULL;

-- Verschluss und Prüfung der Wahlurne (§ 22 Abs. 5 LPVGWO)
ALTER TABLE `election` ADD COLUMN `urnenprotokoll` JSON NULL;

-- Annahme bzw. Ablehnung der Wahl und Eintritt von Ersatzmitgliedern (§ 27 LPVG)
ALTER TABLE `result_entry` ADD COLUMN `annahme` ENUM('angenommen', 'abgelehnt') NULL,
    ADD COLUMN `annahme_am` DATETIME(3) NULL,
    ADD COLUMN `eingetreten_fuer` VARCHAR(36) NULL;

-- Bisherige Anträge gelten als Briefwahl auf Antrag
UPDATE `voter` SET `briefwahl_art` = 'antrag' WHERE `briefwahl_beantragt_am` IS NOT NULL;
