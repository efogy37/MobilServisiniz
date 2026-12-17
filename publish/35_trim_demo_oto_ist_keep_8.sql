/* ==========================================================================
   OtoServis — 05551112233 / OTO-IST demo yukunu 8 kayda indir
   --------------------------------------------------------------------------
   DEMO_LOAD_3000 etiketli is emirlerinden en eski 8'i birakir, kalanini siler.
   Iliskili arac/musteri (orphans) temizlenir. Seed / gercek kayitlar dokunulmaz.

   Sunucuda (SSMS veya):
     sqlcmd -S localhost -U otoservis_api -P "..." -d OtoServis -C -I -f 65001 -i 35_trim_demo_oto_ist_keep_8.sql
   ========================================================================== */
USE OtoServis;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

DECLARE @Phone nvarchar(30) = N'05551112233';
DECLARE @Tag nvarchar(40) = N'DEMO_LOAD_3000';
DECLARE @Keep int = 8;
DECLARE @ShopId uniqueidentifier;
DECLARE @ShopName nvarchar(200);
DECLARE @DemoBefore int;

SELECT TOP 1
    @ShopId = COALESCE(u.default_shop_id, su.shop_id),
    @ShopName = s.name
FROM dbo.users u
LEFT JOIN dbo.shop_users su ON su.user_id = u.id AND su.is_active = 1
LEFT JOIN dbo.shops s ON s.id = COALESCE(u.default_shop_id, su.shop_id)
WHERE REPLACE(REPLACE(u.phone, N' ', N''), N'-', N'') = REPLACE(REPLACE(@Phone, N' ', N''), N'-', N'')
  AND u.is_active = 1
ORDER BY CASE WHEN su.is_owner = 1 THEN 0 ELSE 1 END, su.joined_at;

IF @ShopId IS NULL
BEGIN
    SELECT TOP 1 @ShopId = id, @ShopName = name
    FROM dbo.shops
    WHERE tenant_code = N'OTO-IST'
       OR name LIKE N'%stanbul%'
    ORDER BY CASE WHEN tenant_code = N'OTO-IST' THEN 0 ELSE 1 END;
END

IF @ShopId IS NULL
BEGIN
    RAISERROR(N'Servis bulunamadi (05551112233 / OTO-IST).', 16, 1);
    RETURN;
END

SELECT @DemoBefore = COUNT(*)
FROM dbo.work_orders
WHERE shop_id = @ShopId AND notes = @Tag;

PRINT CONCAT(N'Hedef: ', @ShopName, N' / ', CONVERT(nvarchar(36), @ShopId));
PRINT CONCAT(N'Demo is emri (once): ', CONVERT(nvarchar(20), @DemoBefore));

IF OBJECT_ID(N'tempdb..#keep_wo') IS NOT NULL DROP TABLE #keep_wo;
SELECT TOP (@Keep) id
INTO #keep_wo
FROM dbo.work_orders
WHERE shop_id = @ShopId AND notes = @Tag
ORDER BY created_at, order_no, id;

BEGIN TRAN;

IF OBJECT_ID(N'tempdb..#drop_wo') IS NOT NULL DROP TABLE #drop_wo;
SELECT wo.id
INTO #drop_wo
FROM dbo.work_orders wo
WHERE wo.shop_id = @ShopId
  AND wo.notes = @Tag
  AND NOT EXISTS (SELECT 1 FROM #keep_wo k WHERE k.id = wo.id);

DELETE py FROM dbo.payments py INNER JOIN #drop_wo d ON d.id = py.work_order_id;
DELETE s FROM dbo.services s INNER JOIN #drop_wo d ON d.id = s.work_order_id;
DELETE p FROM dbo.work_order_parts p INNER JOIN #drop_wo d ON d.id = p.work_order_id;
DELETE h FROM dbo.work_order_status_history h INNER JOIN #drop_wo d ON d.id = h.work_order_id;
IF OBJECT_ID(N'dbo.work_order_images', N'U') IS NOT NULL
    DELETE img FROM dbo.work_order_images img INNER JOIN #drop_wo d ON d.id = img.work_order_id;
IF OBJECT_ID(N'dbo.complaints', N'U') IS NOT NULL
    DELETE c FROM dbo.complaints c INNER JOIN #drop_wo d ON d.id = c.work_order_id;
IF OBJECT_ID(N'dbo.invoices', N'U') IS NOT NULL
    DELETE i FROM dbo.invoices i INNER JOIN #drop_wo d ON d.id = i.work_order_id;
IF OBJECT_ID(N'dbo.appointments', N'U') IS NOT NULL
    UPDATE a SET work_order_id = NULL FROM dbo.appointments a INNER JOIN #drop_wo d ON d.id = a.work_order_id;
IF OBJECT_ID(N'dbo.stock_movements', N'U') IS NOT NULL
    UPDATE m SET work_order_id = NULL FROM dbo.stock_movements m INNER JOIN #drop_wo d ON d.id = m.work_order_id;

DELETE wo FROM dbo.work_orders wo INNER JOIN #drop_wo d ON d.id = wo.id;

DELETE v
FROM dbo.vehicles v
WHERE v.shop_id = @ShopId
  AND v.notes = @Tag
  AND NOT EXISTS (
        SELECT 1 FROM dbo.work_orders wo
        WHERE wo.vehicle_id = v.id AND wo.shop_id = @ShopId
  );

DELETE c
FROM dbo.customers c
WHERE c.shop_id = @ShopId
  AND c.phone LIKE N'0599D%'
  AND NOT EXISTS (SELECT 1 FROM dbo.vehicles v WHERE v.customer_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM dbo.work_orders wo WHERE wo.customer_id = c.id AND wo.shop_id = @ShopId);

COMMIT TRAN;

SELECT
    (SELECT COUNT(*) FROM dbo.work_orders WHERE shop_id = @ShopId) AS shop_work_orders,
    (SELECT COUNT(*) FROM dbo.work_orders WHERE shop_id = @ShopId AND notes = @Tag) AS demo_work_orders_kept,
    (SELECT COUNT(*) FROM dbo.vehicles WHERE shop_id = @ShopId) AS shop_vehicles,
    (SELECT COUNT(*) FROM dbo.vehicles WHERE shop_id = @ShopId AND notes = @Tag) AS demo_vehicles,
    (SELECT COUNT(*) FROM dbo.customers WHERE shop_id = @ShopId) AS shop_customers,
    (SELECT COUNT(*) FROM dbo.customers WHERE shop_id = @ShopId AND phone LIKE N'0599D%') AS demo_customers;

PRINT N'Trim tamam.';
GO
