// ================================================================
// admin-panel.js — Barış Investing
// ================================================================

let _adminSecret   = null;
let _adminAllUsers = [];
let _tezSecret     = null;

// ── Modal aç/kapat ──
function openAdmin() {
  document.getElementById('adminModal').style.display = 'flex';
  loadAdminUsers();
}
function closeAdmin() {
  document.getElementById('adminModal').style.display = 'none';
}

/* ── ANALİZ KAYITLARI ────────────────────────────────────────────
   "Hangi hisseye bakılıyor" — analiz_kayitlari tablosundan. Kullanıcı
   listesi yüklenirken beraber çağrılıyor; tablo henüz kurulmadıysa
   uyarı gösterip panelin kalanını bozmuyor. */
let _adminAnaliz = null;

async function loadAdminAnaliz() {
  const email  = getEmail();
  const secret = _adminSecret;
  if (!secret) return;
  const gun  = document.getElementById('adminAnalizGun')?.value || '30';
  const body = document.getElementById('adminAnalizBody');
  const ozet = document.getElementById('adminAnalizOzet');
  if (body) body.innerHTML = '<tr><td colspan="5" style="padding:14px;color:#5d6675">Yükleniyor…</td></tr>';
  try {
    const r = await fetch('/api/auth?action=admin_analiz', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, secret, gun })
    });
    const d = await r.json();
    _adminAnaliz = d;

    if (d.error || d.hata) {
      if (ozet) ozet.textContent = d.kurulum ? ('⚠ ' + d.kurulum) : ('⚠ ' + (d.error || d.hata));
      if (body) body.innerHTML = '<tr><td colspan="5" style="padding:14px;color:#8a93a3">Kayıt yok.</td></tr>';
      return;
    }

    if (ozet) {
      ozet.textContent = `${d.pencereGun} günde ${d.toplam} analiz · ${d.tekilKisi} tekil kişi`
        + (d.gecmisten ? ` · ${d.gecmisten}'i geçmişten kurtarıldı` : '')
        + (d.hatali ? ` · ${d.hatali} hatalı` : '')
        + (d.maliyet ? ` · ~$${d.maliyet}` : '');
    }
    if (!d.hisseler || !d.hisseler.length) {
      if (body) body.innerHTML = '<tr><td colspan="5" style="padding:14px;color:#8a93a3">Bu aralıkta analiz yok.</td></tr>';
      return;
    }
    const tr = (t) => new Date(t).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    if (body) body.innerHTML = d.hisseler.map(h => `<tr>
      <td style="font-family:'JetBrains Mono',monospace;color:#c2ad84;font-weight:600">${h.ticker}</td>
      <td style="color:#8a93a3">${h.exchange || '—'}</td>
      <td style="font-weight:600">${h.adet}</td>
      <td style="color:#8a93a3">${h.kisi}</td>
      <td style="color:#8a93a3;font-size:11px">${tr(h.son)}</td>
    </tr>`).join('');
  } catch (e) {
    if (ozet) ozet.textContent = '⚠ Analiz kayıtları yüklenemedi: ' + e.message;
  }
}

/* Ham kayıtları CSV olarak indir — Excel'de kendi kırılımını yapmak için */
function adminAnalizCSV() {
  const d = _adminAnaliz;
  if (!d || !d.son || !d.son.length) return;
  const bas = ['tarih', 'ticker', 'borsa', 'kisi', 'verdict', 'skor', 'durum', 'maliyet'];
  const satir = d.son.map(k => [
    k.olusturma, k.ticker, k.exchange || '', k.email || k.oturum || '',
    k.verdict || '', k.skor ?? '', k.durum || '', k.maliyet ?? ''
  ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));
  const bom = String.fromCharCode(0xFEFF);   // Excel Türkçe karakterleri doğru okusun
  const blob = new Blob([bom + [bas.join(','), ...satir].join(String.fromCharCode(10))], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `analizler-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ── İÇERİK HUNİSİ ──────────────────────────────────────────────────
   Mail kapısını kaldırmanın işe yarayıp yaramadığını gösteren tek ekran:
   her yazı için görüntülenme → %75 okuma → kutuyu gördü → abone.

   Dönüşüm sütunu abone/görüntülenme. Kutuyu görmeyen biri abone olamaz,
   bu yüzden "kutuyu gördü" düşükse sorun metnin uzunluğunda; abone
   düşükse sorun kutunun kendisinde. İki ayrı karar, iki ayrı sayı. */
let _adminIcerik = null;

async function loadAdminIcerik() {
  const email  = getEmail();
  const secret = _adminSecret;
  if (!secret) return;
  const gun  = document.getElementById('adminIcerikGun')?.value || '30';
  const body = document.getElementById('adminIcerikBody');
  const ozet = document.getElementById('adminIcerikOzet');
  const kamp = document.getElementById('adminKampanya');
  if (body) body.innerHTML = '<tr><td colspan="7" style="padding:14px;color:#5d6675">Yükleniyor…</td></tr>';
  try {
    const r = await fetch('/api/auth?action=admin_icerik', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, secret, gun })
    });
    const d = await r.json();
    _adminIcerik = d;

    if (d.error) {
      if (ozet) ozet.textContent = '⚠ ' + d.error;
      if (body) body.innerHTML = '<tr><td colspan="7" style="padding:14px;color:#8a93a3">Kayıt yok.</td></tr>';
      return;
    }

    const t = d.toplam || {};
    if (ozet) {
      ozet.textContent = `${d.pencereGun} günde ${t.goruntuleme || 0} görüntülenme · `
        + `${t.kaydirma75 || 0} yazıyı %75 okudu · ${t.kutu_gorundu || 0} kutu gösterimi · `
        + `${t.abone || 0} abonelik (${t.tekilAbone || 0} tekil kişi)`
        + (d.uyari ? ' · ⚠ ' + d.uyari : '');
    }
    if (kamp) {
      const k = (d.kampanyalar || []).slice(0, 8);
      kamp.innerHTML = k.length
        ? 'Abonelik kaynakları: ' + k.map(x => `${_gEsc(x.ad)} <b style="color:#c2ad84">${x.adet}</b>`).join(' · ')
        : '';
    }
    if (!d.satirlar || !d.satirlar.length) {
      if (body) body.innerHTML = '<tr><td colspan="7" style="padding:14px;color:#8a93a3">Bu aralıkta ölçüm yok. Tablolar kuruldu mu? (sql/olaylar.sql, sql/abonelikler.sql)</td></tr>';
      return;
    }
    const yuz = (v) => (v == null ? '—' : v + '%');
    const katAd = { tez: 'Tez', arastirma: 'Araştırma', haber: 'Haber' };
    /* Yerleşim kırılımı: satıra tıklayınca açılıyor. Hangi temas noktası
       işe yarıyor — yazı içi mi, sondaki mi, alt bar mı. */
    const kir = (k) => {
      const o = k || {};
      return `<span style="font-size:10px;opacity:.75">yazı içi ${o.inline || 0} · son ${o.end || 0} · bar ${o.slidein || 0}</span>`;
    };
    if (body) body.innerHTML = d.satirlar.map((s, i) => `<tr onclick="adminIcerikAc(${i})" style="cursor:pointer" title="Yerleşim kırılımı için tıkla">
      <td style="max-width:260px">
        ${s.ticker ? `<span style="font-family:'JetBrains Mono',monospace;color:#c2ad84;font-weight:600">${_gEsc(s.ticker)}</span> ` : ''}
        <span style="color:#dfe4ec">${_gEsc(String(s.baslik).slice(0, 70))}</span>
      </td>
      <td style="color:#8a93a3">${katAd[s.kategori] || '—'}</td>
      <td style="font-weight:600">${s.goruntuleme}</td>
      <td style="color:#8a93a3">${s.kaydirma75} <span style="font-size:10px;opacity:.7">${yuz(s.okuma_orani)}</span></td>
      <!-- Yüzde YOK: bir sayfa görüntülemesi üç kutu gösterimi üretebiliyor
           (yazı içi + yazı sonu + alt bar), o yüzden görüntülemeye bölünce
           %300 gibi anlamsız oranlar çıkıyordu. Ham sayı doğru olan. -->
      <td style="color:#8a93a3">${s.kutu_gorundu}</td>
      <td style="font-weight:600;color:#c2ad84">${s.abone}</td>
      <td style="color:${(s.donusum || 0) >= 2 ? '#4ade80' : '#8a93a3'}">${yuz(s.donusum)}</td>
    </tr>
    <tr id="icerikKir${i}" style="display:none;background:rgba(0,0,0,.25)">
      <td colspan="2" style="color:#5d6675;font-size:10px;letter-spacing:1px">YERLEŞİM KIRILIMI</td>
      <td colspan="2"></td>
      <td>${kir(s.kutu_kirilim)}</td>
      <td colspan="2">${kir(s.abone_kirilim)}</td>
    </tr>`).join('');
  } catch (e) {
    if (ozet) ozet.textContent = '⚠ İçerik hunisi yüklenemedi: ' + e.message;
  }
}

/* Satıra tıklayınca yerleşim kırılımı açılır/kapanır */
function adminIcerikAc(i) {
  const el = document.getElementById('icerikKir' + i);
  if (el) el.style.display = (el.style.display === 'none' || !el.style.display) ? 'table-row' : 'none';
}

/* Abone listesini CSV indir — mail göndermeyi dışarıda yapmak için yeterli */
function adminAboneCSV() {
  const d = _adminIcerik;
  if (!d || !d.aboneler || !d.aboneler.length) { showToast('Önce ↻ ile yükle'); return; }
  const bas = ['email', 'tez_id', 'ticker', 'yerlesim', 'kaynak_sayfa', 'utm_source', 'utm_medium', 'utm_campaign', 'tarih'];
  const satir = d.aboneler.map(a => [
    a.email, a.tez_id ?? '', a.ticker || '', a.yerlesim || 'end', a.kaynak_sayfa || '',
    a.utm_source || '', a.utm_medium || '', a.utm_campaign || '', a.olusturma || ''
  ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));
  const bom = String.fromCharCode(0xFEFF);   // Excel Türkçe karakterleri doğru okusun
  const blob = new Blob([bom + [bas.join(','), ...satir].join(String.fromCharCode(10))], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `aboneler-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ── Kullanıcı listesini yükle ──
async function loadAdminUsers() {
  const email  = getEmail();
  const secret = _adminSecret || prompt('Admin şifresi:');
  if (!secret) return;
  _adminSecret = secret;

  const body = document.getElementById('adminUserBody');
  const note = document.getElementById('adminNote');
  if (body) body.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:16px;color:var(--muted2)">Yükleniyor...</td></tr>';

  try {
    const r = await fetch('/api/auth?action=admin_users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, secret })
    });
    const data = await r.json();

    if (data.error) {
      _adminSecret = null;
      if (note) note.textContent = '⚠ ' + data.error;
      if (body) body.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:16px;color:var(--danger)">Yetkisiz erişim</td></tr>';
      return;
    }

    const s   = data.stats;
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val ?? '—'; };
    set('aStatUsers',     s.total);
    set('aStatAnalyze',   s.totalAnalyze);
    set('aStatToday',     s.todayNew);
    set('aStatWeek',      s.weekNew);
    set('aStatActive',    s.activeToday);
    set('aStatCredits',   s.totalCredits);
    set('aStatReferrals', s.totalReferrals);
    set('aStatConsent',   s.marketingConsent);

    if (note) note.textContent = `Toplam ${s.total} kullanıcı · ${s.marketingConsent} mail izni`;
    loadAdminAnaliz();
    loadAdminIcerik();

    const exportBtn = document.getElementById('adminExportEmailsBtn');
    if (exportBtn) {
      const consentEmails = (data.users || []).filter(u => u.marketing_consent).map(u => u.email);
      exportBtn.style.display = consentEmails.length > 0 ? 'block' : 'none';
      exportBtn.textContent   = `↓ ${consentEmails.length} mail indir`;
      exportBtn.onclick = () => {
        const blob = new Blob([consentEmails.join('\n')], { type: 'text/plain' });
        const a    = document.createElement('a');
        a.href     = URL.createObjectURL(blob);
        a.download = 'barisinvesting_emails.txt';
        a.click();
      };
    }

    _adminAllUsers = data.users || [];
    renderAdminTable(_adminAllUsers, secret);

  } catch (e) {
    if (note) note.textContent = '⚠ Hata: ' + e.message;
  }
}

// ── Tabloyu çiz ──
function renderAdminTable(users, secret) {
  const body = document.getElementById('adminUserBody');
  if (!body) return;
  body.innerHTML = '';

  users.forEach(u => {
    const tr          = document.createElement('tr');
    const joined      = u.joined_at  ? new Date(u.joined_at).toLocaleDateString('tr-TR')  : '—';
    const seen        = u.last_seen  ? new Date(u.last_seen).toLocaleDateString('tr-TR')   : '—';
    const isActive    = u.last_seen && (Date.now() - new Date(u.last_seen).getTime() < 86400000);
    const safeId      = u.email.replace(/[@.]/g, '_');
    const creditColor = (u.credits || 0) <= 1 && !u.is_admin ? 'var(--danger)' : 'var(--accent2)';

    tr.innerHTML = `
      <td>
        <span style="font-family:'JetBrains Mono',monospace;font-size:10px">${u.email}</span>
        ${u.is_admin          ? '<span style="font-size:8px;padding:1px 4px;background:rgba(176,138,90,0.15);color:var(--warn);border:1px solid rgba(176,138,90,0.3);margin-left:4px">admin</span>' : ''}
        ${u.marketing_consent ? '<span style="font-size:10px;color:var(--success);margin-left:3px" title="Mail izni var">✉</span>' : ''}
        ${u.referred_by       ? '<span style="font-size:10px;color:var(--muted2);margin-left:3px" title="Davet ile katıldı">⤷</span>' : ''}
      </td>
      <td style="font-size:10px;color:var(--muted2)">${joined}</td>
      <td style="font-size:10px;color:${isActive ? 'var(--success)' : 'var(--muted2)'}">${seen}</td>
      <td style="text-align:center;font-family:'Playfair Display',serif;font-size:13px">${u.total_used || 0}</td>
      <td style="text-align:center;font-family:'Playfair Display',serif;font-size:13px;color:${creditColor}">${u.is_admin ? '∞' : u.credits}</td>
      <td style="text-align:center;font-size:11px;color:var(--muted2)">${u.ref_count || 0}</td>
      <td>
        <div style="display:flex;gap:4px;align-items:center">
          <input type="number" id="cr_${safeId}"
            style="width:44px;background:var(--bg2);border:1px solid var(--border);padding:3px 5px;font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--text);text-align:center"
            value="3" min="1" max="100"/>
          <button onclick="addCredits('${u.email}','${secret}')"
            style="background:var(--accent2);color:#fff;border:none;padding:3px 8px;cursor:pointer;font-size:9px;font-family:'JetBrains Mono',monospace">+Ekle</button>
        </div>
      </td>
      <td>
        <button onclick="deleteUser('${u.email}','${secret}')"
          style="background:none;border:1px solid var(--danger);color:var(--danger);padding:3px 7px;cursor:pointer;font-size:9px;font-family:'JetBrains Mono',monospace">Sil</button>
      </td>
    `;
    body.appendChild(tr);
  });
}

// ── Arama ──
function filterAdminTable(query) {
  const q        = query.toLowerCase().trim();
  const filtered = q ? _adminAllUsers.filter(u => u.email.toLowerCase().includes(q)) : _adminAllUsers;
  renderAdminTable(filtered, _adminSecret);
}

// ── Hak ekle ──
async function addCredits(targetEmail, secret) {
  const safeId  = targetEmail.replace(/[@.]/g, '_');
  const inp     = document.getElementById('cr_' + safeId);
  const credits = parseInt(inp?.value || 3);
  const email   = getEmail();
  try {
    const r = await fetch('/api/auth?action=admin_credits', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, secret, targetEmail, credits })
    });
    const d = await r.json();
    if (d.ok) showToast(`✓ ${targetEmail} → ${d.credits} hak`, 'success');
    else      showToast('⚠ ' + d.error, 'error');
  } catch (e) { showToast('Hata: ' + e.message, 'error'); }
}

// ── Kullanıcı sil ──
async function deleteUser(targetEmail, secret) {
  if (!confirm(`${targetEmail} silinsin mi? Bu işlem geri alınamaz.`)) return;
  const email = getEmail();
  try {
    const r = await fetch('/api/auth?action=admin_delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, secret, targetEmail })
    });
    const d = await r.json();
    if (d.ok) {
      showToast('✓ Kullanıcı silindi', 'success');
      _adminAllUsers = _adminAllUsers.filter(u => u.email !== targetEmail);
      renderAdminTable(_adminAllUsers, secret);
    } else showToast('⚠ ' + d.error, 'error');
  } catch (e) { showToast('Hata: ' + e.message, 'error'); }
}

// ── TEZ EDİTÖRÜ ──────────────────────────────────────────────────

let _tezKapakUrl = null; // upload sonrası URL burada tutulur
/* Düzenlenen tezde kontrol noktası dolu muydu? Alan yalnızca kullanıldığında
   gönderiliyor: sütun henüz eklenmemişken (sql/tez-kontrol-noktasi.sql
   çalıştırılmadan) her kaydetme isteği PostgREST hatası dönerdi. Dolu bir
   değer boşaltıldığında null gitsin diye bu bayrak gerekiyor. */
let _tezKontrolVardi = false;

async function openTezEditor() {
  _tezSecret = prompt('Tez editörü şifresi:');
  if (!_tezSecret) return;

  const eski = document.getElementById('tezEditorModal');
  if (eski) eski.remove();
  _tezKapakUrl = null;

  const modal = document.createElement('div');
  modal.id = 'tezEditorModal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.88);z-index:10000;display:flex;align-items:stretch;justify-content:center;padding:16px;overflow:hidden;';

  modal.innerHTML = `
    <div style="background:#0e1220;border:1px solid rgba(194,173,132,0.25);border-radius:12px;width:100%;max-width:900px;display:flex;flex-direction:column;overflow:hidden;">
      <!-- STICKY HEADER -->
      <div style="flex-shrink:0;display:flex;justify-content:space-between;align-items:center;padding:14px 20px;border-bottom:1px solid rgba(255,255,255,0.07);">
        <h2 style="font-size:15px;font-weight:700;color:#ffffff;font-family:'Playfair Display',serif;">&#9997; Tez Editörü</h2>
        <button onclick="document.getElementById('tezEditorModal').remove()" style="background:none;border:none;color:#5d6675;cursor:pointer;font-size:22px;line-height:1;">&#215;</button>
      </div>
      <!-- SCROLLABLE BODY -->
      <div style="flex:1;overflow-y:auto;padding:20px;min-height:0;box-sizing:border-box;">

      <!-- LISTE ALANI -->
      <div id="tezListeArea">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <span style="font-size:11px;color:#5d6675;font-family:'JetBrains Mono',monospace;">MEVCUT TEZLER</span>
          <button onclick="tezFormAc(null)" style="background:rgba(194,173,132,0.15);border:1px solid rgba(194,173,132,0.3);color:#c2ad84;font-size:11px;padding:5px 12px;border-radius:6px;cursor:pointer;">+ Yeni Tez</button>
        </div>
        <div id="tezListeIcerik" style="color:#5d6675;font-size:12px;">Yükleniyor...</div>
      </div>

      <!-- FORM ALANI -->
      <div id="tezFormArea" style="display:none;">
        <div style="font-size:11px;color:#5d6675;font-family:'JetBrains Mono',monospace;margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;">
          <span id="tezFormBaslik">YENİ TEZ</span>
          <button onclick="tezListeYukle()" style="background:none;border:none;color:#5d6675;cursor:pointer;font-size:11px;">&#8592; Listeye dön</button>
        </div>
        <input type="hidden" id="tezFormId"/>

        <!-- İçerik türü: Yatırım Tezi mi, Şirket Araştırması mı -->
        <div style="margin-bottom:14px;">
          <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:6px;letter-spacing:1px;">İÇERİK TÜRÜ</label>
          <div style="display:flex;gap:8px;">
            <label style="flex:1;display:flex;align-items:center;gap:8px;background:#13182a;border:1px solid rgba(255,255,255,0.1);padding:9px 12px;border-radius:6px;cursor:pointer;">
              <input type="radio" name="tezKategori" value="tez" checked style="accent-color:#c2ad84;"/>
              <span style="font-size:12px;color:#ffffff;">📊 Yatırım Tezi</span>
            </label>
            <label style="flex:1;display:flex;align-items:center;gap:8px;background:#13182a;border:1px solid rgba(255,255,255,0.1);padding:9px 12px;border-radius:6px;cursor:pointer;">
              <input type="radio" name="tezKategori" value="arastirma" style="accent-color:#c2ad84;"/>
              <span style="font-size:12px;color:#ffffff;">🔬 Şirket Araştırması</span>
            </label>
            <label style="flex:1;display:flex;align-items:center;gap:8px;background:#13182a;border:1px solid rgba(255,255,255,0.1);padding:9px 12px;border-radius:6px;cursor:pointer;">
              <input type="radio" name="tezKategori" value="haber" style="accent-color:#c2ad84;"/>
              <span style="font-size:12px;color:#ffffff;">📰 Haber</span>
            </label>
          </div>
          <div style="font-size:9px;color:#3a4150;margin-top:5px;">Tez → Yatırım Tezleri &amp; Sicil · Araştırma → Şirket Araştırmaları · Haber → Ana sayfadaki Haberler bölümü ve /haberler. Haberde kapak görseli kartın üstünde büyük çıkar; sinyal/ticker zorunlu değil.</div>
        </div>

        <!-- Satır 1: Başlık + Ticker -->
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:12px;margin-bottom:12px;">
          <div>
            <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">BAŞLIK</label>
            <input id="tezBaslik" style="width:100%;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:8px 10px;border-radius:6px;font-size:13px;" placeholder="Tez başlığı"/>
          </div>
          <div>
            <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">TICKER</label>
            <input id="tezTicker" style="width:100%;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:8px 10px;border-radius:6px;font-size:13px;font-family:'JetBrains Mono',monospace;text-transform:uppercase;" placeholder="THYAO"/>
          </div>
        </div>

        <!-- Satır 2: Sinyal + Kapak Görseli -->
        <div style="display:grid;grid-template-columns:1fr 2fr;gap:12px;margin-bottom:12px;">
          <div>
            <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">SİNYAL</label>
            <select id="tezSinyal" style="width:100%;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:8px 10px;border-radius:6px;font-size:13px;">
              <option value="">—</option>
              <option value="AL">AL</option>
              <option value="IZLE">İZLE</option>
              <option value="NOTR">TUT</option>
              <option value="KACIN">KAÇIN</option>
            </select>
          </div>
          <div>
            <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">KAPAK GÖRSELİ</label>
            <div style="display:flex;gap:8px;align-items:center;">
              <!-- Gizli file input -->
              <input type="file" id="tezKapakFile" accept="image/*" style="display:none;" onchange="tezKapakOnizle(this)"/>
              <button onclick="document.getElementById('tezKapakFile').click()" style="background:rgba(194,173,132,0.1);border:1px solid rgba(194,173,132,0.3);color:#c2ad84;padding:8px 14px;border-radius:6px;cursor:pointer;font-size:12px;white-space:nowrap;">
                📁 Görsel Seç
              </button>
              <span id="tezKapakDurum" style="font-size:11px;color:#5d6675;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Henüz seçilmedi</span>
            </div>
            <!-- Preview + mevcut URL göstergesi -->
            <div id="tezKapakPreviewWrap" style="margin-top:8px;display:none;">
              <img id="tezKapakPreview" style="height:60px;border-radius:4px;border:1px solid rgba(255,255,255,0.1);object-fit:cover;" />
              <button onclick="tezKapakTemizle()" style="background:none;border:none;color:#f05252;cursor:pointer;font-size:11px;margin-left:8px;">✕ Kaldır</button>
            </div>
            <!-- Mevcut kayıtlı URL -->
            <input type="hidden" id="tezKapakMevcut"/>
          </div>
        </div>

        <!-- Maliyet + Borsa + Tarih -->
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:12px;">
          <div>
            <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">MALİYET FİYATI</label>
            <input id="tezMaliyet" type="number" step="0.01" style="width:100%;box-sizing:border-box;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:8px 10px;border-radius:6px;font-size:13px;font-family:'JetBrains Mono',monospace;" placeholder="45.20"/>
            <div style="font-size:9px;color:#3a4150;margin-top:3px;">Tez tarihindeki fiyat → getiri otomatik</div>
          </div>
          <div>
            <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">BORSA</label>
            <select id="tezExchange" style="width:100%;box-sizing:border-box;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:8px 10px;border-radius:6px;font-size:13px;">
              <option value="BIST">BIST</option>
              <option value="NYSE">NYSE</option>
              <option value="NASDAQ">NASDAQ</option>
            </select>
          </div>
          <div>
            <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">TEZ TARİHİ</label>
            <input id="tezOlusturma" type="date" style="width:100%;box-sizing:border-box;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:8px 10px;border-radius:6px;font-size:13px;" />
            <div style="font-size:9px;color:#3a4150;margin-top:3px;">Boş = bugün</div>
          </div>
        </div>

        <!-- Özet -->
        <div style="margin-bottom:12px;">
          <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">ÖZET</label>
          <textarea id="tezOzet" rows="2" style="width:100%;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:8px 10px;border-radius:6px;font-size:13px;resize:vertical;" placeholder="Kısa özet..."></textarea>
        </div>

        <!-- Kontrol noktası: tezin sonundaki abonelik kutusunda gösterilir -->
        <div style="margin-bottom:12px;">
          <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">KONTROL NOKTASI (abonelik kutusunda görünür)</label>
          <input type="text" id="tezKontrol" maxlength="160" style="width:100%;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:8px 10px;border-radius:6px;font-size:13px;box-sizing:border-box;" placeholder="Örn: 3. çeyrek net faiz marjı ve TL kredi büyümesi"/>
          <div style="font-size:9px;color:#3a4150;margin-top:5px;">Tezde neyi izlediğini tek cümleyle yaz. Yazının sonundaki kutuda &quot;Takip ettiğim kontrol noktası: …&quot; olarak çıkar. Boş bırakılırsa sade metin kullanılır.</div>
        </div>

        <!-- İçerik -->
        <div style="margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <label style="font-size:10px;color:#5d6675;letter-spacing:1px;">İÇERİK (HTML destekler)</label>
            <button onclick="tezIcerikTemizle()" title="\\n karakterlerini temizle" style="background:rgba(184,155,106,0.1);border:1px solid rgba(184,155,106,0.3);color:#b89b6a;font-size:10px;padding:2px 8px;border-radius:4px;cursor:pointer;">🧹 \\n Temizle</button>
          </div>
          <textarea id="tezIcerik" rows="16" style="width:100%;box-sizing:border-box;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:10px 12px;border-radius:6px;font-size:12px;resize:vertical;font-family:'JetBrains Mono',monospace;line-height:1.7;white-space:pre-wrap;word-break:break-word;overflow-wrap:break-word;" placeholder="Tez içeriği... (HTML etiketleri kullanılabilir)"></textarea>
        </div>

        <!-- Yayında -->
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px;">
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="tezYayinda" style="width:14px;height:14px;"/>
            <span style="font-size:12px;color:#ffffff;">Yayında</span>
          </label>
        </div>

        <!-- Butonlar -->
        <div style="display:flex;gap:8px;">
          <button onclick="tezKaydet()" style="background:#c2ad84;border:none;color:#fff;padding:10px 22px;border-radius:6px;cursor:pointer;font-size:13px;font-weight:600;">Kaydet</button>
          <button id="tezSilBtn" onclick="tezSil()" style="display:none;background:none;border:1px solid #f05252;color:#f05252;padding:10px 20px;border-radius:6px;cursor:pointer;font-size:13px;">Sil</button>
          <span id="tezKaydetDurum" style="font-size:12px;color:#5d6675;align-self:center;margin-left:8px;"></span>
        </div>
      </div><!-- /tezFormArea -->

      <!-- GÜNCELLEME ALANI (pozisyon geçmişi) -->
      <div id="tezGuncArea" style="display:none;">
        <div style="font-size:11px;color:#5d6675;font-family:'JetBrains Mono',monospace;margin-bottom:4px;display:flex;justify-content:space-between;align-items:center;">
          <span>GÜNCELLEMELER</span>
          <button onclick="tezListeYukle()" style="background:none;border:none;color:#5d6675;cursor:pointer;font-size:11px;">&#8592; Listeye dön</button>
        </div>
        <div id="tezGuncTezBaslik" style="font-size:14px;color:#ffffff;font-weight:500;margin-bottom:14px;"></div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <span style="font-size:10px;color:#3a4150;">Eskiden yeniye sıralanır — okuyucu tezin seyrini bu çizelgeden takip eder.</span>
          <button onclick="tezGuncFormAc(null)" style="background:rgba(194,173,132,0.15);border:1px solid rgba(194,173,132,0.3);color:#c2ad84;font-size:11px;padding:5px 12px;border-radius:6px;cursor:pointer;white-space:nowrap;">+ Yeni Güncelleme</button>
        </div>
        <div id="tezGuncListe" style="color:#5d6675;font-size:12px;margin-bottom:18px;">Yükleniyor...</div>

        <!-- Güncelleme formu -->
        <div id="tezGuncForm" style="display:none;border-top:1px solid rgba(255,255,255,0.07);padding-top:16px;">
          <div style="font-size:11px;color:#5d6675;font-family:'JetBrains Mono',monospace;margin-bottom:12px;" id="tezGuncFormBaslik">YENİ GÜNCELLEME</div>
          <input type="hidden" id="tezGuncId"/>

          <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:10px;margin-bottom:12px;">
            <div>
              <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">TARİH</label>
              <input id="tezGuncTarih" type="date" style="width:100%;box-sizing:border-box;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:8px 10px;border-radius:6px;font-size:13px;"/>
            </div>
            <div>
              <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">TÜR</label>
              <select id="tezGuncTur" style="width:100%;box-sizing:border-box;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:8px 10px;border-radius:6px;font-size:13px;">
                <option value="bilanco">📊 Bilanço</option>
                <option value="haber">📰 Haber / Gelişme</option>
                <option value="revizyon">✎ Tez Revizyonu</option>
                <option value="fiyat">📈 Fiyat / Pozisyon</option>
                <option value="kapanis">🏁 Pozisyon Kapanışı</option>
                <option value="not" selected>• Not</option>
              </select>
            </div>
            <div>
              <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">YENİ SİNYAL</label>
              <select id="tezGuncSinyal" style="width:100%;box-sizing:border-box;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:8px 10px;border-radius:6px;font-size:13px;">
                <option value="">— değişmedi</option>
                <option value="AL">AL</option>
                <option value="IZLE">İZLE</option>
                <option value="NOTR">TUT</option>
                <option value="KACIN">KAÇIN</option>
              </select>
              <div style="font-size:9px;color:#3a4150;margin-top:3px;">Seçersen tezin sinyali de değişir</div>
            </div>
            <div>
              <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">O GÜNKÜ FİYAT</label>
              <input id="tezGuncFiyat" type="number" step="0.01" style="width:100%;box-sizing:border-box;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:8px 10px;border-radius:6px;font-size:13px;font-family:'JetBrains Mono',monospace;" placeholder="opsiyonel"/>
            </div>
          </div>

          <div style="margin-bottom:12px;">
            <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">BAŞLIK</label>
            <input id="tezGuncBaslik" style="width:100%;box-sizing:border-box;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:8px 10px;border-radius:6px;font-size:13px;" placeholder="2025/Q3 bilançosu: marj beklentinin üzerinde"/>
          </div>

          <div style="margin-bottom:12px;">
            <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">AÇIKLAMA (HTML destekler)</label>
            <textarea id="tezGuncIcerik" rows="6" style="width:100%;box-sizing:border-box;background:#13182a;border:1px solid rgba(255,255,255,0.1);color:#ffffff;padding:10px 12px;border-radius:6px;font-size:12px;resize:vertical;font-family:'JetBrains Mono',monospace;line-height:1.7;white-space:pre-wrap;word-break:break-word;" placeholder="Gelişmenin teze etkisi..."></textarea>
          </div>

          <div style="margin-bottom:12px;">
            <label style="font-size:10px;color:#5d6675;display:block;margin-bottom:4px;letter-spacing:1px;">GÜNCELLEME GÖRSELİ</label>
            <div style="display:flex;gap:8px;align-items:center;">
              <input type="file" id="tezGuncGorselFile" accept="image/*" style="display:none;" onchange="tezGuncGorselOnizle(this)"/>
              <button onclick="document.getElementById('tezGuncGorselFile').click()" style="background:rgba(194,173,132,0.1);border:1px solid rgba(194,173,132,0.3);color:#c2ad84;padding:8px 14px;border-radius:6px;cursor:pointer;font-size:12px;white-space:nowrap;">📁 Görsel Seç</button>
              <span id="tezGuncGorselDurum" style="font-size:11px;color:#5d6675;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Henüz seçilmedi</span>
            </div>
            <div id="tezGuncGorselWrap" style="margin-top:8px;display:none;">
              <img id="tezGuncGorselPreview" style="height:60px;border-radius:4px;border:1px solid rgba(255,255,255,0.1);object-fit:cover;"/>
              <button onclick="tezGuncGorselTemizle()" style="background:none;border:none;color:#f05252;cursor:pointer;font-size:11px;margin-left:8px;">✕ Kaldır</button>
            </div>
            <input type="hidden" id="tezGuncGorselMevcut"/>
            <div style="font-size:9px;color:#3a4150;margin-top:5px;">Ana sayfadaki "GÜNCELLEME YAYINDA" kartı bu görseli kullanır. Boş bırakırsan tezin kapak görseli kullanılır. Kapak görseliyle aynı oran (16:6) iyi durur.</div>
          </div>

          <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
              <input type="checkbox" id="tezGuncYayinda" checked style="width:14px;height:14px;"/>
              <span style="font-size:12px;color:#ffffff;">Yayında</span>
            </label>
          </div>

          <div style="display:flex;gap:8px;">
            <button onclick="tezGuncKaydet()" style="background:#c2ad84;border:none;color:#fff;padding:9px 20px;border-radius:6px;cursor:pointer;font-size:13px;font-weight:600;">Kaydet</button>
            <button onclick="tezGuncFormKapat()" style="background:none;border:1px solid rgba(255,255,255,0.15);color:#8a93a3;padding:9px 18px;border-radius:6px;cursor:pointer;font-size:13px;">Vazgeç</button>
            <span id="tezGuncDurum" style="font-size:12px;color:#5d6675;align-self:center;margin-left:4px;"></span>
          </div>
        </div>
      </div><!-- /tezGuncArea -->

      </div><!-- /scrollable body -->
    </div>
  `;

  document.body.appendChild(modal);
  await tezListeYukle();
}

// Kapak görseli dosya seçilince önizleme
function tezKapakOnizle(input) {
  const file = input.files[0];
  if (!file) return;
  const durum = document.getElementById('tezKapakDurum');
  const wrap  = document.getElementById('tezKapakPreviewWrap');
  const img   = document.getElementById('tezKapakPreview');
  durum.textContent = file.name;
  durum.style.color = '#22c55e';
  const reader = new FileReader();
  reader.onload = e => {
    img.src = e.target.result;
    wrap.style.display = 'block';
  };
  reader.readAsDataURL(file);
}

function tezKapakTemizle() {
  document.getElementById('tezKapakFile').value = '';
  document.getElementById('tezKapakDurum').textContent = 'Henüz seçilmedi';
  document.getElementById('tezKapakDurum').style.color = '#5d6675';
  document.getElementById('tezKapakPreviewWrap').style.display = 'none';
  document.getElementById('tezKapakMevcut').value = '';
  _tezKapakUrl = null;
}

// \n karakterlerini içerikten temizle
function tezIcerikTemizle() {
  const ta = document.getElementById('tezIcerik');
  if (!ta) return;
  // Literal \n string'ini gerçek newline'a çevir, sonra çift boş satırları tek'e indir
  ta.value = ta.value
    .replace(/\\n\\n/g, '\n\n')
    .replace(/\\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  showToast('✓ \\n karakterleri temizlendi');
}

// Kapak görselini upload et, URL döndür
async function tezKapakUpload() {
  const input = document.getElementById('tezKapakFile');
  const file  = input?.files[0];
  if (!file) return null; // yeni dosya yoksa null dön

  const durum = document.getElementById('tezKaydetDurum');
  if (durum) durum.textContent = 'Görsel yükleniyor...';

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async e => {
      try {
        const r = await fetch('/api/tez-admin?action=upload_image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + _tezSecret },
          body: JSON.stringify({ filename: file.name, base64: e.target.result })
        });
        const d = await r.json();
        if (d.url) resolve(d.url);
        else reject(new Error(d.error || 'Upload başarısız'));
      } catch(err) {
        reject(err);
      }
    };
    reader.readAsDataURL(file);
  });
}

async function tezListeYukle() {
  document.getElementById('tezFormArea').style.display = 'none';
  const guncArea = document.getElementById('tezGuncArea');
  if (guncArea) guncArea.style.display = 'none';
  document.getElementById('tezListeArea').style.display = 'block';
  const el = document.getElementById('tezListeIcerik');
  el.innerHTML = 'Yukleniyor...';

  try {
    const r = await fetch('/api/tez-admin', {
      headers: { Authorization: 'Bearer ' + _tezSecret }
    });
    const tezler = await r.json();

    if (!Array.isArray(tezler) || !tezler.length) {
      el.innerHTML = '<div style="color:#3a4150;font-size:12px;">Henuz tez yok.</div>';
      return;
    }

    // ID→nesne haritası — onclick'te JSON.stringify kullanmamak için
    _tezMap = {};
    tezler.forEach(t => { _tezMap[t.id] = t; });

    el.innerHTML = tezler.map(t => {
      const baslik = (t.baslik || '').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      const ticker = (t.ticker || '').replace(/</g,'&lt;');
      return `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;background:#13182a;border-radius:6px;margin-bottom:6px;border:1px solid rgba(255,255,255,0.06);gap:8px;">
        <div style="flex:1;min-width:0;overflow:hidden;">
          <div style="font-size:13px;color:#ffffff;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${baslik}</div>
          <div style="margin-top:3px;display:flex;align-items:center;gap:6px;">
            ${t.ticker ? `<span style="font-size:10px;color:#c2ad84;font-family:'JetBrains Mono',monospace;">${ticker}</span>` : ''}
            <span style="font-size:9px;color:#8a93a3;border:1px solid rgba(255,255,255,0.12);padding:1px 6px;border-radius:3px;">${t.kategori === 'arastirma' ? '🔬 Araştırma' : t.kategori === 'haber' ? '📰 Haber' : '📊 Tez'}</span>
            <span style="font-size:10px;color:${t.yayinda ? '#22c55e' : '#5d6675'};">${t.yayinda ? '● Yayında' : '○ Taslak'}</span>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0;">
          <button onclick="tezGuncAc(${t.id})" title="Güncellemeler (pozisyon geçmişi)" style="background:rgba(138,147,163,0.08);border:1px solid rgba(255,255,255,0.12);color:#8a93a3;font-size:11px;padding:5px 10px;border-radius:4px;cursor:pointer;white-space:nowrap;">🕒 Güncelleme</button>
          <button onclick="tezFormAcId(${t.id})" style="background:rgba(194,173,132,0.1);border:1px solid rgba(194,173,132,0.2);color:#c2ad84;font-size:11px;padding:5px 12px;border-radius:4px;cursor:pointer;white-space:nowrap;">✏ Düzenle</button>
          <button onclick="tezSilDogrudan(${t.id})" style="background:none;border:1px solid rgba(168,116,106,0.3);color:#f05252;font-size:11px;padding:5px 10px;border-radius:4px;cursor:pointer;">✕</button>
        </div>
      </div>`;
    }).join('');
  } catch(e) {
    el.innerHTML = '<div style="color:#f05252;font-size:12px;">Hata: ' + e.message + '</div>';
  }
}

let _tezMap = {};

function tezFormAcId(id) {
  const tez = _tezMap[id];
  if (tez) tezFormAc(tez);
}

function tezFormAc(tez) {
  document.getElementById('tezListeArea').style.display = 'none';
  const _guncArea = document.getElementById('tezGuncArea');
  if (_guncArea) _guncArea.style.display = 'none';
  document.getElementById('tezFormArea').style.display = 'block';
  _tezKapakUrl = null;

  // Kapak alanını sıfırla
  const kapakFile  = document.getElementById('tezKapakFile');
  const kapakDurum = document.getElementById('tezKapakDurum');
  const kapakWrap  = document.getElementById('tezKapakPreviewWrap');
  const kapakImg   = document.getElementById('tezKapakPreview');
  const kapakMevcut= document.getElementById('tezKapakMevcut');
  if (kapakFile)   kapakFile.value = '';
  if (kapakWrap)   kapakWrap.style.display = 'none';

  if (tez) {
    document.getElementById('tezFormBaslik').textContent = 'TEZ DÜZENLE';
    document.getElementById('tezFormId').value    = tez.id;
    document.getElementById('tezBaslik').value    = tez.baslik || '';
    document.getElementById('tezTicker').value    = tez.ticker || '';
    document.getElementById('tezSinyal').value    = tez.sinyal || '';
    document.getElementById('tezOzet').value      = tez.ozet || '';
    const _knEl = document.getElementById('tezKontrol');
    if (_knEl) _knEl.value = tez.kontrol_noktasi || '';
    _tezKontrolVardi = !!(tez.kontrol_noktasi && String(tez.kontrol_noktasi).trim());
    document.getElementById('tezIcerik').value    = tez.icerik || '';
    document.getElementById('tezYayinda').checked = tez.yayinda || false;
    const _katE = tez.kategori || 'tez';
    const _kElE = document.querySelector('input[name="tezKategori"][value="' + _katE + '"]');
    if (_kElE) _kElE.checked = true;
    const _mEl = document.getElementById('tezMaliyet');
    if (_mEl) _mEl.value = tez.maliyet_fiyat != null ? tez.maliyet_fiyat : '';
    const _eEl = document.getElementById('tezExchange');
    if (_eEl) _eEl.value = tez.exchange || 'BIST';
    const _dEl = document.getElementById('tezOlusturma');
    if (_dEl && tez.olusturma) _dEl.value = tez.olusturma.split('T')[0];
    document.getElementById('tezSilBtn').style.display = 'inline-block';

    // Mevcut kapak görseli varsa göster
    if (tez.kapak_gorseli) {
      _tezKapakUrl = tez.kapak_gorseli;
      if (kapakMevcut)  kapakMevcut.value = tez.kapak_gorseli;
      if (kapakDurum)   { kapakDurum.textContent = 'Mevcut görsel'; kapakDurum.style.color = '#22c55e'; }
      if (kapakImg)     kapakImg.src = tez.kapak_gorseli;
      if (kapakWrap)    kapakWrap.style.display = 'block';
    } else {
      if (kapakDurum)   { kapakDurum.textContent = 'Henüz seçilmedi'; kapakDurum.style.color = '#5d6675'; }
      if (kapakMevcut)  kapakMevcut.value = '';
    }
  } else {
    document.getElementById('tezFormBaslik').textContent = 'YENİ TEZ';
    document.getElementById('tezFormId').value    = '';
    document.getElementById('tezBaslik').value    = '';
    document.getElementById('tezTicker').value    = '';
    document.getElementById('tezSinyal').value    = '';
    document.getElementById('tezOzet').value      = '';
    const _knElN = document.getElementById('tezKontrol');
    if (_knElN) _knElN.value = '';
    _tezKontrolVardi = false;
    document.getElementById('tezIcerik').value    = '';
    document.getElementById('tezYayinda').checked = false;
    const _kElN = document.querySelector('input[name="tezKategori"][value="tez"]');
    if (_kElN) _kElN.checked = true;
    const _mElY = document.getElementById('tezMaliyet'); if(_mElY) _mElY.value = '';
    const _eElY = document.getElementById('tezExchange'); if(_eElY) _eElY.value = 'BIST';
    const _dElY = document.getElementById('tezOlusturma'); if(_dElY) _dElY.value = '';
    document.getElementById('tezSilBtn').style.display = 'none';
    if (kapakDurum)  { kapakDurum.textContent = 'Henüz seçilmedi'; kapakDurum.style.color = '#5d6675'; }
    if (kapakMevcut) kapakMevcut.value = '';
  }
}

async function tezKaydet() {
  const id     = document.getElementById('tezFormId').value;
  const durum  = document.getElementById('tezKaydetDurum');
  if (durum) durum.textContent = '';

  // Kapak görseli — önce yeni dosya seçili mi kontrol et
  let kapakUrl = _tezKapakUrl || document.getElementById('tezKapakMevcut')?.value || null;
  const kapakFile = document.getElementById('tezKapakFile');
  if (kapakFile?.files[0]) {
    try {
      kapakUrl = await tezKapakUpload();
      _tezKapakUrl = kapakUrl;
      if (durum) durum.textContent = '';
    } catch(e) {
      showToast('Görsel yüklenemedi: ' + e.message);
      if (durum) durum.textContent = '';
      return;
    }
  }

  const _maliyetVal = document.getElementById('tezMaliyet')?.value || '';
  const _exchangeVal = document.getElementById('tezExchange')?.value || 'BIST';
  const _tarihVal    = document.getElementById('tezOlusturma')?.value || '';

  const body = {
    baslik:        document.getElementById('tezBaslik').value,
    ticker:        document.getElementById('tezTicker').value?.toUpperCase() || null,
    sinyal:        document.getElementById('tezSinyal').value || null,
    kapak_gorseli: kapakUrl || null,
    ozet:          document.getElementById('tezOzet').value || null,
    icerik:        document.getElementById('tezIcerik').value || null,
    yayinda:       document.getElementById('tezYayinda').checked,
    maliyet_fiyat: _maliyetVal !== '' ? parseFloat(_maliyetVal) : null,
    exchange:      _exchangeVal,
    kategori:      document.querySelector('input[name="tezKategori"]:checked')?.value || 'tez',
  };

  const _knVal = (document.getElementById('tezKontrol')?.value || '').trim();
  if (_knVal || _tezKontrolVardi) body.kontrol_noktasi = _knVal || null;

  if (!body.baslik) { showToast('Başlık zorunlu'); return; }

  // Manuel tarih override (sadece yeni tez)
  if (!id && _tarihVal) {
    body.olusturma = new Date(_tarihVal + 'T12:00:00').toISOString();
  }

  try {
    if (id) {
      body.id = parseInt(id);
      await fetch('/api/tez-admin', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + _tezSecret },
        body: JSON.stringify(body)
      });
      showToast('✓ Tez güncellendi');
    } else {
      await fetch('/api/tez-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + _tezSecret },
        body: JSON.stringify(body)
      });
      showToast('✓ Tez oluşturuldu');
    }
    tezListeYukle();
  } catch(e) {
    showToast('Hata: ' + e.message);
  }
}

async function tezSilDogrudan(id) {
  if (!id || !confirm('Bu tez silinsin mi?')) return;
  try {
    await fetch('/api/tez-admin', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + _tezSecret },
      body: JSON.stringify({ id: parseInt(id) })
    });
    showToast('Tez silindi');
    tezListeYukle();
  } catch(e) {
    showToast('Hata: ' + e.message);
  }
}

async function tezSil() {
  const id = document.getElementById('tezFormId').value;
  if (!id || !confirm('Bu tez silinsin mi?')) return;
  try {
    await fetch('/api/tez-admin', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + _tezSecret },
      body: JSON.stringify({ id: parseInt(id) })
    });
    showToast('Tez silindi');
    tezListeYukle();
  } catch(e) {
    showToast('Hata: ' + e.message);
  }
}

// ── TEZ GÜNCELLEMELERİ (pozisyon geçmişi) ────────────────────────

let _guncTezId = null;
let _guncMap   = {};

const GUNC_ETIKET = {
  bilanco:  '📊 Bilanço',
  haber:    '📰 Haber',
  revizyon: '✎ Revizyon',
  fiyat:    '📈 Fiyat',
  kapanis:  '🏁 Kapanış',
  not:      '• Not',
};

function _gEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function _gTarih(s) {
  if (!s) return '';
  const d = new Date(s);
  return isNaN(d) ? '' : d.toLocaleDateString('tr-TR', { day:'numeric', month:'long', year:'numeric' });
}

// Bir tezin güncelleme panelini aç
async function tezGuncAc(tezId) {
  _guncTezId = tezId;
  document.getElementById('tezListeArea').style.display = 'none';
  document.getElementById('tezFormArea').style.display  = 'none';
  document.getElementById('tezGuncArea').style.display  = 'block';
  document.getElementById('tezGuncForm').style.display  = 'none';

  const tez = _tezMap[tezId];
  const bas = document.getElementById('tezGuncTezBaslik');
  if (bas) bas.innerHTML = tez
    ? `${tez.ticker ? `<span style="color:#c2ad84;font-family:'JetBrains Mono',monospace;font-size:12px;margin-right:8px;">${_gEsc(tez.ticker)}</span>` : ''}${_gEsc(tez.baslik || '')}`
    : '';

  await tezGuncListeYukle();
}

async function tezGuncListeYukle() {
  const el = document.getElementById('tezGuncListe');
  if (!el || !_guncTezId) return;
  el.innerHTML = 'Yükleniyor...';
  try {
    const r = await fetch('/api/tez-admin?entity=guncelleme&tez_id=' + encodeURIComponent(_guncTezId), {
      headers: { Authorization: 'Bearer ' + _tezSecret }
    });
    const list = await r.json();
    if (!Array.isArray(list)) throw new Error(list?.error || 'Liste alınamadı');

    _guncMap = {};
    list.forEach(g => { _guncMap[g.id] = g; });

    if (!list.length) {
      el.innerHTML = '<div style="color:#3a4150;font-size:12px;">Henüz güncelleme yok. Yeni bilanço, haber ya da tez revizyonu geldikçe buraya ekle.</div>';
      return;
    }

    el.innerHTML = list.map(g => `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;padding:10px 12px;background:#13182a;border-radius:6px;margin-bottom:6px;border:1px solid rgba(255,255,255,0.06);gap:8px;">
        <div style="flex:1;min-width:0;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:3px;">
            <span style="font-size:10px;color:#8a93a3;font-family:'JetBrains Mono',monospace;">${_gEsc(_gTarih(g.tarih))}</span>
            <span style="font-size:9px;color:#8a93a3;border:1px solid rgba(255,255,255,0.12);padding:1px 6px;border-radius:3px;">${_gEsc(GUNC_ETIKET[g.tur] || GUNC_ETIKET.not)}</span>
            ${g.sinyal ? `<span style="font-size:9px;color:#c2ad84;border:1px solid rgba(194,173,132,0.3);padding:1px 6px;border-radius:3px;">→ ${_gEsc(g.sinyal)}</span>` : ''}
            ${g.fiyat != null ? `<span style="font-size:10px;color:#5d6675;font-family:'JetBrains Mono',monospace;">${_gEsc(g.fiyat)}</span>` : ''}
            ${g.gorsel ? '<span title="Görseli var" style="font-size:10px;">🖼</span>' : ''}
            <span style="font-size:10px;color:${g.yayinda ? '#22c55e' : '#5d6675'};">${g.yayinda ? '● Yayında' : '○ Taslak'}</span>
          </div>
          <div style="font-size:13px;color:#ffffff;font-weight:500;word-break:break-word;">${_gEsc(g.baslik)}</div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0;">
          <button onclick="tezGuncFormAcId(${g.id})" style="background:rgba(194,173,132,0.1);border:1px solid rgba(194,173,132,0.2);color:#c2ad84;font-size:11px;padding:5px 12px;border-radius:4px;cursor:pointer;">✏</button>
          <button onclick="tezGuncSil(${g.id})" style="background:none;border:1px solid rgba(168,116,106,0.3);color:#f05252;font-size:11px;padding:5px 10px;border-radius:4px;cursor:pointer;">✕</button>
        </div>
      </div>`).join('');
  } catch(e) {
    el.innerHTML = '<div style="color:#f05252;font-size:12px;">Hata: ' + _gEsc(e.message) + '</div>';
  }
}

function tezGuncFormAcId(id) {
  tezGuncFormAc(_guncMap[id] || null);
}

// ── Güncelleme görseli: önizleme / temizle / upload ──
function tezGuncGorselOnizle(input) {
  const file = input.files[0];
  if (!file) return;
  const durum = document.getElementById('tezGuncGorselDurum');
  const wrap  = document.getElementById('tezGuncGorselWrap');
  const img   = document.getElementById('tezGuncGorselPreview');
  durum.textContent = file.name;
  durum.style.color = '#22c55e';
  const reader = new FileReader();
  reader.onload = e => { img.src = e.target.result; wrap.style.display = 'block'; };
  reader.readAsDataURL(file);
}

function tezGuncGorselTemizle() {
  document.getElementById('tezGuncGorselFile').value = '';
  const durum = document.getElementById('tezGuncGorselDurum');
  durum.textContent = 'Henüz seçilmedi';
  durum.style.color = '#5d6675';
  document.getElementById('tezGuncGorselWrap').style.display = 'none';
  document.getElementById('tezGuncGorselMevcut').value = '';
}

// Tez kapağıyla aynı ucu kullanır — /api/tez-admin?action=upload_image
async function tezGuncGorselUpload() {
  const input = document.getElementById('tezGuncGorselFile');
  const file  = input?.files[0];
  if (!file) return null;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async e => {
      try {
        const r = await fetch('/api/tez-admin?action=upload_image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + _tezSecret },
          body: JSON.stringify({ filename: 'guncelleme-' + file.name, base64: e.target.result })
        });
        const d = await r.json();
        if (d.url) resolve(d.url); else reject(new Error(d.error || 'Upload başarısız'));
      } catch(err) { reject(err); }
    };
    reader.readAsDataURL(file);
  });
}

function tezGuncFormAc(g) {
  const form = document.getElementById('tezGuncForm');
  if (!form) return;
  form.style.display = 'block';
  document.getElementById('tezGuncFormBaslik').textContent = g ? 'GÜNCELLEMEYİ DÜZENLE' : 'YENİ GÜNCELLEME';
  document.getElementById('tezGuncId').value      = g ? g.id : '';
  document.getElementById('tezGuncTarih').value   = g && g.tarih ? g.tarih.split('T')[0] : new Date().toISOString().split('T')[0];
  document.getElementById('tezGuncTur').value     = g ? (g.tur || 'not') : 'not';
  document.getElementById('tezGuncSinyal').value  = g && g.sinyal ? g.sinyal : '';
  document.getElementById('tezGuncFiyat').value   = g && g.fiyat != null ? g.fiyat : '';
  document.getElementById('tezGuncBaslik').value  = g ? (g.baslik || '') : '';
  document.getElementById('tezGuncIcerik').value  = g ? (g.icerik || '') : '';
  document.getElementById('tezGuncYayinda').checked = g ? !!g.yayinda : true;
  document.getElementById('tezGuncDurum').textContent = '';

  // Görsel alanını doldur / sıfırla
  const gFile  = document.getElementById('tezGuncGorselFile');
  const gDurum = document.getElementById('tezGuncGorselDurum');
  const gWrap  = document.getElementById('tezGuncGorselWrap');
  const gImg   = document.getElementById('tezGuncGorselPreview');
  const gMev   = document.getElementById('tezGuncGorselMevcut');
  if (gFile) gFile.value = '';
  if (g && g.gorsel) {
    if (gMev)   gMev.value = g.gorsel;
    if (gImg)   gImg.src = g.gorsel;
    if (gWrap)  gWrap.style.display = 'block';
    if (gDurum) { gDurum.textContent = 'Mevcut görsel'; gDurum.style.color = '#22c55e'; }
  } else {
    if (gMev)   gMev.value = '';
    if (gWrap)  gWrap.style.display = 'none';
    if (gDurum) { gDurum.textContent = 'Henüz seçilmedi'; gDurum.style.color = '#5d6675'; }
  }

  form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function tezGuncFormKapat() {
  const form = document.getElementById('tezGuncForm');
  if (form) form.style.display = 'none';
}

async function tezGuncKaydet() {
  if (!_guncTezId) return;
  const id     = document.getElementById('tezGuncId').value;
  const durum  = document.getElementById('tezGuncDurum');
  const baslik = document.getElementById('tezGuncBaslik').value.trim();
  if (!baslik) { showToast('Başlık zorunlu'); return; }

  const tarihVal = document.getElementById('tezGuncTarih').value;
  const fiyatVal = document.getElementById('tezGuncFiyat').value;

  // Yeni görsel seçildiyse önce yükle
  let gorselUrl = document.getElementById('tezGuncGorselMevcut')?.value || null;
  if (document.getElementById('tezGuncGorselFile')?.files[0]) {
    if (durum) durum.textContent = 'Görsel yükleniyor...';
    try {
      gorselUrl = await tezGuncGorselUpload();
    } catch(e) {
      if (durum) durum.textContent = '';
      showToast('Görsel yüklenemedi: ' + e.message, 'error');
      return;
    }
  }

  const body = {
    tez_id:  parseInt(_guncTezId, 10),
    baslik,
    icerik:  document.getElementById('tezGuncIcerik').value || null,
    gorsel:  gorselUrl || null,
    tur:     document.getElementById('tezGuncTur').value || 'not',
    sinyal:  document.getElementById('tezGuncSinyal').value || null,
    fiyat:   fiyatVal !== '' ? parseFloat(fiyatVal) : null,
    yayinda: document.getElementById('tezGuncYayinda').checked,
    tarih:   tarihVal ? new Date(tarihVal + 'T12:00:00').toISOString() : new Date().toISOString(),
  };

  if (durum) durum.textContent = 'Kaydediliyor...';
  try {
    if (id) body.id = parseInt(id, 10);
    const r = await fetch('/api/tez-admin?entity=guncelleme', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + _tezSecret },
      body: JSON.stringify(body)
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d?.error || 'Kayıt başarısız');
    if (durum) durum.textContent = '';
    showToast(id ? '✓ Güncelleme kaydedildi' : '✓ Güncelleme eklendi');
    tezGuncFormKapat();
    await tezGuncListeYukle();
  } catch(e) {
    if (durum) durum.textContent = '';
    showToast('Hata: ' + e.message, 'error');
  }
}

async function tezGuncSil(id) {
  if (!id || !confirm('Bu güncelleme silinsin mi?')) return;
  try {
    await fetch('/api/tez-admin?entity=guncelleme', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + _tezSecret },
      body: JSON.stringify({ id: parseInt(id, 10) })
    });
    showToast('Güncelleme silindi');
    await tezGuncListeYukle();
  } catch(e) {
    showToast('Hata: ' + e.message, 'error');
  }
}

/* ── GÖMÜLÜ GÖRSEL GÖÇÜ ────────────────────────────────────────────
   Yazı gövdeleri tam HTML belgesi olarak yapıştırılıyor ve görseller
   base64 olarak gövdenin içine gömülü geliyor. Ölçüm (27 Kasım 2026):
   beş tezde 2,07 MB — yazı içeriğinin %78'i. Copart tek başına 741 KB,
   681'i gömülü görsel.

   Bu düğme api/tez-admin?action=gomulu_goc ucunu çağırıyor. Uç 5'erli
   partiler hâlinde çalışıyor (gövdeler 700 KB'a kadar çıkıyor, fonksiyonun
   60 sn sınırı var), o yüzden burada "kalan" sıfırlanana kadar döngüyle
   tekrar çağrılıyor. Sonsuz döngüye karşı 20 tur sınırı var.

   Kaydetme yolları artık gömülü görseli kendiliğinden taşıyor; bu düğme
   ESKİ kayıtlar için. Tekrar çalıştırmak güvenli: dosya adı görselin
   SHA-256'sı, taşınmış yazıda eşleşecek base64 kalmıyor. */
async function gomuluGoc(kuru) {
  const secret = _tezSecret || _adminSecret || prompt('Admin şifresi:');
  if (!secret) return;
  _tezSecret = secret;

  const durum = document.getElementById('gomuluGocDurum');
  const yaz = (s) => { if (durum) durum.textContent = s; };
  yaz(kuru ? 'Taranıyor…' : 'Taşınıyor…');

  let tur = 0, toplamTasinan = 0, toplamKazancKB = 0;
  const satirlar = [];

  try {
    while (tur < 20) {
      tur++;
      const r = await fetch('/api/tez-admin?action=gomulu_goc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + secret },
        body: JSON.stringify({ kuru: !!kuru })
      });
      const d = await r.json();
      if (!r.ok || d.error) throw new Error(d.error || ('HTTP ' + r.status));

      (d.rapor || []).forEach(x => {
        if (x.hata) { satirlar.push('  ✗ id ' + x.id + ' — ' + String(x.hata).slice(0, 80)); return; }
        toplamTasinan += x.tasinanGorsel || 0;
        satirlar.push('  ' + (x.yazildi || kuru ? '✓' : '·') + ' ' + x.baslik
          + ' — ' + x.tasinanGorsel + ' görsel, ' + x.oncekiKB + ' KB → ' + x.sonrakiKB + ' KB');
      });
      toplamKazancKB += d.kazanilanKB || 0;
      yaz((kuru ? 'KURU ÇALIŞTIRMA\n' : 'TAŞIMA\n') + satirlar.join('\n')
        + '\n\nkalan: ' + d.kalan);

      // Kuru çalıştırmada hiçbir şey yazılmıyor, yani "kalan" hiç
      // azalmıyor — ilk turdan sonra durmak gerekiyor, yoksa döngü
      // aynı beş kaydı tekrar tekrar tarar.
      if (kuru || !d.kalan) break;
    }

    yaz((kuru ? 'KURU ÇALIŞTIRMA (hiçbir şey değişmedi)\n' : 'TAŞIMA TAMAM\n')
      + satirlar.join('\n')
      + '\n\nToplam: ' + toplamTasinan + ' görsel, ' + toplamKazancKB + ' KB kazanç'
      + (kuru ? '\n\n"Görselleri taşı" ile uygula.' : ''));
  } catch (e) {
    yaz('✗ Hata: ' + e.message);
  }
}


/* ── PORTFÖY YAPISI (admin) ─────────────────────────────────────────
   Uç: /api/tez-admin?entity=portfoy (Bearer ADMIN_SECRET). Tam veri
   buradan geliyor: swing, kapanmış pozisyonlar ve para alanları dahil.
   Herkese açık /portfoy sayfası AYRI uçtan (pub=1) okuyor ve ayıklama
   orada, sunucuda yapılıyor; buradaki "görünür" kutuları yalnızca o
   bayrağı yazıyor.

   Tavan uyarısı bilinçli olarak "SAT" demiyor: çerçevede ağırlık tek
   başına satış sebebi değil, yalnızca yeni paranın yönünü belirliyor.
   Swing'e çerçeve kuralları uygulanmıyor. */
let _pf = null;
const PF_SINIF_AD   = { cekirdek: 'Çekirdek', firsat: 'Fırsat', tematik: 'Tematik', swing: 'Swing' };
const PF_TAVAN_SINIF = { cekirdek: 0.30, firsat: 0.10 };          // tematik: kendi tavanı (vars. %5)
const PF_TAVAN_KOVA  = { turkiye: 0.10, saglik: 0.25 };           // diğer kovalar: faktör tavanı
const PF_TAVAN_FAKTOR = 0.40;
const PF_KOVA_ONERI  = ['AI', 'saglik', 'odeme_veri', 'turkiye', 'yazilim', 'kritik_mineral', 'hizmet_sanayi'];
function pfBugun() { return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }); }
// Bant/seviye alanı elle değişince "seviyeler güncellendi" tarihi bugüne çekilir (sunucu da yapıyor)
function pfSeviyeDegisti() {
  const t = document.querySelector('#pfForm [name="seviye_guncelleme"]');
  if (t) t.value = pfBugun();
}

function pfEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function pfSecret() {
  const s = _tezSecret || _adminSecret || prompt('Admin şifresi:');
  if (s) _tezSecret = s;
  return s;
}
async function pfIstek(method, govde) {
  const s = pfSecret();
  if (!s) throw new Error('şifre girilmedi');
  const r = await fetch('/api/tez-admin?entity=portfoy', {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s },
    body: govde ? JSON.stringify(govde) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401) _tezSecret = null;
    const detay = d && d.detail ? ' — ' + (typeof d.detail === 'string' ? d.detail : JSON.stringify(d.detail)).slice(0, 180) : '';
    throw new Error(((d && d.error) || ('HTTP ' + r.status)) + detay);
  }
  return d;
}

async function loadPortfoyAdmin() {
  const durum = document.getElementById('pfDurum');
  const yaz = s => { if (durum) durum.textContent = s; };
  yaz('Yükleniyor… (fiyatlar canlı çekiliyor)');
  try {
    _pf = await pfIstek('GET');
    pfCiz();
    yaz(`${_pf.pozisyonlar.length} pozisyon · ${_pf.kalite.length} kalite ismi · USDTRY ${_pf.usdtry ? _pf.usdtry.toFixed(2) : '—'} · ağırlık açık pozisyonların toplamına göre, nakit hariç`);
  } catch (e) {
    yaz('⚠ ' + e.message);
  }
}

/* Tavan kontrolü → pozisyon id'si başına uyarı listesi */
function pfUyarilar(poz) {
  const acik = poz.filter(p => p.durum === 'acik' && p.sinif !== 'swing' && p.agirlik != null);
  const kovaTop = {};
  acik.forEach(p => { if (p.kova) kovaTop[p.kova] = (kovaTop[p.kova] || 0) + p.agirlik; });
  const u = {};
  acik.forEach(p => {
    const m = [];
    // Pozisyona özel tavan (ör. NVDA %7,5) sınıf tavanından önce gelir
    const ozel = Number((p.sinif_veri || {}).tavan);
    const tavan = ozel > 0 ? ozel / 100
      : p.sinif === 'tematik' ? 0.05 : PF_TAVAN_SINIF[p.sinif];
    if (tavan && p.agirlik > tavan) m.push(`${PF_SINIF_AD[p.sinif]} tavanı %${+(tavan * 100).toFixed(1)} aşıldı (%${(p.agirlik * 100).toFixed(1)})`);
    if (p.kova) {
      const kt = PF_TAVAN_KOVA[p.kova] ?? PF_TAVAN_FAKTOR;
      if (kovaTop[p.kova] > kt) m.push(`${p.kova} kovası %${(kovaTop[p.kova] * 100).toFixed(1)} > tavan %${Math.round(kt * 100)}`);
    }
    if (m.length) u[p.id] = m;
  });
  return u;
}

function pfFmt(x, para) {
  if (x == null || x === '' || isNaN(x)) return '—';
  const n = Number(x);
  return (para === 'TRY' ? '₺' : '$') + n.toLocaleString('tr-TR', { maximumFractionDigits: n >= 1000 ? 0 : 2 });
}
function pfPct(x) { return (x == null || isNaN(x)) ? '—' : '%' + (x * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 }); }

/* Bağlı tez yayından kalktı / kapandı / silindiyse: pozisyon /portfoy'da
   gizli (kalite satırında yalnızca tez bağlantısı düşüyor). Sunucu söylüyor. */
const PF_TEZ_DURUM_AD = { yayinda_degil: 'tez yayında değil', kapandi: 'tez kapandı', silindi: 'tez silindi' };
function pfTezEtiketi(x, kalite) {
  const ad = PF_TEZ_DURUM_AD[x.tez_durumu];
  if (!ad) return '';
  return ` <span class="pf-uyari" title="Bağlı tez (#${pfEsc(x.tez_id)}) ${ad}. ${kalite ? 'Kart sitede kalıyor ama teze gitmiyor.' : 'Pozisyon /portfoy sayfasında gösterilmiyor; tez yeniden yayına alınırsa geri gelir.'}">${ad[0].toUpperCase() + ad.slice(1)} · ${kalite ? 'bağ gizli' : 'sitede gizli'}</span>`;
}

function pfCiz() {
  const kok = document.getElementById('pfListe');
  if (!kok || !_pf) return;
  const uy = pfUyarilar(_pf.pozisyonlar);

  const pozSatir = p => {
    const sv = p.sinif_veri || {};
    const uyari = uy[p.id] ? `<span class="pf-uyari" title="${pfEsc(uy[p.id].join(' · '))}">Yeni para buraya gitmez</span>` : '';
    const s = p.seviye || {};   // pozisyonun para biriminde (dolar bazlı BIST'te güncel kurla TL)
    const k1 = s.satis_1 == null ? null
      : pfFmt(s.satis_1, p.para) + (s.satis_1_ust != null && s.satis_1_ust !== s.satis_1 ? '–' + pfFmt(s.satis_1_ust, p.para).slice(1) : '');
    const satis = p.sinif === 'firsat'
      ? (k1 == null && s.satis_2 == null ? '<span style="opacity:.6">Hesaplanacak</span>'
        : `${k1 || '—'} <span style="opacity:.6">(${pfPct(p.uzaklik_1)})</span> / ${pfFmt(s.satis_2, p.para)}${p.kur_bazli ? ' <span style="opacity:.6" title="Seviyeler dolar bazlı, TL güncel kurla">$-bazlı</span>' : ''}`)
      : p.sinif === 'swing' ? `G ${pfFmt(sv.giris, p.para)} · S ${pfFmt(sv.stop, p.para)} · H ${pfFmt(sv.hedef, p.para)}` : '—';
    const donuk = sv.donduruldu ? ' <span title="' + pfEsc(sv.donduruldu_not || '') + '">❄</span>' : '';
    return `<tr style="${p.durum === 'kapali' ? 'opacity:.5' : ''}">
      <td><b class="admin-email">${pfEsc(p.ticker)}</b> <span style="opacity:.6">${pfEsc(p.piyasa)}</span>${donuk}${pfTezEtiketi(p)}</td>
      <td>${pfEsc(PF_SINIF_AD[p.sinif] || p.sinif)}${p.durum === 'kapali' ? ' · kapalı' : ''}</td>
      <td>${pfEsc(p.kova || '—')}</td>
      <td>${p.adet != null ? Number(p.adet).toLocaleString('tr-TR') : '—'}</td>
      <td>${pfFmt(p.maliyet, p.para)}</td>
      <td>${pfFmt(p.fiyat, p.para)}${p.fiyat_kaynak === 'elle' ? ' <span title="Canlı fiyat alınamadı, elle girilen kullanılıyor" style="opacity:.6">(elle)</span>' : ''}</td>
      <td>${pfPct(p.agirlik)} ${uyari}</td>
      <td>${satis}</td>
      <td style="white-space:nowrap"><button class="admin-refresh" onclick="pfFormAc('pozisyon',${p.id})">Düzenle</button>
        <button class="admin-refresh" onclick="pfSil('pozisyon',${p.id},'${pfEsc(p.ticker)}')" style="margin-left:4px;color:#f08080">Sil</button></td>
    </tr>`;
  };

  const kalSatir = k => {
    const para = k.piyasa === 'BIST' ? 'TRY' : 'USD';
    const bant = { cekirdek: 'çekirdek bandında', olculu: 'ölçülü bandında', izle: 'izle bandında' }[k.bant]
      || (k.banda_uzaklik != null ? '−' + pfPct(k.banda_uzaklik) + ' izle bandına' : '—');
    const teyitli = k.bant_durumu === 'teyitli';
    const etiket = k.yeniden_hesapla
      ? ` <span class="pf-uyari" title="Fiyat yeniden hesaplama eşiğinin (${pfFmt(k.esik_etkin, para)}) altında; bantı son bilançoyla hesaplayıp 'teyitli' kaydet">Yeniden hesapla</span>` : '';
    return `<tr>
      <td><b class="admin-email">${pfEsc(k.ticker)}</b>${k.kova_tek ? ' <span style="opacity:.6" title="Kovadan tek pozisyon">①</span>' : ''}${pfTezEtiketi(k, true)}</td>
      <td>${pfEsc(k.kova || '—')}</td>
      <td>${pfFmt(k.fiyat, para)}</td>
      <td>${pfFmt(k.izle_alt, para)}–${pfFmt(k.izle_ust, para)}</td>
      <td>${pfFmt(k.olculu_alt, para)}–${pfFmt(k.olculu_ust, para)}</td>
      <td>≤ ${pfFmt(k.cekirdek_ust, para)}</td>
      <td style="white-space:nowrap">${teyitli ? 'teyitli' : '<span style="opacity:.6">tahmini</span>'} · ${pfEsc(k.seviye_guncelleme || '—')}<br><span style="opacity:.6">eşik ${pfFmt(k.esik_etkin, para)}${k.esik == null ? ' (vars.)' : ''}</span></td>
      <td>${pfEsc(bant)}${etiket}</td>
      <td style="white-space:nowrap"><button class="admin-refresh" onclick="pfFormAc('kalite',${k.id})">Düzenle</button>
        <button class="admin-refresh" onclick="pfSil('kalite',${k.id},'${pfEsc(k.ticker)}')" style="margin-left:4px;color:#f08080">Sil</button></td>
    </tr>`;
  };

  /* Tezi yayında ama portföyde/kalite listesinde olmayan hisseler.
     Tez sayfasındaki "Portföydeki yeri" kutusu bu hisselerde çıkmıyor. */
  const eksik = Array.isArray(_pf.tez_eksik) ? _pf.tez_eksik : [];
  const eksikHTML = !eksik.length ? '' : `
    <div class="pf-af" style="border-color:rgba(240,128,128,.4);padding:10px 14px;">
      <div style="font-size:11px;font-weight:600;margin-bottom:6px;color:#f08080">Tezi yayında ama portföyde yok — tez sayfasında portföy kutusu çıkmıyor</div>
      ${eksik.map(t => `<div style="display:flex;gap:10px;align-items:center;font-size:12px;margin:4px 0;">
        <b class="admin-email">${pfEsc(t.ticker)}</b><span style="opacity:.7;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${pfEsc(t.baslik || '')}</span>
        <button class="admin-refresh" onclick="pfFormAc('pozisyon', null, {ticker:'${pfEsc(t.ticker)}', piyasa:'${pfEsc(t.piyasa)}', tez_id:${Number(t.id) || 'null'}})">Pozisyon ekle</button>
        <button class="admin-refresh" onclick="pfFormAc('kalite', null, {ticker:'${pfEsc(t.ticker)}', piyasa:'${pfEsc(t.piyasa)}'})">Kaliteye ekle</button>
      </div>`).join('')}
    </div>`;

  kok.innerHTML = eksikHTML + `
    <div style="overflow-x:auto;"><table class="admin-user-table pf-adm-tablo">
      <thead><tr><th>Hisse</th><th>Sınıf</th><th>Kova</th><th>Adet</th><th>Maliyet</th><th>Fiyat</th><th>Ağırlık</th><th>Satış / Swing</th><th></th></tr></thead>
      <tbody>${_pf.pozisyonlar.map(pozSatir).join('') || '<tr><td colspan="10" style="padding:12px;opacity:.6">Pozisyon yok.</td></tr>'}</tbody>
    </table></div>
    <div style="font-size:9px;font-family:'JetBrains Mono',monospace;letter-spacing:1.6px;text-transform:uppercase;color:var(--muted);margin:4px 0 6px;">Kalite listesi — banda en yakından en uzağa</div>
    <div style="overflow-x:auto;"><table class="admin-user-table pf-adm-tablo">
      <thead><tr><th>Hisse</th><th>Kova</th><th>Fiyat</th><th>İzle</th><th>Ölçülü</th><th>Çekirdek</th><th>Bant</th><th>Durum</th><th></th></tr></thead>
      <tbody>${_pf.kalite.map(kalSatir).join('') || '<tr><td colspan="9" style="padding:12px;opacity:.6">Kalite listesi boş.</td></tr>'}</tbody>
    </table></div>`;
}

/* ── FORM ── sınıf seçimine göre ilgili alan grubu açılıyor */
function pfFormAc(tablo, id, onDolgu) {
  const kok = document.getElementById('pfForm');
  if (!kok) return;
  const kayit = id && _pf ? (_pf[tablo === 'pozisyon' ? 'pozisyonlar' : 'kalite'] || []).find(x => x.id === id) : null;
  const v = kayit || onDolgu || {};   // onDolgu: "tezi yayında ama portföyde yok" listesinden
  const sv = v.sinif_veri || {};
  const g = v.gorunur || {};
  const val = x => pfEsc(x == null ? '' : x);
  const satirlar = arr => pfEsc((Array.isArray(arr) ? arr : []).join('\n'));
  const kovaListe = `<datalist id="pfKovaOneri">${PF_KOVA_ONERI.map(k => `<option value="${k}">`).join('')}</datalist>`;

  if (tablo === 'kalite') {
    kok.innerHTML = `<div class="pf-af" data-tablo="kalite" data-id="${id || ''}">
      <div style="font-size:12px;font-weight:600;margin-bottom:10px;">${kayit ? 'Kalite ismi düzenle — ' + pfEsc(v.ticker) : 'Yeni kalite ismi'}</div>
      <div class="pf-af-izgara">
        <label>Ticker<input name="ticker" value="${val(v.ticker)}"></label>
        <label>Piyasa<select name="piyasa"><option${v.piyasa !== 'BIST' ? ' selected' : ''}>ABD</option><option${v.piyasa === 'BIST' ? ' selected' : ''}>BIST</option></select></label>
        <label>Kova<input name="kova" list="pfKovaOneri" value="${val(v.kova)}"></label>
        <label>İzle alt<input name="izle_alt" type="number" step="any" value="${val(v.izle_alt)}" oninput="pfSeviyeDegisti()"></label>
        <label>İzle üst<input name="izle_ust" type="number" step="any" value="${val(v.izle_ust)}" oninput="pfSeviyeDegisti();pfEsikIpucu()"></label>
        <label>Ölçülü alt<input name="olculu_alt" type="number" step="any" value="${val(v.olculu_alt)}" oninput="pfSeviyeDegisti()"></label>
        <label>Ölçülü üst<input name="olculu_ust" type="number" step="any" value="${val(v.olculu_ust)}" oninput="pfSeviyeDegisti()"></label>
        <label>Çekirdek (≤)<input name="cekirdek_ust" type="number" step="any" value="${val(v.cekirdek_ust)}" oninput="pfSeviyeDegisti()"></label>
        <label>Bant durumu<select name="bant_durumu">
          <option value="tahmini"${v.bant_durumu !== 'teyitli' ? ' selected' : ''}>Tahmini</option>
          <option value="teyitli"${v.bant_durumu === 'teyitli' ? ' selected' : ''}>Teyitli (son bilançoyla hesaplandı)</option></select></label>
        <label>Yeniden hesaplama eşiği<input name="esik" type="number" step="any" value="${val(v.esik)}" placeholder="${v.izle_ust ? 'vars. ' + (Math.round(v.izle_ust * 110) / 100) : 'vars. izle üst × 1,10'}"></label>
        <label>Seviyeler güncellendi<input name="seviye_guncelleme" type="date" value="${val(v.seviye_guncelleme)}"></label>
        <label>Azami ağırlık %<input name="tavan" type="number" step="any" value="${val(v.tavan)}"></label>
        <label>Bağlı tez (kart teze gider)<select name="tez_id"><option value="">— yok —</option></select></label>
        <label class="tam">Not (kartın detayında; "Kovadan tek pozisyon" ayrıca ekleniyor)<input name="aciklama" value="${val(v.aciklama)}"></label>
        <label class="tam">Logo adresi (boşsa otomatik logo)<input name="logo_url" value="${val(v.logo_url)}"></label>
        <label>Logo yükle<input type="file" accept="image/png,image/jpeg,image/webp" onchange="pfFormLogo(this)"></label>
        <label>Kontrol tarihi<input name="kontrol_tarihi" type="date" value="${val(v.kontrol_tarihi)}"></label>
        <label>Elle fiyat (yedek)<input name="fiyat_elle" type="number" step="any" value="${val(v.fiyat_elle)}"></label>
        <label>Sıra<input name="sira" type="number" value="${val(v.sira ?? 0)}"></label>
        <label class="kutu"><input name="kova_tek" type="checkbox"${v.kova_tek ? ' checked' : ''}> Kovadan tek pozisyon</label>
        <label class="tam">Kırılma kriterleri (her satıra bir tane)<textarea name="kirilma">${satirlar(v.kirilma)}</textarea></label>
        <label class="tam">Not<textarea name="notlar">${val(v.notlar)}</textarea></label>
      </div>
      <div style="font-size:10px;opacity:.6;margin-top:8px;line-height:1.5">Eşik boşsa izle üst sınırının %10 üstü kullanılır. Fiyat eşiğin altına inince listede "Yeniden hesapla" çıkar; bantı son bilançoyla hesaplayıp "Teyitli" kaydedince kalkar. Teyitli bant, fiyat eşiğin üstüne çıkarsa ya da 6 ay geçerse kendiliğinden tahminiye döner.</div>
      ${kovaListe}
      <div class="pf-af-alt"><button class="admin-refresh" onclick="pfKaydet()" style="color:#c2ad84;border-color:rgba(194,173,132,.5)">Kaydet</button>
        <button class="admin-refresh" onclick="pfFormKapat()">Vazgeç</button><span id="pfFormDurum" style="font-size:11px;opacity:.75"></span></div>
    </div>`;
    pfTezleriDoldur(v.tez_id);
    return;
  }

  const sinif = v.sinif || 'firsat';
  const sinifIlk = sinif;
  kok.innerHTML = `<div class="pf-af" data-tablo="pozisyon" data-id="${id || ''}">
    <div style="font-size:12px;font-weight:600;margin-bottom:10px;">${kayit ? 'Pozisyon düzenle — ' + pfEsc(v.ticker) : 'Yeni pozisyon'}</div>
    <div class="pf-af-izgara">
      <label>Ticker<input name="ticker" value="${val(v.ticker)}"></label>
      <label>Piyasa<select name="piyasa"><option${v.piyasa !== 'BIST' ? ' selected' : ''}>ABD</option><option${v.piyasa === 'BIST' ? ' selected' : ''}>BIST</option></select></label>
      <label>Sınıf<select name="sinif" onchange="pfSinifGoster(this.value)">
        ${Object.entries(PF_SINIF_AD).map(([k, a]) => `<option value="${k}"${k === sinif ? ' selected' : ''}>${a}</option>`).join('')}</select></label>
      <label>Kova<input name="kova" list="pfKovaOneri" value="${val(v.kova)}"></label>
      <label>Adet<input name="adet" type="number" step="any" value="${val(v.adet)}"></label>
      <label>Maliyet (birim)<input name="maliyet" type="number" step="any" value="${val(v.maliyet)}"></label>
      <label>Elle fiyat (yedek)<input name="fiyat_elle" type="number" step="any" value="${val(v.fiyat_elle)}"></label>
      <label>Bağlı tez<select name="tez_id"><option value="">— yok —</option></select></label>
      <label>Kontrol noktası<input name="kontrol_tarihi" type="date" value="${val(v.kontrol_tarihi)}"></label>
      <label>Seviyeler güncellendi<input name="seviye_guncelleme" type="date" value="${val(v.seviye_guncelleme)}"></label>
      <label>Etiket testi tarihi<input name="etiket_tarihi" type="date" value="${val(v.etiket_tarihi)}"></label>
      <label>Durum<select name="durum"><option value="acik"${v.durum !== 'kapali' ? ' selected' : ''}>Açık</option><option value="kapali"${v.durum === 'kapali' ? ' selected' : ''}>Kapalı</option></select></label>
      <label>Sıra<input name="sira" type="number" value="${val(v.sira ?? 0)}"></label>
      <label class="tam">Etiket testi cevabı — "Kârı siyasete ya da iş modeli değişimine bağlı mı?"<textarea name="etiket_cevap">${val(v.etiket_cevap)}</textarea></label>
    </div>

    <fieldset data-sinif="cekirdek firsat tematik"><legend>Kart — /portfoy sayfasında görünür</legend><div class="pf-af-izgara">
      <label>Durum hapı (ör. Aktif, Yarım ağırlık)<input name="sv_durum_etiketi" value="${val(sv.durum_etiketi)}" placeholder="${sinifIlk === 'cekirdek' ? 'Taşınıyor' : 'Aktif'}"></label>
      <label>Hap rengi<select name="sv_durum_tonu">
        ${[['', '— otomatik —'], ['on', 'Yeşil (aktif)'], ['half', 'Turuncu (yarım)'], ['wait', 'Gri (bekliyor)']]
          .map(([k, a]) => `<option value="${k}"${(sv.durum_tonu || '') === k ? ' selected' : ''}>${a}</option>`).join('')}</select></label>
      <label class="tam">Not (kartın detayında; {alim_tam_ust} gibi seviyeler güncel kurla dolar)<input name="sv_aciklama" value="${val(sv.aciklama)}"></label>
      <label class="tam">Logo adresi (boşsa otomatik logo)<input name="logo_url" value="${val(v.logo_url)}"></label>
      <label>Logo yükle<input type="file" accept="image/png,image/jpeg,image/webp" onchange="pfFormLogo(this)"></label>
      <label class="tam">Durum metni (tez sayfasındaki kutu; {alim_tam_ust} güncel seviyeyle dolar)<input name="sv_durum_metni" value="${val(sv.durum_metni)}"></label>
      <label>Ağırlık tavanı % (boşsa sınıfınki)<input name="sv_tavan" type="number" step="any" value="${val(sv.tavan ?? (sinifIlk === 'tematik' ? 5 : ''))}"></label>
      <label class="tam">Tavan gerekçesi (sınıfınkinden düşükse)<input name="sv_tavan_gerekce" value="${val(sv.tavan_gerekce)}"></label>
      <label class="tam">Kontrol noktaları (her satıra bir tane)<textarea name="sv_kontroller">${satirlar(sv.kontroller)}</textarea></label>
    </div></fieldset>
    <fieldset data-sinif="cekirdek firsat"><legend>Kırılma kriterleri</legend>
      <label class="tam" style="display:flex">Her satıra bir kriter — tetiklenirse fiyattan bağımsız tam çıkış<textarea name="sv_kirilma">${satirlar(sv.kirilma)}</textarea></label>
    </fieldset>
    <fieldset data-sinif="cekirdek"><legend>Çekirdek</legend><div class="pf-af-izgara">
      <label>Beklenen yıllık getiri %<input name="sv_beklenen_getiri" type="number" step="any" value="${val(sv.beklenen_getiri)}"></label>
    </div></fieldset>
    <fieldset data-sinif="firsat"><legend>Fırsat</legend><div class="pf-af-izgara">
      <label>Alt tip<select name="alt_tip"><option value="">—</option>
        ${[['yanlis_fiyatlama', 'Yanlış fiyatlama'], ['onarim', 'Onarım hikâyesi'], ['is_modeli_degisen', 'İş modeli değişen']]
          .map(([k, a]) => `<option value="${k}"${v.alt_tip === k ? ' selected' : ''}>${a}</option>`).join('')}</select></label>
      <label>Beklenen değer<input name="sv_beklenen_deger" type="number" step="any" value="${val(sv.beklenen_deger)}"></label>
      <label>Ufuk tarihi<input name="sv_ufuk_tarihi" type="date" value="${val(sv.ufuk_tarihi)}"></label>
      <label>Beklenen yıllık getiri %<input name="sv_beklenen_getiri_f" type="number" step="any" value="${val(sv.beklenen_getiri)}"></label>
      <label class="kutu tam"><input name="sv_seviye_para_usd" type="checkbox"${sv.seviye_para === 'USD' ? ' checked' : ''} onchange="pfSeviyeDegisti()"> Seviyeler dolar bazlı (BIST: aşağıdaki değerler $; sayfada güncel kurla TL)</label>
      <label>Kayıt kuru (canlı kur yoksa)<input name="sv_kur_ref" type="number" step="any" value="${val(sv.kur_ref)}"></label>
      <label>Kayıt kuru tarihi (ör. 24 Kasım)<input name="sv_kur_ref_tarih" value="${val(sv.kur_ref_tarih)}"></label>
      <label>1. kademe (getiri %9) — yarısı<input name="sv_satis_1" type="number" step="any" value="${val(sv.satis_1)}" oninput="pfSeviyeDegisti()"></label>
      <label>1. kademe üst (bantsa)<input name="sv_satis_1_ust" type="number" step="any" value="${val(sv.satis_1_ust)}" oninput="pfSeviyeDegisti()"></label>
      <label>2. kademe (getiri %6) — kalanın çoğu<input name="sv_satis_2" type="number" step="any" value="${val(sv.satis_2)}" oninput="pfSeviyeDegisti()"></label>
      <label>Alım: tam ağırlık (≤)<input name="sv_alim_tam_ust" type="number" step="any" value="${val(sv.alim_tam_ust)}" oninput="pfSeviyeDegisti()"></label>
      <label>Alım: ölçülü/yarım üst<input name="sv_alim_olculu_ust" type="number" step="any" value="${val(sv.alim_olculu_ust)}" oninput="pfSeviyeDegisti()"></label>
      <label>Alım: izle üst<input name="sv_alim_izle_ust" type="number" step="any" value="${val(sv.alim_izle_ust)}" oninput="pfSeviyeDegisti()"></label>
      <label class="kutu"><input name="sv_donduruldu" type="checkbox"${sv.donduruldu ? ' checked' : ''}> Donduruldu</label>
      <label>Dondurma bitişi<input name="sv_donduruldu_tarih" type="date" value="${val(sv.donduruldu_tarih)}"></label>
      <label class="tam">Dondurma notu<input name="sv_donduruldu_not" value="${val(sv.donduruldu_not)}"></label>
      <label class="tam">Kırpma kuralı (ör. haftalık 143 TL altı kapanış)<input name="sv_kirpma_kurali" value="${val(sv.kirpma_kurali)}"></label>
    </div></fieldset>
    <fieldset data-sinif="tematik"><legend>Tematik</legend><div class="pf-af-izgara">
      <label class="tam">Ekleme şartı<input name="sv_ekleme_sarti" value="${val(sv.ekleme_sarti)}"></label>
    </div></fieldset>
    <fieldset data-sinif="swing"><legend>Swing — sistem dışı, herkese açık sayfada görünmez</legend><div class="pf-af-izgara">
      <label>Giriş<input name="sv_giris" type="number" step="any" value="${val(sv.giris)}"></label>
      <label>Stop<input name="sv_stop" type="number" step="any" value="${val(sv.stop)}"></label>
      <label>Hedef<input name="sv_hedef" type="number" step="any" value="${val(sv.hedef)}"></label>
    </div></fieldset>


    <label style="display:flex;flex-direction:column;gap:4px;margin-top:12px;font-size:8.5px;letter-spacing:1.4px;text-transform:uppercase;color:var(--muted);font-family:'JetBrains Mono',monospace;">Not<textarea name="notlar" style="min-height:44px">${val(v.notlar)}</textarea></label>
    ${kovaListe}
    <div class="pf-af-alt"><button class="admin-refresh" onclick="pfKaydet()" style="color:#c2ad84;border-color:rgba(194,173,132,.5)">Kaydet</button>
      <button class="admin-refresh" onclick="pfFormKapat()">Vazgeç</button><span id="pfFormDurum" style="font-size:11px;opacity:.75"></span></div>
  </div>`;
  pfSinifGoster(sinif);
  pfTezleriDoldur(v.tez_id);
  kok.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function pfEsikIpucu() {
  const iu = document.querySelector('#pfForm [name="izle_ust"]');
  const e = document.querySelector('#pfForm [name="esik"]');
  if (!iu || !e) return;
  const x = Number(iu.value);
  e.placeholder = x > 0 ? 'vars. ' + (Math.round(x * 110) / 100) : 'vars. izle üst × 1,10';
}

function pfSinifGoster(sinif) {
  document.querySelectorAll('#pfForm fieldset[data-sinif]').forEach(fs => {
    fs.style.display = fs.dataset.sinif.split(' ').includes(sinif) ? '' : 'none';
  });
}

/* Bağlı tez listesi: herkese açık tez listesinden (id, ticker, başlık) */
async function pfTezleriDoldur(secili) {
  const sel = document.querySelector('#pfForm select[name="tez_id"]');
  if (!sel) return;
  try {
    const r = await fetch('/api/tez-admin?pub=1');
    const l = await r.json();
    (Array.isArray(l) ? l : []).forEach(t => {
      const o = document.createElement('option');
      o.value = t.id;
      o.textContent = `${t.ticker || '—'} · ${String(t.baslik || '').slice(0, 52)}`;
      if (String(t.id) === String(secili)) o.selected = true;
      sel.appendChild(o);
    });
  } catch (_) { /* liste gelmezse tez bağlanmadan da kaydedilebilir */ }
}

function pfFormKapat() { const k = document.getElementById('pfForm'); if (k) k.innerHTML = ''; }

async function pfKaydet() {
  const kap = document.querySelector('#pfForm .pf-af');
  if (!kap) return;
  const durum = document.getElementById('pfFormDurum');
  const tablo = kap.dataset.tablo;
  const id = kap.dataset.id;
  const al = n => { const el = kap.querySelector(`[name="${n}"]`); if (!el) return undefined; return el.type === 'checkbox' ? el.checked : el.value.trim(); };
  const sayi = n => { const x = al(n); return (x === '' || x == null) ? null : Number(x); };
  const liste = n => String(al(n) || '').split('\n').map(s => s.trim()).filter(Boolean);
  const govde = { tablo };

  if (tablo === 'kalite') {
    Object.assign(govde, {
      ticker: al('ticker'), piyasa: al('piyasa'), kova: al('kova') || null,
      izle_alt: sayi('izle_alt'), izle_ust: sayi('izle_ust'), olculu_alt: sayi('olculu_alt'),
      olculu_ust: sayi('olculu_ust'), cekirdek_ust: sayi('cekirdek_ust'),
      kontrol_tarihi: al('kontrol_tarihi') || null, fiyat_elle: sayi('fiyat_elle'),
      sira: sayi('sira') || 0, kova_tek: al('kova_tek'), kirilma: liste('kirilma'), notlar: al('notlar') || null,
      bant_durumu: al('bant_durumu') === 'teyitli' ? 'teyitli' : 'tahmini',
      esik: sayi('esik'), seviye_guncelleme: al('seviye_guncelleme') || null,
      tavan: sayi('tavan'), aciklama: al('aciklama') || null, logo_url: al('logo_url') || null,
      tez_id: sayi('tez_id'),
    });
  } else {
    const sinif = al('sinif');
    // sinif_veri yalnızca seçili sınıfın alanlarını taşıyor: sınıf değişince eski anahtarlar kalmasın
    const sv = {};
    if (sinif !== 'swing') Object.assign(sv, {
      durum_etiketi: al('sv_durum_etiketi') || null, durum_tonu: al('sv_durum_tonu') || null,
      aciklama: al('sv_aciklama') || null,
      durum_metni: al('sv_durum_metni') || null, tavan: sayi('sv_tavan'),
      tavan_gerekce: al('sv_tavan_gerekce') || null, kontroller: liste('sv_kontroller'),
    });
    if (sinif === 'cekirdek' || sinif === 'firsat') sv.kirilma = liste('sv_kirilma');
    if (sinif === 'cekirdek') sv.beklenen_getiri = sayi('sv_beklenen_getiri');
    if (sinif === 'firsat') Object.assign(sv, {
      beklenen_deger: sayi('sv_beklenen_deger'), ufuk_tarihi: al('sv_ufuk_tarihi') || null,
      beklenen_getiri: sayi('sv_beklenen_getiri_f'),
      seviye_para: al('sv_seviye_para_usd') ? 'USD' : null,
      kur_ref: sayi('sv_kur_ref'), kur_ref_tarih: al('sv_kur_ref_tarih') || null,
      satis_1: sayi('sv_satis_1'), satis_1_ust: sayi('sv_satis_1_ust'), satis_2: sayi('sv_satis_2'),
      alim_tam_ust: sayi('sv_alim_tam_ust'), alim_olculu_ust: sayi('sv_alim_olculu_ust'), alim_izle_ust: sayi('sv_alim_izle_ust'),
      donduruldu: al('sv_donduruldu'),
      donduruldu_tarih: al('sv_donduruldu_tarih') || null, donduruldu_not: al('sv_donduruldu_not') || null,
      kirpma_kurali: al('sv_kirpma_kurali') || null,
    });
    if (sinif === 'tematik') Object.assign(sv, { ekleme_sarti: al('sv_ekleme_sarti') || null });
    if (sinif === 'swing') Object.assign(sv, { giris: sayi('sv_giris'), stop: sayi('sv_stop'), hedef: sayi('sv_hedef') });

    Object.assign(govde, {
      ticker: al('ticker'), piyasa: al('piyasa'), sinif, kova: al('kova') || null,
      alt_tip: sinif === 'firsat' ? (al('alt_tip') || null) : null,
      adet: sayi('adet'), maliyet: sayi('maliyet'), fiyat_elle: sayi('fiyat_elle'),
      tez_id: sayi('tez_id'), kontrol_tarihi: al('kontrol_tarihi') || null,
      seviye_guncelleme: al('seviye_guncelleme') || null,
      logo_url: al('logo_url') || null,   // gizli alan grubunda olsa da okunuyor (swing'de kaybolmasın)
      etiket_tarihi: al('etiket_tarihi') || null, etiket_cevap: al('etiket_cevap') || null,
      durum: al('durum'), sira: sayi('sira') || 0, notlar: al('notlar') || null,
      sinif_veri: sv,
      // Para alanları herkese açık sayfada hiç gösterilmiyor (sunucu da göndermiyor)
      gorunur: { adet: false, maliyet: false, tutar: false, agirlik: false },
    });
  }

  if (!govde.ticker) { if (durum) durum.textContent = 'Ticker gerekli.'; return; }
  if (id) govde.id = Number(id);
  if (durum) durum.textContent = 'Kaydediliyor…';
  try {
    await pfIstek(id ? 'PUT' : 'POST', govde);
    pfFormKapat();
    await loadPortfoyAdmin();
  } catch (e) {
    if (durum) durum.textContent = '⚠ ' + e.message;
  }
}

/* ── LOGOLAR ──
   Dosya Supabase Storage'a sitenin yükleme ucuyla gidiyor (tez kapağıyla
   aynı uç), dönen genel adres o ticker'ın açık pozisyonuna ve kalite
   satırına logo_url olarak yazılıyor. logo_url boşsa sayfa sitenin logo
   ucuna (/api/logo), o da yoksa baş harfe düşüyor. */
function pfDosyaOku(file) {
  return new Promise((ok, no) => { const r = new FileReader(); r.onload = e => ok(e.target.result); r.onerror = no; r.readAsDataURL(file); });
}
async function pfLogoYukle(file, ticker) {
  const s = pfSecret();
  if (!s) throw new Error('şifre girilmedi');
  const base64 = await pfDosyaOku(file);
  const ext = (file.name.match(/\.([a-z0-9]+)$/i) || [, 'png'])[1].toLowerCase();
  const r = await fetch('/api/tez-admin?action=upload_image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s },
    body: JSON.stringify({ filename: `logo-${ticker.toLowerCase()}.${ext}`, base64 }),
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) _tezSecret = null;
  if (!r.ok || !d.url) throw new Error(d.error || ('HTTP ' + r.status));
  return d.url;
}
async function pfLogoTopluYukle(files) {
  const durum = document.getElementById('pfDurum');
  const yaz = t => { if (durum) durum.textContent = t; };
  if (!files || !files.length) return;
  if (!_pf) { yaz('Önce ↻ Yükle ile listeyi getir.'); return; }
  const rapor = [];
  for (const f of Array.from(files)) {
    const tk = f.name.replace(/\.[^.]+$/, '').toUpperCase().replace(/[^A-Z0-9.]/g, '');
    const hedef = [
      ..._pf.pozisyonlar.filter(p => p.durum === 'acik' && String(p.ticker).toUpperCase() === tk).map(p => ({ tablo: 'pozisyon', id: p.id })),
      ..._pf.kalite.filter(k => String(k.ticker).toUpperCase() === tk).map(k => ({ tablo: 'kalite', id: k.id })),
    ];
    if (!hedef.length) { rapor.push(`${tk}: listede yok, atlandı`); continue; }
    try {
      yaz(`${tk} yükleniyor…`);
      const url = await pfLogoYukle(f, tk);
      for (const h of hedef) await pfIstek('PUT', { tablo: h.tablo, id: h.id, logo_url: url });
      rapor.push(`${tk}: tamam`);
    } catch (e) {
      rapor.push(`${tk}: ⚠ ${e.message}`);
    }
  }
  await loadPortfoyAdmin();
  yaz('Logolar — ' + rapor.join(' · '));
}
// Formdaki tek logo alanı için
async function pfFormLogo(input) {
  const f = input.files && input.files[0];
  const tk = (document.querySelector('#pfForm [name="ticker"]') || {}).value || '';
  const alan = document.querySelector('#pfForm [name="logo_url"]');
  const d = document.getElementById('pfFormDurum');
  if (!f || !alan) return;
  if (!tk.trim()) { if (d) d.textContent = 'Önce ticker yaz.'; return; }
  try {
    if (d) d.textContent = 'Logo yükleniyor…';
    alan.value = await pfLogoYukle(f, tk.trim().toUpperCase());
    if (d) d.textContent = 'Logo yüklendi; kaydetmeyi unutma.';
  } catch (e) { if (d) d.textContent = '⚠ ' + e.message; }
  input.value = '';
}

async function pfSil(tablo, id, ticker) {
  if (!confirm(`${ticker} kalıcı olarak silinsin mi? Bu geri alınamaz.\n\nPozisyon kapandıysa silmek yerine "Durum: Kapalı" yapmak geçmişi korur.`)) return;
  try {
    await pfIstek('DELETE', { tablo, id });
    await loadPortfoyAdmin();
  } catch (e) {
    const d = document.getElementById('pfDurum'); if (d) d.textContent = '⚠ ' + e.message;
  }
}
