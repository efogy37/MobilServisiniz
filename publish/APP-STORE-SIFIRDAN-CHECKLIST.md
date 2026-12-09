# App Store — developer@efogy.com sıfırdan başvuru checklist

Hesap: **developer@efogy.com**  
Telefon: şahıs şirketi sahibi kurumsal hattı  
Entity: **Organization** (mevcut DUNS)  
Bundle ID: **com.efogy.mobilservisiniz**  
Uygulama: **MobilServisiniz**

> Apple kimlik / ödeme / 2FA adımlarını yalnızca Account Holder tamamlayabilir.
> Bu dosya form alanları, sıra ve DUNS çakışması karar ağacını sabitler.

---

## 0) DUNS çakışması (önce bunu çöz)

| Eski `info@efogy.com` durumu | Ne yap |
|------------------------------|--------|
| Membership yok / enrollment yarım kaldı | Aşağıdaki 1→6 ile yeni ID’den Organization |
| Organization **Active** (aynı DUNS) | Yeni Organization **açma**. Support: Account Holder → `developer@efogy.com` transfer **veya** eski hesabı kapat + yazılı onay |
| Sadece mail karmaşası | Eski Account Holder kalsın; `developer@efogy.com` → Admin ekle (daha az risk) |

Kontrol: her iki mail ile ayrı ayrı  
https://developer.apple.com/account → Membership: `Active` / `Pending` / `None`

- [ ] Eski hesap durumu not edildi: _______________
- [ ] Yeni hesapla Organization başvurusuna yeşil ışık var

---

## 1) Apple ID — developer@efogy.com

1. https://appleid.apple.com → Create Your Apple ID  
2. Email: `developer@efogy.com` (spam klasörünü aç)  
3. Phone: şirket hattı (SMS/ses)  
4. Name: şirket sahibinin **resmi** adı (vergi / nüfus ile aynı)  
5. Two-Factor Authentication **açık**  
6. `info@efogy.com` oturumlarından çık

- [ ] Mail doğrulandı  
- [ ] Telefon doğrulandı  
- [ ] 2FA açık + güvenilir cihaz var  

---

## 2) Developer Program — Organization

1. https://developer.apple.com/programs/enroll/ → yeni Apple ID  
2. Entity type: **Organization**  
3. Form (D&B ile birebir):

| Alan | Değer |
|------|--------|
| Legal Entity Name | DUNS’taki resmi unvan |
| DUNS | mevcut numaranız |
| Head / Account Holder | şirket sahibi |
| Work email | developer@efogy.com |
| Work phone | şirket hattı |
| Address | vergi / sicil adresi (eski adres sorununu tekrarlama) |

4. D&B eşleşmesi: saat–gün sürebilir. “DUNS mismatch” → D&B kaydını düzelt, DUNS değiştirme.  
5. Onay → yıllık **$99** — fatura adresi doğru kart/adres  
6. https://developer.apple.com/account → Membership **Active**

- [ ] Enrollment gönderildi  
- [ ] Ödeme alındı  
- [ ] Membership Active  

---

## 3) App Store Connect — Agreements / Tax / Banking

1. https://appstoreconnect.apple.com → aynı Apple ID  
2. **Business → Agreements, Tax, and Banking**  
   - Paid Apps sözleşmesi  
   - Vergi (TR / W-8 vb.)  
   - Banka (IBAN, şirket/sahip adına)  

- [ ] Agreements Active  
- [ ] Tax tamam  
- [ ] Banking tamam  

---

## 4) App ID + uygulama kaydı

### Certificates, Identifiers & Profiles

1. https://developer.apple.com/account/resources/identifiers/list  
2. **+** → App IDs → App  
3. Description: `MobilServisiniz`  
4. Bundle ID (Explicit): `com.efogy.mobilservisiniz`  
5. Capabilities: mevcut app ihtiyacına göre (Push vb. yoksa default)

### App Store Connect — New App

1. My Apps → **+** → New App  
2. Platform: iOS  
3. Name: `MobilServisiniz`  
4. Primary Language: Turkish  
5. Bundle ID: `com.efogy.mobilservisiniz`  
6. SKU: `mobilservisiniz-ios`  
7. User Access: Full Access  

Metadata (Review öncesi):
- Privacy Policy URL  
- Kategori / yaş  
- iPhone 6.7" ekran görüntüleri (`publish/playstore-screenshots` kaynak alınabilir)  
- Review notu + **demo giriş hesabı** (login zorunlu)

- [ ] Identifier oluşturuldu  
- [ ] ASC app kaydı oluşturuldu  
- [ ] Metadata + demo hesap hazır  

---

## 5) Signing → build → TestFlight → Review

### Sertifika / profil

1. Certificates → **Apple Distribution** (.cer → Keychain → export `.p12`)  
2. Profiles → **App Store** + `com.efogy.mobilservisiniz`  
3. Codemagic: Team settings → Code signing → `.p12` + App Store profile yükle  

### CI

Repo: `codemagic.yaml` → workflow **`react-native-ios-appstore`**  
`distribution_type: app_store`, bundle `com.efogy.mobilservisiniz`

### Yayın

1. Codemagic (veya Transporter) ile IPA yükle  
2. TestFlight → Internal test  
3. Submit for Review  

- [ ] Distribution cert + App Store profile  
- [ ] Codemagic’e yüklendi  
- [ ] TestFlight OK  
- [ ] Review’a gönderildi  

---

## Hızlı linkler

- Apple ID: https://appleid.apple.com  
- Enroll: https://developer.apple.com/programs/enroll/  
- Developer Account: https://developer.apple.com/account  
- Identifiers: https://developer.apple.com/account/resources/identifiers/list  
- App Store Connect: https://appstoreconnect.apple.com  
- Agreements: https://appstoreconnect.apple.com/agreements  
