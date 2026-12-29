# MIAMI: AFTER HOURS

Miami Beach, Florida çevresinde geçen CesiumJS tabanlı açık dünya keşif prototipi.

## Çalıştırma

**Vercel:** Bu depo statik bir web sitesidir. Vercel'de projeyi GitHub deposu `mergu-wq/metro` üzerinden içe aktar. Framework Preset: **Other**; Build Command: boş; Output Directory: `.`; Install Command: boş. Bir build adımı gerekmez.

**Bilgisayarda:** Depoyu klonladıktan sonra kök dizinde `run_local.bat` (Windows) veya `./run_local.sh` (macOS/Linux) çalıştır. Ardından `http://localhost:8000` adresini aç. Python 3 gerekir. HTML dosyasını `file://` ile doğrudan açmak yerine yerel HTTP sunucusu kullan.

## Kontroller

- WASD veya ok tuşları: hareket
- Shift: daha hızlı hareket
- Fare: yürüme modunda kamerayı döndür
- E: yakındaki görev kanıtını incele
- Esc: fare kilidini bırak

## Prototipte bulunanlar

- Miami Beach merkezli uydu haritası
- ArcGIS I3S üzerinden Miami Beach 3B bina katmanı
- Üç aşamalı keşif/görev akışı ve konum işaretçileri
- Yürüme kamerası, kamera odağı ve kuşbakışı
- Basit yağmur/gündüz görünümü kontrolleri
- GLB/GLTF dosyasını sahneye içe aktarma denemesi
- Mobil ekranlar için uyarlanan kontrol panelleri

## Önemli sınırlar

Bu sürüm bir **oynanabilir web prototipidir**, tamamlanmış AAA oyun değildir. Oyuncu hareketi, görev sistemi, çarpışma/fizik, araçlar, NPC yapay zekâsı, kayıt sistemi ve tam dünya streaming altyapısı henüz üretim seviyesinde değildir. Yürüme hareketi şu an coğrafi koordinatları değiştirir; gerçek yol/engel çarpışması yapmaz. GLTF modelleri harici bağımlılık ve texture dosyaları içeriyorsa içe aktarma başarısı değişebilir.

Kullanılan Miami Beach bina verisi 2015 planimetrik bina verilerinden üretilmiş LOD2/3B bina modelleridir. Bu, her binanın güncel ve fotogerçekçi cephe taraması olduğu anlamına gelmez.

## Teknik

- CesiumJS 1.124 (CDN)
- Esri World Imagery
- Miami Beach 3B binaları için ArcGIS I3S SceneServer
- Build aracı veya npm paketi gerekmez

Kaynaklar ve lisans notları için [CREDITS_AND_LICENSES.md](CREDITS_AND_LICENSES.md) dosyasına bak.
