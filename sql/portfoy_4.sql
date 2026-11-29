-- Portföy yapısı · 4. adım — kalite listesi kartları teze bağlanabilsin.
-- Supabase → SQL Editor'de bir kez çalıştır. Tekrar çalıştırmak güvenli.

alter table portfoy_kalite add column if not exists tez_id bigint references tezler(id) on delete set null;

-- Sitede yazısı olan tek kalite ismi: Copart (/tez/45)
update portfoy_kalite set tez_id = 45 where ticker = 'CPRT' and tez_id is null;

-- Kontrol:
--   select ticker, tez_id from portfoy_kalite order by sira;
