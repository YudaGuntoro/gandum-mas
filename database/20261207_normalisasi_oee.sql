-- Jalankan setelah backup dan hentikan API. MySQL melakukan implicit commit untuk DDL.
-- Data lama dipindahkan dan diverifikasi sebelum kolom lama dihapus.
USE db_gandum_mas_oee;
CREATE TABLE IF NOT EXISTS oee_production_results (
    PlanId INT NOT NULL PRIMARY KEY,
    TotalCount INT NOT NULL DEFAULT 0,
    GoodCount INT NOT NULL DEFAULT 0,
    DefectReason VARCHAR(500) NOT NULL DEFAULT '',
    CONSTRAINT fk_result_plan FOREIGN KEY (PlanId) REFERENCES oee_plans(Id) ON DELETE CASCADE,
    CONSTRAINT ck_result_counts CHECK (TotalCount >= 0 AND GoodCount >= 0 AND GoodCount <= TotalCount)
);
DELIMITER //
DROP PROCEDURE IF EXISTS gm_normalize_oee_20261207//
CREATE PROCEDURE gm_normalize_oee_20261207()
BEGIN
    IF EXISTS (SELECT 1 FROM oee_plans p LEFT JOIN users u ON u.username=p.CreatedBy WHERE u.id IS NULL)
       OR EXISTS (SELECT 1 FROM oee_plans p LEFT JOIN users u ON u.username=p.ReviewedBy WHERE p.ReviewedBy IS NOT NULL AND u.id IS NULL)
       OR EXISTS (SELECT 1 FROM oee_downtimes d LEFT JOIN users u ON u.username=d.VerifiedBy WHERE d.VerifiedBy IS NOT NULL AND u.id IS NULL) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Identitas pembuat, pemeriksa, atau verifikator tidak ditemukan di users; perbaiki sebelum migrasi.';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='oee_plans' AND column_name='TotalCount') THEN
        INSERT IGNORE INTO oee_production_results (PlanId, TotalCount, GoodCount, DefectReason)
            SELECT Id, TotalCount, GoodCount, DefectReason FROM oee_plans;
        IF EXISTS (SELECT 1 FROM oee_plans p LEFT JOIN oee_production_results r ON r.PlanId=p.Id
                   WHERE r.PlanId IS NULL OR r.TotalCount<>p.TotalCount OR r.GoodCount<>p.GoodCount OR BINARY r.DefectReason<>BINARY p.DefectReason) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Hasil migrasi tidak cocok; kolom lama tidak dihapus.';
        END IF;
        -- The original bootstrap names this constraint oee_plans_chk_2.
        IF EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND table_name='oee_plans' AND constraint_name='oee_plans_chk_2' AND constraint_type='CHECK') THEN
            ALTER TABLE oee_plans DROP CHECK oee_plans_chk_2;
        END IF;
        ALTER TABLE oee_plans DROP COLUMN TotalCount, DROP COLUMN GoodCount, DROP COLUMN DefectReason;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND table_name='oee_plans' AND constraint_name='fk_plan_creator') THEN
        ALTER TABLE oee_plans ADD CONSTRAINT fk_plan_creator FOREIGN KEY (CreatedBy) REFERENCES users(username);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND table_name='oee_plans' AND constraint_name='fk_plan_reviewer') THEN
        ALTER TABLE oee_plans ADD CONSTRAINT fk_plan_reviewer FOREIGN KEY (ReviewedBy) REFERENCES users(username);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND table_name='oee_downtimes' AND constraint_name='fk_downtime_verifier') THEN
        ALTER TABLE oee_downtimes ADD CONSTRAINT fk_downtime_verifier FOREIGN KEY (VerifiedBy) REFERENCES users(username);
    END IF;
END//
CALL gm_normalize_oee_20261207()//
DROP PROCEDURE gm_normalize_oee_20261207//
DELIMITER ;
