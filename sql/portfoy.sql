-- Portföy yapısı — pozisyonlar ve kalite listesi.
-- Supabase → SQL Editor'de bir kez çalıştır. Tekrar çalıştırmak güvenli.
--
-- ERİŞİM: iki tabloda da RLS açık, HİÇ politika yok ve anon/authenticated
-- rollerinin tüm yetkileri geri alınıyor. Yani tabloya istemciden (anon ya da
-- publishable key ile) doğrudan ulaşılamıyor; yalnızca service_role okuyor.
-- Gizli alanların (adet, maliyet, tutar, ağırlık) ayıklanması sunucuda,
-- /api/tez-admin?pub=1&entity=portfoy içinde yapılıyor — tek kapı orası.
--
-- FİYAT: canlı fiyat sitenin mevcut kaynağından (Yahoo, /api/tez-admin?price=1)
-- sunucuda çekiliyor. fiyat_elle yalnızca canlı fiyat alınamazsa kullanılan yedek.

create table if not exists portfoy_pozisyonlar (
  id              bigserial primary key,
  ticker          text not null,
  piyasa          text not null default 'ABD' check (piyasa in ('ABD','BIST')),
  sinif           text not null check (sinif in ('cekirdek','firsat','tematik','swing')),
  alt_tip         text,          -- fırsat için: yanlis_fiyatlama | onarim | is_modeli_degisen
  kova            text,          -- faktör kovası: AI, saglik, odeme_veri, turkiye ...
  adet            numeric,
  maliyet         numeric,       -- birim maliyet, pozisyonun kendi para biriminde
  fiyat_elle      numeric,       -- canlı fiyat alınamazsa yedek
  tez_id          bigint references tezler(id) on delete set null,
  kontrol_tarihi  date,          -- sıradaki kontrol noktası
  etiket_tarihi   date,          -- son "kâr siyasete / iş modeli değişimine bağlı mı?" testi
  etiket_cevap    text,

  -- Sınıfa göre değişen alanlar. Anahtarlar:
  --   cekirdek : kirilma[], beklenen_getiri
  --   firsat   : beklenen_deger, ufuk_tarihi, satis_1, satis_2, kirilma[],
  --              donduruldu (bool), donduruldu_tarih, donduruldu_not, kirpma_kurali
  --   tematik  : tavan, ekleme_sarti
  --   swing    : giris, stop, hedef
  sinif_veri      jsonb not null default '{}'::jsonb,

  -- Herkese açık sayfada hangi para alanları görünsün. Varsayılan: hiçbiri.
  gorunur         jsonb not null default
                  '{"adet":false,"maliyet":false,"tutar":false,"agirlik":false}'::jsonb,

  durum           text not null default 'acik' check (durum in ('acik','kapali')),
  sira            int  not null default 0,
  notlar          text,
  olusturma       timestamptz not null default now(),
  guncelleme      timestamptz not null default now()
);

-- Aynı ticker'da iki AÇIK pozisyon olmasın (kapanmış geçmiş kayıtlar serbest).
create unique index if not exists portfoy_poz_acik_ticker_idx
  on portfoy_pozisyonlar (ticker) where durum = 'acik';

create table if not exists portfoy_kalite (
  id              bigserial primary key,
  ticker          text not null unique,
  piyasa          text not null default 'ABD' check (piyasa in ('ABD','BIST')),
  kova            text,
  -- Üç bant: izle (%9–12 yıllık getiri), ölçülü giriş (%12–15), çekirdek (%15+)
  izle_alt        numeric,
  izle_ust        numeric,
  olculu_alt      numeric,
  olculu_ust      numeric,
  cekirdek_ust    numeric,       -- çekirdek bandı: bu fiyat ve altı
  kirilma         jsonb not null default '[]'::jsonb,
  kontrol_tarihi  date,
  notlar          text,
  kova_tek        boolean not null default false,   -- "kovadan tek pozisyon"
  fiyat_elle      numeric,
  sira            int  not null default 0,
  olusturma       timestamptz not null default now(),
  guncelleme      timestamptz not null default now()
);

alter table portfoy_pozisyonlar enable row level security;
alter table portfoy_kalite      enable row level security;
revoke all on portfoy_pozisyonlar from anon, authenticated;
revoke all on portfoy_kalite      from anon, authenticated;


-- ══════════════════════════════════════════════════════════════════
-- BAŞLANGIÇ VERİSİ — adet / maliyet boş, sonra panelden girilecek.
-- Kova yalnızca açık olan yerlerde dolu (tez başlıkları ve senin verdiğin
-- kova örnekleri); belirsiz olanlar boş bırakıldı.
-- ══════════════════════════════════════════════════════════════════
insert into portfoy_pozisyonlar (ticker, piyasa, sinif, alt_tip, kova, tez_id, sinif_veri, notlar, sira)
values
  ('MSFT','ABD','cekirdek', null, 'AI',
     (select id from tezler where ticker='MSFT' order by olusturma desc limit 1),
     '{"kirilma":[]}'::jsonb, null, 10),

  ('AVGO','ABD','firsat', null, 'AI',
     (select id from tezler where ticker='AVGO' order by olusturma desc limit 1),
     '{"satis_1":455,"satis_2":485,"kirilma":[]}'::jsonb, null, 20),

  ('NOW','ABD','firsat', null, null,
     (select id from tezler where ticker='NOW' order by olusturma desc limit 1),
     '{"satis_1":144,"satis_2":160,"kirilma":[],"donduruldu":true,"donduruldu_tarih":"2027-01-31","donduruldu_not":"Ocak 2027 rehberine kadar"}'::jsonb,
     null, 30),

  ('UNH','ABD','firsat', null, 'saglik',
     (select id from tezler where ticker='UNH' order by olusturma desc limit 1),
     '{"kirilma":[],"donduruldu":true,"donduruldu_tarih":"2027-01-31","donduruldu_not":"Ocak 2027''ye kadar; satış seviyeleri CRUSH sonrası hesaplanacak"}'::jsonb,
     null, 40),

  ('GARAN','BIST','firsat', null, 'turkiye',
     (select id from tezler where ticker='GARAN' order by olusturma desc limit 1),
     '{"satis_1":164,"satis_2":165,"kirilma":[],"kirpma_kurali":"Haftalık 143 TL altı kapanışta kırpma"}'::jsonb,
     null, 50),

  ('RGYAS','BIST','firsat', null, 'turkiye',
     (select id from tezler where ticker='RGYAS' order by olusturma desc limit 1),
     '{"kirilma":[]}'::jsonb, 'Yarım pozisyon', 60),

  ('USAR','ABD','tematik', null, null,
     (select id from tezler where ticker='USAR' order by olusturma desc limit 1),
     '{"tavan":5}'::jsonb, null, 70)
on conflict do nothing;

insert into portfoy_kalite
  (ticker, kova, izle_alt, izle_ust, olculu_alt, olculu_ust, cekirdek_ust, kova_tek, sira)
values
  ('MA',   'odeme_veri', 516, 593, 451, 516, 451, true,  10),
  ('V',    'odeme_veri', 322, 370, 281, 322, 281, true,  20),
  ('SPGI', 'odeme_veri', 353, 398, 315, 353, 315, true,  30),
  ('ISRG', 'saglik',     273, 313, 238, 273, 238, false, 40),
  ('ABBV', 'saglik',     137, 153, 122, 137, 122, false, 50),
  ('CPRT', null,         18.5, 21, 16.3, 18.5, 16.3, false, 60),
  ('VEEV', 'saglik',     172, 198, 150, 172, 150, false, 70)
on conflict (ticker) do nothing;


-- ── Kontrol ──────────────────────────────────────────────────────────
--   select ticker, sinif, kova, tez_id, sinif_veri from portfoy_pozisyonlar order by sira;
--   select ticker, kova, izle_ust, olculu_ust, cekirdek_ust from portfoy_kalite order by sira;
--
--   -- RLS gerçekten kapalı mı (anon rolüyle hiçbir yetki olmamalı):
--   select grantee, privilege_type from information_schema.role_table_grants
--   where table_name in ('portfoy_pozisyonlar','portfoy_kalite')
--     and grantee in ('anon','authenticated');     -- 0 satır beklenir
