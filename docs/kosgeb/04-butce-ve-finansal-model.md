# 04 — Bütçe ve Finansal Model (Taslak)

> **Tüm tutarlar PLANLAMA VARSAYIMIDIR, teklif/fiyat değildir.** Başvuru öncesi her kalem için en az bir yazılı teklif, personel için gerçek maaş/işveren maliyeti alınmalı ve tablolar güncellenmelidir. Resmi gider tablosu KOSGEB formundan doldurulacaktır.

## 1. Kapsam dışı (bütçeye konmadı)

Kira, tadilat, taşıt, gayrimenkul; başvuru öncesi harcamalar (mevcut yazılım emeği, Apple/Google hesap ücretleri, mevcut sunucu faturaları, hukuki/devir belgesi giderleri); pazarlama (kapsam doğrulanana kadar).

## 2. Önerilen Bütçe (24 ay) — Senaryo "Temel"

| Kalem | Varsayım | Tutar (TL) |
|---|---|---|
| Personel | 1 yazılım geliştirici × 24 ay × 21.000 TL işveren maliyeti **[VARSAYIM — piyasa maliyeti daha yüksek olabilir]** | 504.000 |
| Hizmet alımı | Sızma testi 50.000; KVKK danışmanlığı 30.000; UI/UX tasarım 60.000; harici test/QA 50.000; performans/yük testi 40.000 | 230.000 |
| Yazılım | Geliştirme/test/izleme araçları, bulut ve AI API kullanımı **[kapsam DOĞRULANACAK]** | 120.000 |
| Makine-teçhizat | Test için iOS/Android cihazlar, geliştirme bilgisayarı | 100.000 |
| **Toplam proje bütçesi** | | **954.000** |
| KOSGEB desteği (%80, geri ödemeli) | | 763.200 |
| Öz kaynak (%20) | | 190.800 |

Not: Şirket kartı limiti (1.500.000 TL) nakit değildir; öz kaynak olarak kullanımı borçlanma anlamına gelir ve ödeme yönteminin KOSGEB tarafından kabulü **[DOĞRULANACAK]**. Destek üst limiti (2.250.000 TL + kadın/genç ek) bu bütçenin çok üzerindedir; bütçe limitin doldurulması için değil, gerekçeli ihtiyaç için kurulmuştur.

## 3. Gelir Senaryoları (24 ay) — tamamı varsayım

Kabuller: ücretli servis sayısı 0'dan doğrusal artar; ortalama gelir 599 TL/servis/ay (liste fiyatı, indirim ve ayrılma hesaba katılmadı).

| Senaryo | Ay 12 ücretli servis | Ay 24 ücretli servis | Ay 24 aylık gelir (TL) | 24 ay kümülatif gelir (TL) |
|---|---|---|---|---|
| Muhafazakâr | 8 | 20 | 11.980 | 143.760 |
| Orta | 15 | 45 | 26.955 | 323.460 |
| İyimser | 30 | 90 | 53.910 | 646.920 |

Bu servis sayıları ölçümle desteklenmemiş hedeflerdir; mevcut ücretli müşteri sayısı doğrulanmış olarak 0'dır.

## 4. Geri Ödeme Gücü (kritik)

Varsayım: desteğin tamamı 24 eşit taksitle ödenir. Gerçek geri ödeme planı (vade, ödemesiz dönem) resmi metinden **[DOĞRULANACAK]**.

| Toplam bütçe | KOSGEB (%80) | Aylık taksit (24) | Gereken ücretli servis (599 TL/ay) |
|---|---|---|---|
| 750.000 | 600.000 | 25.000 | 42 |
| **954.000 (Temel)** | 763.200 | 31.800 | **54** |
| 1.200.000 | 960.000 | 40.000 | 67 |

Karşılaştırma: Temel bütçede aylık taksit 31.800 TL. Ay 24'te aylık gelir muhafazakâr senaryoda 11.980, orta senaryoda 26.955, iyimser senaryoda 53.910 TL. **Yalnızca iyimser senaryoda taksit gelirle karşılanıyor**; işletme giderleri (AI/hosting, personel sonrası, vergi) bu karşılaştırmada hiç yok. Bu, başvurunun en ciddi finansal riskidir. Bütçeyi küçültmek ve/veya dönüşüm kanıtını önce almak değerlendirilmelidir.

## 5. İşletme Gideri (aylık)

AI API kullanımı, hosting/CDN, bildirim servisi, muhasebe, vergi: **[BİLGİ BEKLENİYOR — gerçek faturalar toplanacak]**. Rakam eklenmeden başa baş noktası hesaplanmamıştır.

## 6. Eksik Veri

Gerçek maliyet teklifleri, aylık işletme gideri, ücretli müşteri sayısı, deneme→ücretli dönüşüm oranı, geri ödeme planı.
