# PROPOSAL ANGGARAN PENGGUNAAN DANA (USE OF FUNDS)
## BizzLab Digital & Solutions — Skala Komersialisasi & Peluncuran BizzLab CRM

| Atribut Dokumen | Detail |
|---|---|
| **Entitas / Inisiatif** | BizzLab Digital & Solutions |
| **Produk Flagship** | **BizzLab CRM** *(didukung fondasi entitas & cloud bersama bagi ekosistem produk BizzLab, termasuk BizzLab Tenant)* |
| **Total Pendanaan Diajukan** | **Rp30.000.000** *(Tiga Puluh Juta Rupiah)* |
| **Horison Eksekusi** | **6 Bulan** *(Dengan proteksi dana cadangan & opsi perpanjangan runway)* |
| **Target Pembaca** | Angel Investor / Strategic Partner |
| **Status Dokumen** | Investor-Ready Baseline Proposal (Versi 1.0) |
| **Catatan Estimasi** | Seluruh harga satuan menggunakan **estimasi harga pasar Indonesia yang wajar** *(ditandai sebagai estimasi)* dan bukan merupakan penawaran vendor yang mengikat. |

> [!IMPORTANT]
> **Prinsip Disiplin Modal:** Dokumen ini disusun dengan komitmen **Rp0 biaya pribadi founder**, pemisahan tegas antara **Komitmen, Target, dan Asumsi**, serta mekanisme **Stage-Gated Spending**—dana tidak diasumsikan wajib dihabiskan seluruhnya apabila target validasi dapat dicapai lebih efisien.

---

## 1. Executive Summary

**BizzLab Digital & Solutions** membangun perangkat lunak SaaS modern bagi UMKM bertumbuh dan bisnis jasa/B2B di Indonesia yang masih mengelola prospek, pelanggan, dan operasional secara manual melalui WhatsApp dan *spreadsheet*. Produk flagship kami, **BizzLab CRM**, dibangun di atas standar rekayasa modern (*isolated multi-tenant workspace*, keamanan setara *production*, dan model monetisasi `Free` ke `Pro`) yang juga menjadi *blueprint* arsitektur bagi produk vertikal kami seperti **BizzLab Tenant**.

Pendanaan sebesar **Rp30.000.000** ini dirancang bukan untuk membiayai struktur biaya tetap yang gemuk, melainkan sebagai **modal akselerasi terukur selama 6 bulan** untuk menjembatani fase *Late MVP* menuju **Commercial Launch & Validasi Monetisasi Awal**.

### Ringkasan Eksekutif Kunci

| Metrik Finansial Utama | Nilai | Keterangan |
|---|---:|---|
| **Total Funding Request** | **Rp30.000.000** | 100% dialokasikan untuk aset produktif, operasional bisnis, dan cadangan strategis |
| **Rencana Penyerapan 6 Bulan (Planned Deployment)** | **Rp27.000.000** | 90,00% dari total dana; mencakup *setup one-time*, operasional 6 bulan, dan GTM |
| **Dana Cadangan Strategis (Contingency Reserve)** | **Rp3.000.000** | 10,00% ditahan sebagai *buffer* disiplin (*on-trigger only*, tidak otomatis dibelanjakan) |
| **Fixed Core Monthly Burn Rate** | **Rp1.825.000 / bln** | Biaya rutin minimum menjaga produk *live*, aman, dan operasional tetap berjalan |
| **Rata-rata Planned Gross Outflow (B1–B6)** | **Rp4.500.000 / bln** | Termasuk biaya *one-time* legal/branding (B1–B2) dan iklan *stage-gated* (B3–B6) |
| **Runway — Zero-Revenue Stress Test** | **6,0 bulan + 1,6 bulan reserve** | Akhir Bulan 6 masih tersisa **Rp3.000.000** kas utuh walau pendapatan = Rp0 |
| **Runway — Skenario Penghematan (Lean Mode)** | **Hingga ~17,5 bulan** | Jika pengeluaran non-kritis dipangkas (pengeluaran 6 bulan turun ke Rp15.650.000) |
| **Target Validasi Monetisasi Bulan 6 *(Asumsi & Target)*** | **10 – 20 Paying Workspaces** | Pada simulasi Rp199.000/bln, **10 klien berbayar** sudah menutup 100% *Fixed Core Burn* |

### Prioritas Strategis Dana

1. **Product & Production Readiness (37,67% gabungan Product Dev + Infrastructure):** Menyelesaikan penyempurnaan BizzLab CRM, audit keamanan/QA dua siklus, serta infrastruktur *production* berbasis Node.js/Express, React, **MongoDB Replica Set** (syarat ACID transaction), email transaksional (Resend), dan storage terenkripsi (Cloudflare R2/S3).
2. **Controlled Go-to-Market & Credibility (35,00% gabungan Marketing + Branding):** Membangun identitas visual & *sales collateral* B2B terlebih dahulu di Bulan 1–2, lalu menjalankan iklan digital dan kampanye peluncuran secara **stage-gated** mulai Bulan 3 setelah produk stabil.
3. **Legal Foundation, Lean Ops & Reserve (27,33% gabungan Legal + Operations + Contingency):** Mengamankan badan hukum **PT Perorangan** (NIB/NPWP badan), perlindungan merek DJKI (tarif UMK), kepatuhan dokumen SaaS/UU PDP, operasional bisnis terpisah dari akun pribadi, dan cadangan 10%.

---

## 2. Total Funding Request: Rp30.000.000

### Ringkasan Alokasi per Kategori

| No | Kategori Anggaran | Alokasi (Rp) | Persentase | Klasifikasi Dominan | Fokus Strategis |
|---:|---|---:|---:|---|---|
| 1 | **Marketing & Customer Acquisition** | Rp7.800.000 | 26,00% | Recurring (Variable / Stage-Gated) | Validasi *demand*, akuisisi *leads* UMKM/B2B, konten demo, dan kampanye peluncuran |
| 2 | **Product Development** | Rp6.500.000 | 21,67% | Recurring & Milestone QA | Penyempurnaan fitur BizzLab CRM, *AI/API tools*, desain UI/UX, dan pengujian QA/security |
| 3 | **Infrastructure & Security** | Rp4.800.000 | 16,00% | Recurring & Setup Tahunan | Cloud VPS *production*, MongoDB Replica Set, domain `.com`/`.id`, Resend, R2, monitoring |
| 4 | **Legal & Compliance** | Rp3.300.000 | 11,00% | One-Time | Pendirian PT Perorangan (NIB/NPWP), pendaftaran merek DJKI (UMK), dokumen ToS/UU PDP |
| 5 | **Contingency (Dana Cadangan)** | Rp3.000.000 | 10,00% | Reserve (On-Trigger) | Proteksi lonjakan *usage/cloud*, fluktuasi kurs USD, dan penyesuaian strategis |
| 6 | **Branding & Sales Collateral** | Rp2.700.000 | 9,00% | One-Time | *Company profile*, *investor pitch deck*, *brand kit*, dan *copywriting landing page* |
| 7 | **Business Operations** | Rp1.900.000 | 6,33% | Recurring & On-Demand | Email bisnis korporat, nomor WA support resmi, e-Materai, administrasi giro & pembukuan |
| | **TOTAL FUNDING REQUEST** | **Rp30.000.000** | **100,00%** | **100% Terpetakan** | **Tepat Rp30.000.000 — Rp0 Biaya Pribadi Founder** |

### Struktur Pengeluaran: One-Time vs Recurring vs Reserve

| Struktur Biaya | Total (Rp) | Persentase | Peran dalam Arus Kas |
|---|---:|---:|---|
| **Recurring Expenses** *(Operasional rutin & kampanye bertahap B1–B6)* | Rp17.750.000 | 59,17% | Menggerakkan pengembangan berkelanjutan, server *production*, dan akuisisi pelanggan |
| **One-Time Expenses** *(Setup legal, branding, domain, QA siklus, event launch)* | Rp9.250.000 | 30,83% | Membangun aset jangka panjang perusahaan (badan hukum, merek, *deck*, *QA hardening*) |
| **Contingency Reserve** *(Dana cadangan disiplin, tidak otomatis terpakai)* | Rp3.000.000 | 10,00% | Menjaga keamanan kas dan memberi fleksibilitas *runway* tanpa perlu *bridge funding* prematur |
| **TOTAL** | **Rp30.000.000** | **100,00%** | **Keseimbangan antara pembangunan aset permanen dan eksekusi pertumbuhan** |

> [!NOTE]
> **Konteks Ekosistem BizzLab:** Sekitar **80%–85%** efektivitas komersial dana diarahkan langsung untuk meluncurkan dan memonetisasi **BizzLab CRM**. Sementara komponen fondasi (entitas PT Perorangan, merek payung *BizzLab*, *company profile*, email korporat, serta *shared cloud infrastructure*) otomatis memperkuat seluruh portofolio **BizzLab Digital & Solutions** termasuk **BizzLab Tenant** tanpa duplikasi biaya.

---

## 3. Detailed Budget Breakdown

Seluruh harga satuan di bawah ini menggunakan **estimasi harga pasar Indonesia yang wajar** (*ditandai sebagai Estimasi*) dan dapat dioptimalkan lebih rendah melalui diskon tahunan, *startup credits*, atau negosiasi vendor.

### 3.1 Product Development — Rp6.500.000 (21,67%)

| Kode | Nama Item | Deskripsi & Tujuan | Estimasi Harga Satuan | Kuantitas | Total Biaya | Prioritas | Periode | Justifikasi Bisnis |
|---|---|---|---:|---:|---:|---|---|---|
| **PD-01** | AI Coding & Engineering Productivity Suite *(Estimasi)* | Langganan alat bantu rekayasa & AI *coding* untuk mempercepat penyelesaian fitur BizzLab CRM, *refactoring*, *automated testing*, dan dokumentasi teknis. | Rp350.000 / bln | 6 bln | **Rp2.100.000** | High | Bulan 1–6 (Recurring) | Meningkatkan kecepatan rilis tim *lean* secara signifikan tanpa perlu merekrut *developer* penuh waktu. |
| **PD-02** | API, AI Model Credits & Sandbox Integration *(Estimasi)* | Kuota pemakaian API pihak ketiga untuk fitur otomasi/AI CRM, *sandbox* integrasi notifikasi WhatsApp bisnis, serta pengujian *webhook* Payment Gateway (Midtrans/Xendit: setup Rp0, berbasis *fee* transaksi). | Rp250.000 / bln | 6 bln | **Rp1.500.000** | High | Bulan 1–6 (Recurring, *hard-capped*) | Membuka fitur diferensiasi bernilai tinggi bagi paket `Pro` dengan batas penggunaan ketat (*usage cap*). |
| **PD-03** | UI/UX Design System & Prototyping Tools *(Estimasi)* | Lisensi alat desain/prototipe standar industri (setara Figma Professional) & aset komponen/ikon komersial untuk penyempurnaan *onboarding flow* dan *dashboard* CRM. | Rp250.000 / bln | 6 bln | **Rp1.500.000** | Medium | Bulan 1–6 (Recurring) | Menjaga kualitas antarmuka standar SaaS modern agar tingkat retensi pengguna *trial* meningkat. |
| **PD-04** | Independent QA Testing, Security Hardening & Bug Micro-Pool *(Estimasi)* | Pengujian lintas perangkat/browser, audit *security checklist* (isolasi *workspace*, CSRF, *rate limiting*, sanitasi input), dan insentif pelaporan *bug* pengguna pilot. | Rp700.000 / siklus | 2 siklus | **Rp1.400.000** | **Critical** | Bulan 2 & Bulan 4 (One-Time) | Mencegah kebocoran data atau *downtime* saat *launch* yang dapat merusak kepercayaan klien B2B sejak hari pertama. |
| | **Subtotal Product Development** | | | | **Rp6.500.000** | | **21,67% Total** | |

### 3.2 Infrastructure & Security — Rp4.800.000 (16,00%)

*Disusun selaras dengan arsitektur teknis BizzLab di codebase (Node.js/Express 5, React/Vite, MongoDB wajib Replica Set untuk transaksi ACID, Resend email transaksional, dan penyimpanan privat terenkripsi siap S3/Cloudflare R2).*

| Kode | Nama Item | Deskripsi & Tujuan | Estimasi Harga Satuan | Kuantitas | Total Biaya | Prioritas | Periode | Justifikasi Bisnis |
|---|---|---|---:|---:|---:|---|---|---|
| **INF-01** | Production Cloud VPS / App Server + Automated Backup *(Estimasi)* | Server *production* & *staging* (setara VPS cloud 4–8 GB RAM, regional Singapura/Jakarta) lengkap dengan *automated snapshot backup* berkala. | Rp350.000 / bln | 6 bln | **Rp2.100.000** | **Critical** | Bulan 1–6 (Recurring) | Menjamin performa responsif bagi pengguna Indonesia dan pemulihan cepat jika terjadi insiden teknis. |
| **INF-02** | Managed Database — MongoDB Replica Set & Backup *(Estimasi)* | Layanan basis data MongoDB dengan konfigurasi **Replica Set** (persyaratan wajib *ACID transaction* pada arsitektur BizzLab) beserta pencadangan harian. | Rp250.000 / bln | 6 bln | **Rp1.500.000** | **Critical** | Bulan 1–6 (Recurring) | Menjamin konsistensi data transaksi & isolasi multi-tenant tanpa risiko korupsi data pada beban produksi. |
| **INF-03** | Domain Resmi (`.com` & `.id`) & Cloudflare WAF/SSL Setup *(Estimasi)* | Registrasi/perpanjangan paket domain utama produk & perusahaan (`.com` + `.id` untuk proteksi merek lokal) serta konfigurasi Cloudflare CDN/WAF/SSL. | Rp450.000 / paket | 1 paket (1 thn) | **Rp450.000** | **Critical** | Bulan 1 (One-Time / Tahunan) | Identitas digital resmi yang kredibel bagi transaksi B2B sekaligus perlindungan DDoS/TLS tingkat dasar. |
| **INF-04** | Transactional Email, Encrypted Object Storage & Monitoring *(Estimasi)* | Layanan email transaksional (Resend untuk verifikasi akun, undangan *workspace*, dan notifikasi sistem), object storage terenkripsi (Cloudflare R2/S3), serta *error/uptime monitoring*. | Rp125.000 / bln | 6 bln | **Rp750.000** | High | Bulan 1–6 (Recurring) | Memastikan *deliverability* email sistem tinggi, file pelanggan tersimpan aman terenkripsi, dan *alert* insiden tercatat *real-time*. |
| | **Subtotal Infrastructure & Security** | | | | **Rp4.800.000** | | **16,00% Total** | |

### 3.3 Marketing & Customer Acquisition — Rp7.800.000 (26,00%)

*Seluruh pos iklan digital dijalankan dengan mekanisme **Stage-Gated**: anggaran Bulan 4–6 hanya ditingkatkan apabila metrik Cost per Lead (CPL) dan aktivasi workspace pada Bulan 3 tervalidasi.*

| Kode | Nama Item | Deskripsi & Tujuan | Estimasi Harga Satuan | Kuantitas | Total Biaya | Prioritas | Periode | Justifikasi Bisnis |
|---|---|---|---:|---:|---:|---|---|---|
| **MKT-01** | Performance Digital Ads — Meta & Google Search *(Estimasi, Stage-Gated)* | Iklan akuisisi terukur menyasar pengambil keputusan UMKM/B2B (Google Search kata kunci CRM & Meta Ads *lead-gen/retargeting*). Distribusi bertahap: B3 Rp800rb, B4 Rp1.000rb, B5 Rp1.300rb, B6 Rp1.300rb. | Rp1.100.000 / bln *(rata-rata)* | 4 bln aktif | **Rp4.400.000** | High | Bulan 3–6 (Recurring / Variable) | Kanal tercepat untuk menguji *willingness-to-pay*, pesan nilai (*messaging*), dan *Customer Acquisition Cost (CAC)* nyata. |
| **MKT-02** | Content Production & Product Demo Assets *(Estimasi)* | Produksi video *walkthrough* fitur BizzLab CRM, konten edukasi manajemen prospek/penjualan (LinkedIn, Instagram, TikTok, YouTube), dan *case study* operasional. | Rp450.000 / bln | 4 bln | **Rp1.800.000** | High | Bulan 2–5 (Recurring / Campaign) | Menurunkan ketergantungan pada iklan berbayar melalui aset edukasi organik dan materi bantu *closing* tim sales. |
| **MKT-03** | GTM Launch Campaign, Live Demo Webinar & Komunitas UMKM *(Estimasi)* | Aktivasi *soft launch* (B3) dan *public launch push* (B5): sesi webinar demo langsung bagi pemilik UMKM, kolaborasi mikro-komunitas bisnis lokal, dan insentif *early-adopter onboarding*. | Rp500.000 / gel. | 2 gelombang | **Rp1.000.000** | Medium | Bulan 3 & Bulan 5 (One-Time) | Membangun kepercayaan melalui demo produk langsung (konversi B2B di Indonesia jauh lebih tinggi lewat edukasi interaktif). |
| **MKT-04** | Marketing Analytics, SEO & Email Nurturing Tools *(Estimasi)* | Alat pendukung pelacakan konversi *landing page*, riset kata kunci organik, dan otomasi *onboarding email sequence* untuk mendorong *upgrade* dari `Free` ke `Pro`. | Rp150.000 / bln | 4 bln | **Rp600.000** | Medium | Bulan 3–6 (Recurring) | Memastikan setiap rupiah anggaran iklan terukur hingga tingkat aktivasi dan konversi berbayar. |
| | **Subtotal Marketing & Customer Acquisition** | | | | **Rp7.800.000** | | **26,00% Total** | |

### 3.4 Branding & Sales Collateral — Rp2.700.000 (9,00%)

| Kode | Nama Item | Deskripsi & Tujuan | Estimasi Harga Satuan | Kuantitas | Total Biaya | Prioritas | Periode | Justifikasi Bisnis |
|---|---|---|---:|---:|---:|---|---|---|
| **BRD-01** | Company Profile, Sales Deck B2B & Investor Pitch Deck *(Estimasi)* | Penyusunan visual & tata letak profesional untuk *Company Profile* BizzLab Digital & Solutions, *Product Sales Deck* BizzLab CRM, dan *Investor Deck*. | Rp1.200.000 / paket | 1 paket | **Rp1.200.000** | High | Bulan 1–2 (One-Time: 50%/50%) | Instrumen utama dalam presentasi ke klien korporat/UMKM menengah maupun mitra strategis dan pendanaan lanjutan. |
| **BRD-02** | Brand Identity Kit & Communication Templates *(Estimasi)* | Standarisasi panduan visual BizzLab (tipografi, warna `#4132CD`, variasi logo, template media sosial, *proposal*, kop surat, dan *email signature*). | Rp750.000 / paket | 1 paket | **Rp750.000** | High | Bulan 1 (One-Time) | Menciptakan persepsi produk *Modern SaaS* yang matang dan konsisten di seluruh kanal komunikasi. |
| **BRD-03** | Commercial Landing Page Copywriting & Product Mockups *(Estimasi)* | Penulisan *copywriting* berorientasi konversi untuk *landing page* BizzLab CRM, aset *UI mockup* beresolusi tinggi, dan lisensi aset grafis komersial. | Rp750.000 / paket | 1 paket | **Rp750.000** | Medium | Bulan 2 (One-Time) | Mengubah trafik iklan dan organik menjadi pendaftar *trial* dengan proposisi nilai yang tajam dan bebas jargon teknis. |
| | **Subtotal Branding & Sales Collateral** | | | | **Rp2.700.000** | | **9,00% Total** | |

### 3.5 Legal & Compliance — Rp3.300.000 (11,00%)

| Kode | Nama Item | Deskripsi & Tujuan | Estimasi Harga Satuan | Kuantitas | Total Biaya | Prioritas | Periode | Justifikasi Bisnis |
|---|---|---|---:|---:|---:|---|---|---|
| **LEG-01** | Pendirian Badan Usaha (PT Perorangan) + NIB & NPWP Badan *(Estimasi)* | Pendirian badan hukum PT Perorangan via AHU Kemenkumham, penerbitan NIB (OSS RBA), NPWP Badan, dan kelengkapan pembukaan rekening giro perusahaan. *(Jika pendiri >1 orang, selisih konversi ke CV/PT UMK dapat memakai CTG-02).* | Rp1.000.000 / paket | 1 paket | **Rp1.000.000** | **Critical** | Bulan 1 (One-Time) | Syarat mutlak legalitas penagihan B2B, pendaftaran *Payment Gateway* resmi (Midtrans/Xendit), dan pemisahan rekening kas perusahaan. |
| **LEG-02** | Pendaftaran Merek Dagang "BizzLab" — DJKI Skema UMK *(Estimasi)* | Pengajuan perlindungan merek kelas perangkat lunak/SaaS (1 kelas prioritas: Kelas 9 atau 42) memanfaatkan tarif PNBP UMK termasuk pengecekan awal merek. | Rp1.100.000 / kelas | 1 kelas | **Rp1.100.000** | High | Bulan 2 (One-Time) | Melindungi kekayaan intelektual (IP) sebelum anggaran pemasaran dijalankan agar terhindar dari risiko sengketa merek. |
| **LEG-03** | Dokumen Legal SaaS: ToS, Privacy Policy (UU PDP) & Template SLA *(Estimasi)* | Penyusunan/review *Terms of Service*, *Privacy Policy* selaras UU No. 27/2022 (UU PDP), *Data Processing Addendum* ringkas, dan kontrak langganan klien B2B. | Rp1.200.000 / paket | 1 paket | **Rp1.200.000** | High | Bulan 2 (One-Time) | Mengurangi risiko hukum pengelolaan data pelanggan (CRM & PII) serta meningkatkan kepercayaan klien korporat. |
| | **Subtotal Legal & Compliance** | | | | **Rp3.300.000** | | **11,00% Total** | |

### 3.6 Business Operations — Rp1.900.000 (6,33%)

| Kode | Nama Item | Deskripsi & Tujuan | Estimasi Harga Satuan | Kuantitas | Total Biaya | Prioritas | Periode | Justifikasi Bisnis |
|---|---|---|---:|---:|---:|---|---|---|
| **OPS-01** | Business Email & Collaboration Workspace *(Estimasi)* | Langganan email korporat (`@bizzlab...`), penyimpanan dokumen bisnis terpusat, dan penjadwalan demo klien (setara Google Workspace / Zoho Workplace). | Rp150.000 / bln | 6 bln | **Rp900.000** | High | Bulan 1–6 (Recurring) | Menghilangkan penggunaan email gratis pribadi dalam korespondensi klien, *invoice*, dan pelaporan investor. |
| **OPS-02** | Komunikasi Bisnis & Nomor Resmi Customer Support *(Estimasi)* | Nomor seluler khusus dan paket konektivitas operasional untuk WhatsApp Business *onboarding* dan layanan bantuan pelanggan (terpisah dari perangkat pribadi founder). | Rp100.000 / bln | 6 bln | **Rp600.000** | Medium | Bulan 1–6 (Recurring) | Menjaga kontinuitas layanan pelanggan sebagai aset perusahaan yang terdokumentasi rapi. |
| **OPS-03** | Administrasi Keuangan, e-Materai, Giro & Pembukuan *(Estimasi)* | Pengadaan e-Materai untuk kontrak/invoice B2B, biaya administrasi rekening bisnis, pencetakan dokumen resmi terbatas, dan utilitas pembukuan pelaporan bulanan. | Rp200.000 / kuartal | 2 kuartal | **Rp400.000** | Medium | Bulan 1 & Bulan 4 (One-Time / Kuartalan) | Mendukung ketertiban administrasi fiskal, audit trail pembukuan, dan transparansi laporan penggunaan dana. |
| | **Subtotal Business Operations** | | | | **Rp1.900.000** | | **6,33% Total** | |

### 3.7 Contingency (Dana Cadangan Strategis) — Rp3.000.000 (10,00%)

*Dana cadangan disimpan di rekening perusahaan dan **tidak termasuk dalam rencana pengeluaran rutin Bulan 1–6**. Pencairan hanya dilakukan berdasarkan pemicu terukur (trigger criteria) dan persetujuan terdokumentasi.*

| Kode | Nama Item | Deskripsi & Tujuan | Estimasi Harga Satuan | Kuantitas | Total Biaya | Prioritas | Periode | Justifikasi Bisnis |
|---|---|---|---:|---:|---:|---|---|---|
| **CTG-01** | Technical, Scaling & Currency Buffer *(Reserve)* | Cadangan khusus lonjakan pemakaian *cloud/database/API* jika pertumbuhan trafik melebihi proyeksi, atau penyesuaian fluktuasi kurs USD pada layanan SaaS. | Rp1.500.000 / pool | 1 pool | **Rp1.500.000** | **Critical** *(Reserve)* | Bulan 1–6 (*On-Trigger Only*) | Melindungi stabilitas layanan produksi dari kejutan biaya infrastruktur atau nilai tukar. |
| **CTG-02** | Strategic Flexibility & Runway Extension Reserve *(Reserve)* | Cadangan strategis untuk penyesuaian badan hukum (mis. *upgrade* ke CV/PT bila diperlukan), penambahan anggaran *channel* iklan ber-ROI terbukti, atau perpanjangan *runway* pasca Bulan 6. | Rp1.500.000 / pool | 1 pool | **Rp1.500.000** | High *(Reserve)* | Bulan 1–6 (*On-Trigger Only*) | Memberikan ruang manuver strategis tanpa mengorbankan kesehatan kas inti perusahaan. |
| | **Subtotal Contingency** | | | | **Rp3.000.000** | | **10,00% Total** | |

---

### Rekonsiliasi Grand Total

| Ringkasan Verifikasi | Nilai |
|---|---:|
| Product Development (4 item) | Rp6.500.000 |
| Infrastructure & Security (4 item) | Rp4.800.000 |
| Marketing & Customer Acquisition (4 item) | Rp7.800.000 |
| Branding & Sales Collateral (3 item) | Rp2.700.000 |
| Legal & Compliance (3 item) | Rp3.300.000 |
| Business Operations (3 item) | Rp1.900.000 |
| Contingency Reserve (2 pool) | Rp3.000.000 |
| **GRAND TOTAL (23 Item / Pool)** | **Rp30.000.000** |

---

## 4. Allocation Visualization

### 4.1 Proporsi Alokasi Dana per Kategori

| Kategori | Alokasi (Rp) | Bobot | Visualisasi Proporsi |
|---|---:|---:|---|
| Marketing & Customer Acquisition | Rp7.800.000 | 26,00% | `█████████████░░░░░░░░░░░░` (26,0%) |
| Product Development | Rp6.500.000 | 21,67% | `███████████░░░░░░░░░░░░░░` (21,7%) |
| Infrastructure & Security | Rp4.800.000 | 16,00% | `████████░░░░░░░░░░░░░░░░░` (16,0%) |
| Legal & Compliance | Rp3.300.000 | 11,00% | `█████▌░░░░░░░░░░░░░░░░░░░` (11,0%) |
| Contingency Reserve | Rp3.000.000 | 10,00% | `█████░░░░░░░░░░░░░░░░░░░░` (10,0%) |
| Branding & Sales Collateral | Rp2.700.000 | 9,00% | `████▌░░░░░░░░░░░░░░░░░░░░` (9,0%) |
| Business Operations | Rp1.900.000 | 6,33% | `███░░░░░░░░░░░░░░░░░░░░░░` (6,3%) |

```mermaid
xychart-beta
    title "Alokasi Anggaran BizzLab per Kategori (dalam Juta Rp)"
    x-axis ["Marketing", "Product Dev", "Infra", "Legal", "Contingency", "Branding", "Operations"]
    y-axis "Juta Rupiah (IDR)" 0 --> 9
    bar [7.8, 6.5, 4.8, 3.3, 3.0, 2.7, 1.9]
```

### 4.2 Grafik Proyeksi Arus Kas & Saldo Kas 6 Bulan (Zero-Revenue Stress Test)

```mermaid
xychart-beta
    title "Outflow Bulanan (Bar) vs Saldo Kas Akhir (Garis) — Zero-Revenue Baseline (Juta Rp)"
    x-axis ["Bulan 1", "Bulan 2", "Bulan 3", "Bulan 4", "Bulan 5", "Bulan 6"]
    y-axis "Juta Rupiah (IDR)" 0 --> 30
    bar [4.825, 6.625, 3.725, 4.325, 4.225, 3.275]
    line [25.175, 18.55, 14.825, 10.5, 6.275, 3.0]
```

> [!TIP]
> Versi visual interaktif beresolusi tinggi (Donut Chart, Bar Chart, Kurva Cash Flow Dual-Scenario, dan layout cetak A4/PDF) tersedia di [BIZZLAB_FUNDING_BUDGET_PROPOSAL_30JT.html](file:///c:/Users/USER/Documents/Project/Bizzlab/Bizzlab%20Tenant/docs/BIZZLAB_FUNDING_BUDGET_PROPOSAL_30JT.html).

---

## 5. Six-Month Financial Projection

### 5.1 Proyeksi Arus Kas Bulanan (Baseline Penganggaran — Asumsi Pendapatan Rp0)

*Pendekatan konservatif standar investor: memastikan perusahaan **tetap bertahan penuh selama 6 bulan dengan cadangan Rp3.000.000 utuh** meskipun belum ada pendapatan masuk sama sekali.*

| Kategori Pengeluaran | Bulan 1 | Bulan 2 | Bulan 3 | Bulan 4 | Bulan 5 | Bulan 6 | Total 6 Bulan |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Product Development** | Rp850.000 | Rp1.550.000 | Rp850.000 | Rp1.550.000 | Rp850.000 | Rp850.000 | **Rp6.500.000** |
| **Infrastructure & Security** | Rp1.175.000 | Rp725.000 | Rp725.000 | Rp725.000 | Rp725.000 | Rp725.000 | **Rp4.800.000** |
| **Marketing & Acquisition** | Rp0 | Rp450.000 | Rp1.900.000 | Rp1.600.000 | Rp2.400.000 | Rp1.450.000 | **Rp7.800.000** |
| **Branding & Collateral** | Rp1.350.000 | Rp1.350.000 | Rp0 | Rp0 | Rp0 | Rp0 | **Rp2.700.000** |
| **Legal & Compliance** | Rp1.000.000 | Rp2.300.000 | Rp0 | Rp0 | Rp0 | Rp0 | **Rp3.300.000** |
| **Business Operations** | Rp450.000 | Rp250.000 | Rp250.000 | Rp450.000 | Rp250.000 | Rp250.000 | **Rp1.900.000** |
| **Contingency *(Ditahan)*** | Rp0 | Rp0 | Rp0 | Rp0 | Rp0 | Rp0 | **Rp0** *(Saldo Rp3 jt)* |
| **TOTAL OUTFLOW BULANAN** | **Rp4.825.000** | **Rp6.625.000** | **Rp3.725.000** | **Rp4.325.000** | **Rp4.225.000** | **Rp3.275.000** | **Rp27.000.000** |
| **Saldo Kas Awal** | Rp30.000.000 | Rp25.175.000 | Rp18.550.000 | Rp14.825.000 | Rp10.500.000 | Rp6.275.000 | — |
| **Saldo Kas Akhir *(Zero-Rev)*** | **Rp25.175.000** | **Rp18.550.000** | **Rp14.825.000** | **Rp10.500.000** | **Rp6.275.000** | **Rp3.000.000** | **Rp3.000.000 Reserve** |

### 5.2 Analisis Burn Rate & Runway

| Indikator Keuangan | Nilai | Analisis |
|---|---:|---|
| **Fixed Core Monthly Burn Rate** *(PD-01,02,03 + INF-01,02,04 + OPS-01,02)* | **Rp1.825.000 / bln** | Sangat rendah (*capital-efficient*). Cukup ~10 pelanggan `Pro` (asumsi Rp199rb/bln) untuk menutup seluruh *fixed burn* ini. |
| **Average Planned Monthly Burn (B1–B6)** *(Rp27.000.000 / 6)* | **Rp4.500.000 / bln** | Puncak belanja terjadi di Bulan 1–2 (Rp11,45 jt gabungan) karena biaya *one-time* legal, branding, dan QA; melandai di Bulan 3–6. |
| **Average Full-Envelope Allocation** *(Rp30.000.000 / 6)* | **Rp5.000.000 / bln** | Batas maksimum apabila seluruh dana cadangan ikut terpakai. |
| **Baseline Runway (Zero-Revenue)** | **6,0 bulan + 1,6 bulan** | Bulan 1–6 berjalan sesuai rencana penuh, dan cadangan Rp3.000.000 masih mampu menopang ~1,6 bulan *maintenance mode* di Bulan 7–8. |

### 5.3 Simulasi Sensitivitas Pendapatan (Ilustrasi Asumsi — Bukan Komitmen)

*Asumsi simulasi: Paket `Pro` BizzLab CRM ditetapkan pada estimasi **Rp199.000/workspace/bulan** (kotor), dengan estimasi biaya Payment Gateway/MDR **~2%** (net ~Rp195.020/workspace/bulan).*

| Skenario Simulasi | Paying Workspaces (B3 → B6) | Total Gross Revenue (6 Bln) | Estimasi Net Revenue *(stlh ~2% PG)* | MRR Kotor Bulan 6 | Saldo Kas Akhir Bulan 6 | Implikasi Operasional |
|---|---|---:|---:|---:|---:|---|
| **Zero-Revenue Stress Test** *(Baseline)* | 0 → 0 → 0 → 0 | Rp0 | Rp0 | Rp0 | **Rp3.000.000** | 100% *Contingency* tetap aman; 1,6 bln *buffer*. |
| **Skenario Konservatif** *(Validasi Minimum)* | 0 → 3 → 6 → 10 | Rp3.781.000 | Rp3.705.380 | Rp1.990.000 | **Rp6.705.380** | **MRR B6 sudah menutup 100% Fixed Core Burn** (Rp1,825 jt/bln); runway berlanjut >9 bulan. |
| **Skenario Base Target** *(Konversi Normal)* | 2 → 6 → 12 → 20 | Rp7.960.000 | Rp7.800.800 | Rp3.980.000 | **Rp10.800.800** | Bulan 6 mencapai ***net cash flow* positif (+Rp625.400)**; siap ekspansi mandiri atau *seed round*. |

### 5.4 Skenario Penghematan Jika Dana Terbatas (Lean / Austerity Mode)

Apabila pencairan dana dilakukan bertahap (*tranche*), atau hasil eksperimen pasar Bulan 3 memerlukan perpanjangan waktu validasi (*pivot/iteration*), BizzLab menerapkan protokol **Lean Mode** yang memangkas pengeluaran 6 bulan sebesar **Rp11.350.000 (turun 42,04% dari Rp27.000.000 menjadi Rp15.650.000)**:

| Pos Penyesuaian (Lean Mode) | Baseline 6 Bln | Lean Mode 6 Bln | Penghematan | Strategi Penghematan |
|---|---:|---:|---:|---|
| PD-02 & PD-03 (API & Design Tools) | Rp3.000.000 | Rp600.000 | Rp2.400.000 | Figma *free tier* + batasi kuota API ke Rp100rb/bln |
| PD-04 (Siklus QA/Security) | Rp1.400.000 | Rp700.000 | Rp700.000 | Cukup 1 siklus audit utama sebelum *public launch* |
| INF-01 (Cloud VPS Tier) | Rp2.100.000 | Rp1.500.000 | Rp600.000 | *Right-sizing* ke VPS Rp250rb/bln saat beban awal rendah |
| MKT-01 s/d MKT-04 (Marketing Mix) | Rp7.800.000 | Rp3.200.000 | Rp4.600.000 | Fokus *outbound/organik*, iklan terarah Rp2 jt total, konten *in-house*, *analytics free tier* |
| BRD-01 s/d BRD-03 (Branding) | Rp2.700.000 | Rp1.200.000 | Rp1.500.000 | Produksi *deck* & *copywriting* secara *in-house* dengan template premium |
| LEG-02 (Pendaftaran Merek DJKI) | Rp1.100.000 | Rp0 | Rp1.100.000 | Tunda pengajuan merek hingga pasca 10 *paying customers* pertama |
| OPS-01 (Email Bisnis) | Rp900.000 | Rp450.000 | Rp450.000 | Gunakan Zoho Mail paket dasar (~Rp75rb/bln) |
| **Total Penghematan 6 Bulan** | — | — | **Rp11.350.000** | **Total Pengeluaran 6 Bulan Lean Mode: Rp15.650.000** |

- **Dampak terhadap Runway:** Dengan sisa kas Rp14.350.000 di akhir Bulan 6 dan *Lean Core Burn* hanya **Rp1.250.000/bulan**, dana Rp30.000.000 mampu menopang operasional hingga **~17,5 bulan** (*survival runway*), atau cukup berjalan 6 bulan penuh bila pendanaan awal terbatas di kisaran **Rp18–20 juta**.

---

## 6. Implementation Timeline (Roadmap 6 Bulan)

```mermaid
flowchart LR
    P1["FASE 1: FOUNDATION\n(Bulan 1-2)\nPT Perorangan, Infra Prod,\nBrand Kit, Deck, QA Cycle 1"] --> P2["FASE 2: LAUNCH & VALIDATION\n(Bulan 3-4)\nSoft Launch, Pilot Users,\nAds Batch 1, QA Cycle 2"]
    P2 --> P3["FASE 3: TRACTION & MONETIZATION\n(Bulan 5-6)\nPublic Push, Konversi Pro,\nEvaluasi CAC/MRR & Scaling"]
```

| Bulan | Fase | Fokus Eksekusi Utama | Output / Deliverable Konkret | Budget Terjadwal |
|---|---|---|---|---:|
| **Bulan 1** | Foundation | Setup VPS *production* + MongoDB Replica Set + Domain `.com`/`.id` + Cloudflare WAF; pendaftaran **PT Perorangan (NIB/NPWP)** & rekening giro; *Brand Identity Kit*; mulai *Company Profile & Pitch Deck*; penyempurnaan modul inti BizzLab CRM. | Server *staging/prod* aktif, badan hukum & rekening bisnis terbit, *brand guidelines* final. | **Rp4.825.000** |
| **Bulan 2** | Pre-Launch Readiness | Finalisasi *Pitch Deck*, *Sales Deck*, dan *Landing Page* komersial; pengajuan **Merek DJKI (UMK)**; penyelesaian **ToS & Privacy Policy UU PDP**; **QA & Security Audit Siklus 1**; produksi batch konten demo awal; *onboarding* 10–15 pengguna pilot tertutup. | Produk *release candidate* lolos audit keamanan, dokumen legal terpasang di aplikasi, 10–15 *pilot workspaces*. | **Rp6.625.000** |
| **Bulan 3** | Soft Launch & Market Test | **Soft Launch BizzLab CRM**; aktivasi iklan digital tahap uji (Rp800rb) & Webinar Demo UMKM #1; pemasangan *tracking analytics* & *email nurturing*; aktivasi *Payment Gateway* (Midtrans/Xendit) untuk paket `Pro`. | *Commercial landing page live*, data CPL & tingkat aktivasi *trial* gelombang pertama. | **Rp3.725.000** |
| **Bulan 4** | Optimization & Hardening | Evaluasi *gate* Bulan 3 (optimasi *funnel* & *onboarding*); **QA & Security Hardening Siklus 2** berdasarkan umpan balik pengguna nyata; eskalasi terukur iklan digital (Rp1.000rb); publikasi 2–3 studi kasus pelanggan awal. | Penurunan *friction* registrasi-ke-aktivasi, stabilitas sistem terverifikasi pada beban *live*, konversi `Pro` awal. | **Rp4.325.000** |
| **Bulan 5** | Public Growth Push | **Public Launch Campaign #2** (webinar/kolaborasi komunitas UMKM); peningkatan iklan pada kanal berkinerja terbaik (Rp1.300rb); optimalisasi fitur retensi BizzLab CRM dan persiapan *cross-sell* ekosistem BizzLab. | Pertumbuhan *active workspaces* terukur, data retensi 30-hari awal, peningkatan MRR bulanan. | **Rp4.225.000** |
| **Bulan 6** | Monetization & Next-Stage Prep | Optimasi efisiensi CAC & retensi pelanggan `Pro`; audit laporan keuangan 6 bulan penuh; evaluasi penggunaan/pengembalian saldo cadangan Rp3 jt; penyusunan rencana pertumbuhan Fase 2 (ekspansi mandiri atau *follow-on funding*). | Laporan kinerja & keuangan 6 bulan teraudit internal, bukti validasi *unit economics* (CAC vs ARPU). | **Rp3.275.000** |

---

## 7. Expected Business Outcomes & Milestones

Sesuai prinsip transparansi investor, kami memisahkan secara tegas antara **Komitmen Eksekusi** (sepenuhnya dalam kendali tim), **Target Kinerja** (sasaran operasional terukur), dan **Asumsi Pasar** (variabel eksternal yang akan diuji di lapangan).

### 7.1 Pemisahan Tegas: Komitmen vs Target vs Asumsi

| Kategori | Definisi | Contoh Konkret pada Proposal Ini |
|---|---|---|
| **Komitmen (Commitments)** | Deliverable & disiplin tata kelola yang **100% menjadi tanggung jawab tim** dan dapat diverifikasi objektif. | Penyelesaian badan hukum PT Perorangan + dokumen UU PDP, kesiapan infrastruktur *production* ber-backup, audit QA/security 2 siklus, pelaporan keuangan bulanan tepat waktu, Rp0 penggunaan dana pribadi, dan menjaga cadangan Rp3 jt tetap *on-trigger*. |
| **Target (Targets)** | Capaian bisnis dan traksi yang **dikejar melalui eksekusi GTM** dalam 6 bulan dan dievaluasi lewat KPI berkala. | 150–300 *qualified leads*, 30–50 *active workspaces*, konversi 10–20 *paying customers* pada akhir Bulan 6, serta MRR kotor Rp1,99 jt – Rp3,98 jt/bulan. |
| **Asumsi (Assumptions)** | Parameter pasar yang **belum terbukti secara historis** dan akan divalidasi secara empiris pada Bulan 3–4. | Harga paket `Pro` di kisaran Rp199.000/bulan, estimasi CPL Rp15.000–Rp30.000 untuk prospek UMKM, konversi *lead-to-trial* 20%–30%, dan *trial-to-paid* 15%–25%. |

### 7.2 Pemetaan Alokasi Dana ke Hasil Bisnis Terukur

| Pos Anggaran | Alokasi | Deliverable / Outcome Utama | KPI Pengukuran (Bulan 6) | Klasifikasi |
|---|---:|---|---|---|
| **Product Development** | Rp6.500.000 | BizzLab CRM siap komersial (*onboarding* mandiri, billing `Free`/`Pro`, integrasi notifikasi/AI *capped*, lolos 2 siklus QA/Security). | 0 isu keamanan *critical/high* terbuka; *release readiness* 100% di Bulan 2. | Komitmen |
| **Infrastructure & Security** | Rp4.800.000 | Infrastruktur *production-grade* (VPS + MongoDB Replica Set + backup harian + WAF + monitoring). | Target *uptime* ≥ 99,5%; *automated backup* teruji bulanan; latensi API responsif. | Komitmen & Target |
| **Legal & Compliance** | Rp3.300.000 | Entitas hukum aktif, rekening giro bisnis, dokumen ToS/UU PDP terpublikasi, dan bukti *filing* merek DJKI. | 100% kelengkapan legal B2B & integrasi *Payment Gateway* terverifikasi di B1–B2. | Komitmen |
| **Branding & Collateral** | Rp2.700.000 | *Brand kit*, *Company Profile*, *Sales Deck*, *Investor Deck*, dan *Commercial Landing Page*. | Seluruh materi *sales* siap digunakan sebelum *Soft Launch* (akhir Bulan 2). | Komitmen |
| **Marketing & Acquisition** | Rp7.800.000 | Corong akuisisi terukur (iklan *stage-gated*, konten demo, webinar komunitas UMKM). | Target: **150–300 *qualified leads***, **30–50 *active workspaces***, **10–20 *paying customers***. | Target *(berbasis Asumsi)* |
| **Business Operations** | Rp1.900.000 | Operasional komunikasi, *customer support*, dan pembukuan korporat yang terpisah dari akun pribadi. | 6 laporan keuangan & KPI bulanan lengkap dengan bukti transaksi (*receipt-backed*). | Komitmen |
| **Contingency Reserve** | Rp3.000.000 | Proteksi likuiditas & fleksibilitas operasional. | Target minimal **≥ 70%–100% utuh** di akhir B6 kecuali pemicu strategis terverifikasi. | Komitmen Tata Kelola |

### 7.3 Revenue Generation Milestones *(Target & Asumsi — Bukan Jaminan)*

1. **Milestone 1 — First Commercial Readiness (Akhir Bulan 2):** BizzLab CRM *live* di domain resmi, sistem *Free/Pro* + *Payment Gateway* aktif, dan 10–15 *pilot workspaces* menggunakan produk dalam operasional nyata.
2. **Milestone 2 — First Paying Customers (Bulan 3–4):** Validasi transaksi berbayar pertama (target 2–6 *paying workspaces*) sebagai bukti nyata *willingness-to-pay* pasar UMKM Indonesia.
3. **Milestone 3 — Core Burn Coverage (Bulan 5–6, Skenario Konservatif):** Mencapai **10 *paying workspaces*** (~Rp1.990.000 MRR kotor) sehingga pendapatan berulang mulai menutup 100% *Fixed Core Monthly Burn* (Rp1.825.000/bln).
4. **Milestone 4 — Positive Monthly Cash Flow Signal (Bulan 6, Skenario Base):** Mencapai **20 *paying workspaces*** (~Rp3.980.000 MRR kotor), melampaui total *outflow* bulanan Bulan 6 (Rp3.275.000) dan membuka jalur pertumbuhan mandiri.

---

## 8. Risk & Contingency Planning

### 8.1 Matriks Risiko Utama & Mitigasi

| No | Risiko Bisnis / Teknis | Probabilitas | Dampak | Mitigasi Preventif | Rencana Kontingensi (Jika Terjadi) |
|---:|---|---|---|---|---|
| 1 | **CAC / Biaya Iklan Lebih Mahal dari Asumsi** | Tinggi | Tinggi | Iklan dijalankan *stage-gated* mulai B3 (Rp800rb dulu); tidak membakar dana sebelum *landing page* & *onboarding* siap. | Hentikan kampanye ber-CPL tinggi dalam 14 hari; alihkan ke penjualan langsung/komunitas UMKM dan konten organik; tahan sisa anggaran MKT-01. |
| 2 | **Siklus Konversi `Free` ke `Pro` Lebih Lambat** | Sedang | Tinggi | Berikan *assisted onboarding* bagi 20 pengguna awal & wawancara alasan belum *upgrade*. | Aktifkan protokol **Lean Mode** pada Bulan 4 untuk memperpanjang *runway* sambil menyempurnakan fitur pemicu *upgrade*. |
| 3 | **Fluktuasi Kurs USD & Kenaikan Harga Vendor Cloud/AI** | Sedang | Sedang | Pilih vendor dengan tarif transparan, terapkan *hard cap* pada kuota AI/API (PD-02), optimalkan *tier* gratis/UMK yang sah. | Gunakan alokasi **CTG-01** (maks. Rp1,5 jt) atau migrasi beban ke *provider* cloud lokal yang lebih kompetitif. |
| 4 | **Kebutuhan Badan Hukum Berubah (mis. >1 Pendiri -> CV/PT Umum)** | Sedang | Sedang | Mulai dengan PT Perorangan (Rp1 jt) bila 1 pendiri agar dana tidak terserap di awal. | Gunakan sebagian **CTG-02** untuk menutup selisih biaya notaris pendirian CV/PT UMK bila struktur kepemilikan mensyaratkan multi-pendiri. |
| 5 | **Insiden Keamanan / Downtime saat Launch** | Rendah | Sangat Tinggi | Jalankan audit keamanan & QA sebelum *launch* (PD-04), *automated daily backup*, dan WAF Cloudflare. | Lakukan *rollback* ke *snapshot* bersih dalam <1 jam; manfaatkan **CTG-01** bila perlu *scale-up* server darurat. |

### 8.2 Tata Kelola Pencairan Dana Cadangan (Contingency Governance)

Dana cadangan **Rp3.000.000 (CTG-01 & CTG-02)** tidak boleh digunakan untuk pengeluaran rutin tanpa kondisi pemicu:
1. **Ambang Pemicu Terukur:** Hanya cair bila terjadi (a) lonjakan beban server/API karena pertumbuhan pengguna nyata, (b) deviasi biaya legal/kurs >15% dari estimasi, atau (c) keputusan strategis memperpanjang *runway* / menggandakan kanal iklan dengan rasio LTV:CAC yang tervalidasi.
2. **Persetujuan Tertulis:** Setiap pencairan cadangan di atas **Rp500.000** wajib disertai catatan justifikasi tertulis dan persetujuan/pemberitahuan investor sesuai kesepakatan.
3. **Prinsip Sisa Dana:** Apabila hingga akhir Bulan 6 dana cadangan (atau efisiensi dari pos lain) tidak terpakai, dana tersebut **tetap tercatat sebagai kas perusahaan** untuk mendukung *runway* Bulan 7+ dan tidak dibagikan sebagai bonus konsumtif.

---

## 9. Financial Accountability & Reporting

Untuk membangun kepercayaan jangka panjang dengan investor/mitra strategis, **BizzLab Digital & Solutions** menerapkan standar akuntabilitas keuangan berikut sejak hari pertama pencairan dana:

### 9.1 Pemisahan Kas & Kontrol Pengeluaran
- **Rekening Terpisah (Dedicated Business Account):** 100% dana Rp30.000.000 ditempatkan pada rekening perusahaan atas nama entitas BizzLab — **nol pencampuran (*zero commingling*)** dengan rekening pribadi founder.
- **Larangan Biaya Pribadi:** Pengeluaran pribadi founder (biaya hidup, konsumsi personal, perangkat non-bisnis) **dikecualikan sepenuhnya** dari penggunaan dana ini.
- **Kewajiban Bukti Transaksi:** Setiap transaksi wajib memiliki *invoice*, kuitansi vendor, atau mutasi rekening yang diarsipkan secara digital per bulan.
- **Mekanisme Stage-Gate & Re-Alokasi:** Pergeseran antar-kategori hingga **10%** dicatat dalam laporan bulanan dengan alasan operasional; pergeseran di atas **10%** atau pencairan dana cadangan >Rp500.000 dikomunikasikan terlebih dahulu kepada investor.

### 9.2 Jadwal & Format Pelaporan Investor

| Jenis Laporan | Frekuensi | Batas Waktu | Isi Utama |
|---|---|---|---|
| **Monthly Financial & Traction Update** | Bulanan (6x) | Tanggal 5 setiap bulan | *Budget vs Actual* per kategori, *monthly burn rate*, saldo kas aktual, progres *milestone* produk, metrik *leads/trial/paying*, dan daftar kendala (*blockers*). |
| **Mid-Point Gate Review (Akhir Bulan 3)** | 1x (Akhir B3) | Minggu ke-1 Bulan 4 | Evaluasi kelayakan *scale-up* anggaran iklan (MKT-01 B4–B6), validasi *Product-Market Fit* awal, dan keputusan lanjut *Base Plan* atau aktifkan *Lean Mode*. |
| **Final 6-Month Accountability Report** | 1x (Akhir B6) | 14 hari pasca Bulan 6 | Rekonsiliasi lengkap seluruh penyerapan dari Rp30.000.000, bukti aset legal/produk yang terbangun, laporan *unit economics* aktual, saldo kas akhir, dan peta jalan tahap berikutnya. |

---

*Dokumen ini disusun oleh **BizzLab Digital & Solutions** sebagai acuan perencanaan anggaran penggunaan dana Rp30.000.000. Seluruh angka estimasi pasar akan direkonsiliasi secara berkala terhadap realisasi aktual dalam laporan bulanan.*
