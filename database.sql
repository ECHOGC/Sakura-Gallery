-- Applied only when Compose initializes a new database volume.
-- Keep the original v1 column names and wire format for existing backups.
CREATE TABLE IF NOT EXISTS photos (
  id VARCHAR(50) PRIMARY KEY,
  url LONGTEXT NOT NULL,
  x FLOAT NOT NULL,
  y FLOAT NOT NULL,
  z FLOAT NOT NULL,
  rotZ FLOAT NOT NULL,
  width FLOAT NOT NULL,
  height FLOAT NOT NULL,
  analysis TEXT,
  analyzing TINYINT(1) DEFAULT 0,
  `timestamp` BIGINT NOT NULL,
  INDEX photos_by_time (`timestamp`, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
