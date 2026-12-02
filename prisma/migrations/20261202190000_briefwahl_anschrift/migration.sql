-- Postanschrift für Briefwahlunterlagen (verschlüsselt, nur bei Briefwahl)
ALTER TABLE `voter` ADD COLUMN `anschrift_enc` TEXT NULL;
