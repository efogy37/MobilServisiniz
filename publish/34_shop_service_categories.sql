/* ==========================================================================
   OtoServis — Servis bazında hizmet kategorisi
   --------------------------------------------------------------------------
   Hizmetler ekranından kategori eklemek için shop_service_categories.
   İş emri satırları (services.title/price) değişmez.
   Idempotent. Api.zip'ten ÖNCE çalıştırın.
   ========================================================================== */
USE OtoServis;
GO
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF OBJECT_ID(N'dbo.shop_service_categories', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.shop_service_categories (
        shop_id    uniqueidentifier NOT NULL,
        code       nvarchar(20)     NOT NULL,
        label      nvarchar(50)     NOT NULL,
        sort_order int              NOT NULL CONSTRAINT DF_ssc_sort DEFAULT 0,
        is_active  bit              NOT NULL CONSTRAINT DF_ssc_active DEFAULT 1,
        created_at datetime2(0)     NOT NULL CONSTRAINT DF_ssc_created DEFAULT SYSUTCDATETIME(),
        CONSTRAINT PK_shop_service_categories PRIMARY KEY (shop_id, code),
        CONSTRAINT FK_ssc_shop FOREIGN KEY (shop_id) REFERENCES dbo.shops(id)
    );
END
GO

IF OBJECT_ID(N'dbo.shop_service_categories', N'U') IS NOT NULL
   AND NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE name = N'UX_ssc_label' AND object_id = OBJECT_ID(N'dbo.shop_service_categories')
   )
    CREATE UNIQUE INDEX UX_ssc_label ON dbo.shop_service_categories(shop_id, label)
        WHERE is_active = 1;
GO

INSERT INTO dbo.shop_service_categories (shop_id, code, label, sort_order)
SELECT s.id, r.code, r.label, r.sort_order
FROM dbo.shops s
CROSS JOIN dbo.ref_service_categories r
WHERE NOT EXISTS (
    SELECT 1 FROM dbo.shop_service_categories x
    WHERE x.shop_id = s.id AND x.code = r.code
);
GO

INSERT INTO dbo.shop_service_categories (shop_id, code, label, sort_order)
SELECT DISTINCT sc.shop_id, sc.category, sc.category, 99
FROM dbo.service_catalog sc
WHERE NOT EXISTS (
    SELECT 1 FROM dbo.shop_service_categories x
    WHERE x.shop_id = sc.shop_id AND x.code = sc.category
);
GO

IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_svccat_category')
    ALTER TABLE dbo.service_catalog DROP CONSTRAINT FK_svccat_category;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_svccat_shop_cat')
    ALTER TABLE dbo.service_catalog WITH CHECK
    ADD CONSTRAINT FK_svccat_shop_cat
        FOREIGN KEY (shop_id, category) REFERENCES dbo.shop_service_categories(shop_id, code);
GO

PRINT N'34_shop_service_categories: servis bazında kategori eklenebilir.';
GO
