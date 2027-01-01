import {
  BarChart3,
  BedDouble,
  Bell,
  Building2,
  Crown,
  LayoutDashboard,
  Receipt,
  Settings,
  Shield,
  ShieldCheck,
  Tag,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';

export const navigationGroups = [
  {
    title: 'Operasional',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, auditOnly: false, superAdminOnly: false },
      { to: '/rooms', label: 'Kamar & Sewa', icon: BedDouble, auditOnly: false, superAdminOnly: false },
      { to: '/notifications', label: 'Notifikasi', icon: Bell, auditOnly: false, superAdminOnly: false },
    ],
  },
  {
    title: 'Keuangan & Klien',
    items: [
      { to: '/tenants', label: 'Penghuni & Ledger', icon: Users, auditOnly: false, superAdminOnly: false },
      { to: '/payments', label: 'Pembayaran & Deposit', icon: Wallet, auditOnly: false, superAdminOnly: false },
      { to: '/expenses', label: 'Pengeluaran & Laba', icon: Receipt, auditOnly: false, superAdminOnly: false },
      { to: '/reports', label: 'Laporan & Analitik', icon: BarChart3, auditOnly: true, superAdminOnly: false },
    ],
  },
  {
    title: 'Master & Kontrol',
    items: [
      { to: '/catalog', label: 'Tarif & Katalog', icon: Tag, auditOnly: false, superAdminOnly: false },
      { to: '/properties', label: 'Properti & Kamar', icon: Building2, auditOnly: false, superAdminOnly: false },
      { to: '/members', label: 'Anggota & Akses', icon: UserCog, auditOnly: false, superAdminOnly: false },
      { to: '/audit-logs', label: 'Audit Log', icon: ShieldCheck, auditOnly: true, superAdminOnly: false },
      { to: '/billing', label: 'Paket & Langganan', icon: Crown, auditOnly: false, superAdminOnly: false },
      { to: '/admin/plans', label: 'Super-Admin Paket', icon: Shield, auditOnly: false, superAdminOnly: true },
      { to: '/settings', label: 'Pengaturan', icon: Settings, auditOnly: false, superAdminOnly: false },
    ],
  },
] as const;
