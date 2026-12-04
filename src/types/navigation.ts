import type { ReactNode } from 'react';

export type NavKey =
  | 'customer:catalog'
  | 'customer:studio3d'
  | 'customer:cart'
  | 'customer:orders'
  | 'customer:tracking'
  | 'customer:promos'
  | 'customer:surveys'
  | 'customer:complaints'
  | 'admin:sales'
  | 'admin:employees'
  | 'admin:performance'
  | 'admin:kpi'
  | 'admin:work_notifs'
  | 'admin:feedback'
  | 'crm:kpi_dashboard'
  | 'crm:location_trends'
  | 'crm:loyalty'
  | 'crm:engagement'
  | 'crm:early_warning'
  | 'crm:dashboard'
  | 'crm:prospects'
  | 'crm:customers'
  | 'crm:followups'
  | 'crm:analytics'
  | 'crm:packages'
  | 'crm:studio3d'
  | 'crm:settings';

export interface SidebarItem {
  key: NavKey;
  label: string;
  badge?: number;
  renderIcon: (active: boolean) => ReactNode;
}

export interface SidebarGroup {
  title: string;
  items: SidebarItem[];
}

export function getSidebarMeta(nav: NavKey): { title: string; subtitle: string } {
  switch (nav) {
    case 'customer:catalog':
      return {
        title: 'Katalog Furnitur',
        subtitle: 'Jelajahi seri furnitur pilihan Ruangrupa Living beserta stok dan promo aktif',
      };
    case 'customer:studio3d':
      return {
        title: 'Studio 3D Furnitur',
        subtitle: 'Putar 360°, ubah material kayu/kain, lihat tampilan terurai, dan tata ruang 3D interaktif',
      };
    case 'customer:cart':
      return {
        title: 'Keranjang Belanja',
        subtitle: 'Atur jumlah furnitur, terapkan kode promo, dan selesaikan checkout pengiriman',
      };
    case 'customer:orders':
      return {
        title: 'Pesanan Saya',
        subtitle: 'Pantau status pembayaran dan riwayat pengiriman pesanan furnitur Anda',
      };
    case 'customer:tracking':
      return {
        title: 'Auto Tracking',
        subtitle: 'Pelacakan otomatis status QC, armada pengiriman, dan perakitan furnitur secara real-time',
      };
    case 'customer:promos':
      return {
        title: 'Promo & Penawaran',
        subtitle: 'Daftar penawaran khusus dan kode promo aktif untuk pelanggan Ruangrupa Living',
      };
    case 'customer:surveys':
      return {
        title: 'Survei Kepuasan',
        subtitle: 'Berikan penilaian pengalaman belanja Anda bersama Ruangrupa Living',
      };
    case 'customer:complaints':
      return {
        title: 'Bantuan & Keluhan',
        subtitle: 'Sampaikan pertanyaan pengiriman atau kendala produk dan pantau statusnya',
      };
    case 'admin:sales':
      return {
        title: 'Data Penjualan',
        subtitle: 'Rekapitulasi nilai kontrak, retainer aktif, dan tren pendapatan',
      };
    case 'admin:employees':
      return {
        title: 'Akun Karyawan',
        subtitle: 'Manajemen akses konsultan internal, target bulanan, dan kata sandi tim',
      };
    case 'admin:performance':
      return {
        title: 'Performa Tim',
        subtitle: 'Monitoring produktivitas anggota tim, tingkat penyelesaian jadwal, dan aktivitas',
      };
    case 'admin:kpi':
      return {
        title: 'KPI CRM Eksekutif',
        subtitle: '6 KPI utama CRM dengan rumus sederhana dan tabel rincian transaksi aktual',
      };
    case 'admin:work_notifs':
      return {
        title: 'Notifikasi Pekerjaan',
        subtitle: 'Deteksi keterlambatan tenggat konsultansi & eskalasi jadwal prioritas',
      };
    case 'admin:feedback':
      return {
        title: 'Masukan Anonim',
        subtitle: 'Evaluasi internal terenkripsi dan tindak lanjut aspirasi tim',
      };
    case 'crm:dashboard':
      return {
        title: 'Dashboard CRM',
        subtitle: 'Ringkasan pipeline perusahaan prospek, klien resmi, dan jadwal aktif',
      };
    case 'crm:prospects':
      return {
        title: 'Pipeline Furniture',
        subtitle: 'Kelola prospek jual beli furniture (Interest, Negosiasi, Follow Up, Approve, Reject)',
      };
    case 'crm:customers':
      return {
        title: 'Customer Perusahaan B2B',
        subtitle: 'Daftar perusahaan B2B resmi, tingkatan loyalitas (Reguler–Gold), dan riwayat pembelian',
      };
    case 'crm:followups':
      return {
        title: 'Jadwal Tim',
        subtitle: 'Agenda survey lapangan, presentasi feasibility, dan follow-up tenggat',
      };
    case 'crm:analytics':
      return {
        title: 'Analitik Internal',
        subtitle: 'Visualisasi konversi pipeline, kontribusi konsultan, dan tren kontrak',
      };
    case 'crm:kpi_dashboard':
      return {
        title: 'Dashboard KPI CRM',
        subtitle: '6 KPI utama CRM dengan rumus sederhana dari data transaksi aktual',
      };
    case 'crm:location_trends':
      return {
        title: 'Tren Pembelian per Lokasi',
        subtitle: 'Perilaku pembelian pelanggan, produk terlaris, frekuensi, dan retensi antarwilayah',
      };
    case 'crm:loyalty':
      return {
        title: 'Loyalitas & Diskon B2B',
        subtitle: 'Tingkatan loyalitas B2B Reguler (0%), Copper (3%), Silver (7%), Gold (15%) & riwayat pembelian',
      };
    case 'crm:engagement':
      return {
        title: 'Engagement Email & Website',
        subtitle: 'Kampanye email tersegmentasi, promo website, interaksi pelanggan, dan pelacakan UTM',
      };
    case 'crm:early_warning':
      return {
        title: 'Early Warning System',
        subtitle: 'Pemantauan target pendapatan Rp30 Jt/bulan karyawan, tren 12 bulan, dan risiko churn pelanggan',
      };
    case 'crm:packages':
      return {
        title: 'Produk Furnitur',
        subtitle: 'Katalog furnitur Ruangrupa Living beserta harga, diskon, dan stok gudang',
      };
    case 'crm:studio3d':
      return {
        title: 'Studio 3D Furnitur',
        subtitle: 'Inspeksi model 3D komponen, simulasi finishing, dan showroom tata ruang Ruangrupa Living',
      };
    case 'crm:settings':
      return {
        title: 'Pengaturan Sistem',
        subtitle: 'Identitas Ruangrupa Living, efek Liquid Glass, dan sinkronisasi database CRM',
      };
  }
}
