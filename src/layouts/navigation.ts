import {
  BedDouble,
  Building2,
  LayoutDashboard,
  Settings,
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
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, auditOnly: false },
      { to: '/rooms', label: 'Kamar & Sewa', icon: BedDouble, auditOnly: false },
    ],
  },
  {
    title: 'Keuangan & Klien',
    items: [
      { to: '/tenants', label: 'Penghuni & Ledger', icon: Users, auditOnly: false },
      { to: '/payments', label: 'Pembayaran & Deposit', icon: Wallet, auditOnly: false },
    ],
  },
  {
    title: 'Master & Kontrol',
    items: [
      { to: '/catalog', label: 'Tarif & Katalog', icon: Tag, auditOnly: false },
      { to: '/properties', label: 'Properti & Kamar', icon: Building2, auditOnly: false },
      { to: '/members', label: 'Anggota & Akses', icon: UserCog, auditOnly: false },
      { to: '/audit-logs', label: 'Audit Log', icon: ShieldCheck, auditOnly: true },
      { to: '/settings', label: 'Pengaturan', icon: Settings, auditOnly: false },
    ],
  },
] as const;
