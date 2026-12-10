// /api/tez-admin.js — Tez CRUD (admin) + Public tez okuma + Görsel upload
// GET /api/tez-admin                    → admin: tüm tezler (auth gerekli)
// GET /api/tez-admin?pub=1&id=X         → public: tek tez (+ guncellemeler dizisi)
// GET /api/tez-admin?pub=1&ticker=MPARK → public: ticker'a göre tez
// GET /api/tez-admin?pub=1              → public: tüm yayındaki tezler (+ guncelleme sayısı/son tarih)
// GET /api/tez-admin?price=1&ticker=..  → public: anlık fiyat proxy
// GET /api/tez-admin?entity=guncelleme&tez_id=X → admin: bir tezin tüm güncellemeleri (taslaklar dahil)
// POST /api/tez-admin?action=upload_image → admin: görsel upload (base64)
// POST/PUT/DELETE?entity=guncelleme      → admin: güncelleme CRUD
// POST/PUT/DELETE                        → admin tez CRUD (auth gerekli)

const SUPABASE_URL    = process.env.SUPABASE_URL;
const SUPABASE_KEY    = process.env.SUPABASE_SERVICE_KEY;
const ADMIN_SECRET    = process.env.ADMIN_SECRET;
const STORAGE_BUCKET  = process.env.TEZ_STORAGE_BUCKET || 'tez-kapaklari';

export const config = { api: { bodyParser: { sizeLimit: '10mb' } } };

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };

  // ── PRICE PROXY (auth gerekmez) — CORS bypass için ──────────
  if (req.method === 'GET' && req.query.price) {
    const tk = (req.query.ticker || '').toUpperCase().replace(/[^A-Z0-9.]/g, '');
    const ex = req.query.exchange || 'BIST';
    if (!tk) return res.status(400).json({ error: 'ticker gerekli' });
    const sym = ex === 'BIST' ? tk + '.IS' : tk;
    try {
      const r = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&range=1d`,
        { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' } }
      );
      const d = await r.json();
      const meta = d?.chart?.result?.[0]?.meta;
      const price = meta?.regularMarketPrice ?? null;
      const prev = meta?.chartPreviousClose || meta?.previousClose;
      const change = (price && prev) ? ((price - prev) / prev * 100) : null;
      return res.status(200).json({ price, change, sym });
    } catch(e) {
      return res.status(500).json({ error: e.message });
    }
  }

  /* ── SUNUCU TARAFI META (X / WhatsApp / Telegram kartları) ────────
     /tez/:id isteği vercel.json üzerinden buraya yönleniyor. app.html
     olduğu gibi dönüyor; yalnızca <head> içindeki başlık, açıklama ve
     paylaşım etiketleri o yazının bilgileriyle değiştiriliyor.

     Neden sunucuda: paylaşım botları JavaScript çalıştırmıyor. SPA
     başlığı istemcide yazdığı için her tez linki aynı genel kartı
     gösteriyordu.

     Neden ayrı bir fonksiyon dosyası değil: Hobby planında 12 fonksiyon
     sınırı dolu (api/ altında tam 12 dosya var), 13.'sü dağıtımı kırar.

     Etiketler <head>'in EN BAŞINA giriyor: app.html'in head'i ~40 KB
     CSS taşıyor, botların çoğu belgenin ilk parçasını okuyup kesiyor. */
  if (req.method === 'GET' && req.query.html) {
    const kabuk = await appKabugu();
    const idNum = String(req.query.id || '').replace(/[^0-9]/g, '');

    if (!kabuk) {
      /* Kabuk hiçbir yoldan okunamadı: sayfa yine açılsın diye statik
         dosyaya yönlendiriyoruz. Kart genel kalır ama site çalışır. */
      res.setHeader('Cache-Control', 'public, s-maxage=30');
      res.setHeader('Location', '/app.html');
      return res.status(302).end();
    }

    let tez = null;
    if (idNum) {
      try {
        const r = await fetch(
          `${SUPABASE_URL}/rest/v1/tezler?id=eq.${idNum}&yayinda=eq.true`
          + `&select=id,baslik,ozet,kapak_gorseli,kategori,ticker,olusturma,tez_guncellemeler(gorsel,tarih)`,
          { headers }
        );
        if (r.ok) { const d = await r.json(); tez = d?.[0] || null; }
      } catch (_) { /* meta zenginleştirme kritik değil, kabuk yine dönüyor */ }
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    /* Kenar önbelleği: aynı tez linki her tıklamada fonksiyonu
       çalıştırmasın. Güncelleme yayınlandığında kart 5 dakika içinde
       tazeleniyor, SWR sayesinde okur beklemiyor. */
    res.setHeader('Cache-Control', tez
      ? 'public, s-maxage=300, stale-while-revalidate=86400'
      : 'public, s-maxage=60');
    return res.status(200).send(tez ? metaYerlestir(kabuk, tez) : kabuk);
  }

  /* ── PORTFÖY YAPISI — HERKESE AÇIK OKUMA (auth YOK) ──────────────
     GET /api/tez-admin?pub=1&entity=portfoy      → /portfoy sayfası

     Tablolarda RLS açık ve anon/authenticated yetkileri geri alınmış
     (sql/portfoy.sql): tabloya istemciden doğrudan ulaşılamıyor, bu uç
     TEK KAPI. Ayıklama burada, sunucuda yapılıyor — istemcide gizlemek
     ağ sekmesinden görüneceği için gizlemek sayılmaz.

     Bu uçtan ÇIKMAYANLAR:
       - swing pozisyonları (sistem dışı, yalnızca admin görür)
       - kapanmış pozisyonlar
       - gorunur bayrağı false olan para alanları: adet, maliyet,
         tutar, ağırlık (dördü de varsayılan false)
       - fiyat_elle, notlar, etiket testi cevabı
     Yazma ve tam okuma uçları (entity=portfoy, pub YOK) aşağıda, ADMIN
     AUTH duvarının ARKASINDA. Bu blok genel pub bloğundan önce duruyor
     ki ?pub=1 isteği tez okumasına düşmesin. */
  if (req.method === 'GET' && req.query.pub && req.query.entity === 'portfoy') {
    try {
      const v = await portfoyVerisi(headers);
      if (v.hata) return res.status(v.kurulum ? 503 : 502).json({ error: v.hata, kurulum: v.kurulum || undefined });

      // Adet, maliyet, tutar ve ağırlık HİÇBİR koşulda bu uçtan çıkmaz:
      // gerçek portföy büyüklüğü/ağırlığı yalnızca admin ucunda görünür.
      const pozisyonlar = v.pozisyonlar
        // Bağlı tezi yayından kalkan / kapanan / silinen pozisyon da gösterilmiyor
        .filter(p => p.sinif !== 'swing' && p.durum === 'acik' && !TEZ_GIZLI.includes(p.tez_durumu))
        .map(p => {
          const sv = p.sinif_veri || {};
          // Seviyeler p.seviye'den (TL karşılığı güncel kurla hesaplanmış);
          // ham dolar değerleri ve kur_ref dışarı çıkmıyor.
          const cikti = {
            ticker: p.ticker, piyasa: p.piyasa, sinif: p.sinif, alt_tip: p.alt_tip,
            kova: p.kova, tez_id: p.tez_id, kontrol_tarihi: p.kontrol_tarihi,
            seviye_guncelleme: p.seviye_guncelleme || null,
            fiyat: p.fiyat, para: p.para,
            seviye: p.seviye, kur_bazli: p.kur_bazli, kur_canli: p.kur_canli,
            kur_ref_tarih: p.kur_bazli ? (sv.kur_ref_tarih || null) : null,
            durum_metni: p.durum_metni, aciklama: p.aciklama, logo_url: p.logo_url || null,
            sinif_veri: {
              durum_etiketi: sv.durum_etiketi, durum_tonu: sv.durum_tonu,
              kirilma: sv.kirilma, beklenen_getiri: sv.beklenen_getiri,
              beklenen_deger: sv.beklenen_deger, ufuk_tarihi: sv.ufuk_tarihi,
              donduruldu: sv.donduruldu, donduruldu_tarih: sv.donduruldu_tarih,
              donduruldu_not: sv.donduruldu_not, kirpma_kurali: sv.kirpma_kurali,
              tavan: sv.tavan, tavan_gerekce: sv.tavan_gerekce, ekleme_sarti: sv.ekleme_sarti,
              kontroller: sv.kontroller,
            },
            uzaklik_1: p.uzaklik_1, uzaklik_2: p.uzaklik_2,
          };
          return cikti;
        });

      const kalite = v.kalite.map(k => ({
        ticker: k.ticker, piyasa: k.piyasa, kova: k.kova, kova_tek: k.kova_tek,
        izle_alt: k.izle_alt, izle_ust: k.izle_ust, olculu_alt: k.olculu_alt,
        olculu_ust: k.olculu_ust, cekirdek_ust: k.cekirdek_ust,
        kirilma: k.kirilma, kontrol_tarihi: k.kontrol_tarihi,
        fiyat: k.fiyat, bant: k.bant, banda_uzaklik: k.banda_uzaklik,
        // Eşiğin kendisi çıkmıyor; yalnızca altına inilip inilmediği
        bant_durumu: k.bant_durumu, seviye_guncelleme: k.seviye_guncelleme || null,
        yeniden_hesapla: k.yeniden_hesapla,
        tavan: k.tavan ?? null, aciklama: k.aciklama || null, logo_url: k.logo_url || null,
        // Tezi yayında değilse kart teze gitmesin (satır yine görünür)
        tez_id: TEZ_GIZLI.includes(k.tez_durumu) ? null : (k.tez_id ?? null),
      }));

      // 14 kadar ticker için Yahoo çağrısı var; her ziyaretçide tekrarlanmasın
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=900');
      return res.status(200).json({ pozisyonlar, kalite, zaman: v.zaman });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  // ── PUBLIC OKUMA (auth gerekmez) ──────────────────────────────
  if (req.method === 'GET' && req.query.pub) {
    const { id, ticker } = req.query;

    if (id) {
      const idNum = String(id).replace(/[^0-9]/g, '');   // PostgREST filtre injection'i engelle
      if (!idNum) return res.status(400).json({ error: 'gecersiz id' });
      const r = await fetch(`${SUPABASE_URL}/rest/v1/tezler?id=eq.${idNum}&yayinda=eq.true&select=*`, { headers });
      const data = await r.json();
      const tez = data?.[0] || null;
      if (!tez) return res.status(200).json(null);
      // Pozisyon geçmişi — yayındaki güncellemeler, eskiden yeniye
      tez.guncellemeler = await fetchGuncellemeler(headers, idNum, true);

      /* ── KAPI KALDIRILDI ─────────────────────────────────────────────
         Tez, araştırma ve haber metinleri artık giriş ya da mail istemeden
         tam okunuyor. Mail yazının SONUNDAKİ abonelik kutusundan isteniyor:
         okumanın önünde değil, okur değeri gördükten sonra.

         Kilit alanları açıkça kapatılıyor — istemci hâlâ bu alanlara bakıyor,
         false görünce duvarı hiç çizmiyor. Böylece eski istemci önbelleğe
         alınmış sayfalarda da duvar açılmıyor.

         Yanıt artık herkes için aynı olduğu için private/no-store kalktı,
         normal kenar önbelleğine döndü (kapıdayken kilitli/açık sürüm
         karışmasın diye kapatılmıştı). */
      tez.kilit = false;
      tez.kilitli_guncelleme = 0;
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=86400');
      return res.status(200).json(tez);
    }

    if (ticker) {
      const t = ticker.toUpperCase().replace(/[^A-Z0-9.]/g, '');
      const r = await fetch(
        `${SUPABASE_URL}/rest/v1/tezler?ticker=eq.${t}&yayinda=eq.true&select=id,baslik,sinyal,ozet,olusturma,maliyet_fiyat,exchange&limit=1`,
        { headers }
      );
      const data = await r.json();
      return res.status(200).json(data?.[0] || null);
    }

    // Liste kartlari sadece ozet alanlarini kullanir — tez govdesini (icerik) cekme, payload kucuk kalsin
    const listCols = 'id,kategori,ticker,sinyal,baslik,ozet,kapak_gorseli,olusturma,maliyet_fiyat,exchange,durum,ozet_fark';
    /* İki sorgu PARALEL: güncelleme rozetleri liste gelmeden de çekilebilir.
       Art arda beklemek soğuk isteği gereksiz yere ikiye katlıyordu
       (ölçüldü: soğuk yanıt ~2,0 sn). */
    const GU = `${SUPABASE_URL}/rest/v1/tez_guncellemeler?yayinda=eq.true&order=tarih.desc&select=`;
    // Sürenin nereye gittiğini ölçmek için: cache ıskası ~800 ms sürüyor
    // ama fonksiyonu Frankfurt'a taşımak değiştirmedi. Server-Timing ile
    // Supabase'e giden kısmı ayrı görüyoruz (yanıt başlığında db;dur=...).
    /* TEK SORGU: güncellemeler gömülü geliyor (tez_guncellemeler'in tezler'e
       FK'si var). Ölçüldü: iki istek paralel atılmasına rağmen ikincisi
       ısrarla ~370 ms'de bitiyordu, ilki 131-234 ms'de — ikinci istek
       Supabase tarafında sıra bekliyor görünüyordu. Tek round-trip bunu
       ortadan kaldırıyor. Gömülü sorgu çalışmazsa (ilişki adı değişir,
       sütun eksilir) aşağıdaki eski iki sorgulu yola düşülüyor; hangi yolun
       kullanıldığı Server-Timing'de desc olarak görünüyor. */
    const _t0 = Date.now();
    let _yol = 'gomulu';
    const GOMULU = `${SUPABASE_URL}/rest/v1/tezler?yayinda=eq.true&order=olusturma.desc`
      + `&select=${listCols},tez_guncellemeler(tez_id,tarih,baslik,tur,gorsel,sinyal)`
      + `&tez_guncellemeler.yayinda=eq.true&tez_guncellemeler.order=tarih.desc`;
    let list = null, gs = null;
    try {
      const rg = await fetch(GOMULU, { headers });
      if (rg.ok) {
        const d = await rg.json();
        if (Array.isArray(d)) {
          list = d;
          gs = [];
          for (const t of list) {
            const arr = Array.isArray(t.tez_guncellemeler) ? t.tez_guncellemeler : [];
            for (const g of arr) gs.push(g.tez_id ? g : { ...g, tez_id: t.id });
            delete t.tez_guncellemeler;   // ham güncelleme listesi istemciye gitmesin
          }
        }
      }
    } catch (_) { /* eski yola düşülecek */ }

    if (!list) {
      _yol = 'ikili';
      const [r, grIlk] = await Promise.all([
        fetch(`${SUPABASE_URL}/rest/v1/tezler?yayinda=eq.true&order=olusturma.desc&select=${listCols}`, { headers }),
        fetch(GU + 'tez_id,tarih,baslik,tur,gorsel,sinyal', { headers }).catch(() => null),
      ]);
      list = await r.json();
      try {
        let gr = grIlk;
        // gorsel sutunu henuz eklenmediyse rozetler tamamen kaybolmasin
        if (!gr || !gr.ok) gr = await fetch(GU + 'tez_id,tarih,baslik,tur,sinyal', { headers });
        const d = await gr.json();
        if (Array.isArray(d)) gs = d;
      } catch (_) { /* guncelleme tablosu yoksa liste yine calissin */ }
    }

    // Kartlarda "N guncelleme" rozeti icin ozet bilgi — govde cekilmez
    if (Array.isArray(list) && list.length && Array.isArray(gs)) {
      const byTez = {};
      for (const g of gs) {
        const k = g.tez_id;
        if (!byTez[k]) byTez[k] = { n: 0, son: null };
        byTez[k].n++;
        // en yenisi kazansin (gomulu sorguda da tarih.desc istendi)
        if (!byTez[k].son || g.tarih > byTez[k].son.tarih) byTez[k].son = g;
      }
      for (const t of list) {
        const s = byTez[t.id];
        t.guncelleme_sayisi = s ? s.n : 0;
        t.son_guncelleme    = s ? s.son.tarih : null;
        t.son_guncelleme_bilgi = s ? {
          baslik: s.son.baslik,
          tur:    s.son.tur,
          gorsel: s.son.gorsel || null,
          sinyal: s.son.sinyal || null,
        } : null;
      }
    }

    /* CDN kenar cache. Eskiden s-maxage=30 idi: her 30 saniyede bir
       ziyaretçi soğuk isteği (~2 sn) sırtlıyor ve "yükleniyor" yazısını
       o kadar süre görüyordu. stale-while-revalidate ile artık bayat
       sürüm anında veriliyor, tazeleme arkada yapılıyor; yeni içerik
       en geç bir sonraki ziyaretçide görünür. */
    // tezler ve guncellemeler sorgulari ayri ayri: hangisi uzunsa onu
    // optimize etmek gerekiyor, ikisi paralel kostugu icin toplam degil
    // uzun olan belirleyici.
    res.setHeader('Server-Timing', `db;dur=${Date.now() - _t0};desc="${_yol}"`);
    /* s-maxage 60: once 600 denendi ama icerik guncellemeleri gec
       goruntuleniyordu — kapak degistirildi, makalede yeni gorsel cikti,
       ana sayfada 10 dakika eskisi kaldi (olculdu: liste HIT, Age 386 sn,
       icinde eski URL). Dusurmenin hiz maliyeti yok: stale-while-revalidate
       bayat kopyayi ANINDA veriyor, tazeleme arkada yapiliyor. s-maxage
       yalnizca arka plan tazelemesinin sikligini belirler, ziyaretcinin
       bekleme suresini degil. */
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=86400');
    return res.status(200).json(list);
  }

  // ── ADMIN AUTH ────────────────────────────────────────────────
  const auth = req.headers.authorization || '';
  if (auth !== `Bearer ${ADMIN_SECRET}`) {
    return res.status(401).json({ error: 'Yetkisiz' });
  }

  /* ── PORTFÖY YAPISI — ADMIN (auth duvarının ARKASINDA) ───────────
     GET    ?entity=portfoy                      → her şey: swing, kapanmış,
                                                  para alanları, notlar
     POST   ?entity=portfoy  {tablo, ...alanlar} → ekle
     PUT    ?entity=portfoy  {tablo, id, ...}    → güncelle
     DELETE ?entity=portfoy  {tablo, id}         → sil
     tablo: 'pozisyon' | 'kalite'

     Yazılabilir alanlar BEYAZ LİSTEDE: gövdede ne gelirse gelsin yalnızca
     bunlar tabloya gidiyor (id, olusturma gibi alanlar dışarıdan
     değiştirilemiyor). */
  if (req.query.entity === 'portfoy') {
    if (req.method === 'GET') {
      const v = await portfoyVerisi(headers);
      if (v.hata) return res.status(v.kurulum ? 503 : 502).json({ error: v.hata, kurulum: v.kurulum || undefined });
      /* Tezi yayında olduğu halde portföyde ya da kalite listesinde olmayan
         hisseler: tablo eksik kalmasın diye panelde gösteriliyor (NVDA
         tezi yayındayken tabloda yoktu). Kapanmış tezler hariç. */
      try {
        const tr = await fetch(`${SUPABASE_URL}/rest/v1/tezler?select=id,ticker,exchange,baslik,kategori,durum&yayinda=eq.true&order=olusturma.desc`, { headers });
        const tezler = tr.ok ? await tr.json() : [];
        const var_ = new Set([
          ...v.pozisyonlar.filter(p => p.durum === 'acik').map(p => String(p.ticker).toUpperCase()),
          ...v.kalite.map(k => String(k.ticker).toUpperCase()),
        ]);
        const goruldu = new Set();
        v.tez_eksik = (Array.isArray(tezler) ? tezler : []).filter(t => {
          const tk = String(t.ticker || '').toUpperCase();
          if (!tk || (t.kategori || 'tez') !== 'tez' || t.durum === 'kapandi') return false;
          if (var_.has(tk) || goruldu.has(tk)) return false;
          goruldu.add(tk);
          return true;
        }).map(t => ({ id: t.id, ticker: String(t.ticker).toUpperCase(), piyasa: t.exchange === 'BIST' ? 'BIST' : 'ABD', baslik: t.baslik }));
      } catch (_) { v.tez_eksik = []; }
      return res.status(200).json(v);
    }

    const TABLO = { pozisyon: 'portfoy_pozisyonlar', kalite: 'portfoy_kalite' };
    const ALANLAR = {
      pozisyon: ['ticker', 'piyasa', 'sinif', 'alt_tip', 'kova', 'adet', 'maliyet', 'fiyat_elle',
                 'tez_id', 'kontrol_tarihi', 'etiket_tarihi', 'etiket_cevap', 'sinif_veri',
                 'gorunur', 'durum', 'sira', 'notlar', 'seviye_guncelleme', 'logo_url'],
      kalite:   ['ticker', 'piyasa', 'kova', 'izle_alt', 'izle_ust', 'olculu_alt', 'olculu_ust',
                 'cekirdek_ust', 'kirilma', 'kontrol_tarihi', 'notlar', 'kova_tek', 'fiyat_elle', 'sira',
                 'seviye_guncelleme', 'bant_durumu', 'esik', 'logo_url', 'tavan', 'aciklama', 'tez_id'],
    };
    const b = req.body || {};
    const tur = b.tablo;
    if (!TABLO[tur]) return res.status(400).json({ error: "tablo 'pozisyon' ya da 'kalite' olmali" });
    const URL_T = `${SUPABASE_URL}/rest/v1/${TABLO[tur]}`;
    const id = String(b.id || '').replace(/[^0-9]/g, '');

    if (req.method === 'DELETE') {
      if (!id) return res.status(400).json({ error: 'id gerekli' });
      const r = await fetch(`${URL_T}?id=eq.${id}`, { method: 'DELETE', headers });
      return r.ok ? res.status(200).json({ ok: true })
                  : res.status(r.status).json({ error: 'silinemedi', detail: await r.text() });
    }

    const temiz = {};
    for (const k of ALANLAR[tur]) if (k in b) temiz[k] = (b[k] === '' ? null : b[k]);
    if ('ticker' in temiz) temiz.ticker = String(temiz.ticker || '').toUpperCase().replace(/[^A-Z0-9.]/g, '');
    if ('bant_durumu' in temiz && !['tahmini', 'teyitli'].includes(temiz.bant_durumu)) temiz.bant_durumu = 'tahmini';
    // Logo yalnızca kendi Supabase depomuzdan ya da site içi yoldan gelebilir
    if ('logo_url' in temiz && temiz.logo_url != null) {
      const u = String(temiz.logo_url).trim();
      const izinli = u.startsWith(`${SUPABASE_URL}/storage/v1/object/public/`) || /^\/[A-Za-z0-9/_.?=&%-]*$/.test(u);
      temiz.logo_url = izinli ? u : null;
    }

    /* Seviyeler: bir bant ya da satış seviyesi değişince seviye_guncelleme
       bugüne çekiliyor. Admin tarihi kendisi değiştirdiyse onunki geçerli. */
    /* Yeni sütun SQL'i henüz çalıştırılmadıysa (ör. portfoy_kalite.tez_id)
       kayıt tümden düşmesin: PostgREST "sütun yok" derse o alan atlanıp
       bir kez daha deneniyor. */
    const yazGuvenli = async (url, method, govde) => {
      let r = await fetch(url, { method, headers, body: JSON.stringify(govde) });
      let d = await r.json().catch(() => ({}));
      if (!r.ok && 'tez_id' in govde && tur === 'kalite' && /tez_id/.test(JSON.stringify(d))) {
        const { tez_id, ...kalan } = govde;
        r = await fetch(url, { method, headers, body: JSON.stringify(kalan) });
        d = await r.json().catch(() => ({}));
      }
      return { r, d };
    };
    const seviyeleri = (x) => tur === 'kalite'
      ? KALITE_BANT.map(a => x && x[a])
      : [...SEVIYE_ANAHTAR.map(a => x && x.sinif_veri && x.sinif_veri[a]), x && x.sinif_veri && x.sinif_veri.seviye_para];
    const ayni = (a, b) => (a == null || a === '' ? null : String(Number(a) || a)) === (b == null || b === '' ? null : String(Number(b) || b));

    if (req.method === 'POST') {
      if (!temiz.ticker) return res.status(400).json({ error: 'ticker gerekli' });
      if (!temiz.seviye_guncelleme && seviyeleri(temiz).some(x => x != null && x !== '')) temiz.seviye_guncelleme = bugunIst();
      const { r, d } = await yazGuvenli(URL_T, 'POST', temiz);
      return r.ok ? res.status(200).json(d) : res.status(r.status).json({ error: 'kaydedilemedi', detail: d });
    }
    if (req.method === 'PUT') {
      if (!id) return res.status(400).json({ error: 'id gerekli' });
      try {
        const er = await fetch(`${URL_T}?id=eq.${id}&select=*`, { headers });
        const eski = er.ok ? (await er.json())[0] : null;
        if (eski) {
          const yeni = { ...eski, ...temiz };
          const o = seviyeleri(eski), n = seviyeleri(yeni);
          const degisti = o.some((x, i) => !ayni(x, n[i]));
          const tarihElle = 'seviye_guncelleme' in temiz && temiz.seviye_guncelleme !== eski.seviye_guncelleme;
          if (degisti && !tarihElle) temiz.seviye_guncelleme = bugunIst();
        }
      } catch (_) { /* eski kayıt okunamazsa tarih olduğu gibi kalır */ }
      temiz.guncelleme = new Date().toISOString();
      const { r, d } = await yazGuvenli(`${URL_T}?id=eq.${id}`, 'PATCH', temiz);
      return r.ok ? res.status(200).json(d) : res.status(r.status).json({ error: 'guncellenemedi', detail: d });
    }
    return res.status(405).json({ error: 'Method not allowed' });
  }

  /* ── GÖMÜLÜ GÖRSEL GÖÇÜ (admin, tek seferlik) ──────────────────
     POST /api/tez-admin?action=gomulu_goc        → hepsini tara
     POST /api/tez-admin?action=gomulu_goc&id=45  → tek tez
     body: { kuru: true }  → hiçbir şey yazmaz, yalnızca raporlar

     Kaydetme yolları artık gömülü görseli kendiliğinden taşıyor; bu uç
     ESKİ kayıtlar için. Tekrar çalıştırmak güvenli: dosya adı içeriğin
     SHA-256'sı, zaten taşınmış yazıda eşleşecek base64 kalmıyor.

     Tek seferde en fazla 5 kayıt işleniyor — gövdeler 700 KB'a kadar
     çıkıyor ve fonksiyonun 60 sn sınırı var. Kalan varsa yanıttaki
     "kalan" alanı söylüyor, uç tekrar çağrılıyor. */
  if (req.method === 'POST' && req.query.action === 'gomulu_goc') {
    const kuru   = !!(req.body && req.body.kuru);
    const tekId  = String(req.query.id || '').replace(/[^0-9]/g, '');
    const suzgec = tekId ? `id=eq.${tekId}` : 'icerik=like.*;base64,*';

    try {
      const r = await fetch(
        `${SUPABASE_URL}/rest/v1/tezler?${suzgec}&select=id,baslik,icerik&order=id.desc`,
        { headers }
      );
      if (!r.ok) return res.status(502).json({ error: 'tezler okunamadi', detail: await r.text() });
      const hepsi = await r.json();
      const adaylar = (Array.isArray(hepsi) ? hepsi : [])
        .filter(t => t && typeof t.icerik === 'string' && t.icerik.includes(';base64,'));

      const PARTI = 5;
      const parti = adaylar.slice(0, PARTI);
      const rapor = [];
      let toplamKazanc = 0;

      for (const t of parti) {
        const onceki = t.icerik.length;
        const sonuc  = await gomuluGorselleriTasi(t.icerik);
        toplamKazanc += sonuc.kazanilanBayt;

        let yazildi = false;
        if (!kuru && sonuc.tasinan > 0) {
          const y = await fetch(`${SUPABASE_URL}/rest/v1/tezler?id=eq.${t.id}`, {
            method: 'PATCH',
            headers: { ...headers, Prefer: 'return=minimal' },
            body: JSON.stringify({ icerik: sonuc.html }),
          });
          yazildi = y.ok;
          if (!y.ok) rapor.push({ id: t.id, hata: await y.text() });
        }
        rapor.push({
          id: t.id,
          baslik: String(t.baslik || '').slice(0, 40),
          tasinanGorsel: sonuc.tasinan,
          oncekiKB: Math.round(onceki / 1024),
          sonrakiKB: Math.round(sonuc.html.length / 1024),
          yazildi,
        });
      }

      return res.status(200).json({
        kuru,
        islenen: parti.length,
        kalan: Math.max(0, adaylar.length - parti.length),
        kazanilanKB: Math.round(toplamKazanc / 1024),
        rapor,
      });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  // ── TEZ GÜNCELLEMELERİ (admin CRUD) ───────────────────────────
  // ?entity=guncelleme  →  GET (tez_id ile) / POST / PUT / DELETE
  if (req.query.entity === 'guncelleme') {
    const GT = `${SUPABASE_URL}/rest/v1/tez_guncellemeler`;

    if (req.method === 'GET') {
      const tezId = String(req.query.tez_id || '').replace(/[^0-9]/g, '');
      if (!tezId) return res.status(400).json({ error: 'tez_id gerekli' });
      return res.status(200).json(await fetchGuncellemeler(headers, tezId, false));
    }

    if (req.method === 'POST') {
      const body = normalizeGuncelleme(req.body || {});
      if (!body.tez_id)  return res.status(400).json({ error: 'tez_id zorunlu' });
      if (!body.baslik)  return res.status(400).json({ error: 'baslik zorunlu' });
      body.olusturma = new Date().toISOString();
      if (body.icerik) body.icerik = (await gomuluGorselleriTasi(body.icerik)).html;
      let r = await fetch(GT, { method: 'POST', headers, body: JSON.stringify(body) });
      // gorsel sutunu henuz eklenmediyse kayit tamamen kirilmasin — o alan olmadan tekrar dene
      if (!r.ok && 'gorsel' in body) {
        const { gorsel, ...gorselsiz } = body;
        r = await fetch(GT, { method: 'POST', headers, body: JSON.stringify(gorselsiz) });
      }
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ error: 'kayit basarisiz', detail: data });
      await syncTezSinyal(headers, body);
      return res.status(200).json(data);
    }

    if (req.method === 'PUT') {
      const gid = String(req.body?.id || '').replace(/[^0-9]/g, '');
      if (!gid) return res.status(400).json({ error: 'id gerekli' });
      const body = normalizeGuncelleme(req.body || {});
      delete body.id;
      if (body.icerik) body.icerik = (await gomuluGorselleriTasi(body.icerik)).html;
      let r = await fetch(`${GT}?id=eq.${gid}`, { method: 'PATCH', headers, body: JSON.stringify(body) });
      if (!r.ok && 'gorsel' in body) {
        const { gorsel, ...gorselsiz } = body;
        r = await fetch(`${GT}?id=eq.${gid}`, { method: 'PATCH', headers, body: JSON.stringify(gorselsiz) });
      }
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ error: 'guncelleme basarisiz', detail: data });
      await syncTezSinyal(headers, body);
      return res.status(200).json(data);
    }

    if (req.method === 'DELETE') {
      const gid = String(req.body?.id || '').replace(/[^0-9]/g, '');
      if (!gid) return res.status(400).json({ error: 'id gerekli' });
      await fetch(`${GT}?id=eq.${gid}`, { method: 'DELETE', headers });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  }


  // ── GÖRSEL UPLOAD (admin) ─────────────────────────────────────
  // POST /api/tez-admin?action=upload_image
  // body: { filename, base64 }  (base64 = "data:image/png;base64,...")
  if (req.method === 'POST' && req.query.action === 'upload_image') {
    try {
      const { filename, base64 } = req.body || {};
      if (!filename || !base64) {
        return res.status(400).json({ error: 'filename ve base64 zorunlu' });
      }

      // data URI'dan mime type + raw base64 çıkar
      const m = base64.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!m) return res.status(400).json({ error: 'Geçersiz base64 (data URI bekleniyor)' });
      const mime = m[1];
      const raw  = m[2];
      const buf  = Buffer.from(raw, 'base64');

      // Uzantı: filename'dan al, yoksa mime'dan türet
      const extFromName = (filename.match(/\.([a-zA-Z0-9]+)$/) || [])[1];
      const extFromMime = mime.split('/')[1];
      const ext = (extFromName || extFromMime || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');

      // Güvenli ve benzersiz path
      const stamp = Date.now();
      const slug  = filename
        .replace(/\.[^.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 40) || 'kapak';
      const path = `${stamp}-${slug}.${ext}`;

      // Supabase Storage'a yükle
      /* cache-control AÇIKÇA VERİLİYOR. Verilmediğinde Supabase nesneyi
         "private, no-cache" ile servis ediyor ve tarayıcı kapağı her
         ziyarette yeniden doğruluyor — ana sayfada on kapak, on fazladan
         gidiş-geliş. Dosya adı zaman damgalı olduğu için bir yıl güvenli:
         görsel değişirse yeni ad üretiliyor.
         Okur tarafı zaten /g/ önekinden geçiyor (bkz. gorselUrl), bu satır
         doğrudan Supabase URL'ine düşen yerler için ikinci savunma. */
      const upUrl = `${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${path}`;
      const upRes = await fetch(upUrl, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': mime,
          'cache-control': 'public, max-age=31536000, immutable',
          'x-upsert': 'true',
        },
        body: buf,
      });

      if (!upRes.ok) {
        const errTxt = await upRes.text();
        return res.status(500).json({
          error: 'Storage upload başarısız',
          detail: errTxt,
          status: upRes.status,
          bucket: STORAGE_BUCKET,
        });
      }

      // Public URL
      const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${path}`;
      return res.status(200).json({ url: publicUrl, path, bucket: STORAGE_BUCKET });

    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  // GET — admin tüm tezler
  if (req.method === 'GET') {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/tezler?order=olusturma.desc&select=*`, { headers });
    return res.status(200).json(await r.json());
  }

  // POST — yeni tez
  if (req.method === 'POST') {
    const body = req.body;
    body.guncelleme = new Date().toISOString();
    if (!body.olusturma) body.olusturma = new Date().toISOString();
    // Kategori beyaz listesi: yanlis yazilan bir deger icerigi hicbir
    // bolumde gostermiyordu (liste filtreleri tam esitlik ariyor).
    const KATEGORILER = ['tez', 'arastirma', 'haber'];
    if (!KATEGORILER.includes(body.kategori)) body.kategori = 'tez';
    if (!body.slug) body.slug = body.baslik.toLowerCase().replace(/[^a-z0-9ğüşıöç]+/gi, '-').replace(/(^-|-$)/g, '');
    // Gömülü görseller Storage'a: yeni yazı baştan temiz kaydediliyor.
    if (body.icerik) body.icerik = (await gomuluGorselleriTasi(body.icerik)).html;
    const r = await fetch(`${SUPABASE_URL}/rest/v1/tezler`, { method: 'POST', headers, body: JSON.stringify(body) });
    return res.status(200).json(await r.json());
  }

  // PUT — tez güncelle
  if (req.method === 'PUT') {
    const { id, ...body } = req.body;
    body.guncelleme = new Date().toISOString();
    if (body.icerik) body.icerik = (await gomuluGorselleriTasi(body.icerik)).html;
    const r = await fetch(`${SUPABASE_URL}/rest/v1/tezler?id=eq.${id}`, { method: 'PATCH', headers, body: JSON.stringify(body) });
    return res.status(200).json(await r.json());
  }

  // DELETE — tez sil
  if (req.method === 'DELETE') {
    const { id } = req.body;
    /* Teze bağlı açık pozisyon "kapalı"ya çekiliyor: tez silinince FK
       tez_id'yi boşaltıyor, sonradan "tezi silinmiş" diye anlaşılamıyor
       ve pozisyon /portfoy'da kalıyordu. Tablo yoksa sessizce geçiliyor. */
    const tid = String(id || '').replace(/[^0-9]/g, '');
    if (tid) {
      try {
        await fetch(`${SUPABASE_URL}/rest/v1/portfoy_pozisyonlar?tez_id=eq.${tid}&durum=eq.acik`, {
          method: 'PATCH', headers, body: JSON.stringify({ durum: 'kapali', guncelleme: new Date().toISOString() }),
        });
      } catch (_) { /* portföy tablosu yoksa tez silme yine sürsün */ }
    }
    await fetch(`${SUPABASE_URL}/rest/v1/tezler?id=eq.${id}`, { method: 'DELETE', headers });
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

// ── Sunucu tarafı meta yardımcıları ─────────────────────────────

const SITE = 'https://www.barisinvesting.com';

/* app.html'i bir kez oku, sıcak lambda'da tekrar kullan.

   Üç yol sırayla deneniyor: diskten (vercel.json içindeki includeFiles
   sayesinde paketin içinde), sonra dağıtımın kendi adresinden, sonra
   canlı alan adından. Birincisi hızlı ama paketleyicinin dosyayı
   almasına bağlı; diğerleri ağ üzerinden ama her koşulda çalışıyor. */
let _kabuk = null;
async function appKabugu() {
  if (_kabuk) return _kabuk;
  try {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    const p = path.join(process.cwd(), 'app.html');
    const d = await fs.readFile(p, 'utf8');
    if (d && d.length > 1000) { _kabuk = d; return _kabuk; }
  } catch (_) {}
  for (const kok of [process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null, SITE]) {
    if (!kok) continue;
    try {
      const r = await fetch(`${kok}/app.html`);
      if (r.ok) { const d = await r.text(); if (d && d.length > 1000) { _kabuk = d; return _kabuk; } }
    } catch (_) {}
  }
  return null;
}

/* ── GÖVDEYE GÖMÜLÜ GÖRSELLER ─────────────────────────────────────
   Yazılar tam HTML belgesi olarak yapıştırılıyor ve görseller gövdenin
   içine base64 olarak gömülü geliyor. Ölçüm (27 Kasım 2026): beş tezde
   toplam 2,07 MB gömülü görsel — TÜM yazı içeriğinin %78'i. En kötüsü
   Copart: 741 KB'lık API yanıtının 681 KB'ı yedi adet base64 görsel.

   Üç ayrı maliyeti var: base64 ham dosyayı ~%33 şişiriyor; görsel ayrı
   bir kaynak olmadığı için ne önbelleğe alınabiliyor ne lazy
   yüklenebiliyor; üstelik yazı gövdesi API yanıtının içinde geldiği
   için okur ilk harfi görmeden hepsini indiriyor.

   Çözüm: gömülü görseli Storage'a taşıyıp yerine URL bırakmak.
   Dosya adı görselin SHA-256'sı — aynı görsel iki yazıda da geçse tek
   kopya duruyor ve göç ikinci kez çalıştırılsa yeniden yüklemiyor.
   Yükleme başarısız olursa gömülü hali OLDUĞU GİBİ bırakılıyor: yazı
   bozulmasın, en kötü ihtimalle eskisi kadar ağır kalsın. */
/* ── PORTFÖY: VERİ + FİYAT + HESAP ────────────────────────────────
   İki tabloyu okur, canlı fiyatı sitenin mevcut kaynağından (Yahoo —
   ?price=1 ucuyla aynı) sunucuda çeker, ağırlık ve uzaklıkları hesaplar.
   Hem admin hem herkese açık uç bunu kullanıyor; AYIKLAMA ÇAĞIRANIN İŞİ.

   Ağırlık = pozisyon tutarı (USD) / açık pozisyonların USD toplamı.
   BIST pozisyonları USDTRY ile dolara çevriliyor. Nakit dahil DEĞİL —
   tablo nakit tutmuyor. Swing toplama giriyor: sistem dışı ama gerçek para.
   Canlı fiyat gelmezse fiyat_elle kullanılıyor; o da yoksa hesap boş. */
async function yahooFiyat(sym) {
  try {
    const r = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&range=1d`,
      { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }, signal: AbortSignal.timeout(5000) }
    );
    if (!r.ok) return null;
    const d = await r.json();
    const p = d?.chart?.result?.[0]?.meta?.regularMarketPrice;
    return (typeof p === 'number' && p > 0) ? p : null;
  } catch (_) { return null; }
}

// Bağlı tezi bu durumlardaysa pozisyon herkese açık sayfada gösterilmiyor
const TEZ_GIZLI = ['yayinda_degil', 'kapandi', 'silindi'];

// Pozisyon seviyeleri (sinif_veri içinde). Değişince seviye_guncelleme bugüne çekiliyor.
const SEVIYE_ANAHTAR = ['satis_1', 'satis_1_ust', 'satis_2', 'alim_tam_ust', 'alim_olculu_ust', 'alim_izle_ust'];
const KALITE_BANT = ['izle_alt', 'izle_ust', 'olculu_alt', 'olculu_ust', 'cekirdek_ust'];

function paraYaz(x, para) {
  // Seviye yuvarlaması sayfayla aynı: 100 ve üstü kuruşsuz, altı tek ondalık
  const n = Number(x);
  const s = n >= 100 ? Math.round(n).toLocaleString('tr-TR')
    : (Math.round(n * 10) / 10).toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  return para === 'TRY' ? s + ' TL' : '$' + s;
}
function bugunIst() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });   // YYYY-MM-DD
}

async function portfoyVerisi(headers) {
  const oku = async (t) => {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${t}?select=*&order=sira.asc,id.asc`, { headers });
    if (!r.ok) {
      const metin = await r.text();
      return { hata: metin, kurulum: /does not exist|42P01|PGRST205|Could not find the table/i.test(metin) };
    }
    return { satirlar: await r.json() };
  };
  const [P, K] = await Promise.all([oku('portfoy_pozisyonlar'), oku('portfoy_kalite')]);
  if (P.hata || K.hata) {
    const kurulum = !!(P.kurulum || K.kurulum);
    return { hata: kurulum ? 'Tablolar kurulmamis: sql/portfoy.sql calistirilmali' : 'okunamadi', kurulum };
  }
  const poz = P.satirlar || [], kal = K.satirlar || [];

  /* Bağlı tezin durumu: yayından kalkan, kapanan ya da silinen teze bağlı
     pozisyon /portfoy'da gösterilmiyor (kalite satırında yalnızca tez
     bağlantısı düşüyor). Durum okunamazsa 'bilinmiyor': gizlenmiyor —
     bir okuma hatası sayfayı boşaltmasın. */
  const tezIdler = [...new Set([...poz, ...kal].map(x => x.tez_id).filter(Boolean))];
  const tezDurum = {};
  if (tezIdler.length) {
    try {
      const tr = await fetch(`${SUPABASE_URL}/rest/v1/tezler?id=in.(${tezIdler.join(',')})&select=id,yayinda,durum`, { headers });
      if (tr.ok) {
        for (const t of await tr.json()) {
          tezDurum[t.id] = !t.yayinda ? 'yayinda_degil' : t.durum === 'kapandi' ? 'kapandi' : 'aktif';
        }
        for (const i of tezIdler) if (!tezDurum[i]) tezDurum[i] = 'silindi';
      }
    } catch (_) { /* durum bilinmiyor → gizleme yok */ }
  }
  for (const x of [...poz, ...kal]) x.tez_durumu = x.tez_id ? (tezDurum[x.tez_id] || 'bilinmiyor') : null;

  // Fiyatlar: sembolleri tekilleştir, paralel çek
  const sem = (t, p) => (p === 'BIST' ? t + '.IS' : t);
  const istek = new Set([...poz, ...kal].map(x => sem(x.ticker, x.piyasa)));
  if (poz.some(p => p.piyasa === 'BIST')) istek.add('USDTRY=X');
  const fiyat = {};
  await Promise.all([...istek].map(async s => { fiyat[s] = await yahooFiyat(s); }));
  const usdtry = fiyat['USDTRY=X'] || null;
  const say = (x) => (x === null || x === undefined || x === '' ? null : Number(x));

  let toplam = 0;
  for (const p of poz) {
    const canli = fiyat[sem(p.ticker, p.piyasa)];
    p.fiyat = canli ?? say(p.fiyat_elle);
    p.fiyat_kaynak = canli ? 'canli' : (p.fiyat_elle != null ? 'elle' : null);
    p.para = p.piyasa === 'BIST' ? 'TRY' : 'USD';
    const adet = say(p.adet);
    p.tutar = (adet && p.fiyat) ? adet * p.fiyat : null;
    p.tutar_usd = p.tutar == null ? null
      : (p.piyasa === 'BIST' ? (usdtry ? p.tutar / usdtry : null) : p.tutar);
    if (p.durum === 'acik' && p.tutar_usd) toplam += p.tutar_usd;

    /* Seviyeler pozisyonun kendi para biriminde (p.seviye). BIST'te
       seviye_para='USD' ise bant dolar bazında çizilmiş demek: saklanan
       dolar değerleri güncel kurla TL'ye çevriliyor, kur yükseldikçe
       seviyeler de yukarı kayıyor. Canlı kur gelmezse kaydedilen kur
       (kur_ref) kullanılıyor ve bu yanıtta işaretleniyor. */
    const sv = p.sinif_veri || {};
    const usdBazli = sv.seviye_para === 'USD' && p.piyasa === 'BIST';
    const kur = usdBazli ? (usdtry || say(sv.kur_ref)) : 1;
    p.kur_bazli = usdBazli;
    p.kur_canli = usdBazli ? !!usdtry : null;
    p.seviye = {};
    for (const a of SEVIYE_ANAHTAR) {
      const x = say(sv[a]);
      p.seviye[a] = (x != null && kur) ? Math.round(x * kur * 100) / 100 : null;
    }
    const s1 = p.seviye.satis_1, s2 = p.seviye.satis_2;
    p.uzaklik_1 = (s1 && p.fiyat) ? (s1 - p.fiyat) / p.fiyat : null;   // satış seviyesine kalan yol
    p.uzaklik_2 = (s2 && p.fiyat) ? (s2 - p.fiyat) / p.fiyat : null;
    // Durum metnindeki {alim_tam_ust} gibi yer tutucular güncel seviyeyle dolar
    const yerTut = (t) => t
      ? String(t).replace(/\{(\w+)\}/g, (m, a) => p.seviye[a] != null ? paraYaz(p.seviye[a], p.para) : m)
      : null;
    p.durum_metni = yerTut(sv.durum_metni);
    p.aciklama = yerTut(sv.aciklama);   // kartın "Not"u; {alim_tam_ust} gibi seviyeler güncel kurla
  }
  for (const p of poz) {
    p.agirlik = (p.durum === 'acik' && p.tutar_usd && toplam) ? p.tutar_usd / toplam : null;
  }

  // Kalite listesi: hangi bantta, değilse izle bandına inmek için gereken düşüş
  /* Bantlar tahmini hesap. Eşik (vars. izle üstünün %10 üstü) altına inen
     ve teyit edilmemiş satır "yeniden hesapla" olarak işaretleniyor.
     Teyitli bant iki durumda kendiliğinden tahminiye dönüyor ve bu
     veritabanına da yazılıyor: fiyat eşiğin üstüne çıktıysa ya da son
     hesaplamanın üzerinden 6 ay geçtiyse. */
  const ALTI_AY = 183 * 86400000;
  const simdi = Date.now();
  const tahminiyeDon = [];
  for (const k of kal) {
    const canli = fiyat[sem(k.ticker, k.piyasa)];
    k.fiyat = canli ?? say(k.fiyat_elle);
    const f = k.fiyat, iu = say(k.izle_ust), ou = say(k.olculu_ust), cu = say(k.cekirdek_ust);
    if (!f || !iu)          { k.bant = null;       k.banda_uzaklik = null; }
    else if (cu && f <= cu) { k.bant = 'cekirdek'; k.banda_uzaklik = 0; }
    else if (ou && f <= ou) { k.bant = 'olculu';   k.banda_uzaklik = 0; }
    else if (f <= iu)       { k.bant = 'izle';     k.banda_uzaklik = 0; }
    else                    { k.bant = 'ustunde';  k.banda_uzaklik = (f - iu) / f; }

    const esik = say(k.esik) ?? (iu ? Math.round(iu * 1.1 * 100) / 100 : null);
    k.esik_etkin = esik;
    k.esik_alti = !!(f && esik && f <= esik);
    const bayat = !k.seviye_guncelleme || (simdi - new Date(k.seviye_guncelleme).getTime()) > ALTI_AY;
    if (k.bant_durumu === 'teyitli' && ((f && esik && f > esik) || bayat)) {
      k.bant_durumu = 'tahmini';
      if (k.id) tahminiyeDon.push(k.id);
    }
    if (k.bant_durumu !== 'teyitli') k.bant_durumu = 'tahmini';
    k.yeniden_hesapla = k.esik_alti && k.bant_durumu === 'tahmini';
  }
  if (tahminiyeDon.length) {
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/portfoy_kalite?id=in.(${tahminiyeDon.join(',')})`, {
        method: 'PATCH', headers, body: JSON.stringify({ bant_durumu: 'tahmini' }),
      });
    } catch (_) { /* yazılamazsa bu yanıtta yine tahmini görünüyor */ }
  }
  // Banda en yakından en uzağa; bant içindekiler en başta, en derin bant önce
  const anahtar = (k) => k.bant === 'cekirdek' ? -3 : k.bant === 'olculu' ? -2
                       : k.bant === 'izle' ? -1 : (k.banda_uzaklik ?? 99);
  kal.sort((a, b) => anahtar(a) - anahtar(b));

  return { pozisyonlar: poz, kalite: kal, usdtry, zaman: new Date().toISOString() };
}

const GOMULU_DESEN = /data:image\/(png|jpe?g|gif|webp|avif);base64,[A-Za-z0-9+/=\s]+/g;

async function gomuluGorselleriTasi(html) {
  if (!html || typeof html !== 'string' || html.indexOf(';base64,') < 0) {
    return { html: html || '', tasinan: 0, kazanilanBayt: 0 };
  }
  const eslesmeler = html.match(GOMULU_DESEN);
  if (!eslesmeler || !eslesmeler.length) return { html, tasinan: 0, kazanilanBayt: 0 };

  const crypto = await import('node:crypto');
  const benzersiz = [...new Set(eslesmeler)];   // aynı görsel iki kez geçebiliyor
  let yeni = html, tasinan = 0, kazanilan = 0;

  for (const uri of benzersiz) {
    const tipEsle = /^data:image\/([a-z0-9+]+);base64,/i.exec(uri);
    if (!tipEsle) continue;
    const tip = tipEsle[1].toLowerCase();
    const veri = uri.slice(tipEsle[0].length).replace(/\s+/g, '');

    let buf;
    try { buf = Buffer.from(veri, 'base64'); } catch (_) { continue; }
    if (!buf || buf.length < 64) continue;      // bozuk ya da anlamsız küçük

    const uzanti = tip === 'jpeg' ? 'jpg' : tip;
    const ad  = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 24);
    const yol = `govde/${ad}.${uzanti}`;

    try {
      const up = await fetch(`${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${yol}`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': `image/${tip}`,
          'cache-control': 'public, max-age=31536000, immutable',
          'x-upsert': 'true',
        },
        body: buf,
      });
      if (!up.ok) continue;
    } catch (_) { continue; }

    const genel = `${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${yol}`;
    const oncekiUzunluk = yeni.length;
    yeni = yeni.split(uri).join(genel);
    kazanilan += oncekiUzunluk - yeni.length;
    tasinan++;
  }
  return { html: yeni, tasinan, kazanilanBayt: kazanilan };
}

function attrEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* Düz metne indir ve kısalt: ozet alanı HTML içerebiliyor, paylaşım
   açıklamasında etiket görünmesin. Kesim kelime sınırında. */
function metinKis(s, n) {
  const duz = String(s == null ? '' : s)
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
  if (duz.length <= n) return duz;
  const p = duz.lastIndexOf(' ', n);
  return duz.slice(0, p > 40 ? p : n).trim() + '…';
}

function metaYerlestir(kabuk, tez) {
  const katAd = tez.kategori === 'arastirma' ? 'Şirket Araştırması'
    : tez.kategori === 'haber' ? 'Haber' : 'Yatırım Tezi';
  const baslik = `${tez.baslik} — Barış Investing`;
  const aciklama = metinKis(tez.ozet, 200)
    || `${tez.ticker ? tez.ticker + ' · ' : ''}${katAd} — Barış Investing`;

  /* Kapak: son güncellemenin görseli varsa o. Ana sayfadaki manşet de
     onu gösteriyor; kart ile sitenin aynı görseli göstermesi gerekiyor. */
  const guncler = Array.isArray(tez.tez_guncellemeler) ? tez.tez_guncellemeler.slice() : [];
  guncler.sort((a, b) => String(b.tarih || '').localeCompare(String(a.tarih || '')));
  const gorsel = (guncler.find(g => g && g.gorsel) || {}).gorsel || tez.kapak_gorseli || `${SITE}/og.jpg`;
  const url = `${SITE}/tez/${tez.id}`;

  const etiketler = [
    `<title>${attrEsc(baslik)}</title>`,
    `<meta name="description" content="${attrEsc(aciklama)}">`,
    `<link rel="canonical" href="${attrEsc(url)}">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:site_name" content="Barış Investing">`,
    `<meta property="og:locale" content="tr_TR">`,
    `<meta property="og:title" content="${attrEsc(baslik)}">`,
    `<meta property="og:description" content="${attrEsc(aciklama)}">`,
    `<meta property="og:url" content="${attrEsc(url)}">`,
    `<meta property="og:image" content="${attrEsc(gorsel)}">`,
    `<meta property="og:image:alt" content="${attrEsc(tez.baslik)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${attrEsc(baslik)}">`,
    `<meta name="twitter:description" content="${attrEsc(aciklama)}">`,
    `<meta name="twitter:image" content="${attrEsc(gorsel)}">`,
    `<meta name="twitter:image:alt" content="${attrEsc(tez.baslik)}">`,
    tez.olusturma ? `<meta property="article:published_time" content="${attrEsc(tez.olusturma)}">` : '',
    `<meta property="article:section" content="${attrEsc(katAd)}">`,
  ].filter(Boolean).join('\n');

  /* Önce kabuktaki genel başlık ve açıklama çıkarılıyor; ikisi birden
     kalsa botlar hangisini alacağına kendi karar verirdi. */
  let out = kabuk
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\s+name=["']description["'][^>]*>\s*/i, '');

  const yer = out.search(/<meta\s+charset=[^>]*>/i);
  if (yer >= 0) {
    const son = out.indexOf('>', yer) + 1;
    return out.slice(0, son) + '\n' + etiketler + out.slice(son);
  }
  return out.replace(/<head[^>]*>/i, (m) => m + '\n' + etiketler);
}

// ── Güncelleme yardımcıları ─────────────────────────────────────

const GUNC_TURLER = ['bilanco', 'haber', 'revizyon', 'fiyat', 'kapanis', 'not'];
const SINYALLER   = ['AL', 'IZLE', 'NOTR', 'KACIN'];

// Bir tezin güncellemeleri — eskiden yeniye (zaman çizelgesi sırası)
async function fetchGuncellemeler(headers, tezId, sadeceYayinda) {
  try {
    const filtre = sadeceYayinda ? '&yayinda=eq.true' : '';
    const r = await fetch(
      `${SUPABASE_URL}/rest/v1/tez_guncellemeler?tez_id=eq.${tezId}${filtre}&order=tarih.asc,id.asc&select=*`,
      { headers }
    );
    if (!r.ok) return [];
    const d = await r.json();
    return Array.isArray(d) ? d : [];
  } catch (_) {
    return []; // tablo henüz yoksa tez yine açılsın
  }
}

// Gelen gövdeyi güvenli alanlara indirger
function normalizeGuncelleme(b) {
  const out = {};
  if (b.tez_id != null) out.tez_id = parseInt(String(b.tez_id).replace(/[^0-9]/g, ''), 10) || null;
  if (b.baslik  != null) out.baslik  = String(b.baslik).slice(0, 300);
  /* icerik burada ham kalıyor; gömülü görsel taşıma çağıranın işi
     (async, normalizeGuncelleme senkron). Bkz. entity=guncelleme
     POST/PUT dalları. */
  if (b.icerik  != null) out.icerik  = b.icerik ? String(b.icerik) : null;
  if (b.gorsel  !== undefined) out.gorsel = b.gorsel ? String(b.gorsel).slice(0, 500) : null;
  if (b.tur     != null) out.tur     = GUNC_TURLER.includes(b.tur) ? b.tur : 'not';
  if (b.sinyal  !== undefined) out.sinyal = SINYALLER.includes(b.sinyal) ? b.sinyal : null;
  if (b.fiyat   !== undefined) {
    const f = parseFloat(b.fiyat);
    out.fiyat = Number.isFinite(f) ? f : null;
  }
  if (b.yayinda != null) out.yayinda = !!b.yayinda;
  if (b.tarih) {
    const d = new Date(b.tarih);
    out.tarih = isNaN(d) ? new Date().toISOString() : d.toISOString();
  }
  return out;
}

// Güncelleme yeni bir sinyal taşıyorsa tezin güncel sinyalini de aynı yere çek
async function syncTezSinyal(headers, g) {
  if (!g.sinyal || !g.tez_id || g.yayinda === false) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/tezler?id=eq.${g.tez_id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ sinyal: g.sinyal, guncelleme: new Date().toISOString() }),
    });
  } catch (_) { /* sinyal senkronu kritik değil */ }
}
