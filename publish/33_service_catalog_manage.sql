/* ==========================================================================
   OtoServis — Hizmet kataloğu yönetimi (geçmiş kayıtlar korunur)
   --------------------------------------------------------------------------
   1) services.service_catalog_id yoksa ekler (FK ON DELETE SET NULL).
   2) Aktif hizmet adı/kodu benzersiz (silinen aynı adla yeniden eklenebilir).
   3) Eşleşen iş emri satırlarına yalnızca katalog id bağlar;
      title / price ASLA değiştirilmez (geçmiş fatura/tutar bozulmaz).
   Idempotent. Api.zip'ten ÖNCE çalıştırın.
   ========================================================================== */
USE OtoServis;
GO
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF NOT EXISTS (SELECT 1 FROM dbo.ref_service_categories WHERE code = N'genel')
    INSERT INTO dbo.ref_service_categories (code, label, sort_order)
    VALUES (N'genel', N'Genel', 10);
GO

IF COL_LENGTH(N'dbo.services', N'service_catalog_id') IS NULL
    ALTER TABLE dbo.services ADD service_catalog_id uniqueidentifier NULL;
GO

IF OBJECT_ID(N'dbo.service_catalog', N'U') IS NOT NULL
   AND COL_LENGTH(N'dbo.services', N'service_catalog_id') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_services_catalog')
    ALTER TABLE dbo.services WITH CHECK
    ADD CONSTRAINT FK_services_catalog
        FOREIGN KEY (service_catalog_id) REFERENCES dbo.service_catalog(id) ON DELETE SET NULL;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'IX_services_catalog' AND object_id = OBJECT_ID(N'dbo.services')
)
    CREATE INDEX IX_services_catalog ON dbo.services(service_catalog_id)
    WHERE service_catalog_id IS NOT NULL;
GO

IF EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'UX_svccat_name' AND object_id = OBJECT_ID(N'dbo.service_catalog')
)
    DROP INDEX UX_svccat_name ON dbo.service_catalog;
GO

CREATE UNIQUE INDEX UX_svccat_name ON dbo.service_catalog(shop_id, name)
WHERE is_active = 1;
GO

IF EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'UX_svccat_code' AND object_id = OBJECT_ID(N'dbo.service_catalog')
)
    DROP INDEX UX_svccat_code ON dbo.service_catalog;
GO

CREATE UNIQUE INDEX UX_svccat_code ON dbo.service_catalog(shop_id, code)
WHERE code IS NOT NULL AND is_active = 1;
GO

/* Sadece bağ: geçmiş title/price dokunulmaz. */
UPDATE s
SET s.service_catalog_id = x.id
FROM dbo.services s
CROSS APPLY (
    SELECT TOP 1 c.id
    FROM dbo.service_catalog c
    WHERE c.shop_id = s.shop_id
      AND c.is_active = 1
      AND LTRIM(RTRIM(c.name)) COLLATE Turkish_CI_AS
        = LTRIM(RTRIM(s.title)) COLLATE Turkish_CI_AS
    ORDER BY c.sort_order, c.created_at
) x
WHERE s.service_catalog_id IS NULL;
GO

PRINT N'33_service_catalog_manage: katalog FK + filtrelenmiş unique + id eşlemesi (title/price korunur).';
GO
