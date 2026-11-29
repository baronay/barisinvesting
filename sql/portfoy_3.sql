-- Portföy yapısı · 3. adım — onaylı kart tasarımı (portfoy.html) için alanlar.
-- Supabase → SQL Editor'de bir kez çalıştır. Tekrar çalıştırmak güvenli:
-- notlar/haplar yalnızca boşsa yazılıyor, elle girdiklerin ezilmiyor.

-- ── Yeni alanlar ────────────────────────────────────────────────────
alter table portfoy_pozisyonlar add column if not exists logo_url text;
alter table portfoy_kalite      add column if not exists logo_url text;
alter table portfoy_kalite      add column if not exists tavan    numeric;   -- azami ağırlık %
alter table portfoy_kalite      add column if not exists aciklama text;      -- kartın herkese açık notu
-- (pozisyonlarda azami ağırlık, not, durum hapı ve kontroller sinif_veri içinde:
--  tavan, aciklama, durum_etiketi, durum_tonu, kontroller)

-- ── Pozisyon kartları: hap, not, eksik kontrol ve tarihler ──────────
-- sinif_veri'de olmayan anahtarı ekleyen yardımcı: mevcut || yeni yerine
-- yeni || mevcut → mevcut değer varsa o kalır.
update portfoy_pozisyonlar set
  sinif_veri = '{"aciklama":"%20''nin üstüne ekleme yalnızca beklenen getiri %15''in üstündeyken"}'::jsonb || sinif_veri,
  seviye_guncelleme = coalesce(seviye_guncelleme, '2026-11-04')
 where ticker = 'MSFT' and durum = 'acik';

update portfoy_pozisyonlar set
  sinif_veri = '{"durum_etiketi":"Aktif","durum_tonu":"on","aciklama":"Düzenleyici kuyruk riski nedeniyle tavanın dörtte üçü"}'::jsonb || sinif_veri
 where ticker = 'NVDA' and durum = 'acik';

update portfoy_pozisyonlar set
  sinif_veri = '{"durum_etiketi":"Yarım ağırlık","durum_tonu":"half","aciklama":"{alim_tam_ust} altında tamamlanır. Bant dolar bazlı; kur yükseldikçe TL seviyeleri yukarı kayar."}'::jsonb || sinif_veri
 where ticker = 'RGYAS' and durum = 'acik';

update portfoy_pozisyonlar set
  sinif_veri = '{"durum_etiketi":"Aktif","durum_tonu":"on","aciklama":"Haftalık 143 TL altı kapanışta kırpma. Türkiye toplamı %10''u geçemez."}'::jsonb || sinif_veri
 where ticker = 'GARAN' and durum = 'acik';

update portfoy_pozisyonlar set
  sinif_veri = '{"durum_etiketi":"Aktif","durum_tonu":"on","aciklama":"Yeni para gitmez","kontroller":["Aralık 2026 · Q4 sonuçları"]}'::jsonb || sinif_veri
 where ticker = 'AVGO' and durum = 'acik';

update portfoy_pozisyonlar set
  sinif_veri = '{"durum_etiketi":"Donduruldu","durum_tonu":"wait","aciklama":"Ocak 2027 rehberine kadar ekleme ya da satış yok","kontroller":["Ocak 2027 · Q4 ve 2027 rehberi"]}'::jsonb || sinif_veri
 where ticker = 'NOW' and durum = 'acik';

update portfoy_pozisyonlar set
  sinif_veri = '{"durum_etiketi":"Donduruldu","durum_tonu":"wait","aciklama":"Satış kademeleri CRUSH taslağının etkisi netleşince hesaplanacak","kontroller":["19 Ocak 2027 · CRUSH yorum süresi"]}'::jsonb || sinif_veri
 where ticker = 'UNH' and durum = 'acik';

update portfoy_pozisyonlar set
  sinif_veri = '{"durum_etiketi":"Ekleme yok","durum_tonu":"wait","aciklama":"Tematik olay opsiyonu · son tarih 31 Mart 2027"}'::jsonb || sinif_veri,
  seviye_guncelleme = coalesce(seviye_guncelleme, '2026-11-28')
 where ticker = 'USAR' and durum = 'acik';

-- Boş "kontroller":[] dizisi yukarıdaki varsayılanı engellemesin
update portfoy_pozisyonlar
   set sinif_veri = jsonb_set(sinif_veri, '{kontroller}', case ticker
         when 'AVGO' then '["Aralık 2026 · Q4 sonuçları"]'::jsonb
         when 'NOW'  then '["Ocak 2027 · Q4 ve 2027 rehberi"]'::jsonb
         when 'UNH'  then '["19 Ocak 2027 · CRUSH yorum süresi"]'::jsonb end)
 where ticker in ('AVGO','NOW','UNH') and durum = 'acik'
   and jsonb_typeof(sinif_veri->'kontroller') = 'array'
   and jsonb_array_length(sinif_veri->'kontroller') = 0;

-- Fırsat kartlarının sırası tasarımdaki gibi (panelden "Sıra" ile değişir)
update portfoy_pozisyonlar set sira = case ticker
    when 'NVDA' then 20 when 'RGYAS' then 21 when 'GARAN' then 22
    when 'AVGO' then 23 when 'NOW'   then 24 when 'UNH'   then 25 end
 where sinif = 'firsat' and durum = 'acik' and ticker in ('NVDA','RGYAS','GARAN','AVGO','NOW','UNH');

-- ── Kalite listesi: azami ağırlık ve not ────────────────────────────
update portfoy_kalite set tavan = coalesce(tavan, 15), aciklama = coalesce(aciklama, 'düzenleme kuyruk riski') where ticker in ('MA','V');
update portfoy_kalite set tavan = coalesce(tavan, 20) where ticker in ('SPGI','VEEV','ISRG','CPRT','ABBV');

-- Logolar SQL'le değil, admin'deki "Logoları yükle" düğmesiyle bağlanıyor.

-- ── Kontrol ─────────────────────────────────────────────────────────
--   select ticker, logo_url, sinif_veri->>'durum_etiketi' hap, sinif_veri->>'aciklama' notu,
--          sinif_veri->'kontroller' kontrol, seviye_guncelleme
--     from portfoy_pozisyonlar where durum = 'acik' order by sira;
--   select ticker, tavan, aciklama, logo_url from portfoy_kalite order by sira;
