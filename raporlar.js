/* Rapor listesi — tek kaynak.
   Okuyanlar: /raporlar sayfası (app.html) ve ana sayfadaki "Yeni rapor"
   kutusu (index.html; son 30 gündeki en yeni rapor).
   Yeni rapor: PDF'i ve kapağını pdf/ altına koy, buraya EN ÜSTE bir satır
   ekle (tarih YYYY-AA-GG). */
window.RAPORLAR = [
  { slug: 'nvidia-10q-aralik-2026', baslik: "Nvidia'nın 10-Q'su: Dipnotlarda Ne Yazıyor?",
    tarih: '2026-12-10', ticker: 'NVDA',
    dosya: '/pdf/nvidia-10q-turkce.pdf', indirAd: 'Baris-Investing-Nvidia-10-Q-Aralik-2026.pdf',
    kapak: '/pdf/nvidia-10q-kapak.jpg' },   // raporun 1. sayfası, 360px JPEG
];
