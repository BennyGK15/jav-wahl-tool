-- Mehrtägige Stimmabgabe (§ 3 Satz 3 LPVGWO)
ALTER TABLE `election` ADD COLUMN `letzter_wahltag` DATE NULL;

-- Tag der Bekanntgabe des Wahlergebnisses (Beginn der Anfechtungsfrist, § 21 LPVG)
ALTER TABLE `result` ADD COLUMN `bekanntgegeben_am` DATE NULL;
