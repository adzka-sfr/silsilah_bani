CREATE DATABASE IF NOT EXISTS silsilah_bani
	CHARACTER SET utf8mb4
	COLLATE utf8mb4_unicode_ci;

USE silsilah_bani;

CREATE TABLE IF NOT EXISTS family_members (
	id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
	full_name VARCHAR(160) NOT NULL,
	gender ENUM('L', 'P') NOT NULL,
	birth_date DATE NULL,
	death_date DATE NULL,
	father_id BIGINT UNSIGNED NULL,
	mother_id BIGINT UNSIGNED NULL,
	spouse_id BIGINT UNSIGNED NULL,
	birth_place VARCHAR(120) NULL,
	notes TEXT NULL,
	created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	KEY idx_family_members_name (full_name),
	KEY idx_family_members_father (father_id),
	KEY idx_family_members_mother (mother_id),
	KEY idx_family_members_spouse (spouse_id),
	CONSTRAINT fk_family_members_father FOREIGN KEY (father_id)
		REFERENCES family_members (id) ON DELETE SET NULL ON UPDATE CASCADE,
	CONSTRAINT fk_family_members_mother FOREIGN KEY (mother_id)
		REFERENCES family_members (id) ON DELETE SET NULL ON UPDATE CASCADE,
	CONSTRAINT fk_family_members_spouse FOREIGN KEY (spouse_id)
		REFERENCES family_members (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;
