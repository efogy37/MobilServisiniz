# 01 — Proje Analizi

> Taslaktır. Resmi başvuru formu yerine geçmez, onay garantisi vermez. Tarih: 22.10.2026.
> Tahmin ve varsayımlar **[VARSAYIM]**, doğrulanması gereken noktalar **[DOĞRULANACAK]** ile işaretlidir.
> Kişisel veri (TC, telefon, adres), gizli anahtar ve müşteri adları bu dokümana alınmamıştır.

## 1. Girişimci ve İşletme

| Alan | Bilgi | Kaynak |
|---|---|---|
| İşletme türü | Şahıs işletmesi (Esnaf ve Sanatkâr Sicili) | Sicil tasdiknamesi |
| İş yeri adı | EFOGY TEKNOLOJİ VE DİJİTAL HİZMETLER | Sicil tasdiknamesi, vergi levhası |
| Girişimci | Özge Sekizkardeş (kadın girişimci) | Vergi levhası |
| Sicil kayıt tarihi | 31.07.2026 | Sicil tasdiknamesi |
| Vergi işe başlama | 27.07.2026 | Vergi levhası |
| Ana faaliyet (NACE) | 62.10.00 — Bilgisayar programlama faaliyetleri | Sicil, vergi levhası |
| Başka işte SGK'lılık | Yok (girişimci beyanı) | Beyan [belge ile doğrulanacak] |
| Yayıncı hesabı | Google Play Console işletme kimliğiyle açılmış (beyan) | Beyan |

## 2. Ürün: MobilServisiniz (OtoServis)

Oto servisler, tamirciler ve küçük işletmeler için mobil + web **servis yönetim yazılımı** (SaaS).

**Mevcut işlevler (repodan doğrulandı):**
- Müşteri, araç ve iş emri yönetimi; iş emri durum akışı (Bekliyor → İşlemde → Servis Tamamlandı → Ödeme Tamamlandı → Teslim Edildi).
- Tahsilat/ödeme kayıtları (nakit, kart, havale).
- Stok ve ürün yönetimi, tedarikçi içe aktarma ve tedarikçi raporu, stok raporları.
- Personel (kullanıcı) rolleri: yönetici, usta, personel; personel rolü raporları göremez.
- Yapay zekâ destekli **ruhsat tarama** (Gemini / OpenAI sağlayıcıları, OCR yedeği). Fatura tarama kurumsal planda.
- Abonelik planları: Başlangıç (399 TL/ay, 1 kullanıcı, 100 araç/ay), Profesyonel (599 TL/ay, 5 kullanıcı, stok/tedarikçi/personel performansı), Kurumsal (999 TL/ay, sınırsız, fatura tarama, API erişimi). Fiyatlar **liste fiyatıdır**, tahsil edilmiş gelir değildir.
- İstemciler: iOS, Android, web (PWA, masaüstü kenar çubuğu menüsü).
- Platform yönetim paneli: servis kaydı, deneme/lisans yönetimi, kullanıcı ve kullanım özeti.

**Teknoloji:** Expo / React Native, ASP.NET Core 8, SQL Server, IIS + Cloudflare.

## 3. Çözülen Problem (hipotez)

Küçük servislerde iş emri, tahsilat ve stok kayıtları kâğıt/telefon/Excel üzerinde tutuluyor **[VARSAYIM — saha görüşmeleriyle doğrulanacak]**. Ürün, bunu telefondan hızlı kayda, araç ruhsatını fotoğraftan okumaya ve raporlamaya indiriyor.

## 4. Pilot Kullanım Kanıtı

| Veri | Durum |
|---|---|
| Girişimci beyanı | 5 servis, yaklaşık 2 aydır kullanıyor |
| Platform paneli ekranı ile doğrulanan servis A | 3 aktif kullanıcı, 46 müşteri, 40 araç, 42 iş emri, 16 tahsilat kaydı; son hareket 18.10.2026 |
| Platform paneli ekranı ile doğrulanan servis B | 1 kullanıcı, 8 müşteri, 8 araç, 8 iş emri, 6 tahsilat kaydı; deneme 16.10.2026'da bitmiş, hareket 22.10.2026'a kadar sürüyor |
| Diğer 3 servis | **Doğrulanmadı** |
| Panel listesi | 11 servis 14 günlük denemede (6'sının süresi dolmuş); 1 servis "Aylık" abonelik satırı **[ödeme doğrulanacak]**; 4 "Sınırsız" satır (manuel lisans, ücretli sayılmaz) |

Önemli sınırlar:
- Servislerin ekranda görünen tahsilat toplamı **servisin kendi cirosudur**, işletmenin geliri değildir.
- Ücretli müşteri: **doğrulanmış yok** (tek "Aylık" satır belgelenene kadar sayılmaz).
- Servis A'nın ilk ödeme kaydı (04.08.2026), kod geliştirme başlangıcına (26.07.2026) çok yakın. Tarihlerin gerçek operasyon tarihi mi, geriye dönük giriş mi olduğu **[DOĞRULANACAK]**.

## 5. Mevcut Durum — Güçlü ve Zayıf Yönler

**Güçlü:** çalışan ürün (3 platform), gerçek kullanım verisi, AI özelliği, plan/lisans altyapısı, kadın girişimci, NACE uyumu.
**Zayıf:** ücretli müşteri yok, tek geliştirici bağımlılığı, işletme 3 aylık, ekip yok, KOSGEB kaydı ve eğitimler tamamlanmadı, rekabet analizi yok.

## 6. Yazılım Hakları (not)

Geliştirme emeği ve kod haklarının işletmeye devri girişimci tarafından danışman eşliğinde ayrıca düzenlenecektir. Bu doküman bu konuda hüküm içermez. Başvuruda geliştirici personel olarak gösterilmemiştir.
