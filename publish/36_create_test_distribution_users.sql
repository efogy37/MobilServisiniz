/* ==========================================================================
   OtoServis — Dagıtım / test hesapları (05551112233 benzeri)
   --------------------------------------------------------------------------
   10 ayrı servis + her biri admin sahibi + ~6 musteri/arac/is emri
   Sifre hepsi: 1234
   Telefon: 05551110001 .. 05551110010

   Idempotent: ayni telefon / tenant_code varsa atlar.
   SSMS / sqlcmd (ASCII-safe).
   ========================================================================== */
USE OtoServis;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

DECLARE @PwdHash nvarchar(128) =
    N'8d58466dcaa8223599a1a7162e8d1bd4e45318c7fb24a73760c7d4f3fcfb9a93'; -- 1234
DECLARE @Tag nvarchar(40) = N'TEST_DIST_V1';
DECLARE @Plan nvarchar(20);
DECLARE @i int = 1;
DECLARE @n int = 10;

SELECT TOP 1 @Plan = code
FROM dbo.ref_subscription_plans
WHERE code IN (N'kurumsal', N'premium', N'profesyonel', N'standard', N'baslangic', N'trial')
ORDER BY CASE code
    WHEN N'kurumsal' THEN 1
    WHEN N'premium' THEN 2
    WHEN N'profesyonel' THEN 3
    WHEN N'standard' THEN 4
    WHEN N'baslangic' THEN 5
    ELSE 6 END;

IF @Plan IS NULL SET @Plan = N'standard';

DECLARE @ShopId uniqueidentifier;
DECLARE @UserId uniqueidentifier;
DECLARE @Tenant nvarchar(20);
DECLARE @Phone nvarchar(30);
DECLARE @ShopName nvarchar(200);
DECLARE @OwnerName nvarchar(150);
DECLARE @Username nvarchar(50);
DECLARE @Slug nvarchar(50);
DECLARE @City nvarchar(60);
DECLARE @j int;
DECLARE @CustId uniqueidentifier;
DECLARE @VehId uniqueidentifier;
DECLARE @WoId uniqueidentifier;
DECLARE @Plate nvarchar(20);
DECLARE @CustPhone nvarchar(30);
DECLARE @Status nvarchar(30);
DECLARE @OrderNo int;

DECLARE @Cities TABLE (ord int PRIMARY KEY, city nvarchar(60));
INSERT INTO @Cities (ord, city) VALUES
 (1, N'Istanbul'), (2, N'Ankara'), (3, N'Izmir'), (4, N'Bursa'), (5, N'Antalya'),
 (6, N'Adana'), (7, N'Konya'), (8, N'Gaziantep'), (9, N'Kayseri'), (10, N'Samsun');

DECLARE @First TABLE (ord int PRIMARY KEY, name nvarchar(40));
INSERT INTO @First (ord, name) VALUES
 (1, N'Ali'), (2, N'Mehmet'), (3, N'Ayse'), (4, N'Fatma'), (5, N'Mustafa'), (6, N'Zeynep');

DECLARE @Last TABLE (ord int PRIMARY KEY, name nvarchar(40));
INSERT INTO @Last (ord, name) VALUES
 (1, N'Yilmaz'), (2, N'Demir'), (3, N'Kaya'), (4, N'Celik'), (5, N'Arslan'), (6, N'Yildiz');

DECLARE @Brands TABLE (ord int PRIMARY KEY, brand nvarchar(40), model nvarchar(60), fuel nvarchar(20));
INSERT INTO @Brands (ord, brand, model, fuel) VALUES
 (1, N'Volkswagen', N'Passat', N'dizel'),
 (2, N'Renault', N'Clio', N'dizel'),
 (3, N'Fiat', N'Egea', N'benzin'),
 (4, N'Toyota', N'Corolla', N'benzin'),
 (5, N'Ford', N'Focus', N'dizel'),
 (6, N'Hyundai', N'i20', N'benzin');

WHILE @i <= @n
BEGIN
    SET @Tenant = CONCAT(N'TEST-', RIGHT(CONCAT(N'0', CONVERT(nvarchar(10), @i)), 2));
    SET @Phone = CONCAT(N'0555111', RIGHT(CONCAT(N'0000', CONVERT(nvarchar(10), @i)), 4)); -- 05551110001..
    SET @ShopName = CONCAT(N'Test Servis ', RIGHT(CONCAT(N'0', CONVERT(nvarchar(10), @i)), 2));
    SET @OwnerName = CONCAT(N'Test Admin ', RIGHT(CONCAT(N'0', CONVERT(nvarchar(10), @i)), 2));
    SET @Username = CONCAT(N'testadmin', RIGHT(CONCAT(N'0', CONVERT(nvarchar(10), @i)), 2));
    SET @Slug = CONCAT(N'test-servis-', RIGHT(CONCAT(N'0', CONVERT(nvarchar(10), @i)), 2));
    SELECT @City = city FROM @Cities WHERE ord = @i;

    IF EXISTS (SELECT 1 FROM dbo.users WHERE phone = @Phone)
       OR EXISTS (SELECT 1 FROM dbo.shops WHERE tenant_code = @Tenant)
    BEGIN
        PRINT CONCAT(N'Atlandi (zaten var): ', @Phone, N' / ', @Tenant);
        SET @i += 1;
        CONTINUE;
    END

    SET @ShopId = NEWID();
    SET @UserId = NEWID();

    BEGIN TRAN;

    IF COL_LENGTH(N'dbo.shops', N'license_type') IS NOT NULL
    BEGIN
        INSERT INTO dbo.shops (
            id, tenant_code, slug, name, legal_name, phone, city,
            subscription_plan, max_users, is_active,
            license_type, license_started_at, license_expires_at
        )
        VALUES (
            @ShopId, @Tenant, @Slug, @ShopName, @ShopName, @Phone, @City,
            @Plan, 10, 1,
            N'unlimited', CAST(SYSUTCDATETIME() AS date), NULL
        );
    END
    ELSE
    BEGIN
        INSERT INTO dbo.shops (
            id, tenant_code, slug, name, legal_name, phone, city,
            subscription_plan, is_active
        )
        VALUES (
            @ShopId, @Tenant, @Slug, @ShopName, @ShopName, @Phone, @City,
            @Plan, 1
        );
    END

    INSERT INTO dbo.users (id, username, full_name, phone, email, password_hash, default_shop_id, is_active)
    VALUES (
        @UserId, @Username, @OwnerName, @Phone,
        CONCAT(@Username, N'@test.mobilservisiniz.local'),
        @PwdHash, @ShopId, 1
    );

    INSERT INTO dbo.shop_users (shop_id, user_id, role, title, is_owner, is_active)
    VALUES (@ShopId, @UserId, N'admin', N'Servis Yoneticisi', 1, 1);

    IF NOT EXISTS (SELECT 1 FROM dbo.tenant_counters WHERE shop_id = @ShopId AND counter_name = N'work_order_no')
        INSERT INTO dbo.tenant_counters (shop_id, counter_name, last_value) VALUES (@ShopId, N'work_order_no', 1006);
    IF NOT EXISTS (SELECT 1 FROM dbo.tenant_counters WHERE shop_id = @ShopId AND counter_name = N'invoice_no')
        INSERT INTO dbo.tenant_counters (shop_id, counter_name, last_value) VALUES (@ShopId, N'invoice_no', 0);

    /* Once shop kategorileri (FK_svccat_shop_cat) */
    IF OBJECT_ID(N'dbo.shop_service_categories', N'U') IS NOT NULL
    BEGIN
        INSERT INTO dbo.shop_service_categories (shop_id, code, label, sort_order)
        SELECT @ShopId, r.code, r.label, r.sort_order
        FROM dbo.ref_service_categories r
        WHERE NOT EXISTS (
            SELECT 1 FROM dbo.shop_service_categories x
            WHERE x.shop_id = @ShopId AND x.code = r.code
        );

        /* ref'te yoksa kullanilan kodlari elle ekle */
        INSERT INTO dbo.shop_service_categories (shop_id, code, label, sort_order)
        SELECT v.shop_id, v.code, v.label, v.sort_order
        FROM (VALUES
            (@ShopId, N'periyodik', N'Periyodik', 1),
            (@ShopId, N'fren', N'Fren', 2),
            (@ShopId, N'genel', N'Genel', 3)
        ) v(shop_id, code, label, sort_order)
        WHERE NOT EXISTS (
            SELECT 1 FROM dbo.shop_service_categories x
            WHERE x.shop_id = v.shop_id AND x.code = v.code
        );
    END

    /* Katalog (basit) */
    INSERT INTO dbo.service_catalog (shop_id, code, name, category, default_price, estimated_minutes, sort_order)
    VALUES
    (@ShopId, N'PER-001', N'Periyodik Bakim', N'periyodik', 1400, 120, 1),
    (@ShopId, N'YAG-001', N'Yag ve Filtre', N'periyodik', 1850, 60, 2),
    (@ShopId, N'FREN-001', N'Fren Balata', N'fren', 900, 90, 3),
    (@ShopId, N'GEN-001', N'Genel Kontrol', N'genel', 350, 30, 4);

    /* 6 ornek kayit */
    SET @j = 1;
    WHILE @j <= 6
    BEGIN
        SET @CustId = NEWID();
        SET @VehId = NEWID();
        SET @WoId = NEWID();
        SET @CustPhone = CONCAT(N'0532', RIGHT(CONCAT(N'0000000', (@i * 10 + @j)), 7));
        SET @Plate = CONCAT(
            RIGHT(CONCAT(N'0', CONVERT(nvarchar(10), ((@i - 1) % 80) + 1)), 2),
            N' TST ',
            RIGHT(CONCAT(N'00', CONVERT(nvarchar(10), @i * 10 + @j)), 3)
        );
        SET @OrderNo = 1000 + @j;
        SET @Status = CASE WHEN @j % 3 = 1 THEN N'bekliyor'
                           WHEN @j % 3 = 2 THEN N'islemde'
                           ELSE N'tamamlandi' END;

        INSERT INTO dbo.customers (id, shop_id, customer_type, full_name, phone, city, notes, created_by, is_active)
        SELECT
            @CustId, @ShopId, N'bireysel',
            CONCAT(f.name, N' ', l.name),
            @CustPhone, @City, @Tag, @UserId, 1
        FROM @First f
        CROSS JOIN @Last l
        WHERE f.ord = @j AND l.ord = @j;

        INSERT INTO dbo.vehicles (
            id, shop_id, customer_id, plate, brand, model, model_year, color, fuel, mileage, notes, is_active
        )
        SELECT
            @VehId, @ShopId, @CustId, @Plate,
            b.brand, b.model, 2016 + @j, N'Beyaz', b.fuel, 40000 + (@j * 12000), @Tag, 1
        FROM @Brands b
        WHERE b.ord = @j;

        INSERT INTO dbo.work_orders (
            id, shop_id, order_no, vehicle_id, customer_id, opened_by, status, mileage_in, notes, opened_at
        )
        VALUES (
            @WoId, @ShopId, @OrderNo, @VehId, @CustId, @UserId, @Status,
            40000 + (@j * 12000), @Tag,
            DATEADD(day, -@j, SYSUTCDATETIME())
        );

        INSERT INTO dbo.complaints (shop_id, work_order_id, description, created_at)
        VALUES (@ShopId, @WoId, N'Test sikayet / kontrol talebi', DATEADD(day, -@j, SYSUTCDATETIME()));

        INSERT INTO dbo.services (shop_id, work_order_id, title, price, performed_by, created_at)
        VALUES (
            @ShopId, @WoId,
            CASE WHEN @j % 2 = 0 THEN N'Yag ve Filtre' ELSE N'Genel Kontrol' END,
            CASE WHEN @j % 2 = 0 THEN 1850 ELSE 350 END,
            @UserId,
            DATEADD(day, -@j, SYSUTCDATETIME())
        );

        IF @Status = N'tamamlandi'
        BEGIN
            INSERT INTO dbo.payments (shop_id, work_order_id, amount, method, received_by, paid_at)
            VALUES (
                @ShopId, @WoId,
                CASE WHEN @j % 2 = 0 THEN 1850 ELSE 350 END,
                N'nakit', @UserId, DATEADD(day, -@j, SYSUTCDATETIME())
            );
        END

        SET @j += 1;
    END

    COMMIT TRAN;
    PRINT CONCAT(N'Olustu: ', @Phone, N' / ', @Tenant, N' / ', @ShopName);
    SET @i += 1;
END

PRINT N'';
PRINT N'=== TEST GIRIS (sifre: 1234) ===';
SELECT
    u.phone,
    u.full_name,
    s.tenant_code,
    s.name AS shop_name,
    s.city,
    N'1234' AS password
FROM dbo.users u
INNER JOIN dbo.shops s ON s.id = u.default_shop_id
WHERE u.phone LIKE N'0555111____'
  AND u.phone BETWEEN N'05551110001' AND N'05551110010'
ORDER BY u.phone;
GO
