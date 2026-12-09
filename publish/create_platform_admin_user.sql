/* Platform yonetim kullanicisi - yonetim.mobilservisiniz.com */
USE OtoServis;
GO
SET NOCOUNT ON;
DECLARE @phone nvarchar(30) = N'05550001234';
DECLARE @hash nvarchar(128) = N'b55c9a9bf6d98b304c8ffa8383d819a46caf426c0c980eccfe0747d998856c9b';
DECLARE @id uniqueidentifier;

IF EXISTS (SELECT 1 FROM dbo.users WHERE phone = @phone)
BEGIN
    UPDATE dbo.users
    SET password_hash = @hash,
        is_platform_admin = 1,
        is_active = 1,
        full_name = N'Platform Yonetim',
        username = N'mobilservisiniz',
        updated_at = SYSUTCDATETIME()
    WHERE phone = @phone;
    SELECT @id = id FROM dbo.users WHERE phone = @phone;
    PRINT N'Guncellendi: ' + CONVERT(nvarchar(36), @id);
END
ELSE
BEGIN
    SET @id = NEWID();
    INSERT INTO dbo.users (id, username, full_name, phone, password_hash, is_active, is_platform_admin)
    VALUES (@id, N'mobilservisiniz', N'Platform Yonetim', @phone, @hash, 1, 1);
    PRINT N'Olusturuldu: ' + CONVERT(nvarchar(36), @id);
END

SELECT phone, full_name, username, is_platform_admin, is_active
FROM dbo.users WHERE phone = @phone;
GO
