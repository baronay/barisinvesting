-- Portföy yapısı · 2. adım — seviye tarihleri, kalite bant durumu, NVDA,
-- RGYAS seviyeleri ve düzeltmeler. Supabase → SQL Editor'de bir kez çalıştır.
-- sql/portfoy.sql daha önce çalıştırılmış olmalı. Tekrar çalıştırmak güvenli.

-- ── Yeni alanlar ────────────────────────────────────────────────────
alter table portfoy_pozisyonlar add column if not exists seviye_guncelleme date;

alter table portfoy_kalite add column if not exists seviye_guncelleme date;
alter table portfoy_kalite add column if not exists bant_durumu text not null default 'tahmini';
alter table portfoy_kalite add column if not exists esik numeric;   -- boşsa: izle üst × 1,10
alter table portfoy_kalite drop constraint if exists portfoy_kalite_bant_durumu_check;
alter table portfoy_kalite add constraint portfoy_kalite_bant_durumu_check
  check (bant_durumu in ('tahmini','teyitli'));

-- ── Kova düzeltmeleri ───────────────────────────────────────────────
update portfoy_pozisyonlar set kova = 'yazilim'        where ticker = 'NOW'  and durum = 'acik';
update portfoy_pozisyonlar set kova = 'kritik_mineral' where ticker = 'USAR' and durum = 'acik';
update portfoy_kalite      set kova = 'hizmet_sanayi'  where ticker = 'CPRT';

-- ── GARAN: 164 ve 165 tek satış bandı; kırpma kuralı aynen kalıyor ──
update portfoy_pozisyonlar
   set sinif_veri = (sinif_veri - 'satis_2') || '{"satis_1":164,"satis_1_ust":165}'::jsonb,
       seviye_guncelleme = '2026-11-24'
 where ticker = 'GARAN' and durum = 'acik';

-- ── RGYAS: bant dolar bazında; değerler 24 Kasım 50,5 kuruyla TL'ye denk ─
--   1. kademe 193 TL = 3,821782 $   2. kademe 223 TL = 4,415842 $
--   tam ağırlık ≤147 TL = 2,910891 $   yarım ağırlık üst 168 TL = 3,326733 $
--   Sayfada TL güncel kurla hesaplanıyor; durum metnindeki {alim_tam_ust}
--   da güncel seviyeyle doluyor.
update portfoy_pozisyonlar
   set sinif_veri = sinif_veri || '{
         "seviye_para":"USD", "kur_ref":50.5, "kur_ref_tarih":"24 Kasım",
         "satis_1":3.821782, "satis_2":4.415842,
         "alim_tam_ust":2.910891, "alim_olculu_ust":3.326733,
         "tavan":7.5,
         "durum_metni":"Yarım ağırlık · {alim_tam_ust} altında tamamlanır",
         "kontroller":["Şubat–Mart 2027 (4Ç sonuçları)","Haziran 2027 (MSCI kararı)"]
       }'::jsonb,
       seviye_guncelleme = '2026-11-24'
 where ticker = 'RGYAS' and durum = 'acik';

-- ── Seviye tarihleri ────────────────────────────────────────────────
update portfoy_pozisyonlar set seviye_guncelleme = '2026-11-19' where ticker = 'AVGO' and durum = 'acik';
update portfoy_pozisyonlar set seviye_guncelleme = '2026-11-14' where ticker = 'NOW'  and durum = 'acik';

-- ── USAR durum metni ────────────────────────────────────────────────
update portfoy_pozisyonlar
   set sinif_veri = sinif_veri || '{"durum_metni":"Ekleme yok · deney, son tarih 31 Mart 2027"}'::jsonb
 where ticker = 'USAR' and durum = 'acik';

-- ── Kalite listesi: hepsi tahmini, 24 Kasım, varsayılan eşik ───────
update portfoy_kalite
   set bant_durumu = 'tahmini', seviye_guncelleme = '2026-11-24', esik = null;

-- ── NVDA: fırsat, /tez/48'e bağlı ───────────────────────────────────
insert into portfoy_pozisyonlar
  (ticker, piyasa, sinif, alt_tip, kova, maliyet, tez_id, sinif_veri, seviye_guncelleme, sira)
values
  ('NVDA', 'ABD', 'firsat', 'yanlis_fiyatlama', 'AI', 146,
   (select id from tezler where id = 48),
   '{
      "satis_1":256, "satis_2":295,
      "tavan":7.5,
      "tavan_gerekce":"kârı siyasete bağlı ve düzenleyici kuyruk riski taşıdığı için normal fırsat tavanının dörtte üçü",
      "durum_metni":"Aktif · yeni nakitle ekleme yok",
      "beklenen_deger":393, "ufuk_tarihi":"2031-12-31", "beklenen_getiri":21,
      "alim_tam_ust":195, "alim_olculu_ust":223, "alim_izle_ust":256,
      "kirilma":[
        "Non-GAAP brüt marj iki çeyrek üst üste %68''in altında kalır",
        "Garantiden ödeme yapılır veya müşteri alacağı için karşılık ayrılır",
        "FY28 büyüme rehberi %40''ın altında gelir"
      ],
      "kontroller":["Şubat 2027 sonu (Q4 sonuçları ve S&P not kararı)"]
    }'::jsonb,
   '2026-11-26', 25)
on conflict do nothing;


-- ── Kontrol ─────────────────────────────────────────────────────────
--   select ticker, kova, seviye_guncelleme, sinif_veri->>'satis_1' s1, sinif_veri->>'durum_metni' durum
--     from portfoy_pozisyonlar where durum = 'acik' order by sira;
--   select ticker, kova, bant_durumu, seviye_guncelleme, esik from portfoy_kalite order by sira;
