import type {
  BranchMasterEntry,
  MachineCondition,
  MachineIntakeType,
  MachineLocationHistoryEntry,
  MachineRecord,
  MachineRhpLinkEntry,
  MachineStatus,
  RhpCandidateContractMatch,
  RhpLinkStatus,
  RhpTransaction,
} from '../types/rhp.ts';
import { getBangkokYear } from './rhpCalculator.ts';

export const MACHINE_INTAKE_META: Record<
  MachineIntakeType,
  {
    value: MachineIntakeType;
    thaiLabel: string;
    shortThai: string;
    description: string;
  }
> = {
  'Repossessed due to Payment Default': {
    value: 'Repossessed due to Payment Default',
    thaiLabel: 'ยึดคืนเนื่องจากลูกค้าผิดนัดชำระเงิน',
    shortThai: 'ยึดคืน (ผิดนัดชำระ)',
    description: 'เครื่องจักรที่ฝ่าย Risk Control ดำเนินการยึดคืนจากการผิดนัดชำระหนี้',
  },
  'Voluntary Return by Customer': {
    value: 'Voluntary Return by Customer',
    thaiLabel: 'ลูกค้าสมัครใจส่งคืนเครื่องจักร',
    shortThai: 'ลูกค้าส่งคืนสมัครใจ',
    description: 'เครื่องจักรที่ลูกค้าติดต่อส่งคืนบริษัทด้วยความสมัครใจ',
  },
};

export const MACHINE_CONDITION_META: Record<
  MachineCondition,
  {
    value: MachineCondition;
    thaiLabel: string;
    toneClass: string;
  }
> = {
  Normal: {
    value: 'Normal',
    thaiLabel: 'สภาพปกติ',
    toneClass: 'text-emerald-700',
  },
  'Minor Damage': {
    value: 'Minor Damage',
    thaiLabel: 'เสียหายเล็กน้อย',
    toneClass: 'text-amber-700',
  },
  'Major Damage': {
    value: 'Major Damage',
    thaiLabel: 'เสียหายรุนแรง',
    toneClass: 'text-red-700',
  },
  'Pending Inspection': {
    value: 'Pending Inspection',
    thaiLabel: 'รอตรวจสอบสภาพ',
    toneClass: 'text-slate-700',
  },
};

export const MACHINE_STATUS_META: Record<
  MachineStatus,
  {
    value: MachineStatus;
    thaiLabel: string;
    shortThai: string;
    description: string;
    toneClass: string;
  }
> = {
  Received: {
    value: 'Received',
    thaiLabel: 'รับเครื่องจักรแล้ว',
    shortThai: 'รับเข้าแล้ว',
    description: 'บันทึกการรับคืนเครื่องจักรเข้าสู่ความรับผิดชอบของ Risk Control แล้ว',
    toneClass: 'text-[#0F2942]',
  },
  'In Storage': {
    value: 'In Storage',
    thaiLabel: 'อยู่ระหว่างจัดเก็บ',
    shortThai: 'อยู่ระหว่างจัดเก็บ',
    description: 'จัดเก็บเครื่องจักรไว้ที่สาขาหรือลานจัดเก็บที่รับผิดชอบ',
    toneClass: 'text-slate-800',
  },
  'Under Inspection': {
    value: 'Under Inspection',
    thaiLabel: 'อยู่ระหว่างตรวจสอบ',
    shortThai: 'อยู่ระหว่างตรวจสอบ',
    description: 'อยู่ระหว่างตรวจเช็คสภาพทางเทคนิคหรือประเมินความเสียหาย',
    toneClass: 'text-amber-800',
  },
  'Redemption Processing': {
    value: 'Redemption Processing',
    thaiLabel: 'อยู่ระหว่างดำเนินการไถ่ถอน',
    shortThai: 'ดำเนินการไถ่ถอน',
    description: 'ลูกค้าอยู่ระหว่างดำเนินการตามเงื่อนไขไถ่ถอนหรือปรับโครงสร้าง',
    toneClass: 'text-blue-800',
  },
  'Redeemed / Released': {
    value: 'Redeemed / Released',
    thaiLabel: 'ไถ่ถอนหรือส่งมอบคืนแล้ว',
    shortThai: 'ไถ่ถอน/ส่งมอบคืนแล้ว',
    description: 'ดำเนินการไถ่ถอนหรือส่งมอบเครื่องจักรคืนเรียบร้อยแล้ว',
    toneClass: 'text-emerald-800',
  },
  'Other Disposition': {
    value: 'Other Disposition',
    thaiLabel: 'ดำเนินการในรูปแบบอื่น',
    shortThai: 'ดำเนินการรูปแบบอื่น',
    description: 'อยู่ระหว่างดำเนินการจัดการเครื่องจักรในแนวทางอื่นตามมติฝ่าย Risk Control',
    toneClass: 'text-slate-700',
  },
};

export const RHP_LINK_STATUS_META: Record<
  RhpLinkStatus,
  {
    value: RhpLinkStatus;
    thaiLabel: string;
    toneClass: string;
  }
> = {
  'Not Linked': {
    value: 'Not Linked',
    thaiLabel: 'ยังไม่ได้เชื่อมโยง',
    toneClass: 'text-slate-600',
  },
  'Pending Confirmation': {
    value: 'Pending Confirmation',
    thaiLabel: 'รอการยืนยัน',
    toneClass: 'text-amber-700',
  },
  Linked: {
    value: 'Linked',
    thaiLabel: 'เชื่อมโยงแล้ว',
    toneClass: 'text-emerald-700',
  },
};

export const DEFAULT_BRANCH_MASTER_SEEDS: Array<{
  branchId: string;
  province: string;
  branchName: string;
}> = [
  { branchId: 'BRN-001', province: 'กรุงเทพมหานคร', branchName: 'สำนักงานใหญ่ (กรุงเทพมหานคร)' },
  { branchId: 'BRN-002', province: 'พระนครศรีอยุธยา', branchName: 'สาขาอยุธยา (วังน้อย)' },
  { branchId: 'BRN-003', province: 'ชลบุรี', branchName: 'สาขาชลบุรี' },
  { branchId: 'BRN-004', province: 'ระยอง', branchName: 'สาขาระยอง' },
  { branchId: 'BRN-005', province: 'นครราชสีมา', branchName: 'สาขานครราชสีมา' },
  { branchId: 'BRN-006', province: 'ขอนแก่น', branchName: 'สาขาขอนแก่น' },
  { branchId: 'BRN-007', province: 'เชียงใหม่', branchName: 'สาขาเชียงใหม่' },
  { branchId: 'BRN-008', province: 'นครปฐม', branchName: 'สาขานครปฐม' },
  { branchId: 'BRN-009', province: 'สุราษฎร์ธานี', branchName: 'สาขาสุราษฎร์ธานี' },
  { branchId: 'BRN-010', province: 'สงขลา', branchName: 'สาขาหาดใหญ่' },
];

export function normalizeSerialKey(serial: string): string {
  return String(serial || '').trim().toUpperCase();
}

export function normalizeTextKey(value: string): string {
  return String(value || '').trim().toLowerCase();
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function formatMachineSequenceId(
  prefix: 'MCH' | 'INT' | 'MOV' | 'LNK' | 'MST',
  year: string,
  seq: number
): string {
  const safeSeq = Math.max(1, Math.floor(Number(seq) || 1));
  return `${prefix} ${year}-${String(safeSeq).padStart(4, '0')}`;
}

export function allocateNextSequenceId(params: {
  prefix: 'MCH' | 'INT' | 'MOV' | 'LNK' | 'MST';
  existingIds: string[];
  runningNumbers: Record<string, number>;
  now?: Date;
}): { id: string; year: string; key: string; nextNumber: number } {
  const year = getBangkokYear(params.now ?? new Date());
  const key = `${params.prefix}:${year}`;
  const used = new Set(params.existingIds.map((v) => v.trim().toUpperCase()));

  let maxFromExisting = 0;
  const re = new RegExp(`^${params.prefix}\\s+${year}-(\\d+)$`, 'i');
  for (const rawId of params.existingIds) {
    const m = re.exec(rawId.trim());
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxFromExisting) {
        maxFromExisting = n;
      }
    }
  }

  let nextNumber = Math.max(Number(params.runningNumbers[key]) || 0, maxFromExisting) + 1;
  let id = formatMachineSequenceId(params.prefix, year, nextNumber);
  while (used.has(id.toUpperCase())) {
    nextNumber += 1;
    id = formatMachineSequenceId(params.prefix, year, nextNumber);
  }

  return { id, year, key, nextNumber };
}

export function findRhpContractCandidates(
  params: {
    customerId?: string;
    machineSerialNumber?: string;
    originalContractNumber?: string;
  },
  transactions: RhpTransaction[]
): RhpCandidateContractMatch[] {
  const normCustomer = normalizeTextKey(params.customerId || '');
  const normSerial = normalizeSerialKey(params.machineSerialNumber || '');
  const normOrig = normalizeTextKey(params.originalContractNumber || '');

  if (!normCustomer && !normSerial && !normOrig) return [];

  const results: RhpCandidateContractMatch[] = [];
  for (const tx of transactions) {
    if (tx.isDeleted || tx.transactionStatus === 'Deleted') continue;

    const matchedBy: Array<'customerId' | 'machineSerialNumber' | 'originalContractNumber'> = [];
    if (normCustomer && normalizeTextKey(tx.customerId) === normCustomer) {
      matchedBy.push('customerId');
    }
    if (normSerial && normalizeSerialKey(tx.machineSerialNumber) === normSerial) {
      matchedBy.push('machineSerialNumber');
    }
    if (normOrig && normalizeTextKey(tx.originalContractNumber) === normOrig) {
      matchedBy.push('originalContractNumber');
    }

    if (matchedBy.length > 0) {
      results.push({
        rhpContractId: tx.rhpContractId,
        originalContractNumber: tx.originalContractNumber,
        customerId: tx.customerId,
        customerName: tx.customerName,
        machineSerialNumber: tx.machineSerialNumber,
        transactionDate: tx.transactionDate,
        transactionStatus: tx.transactionStatus,
        riskControlStatus: tx.riskControlStatus || 'Pending',
        matchedBy,
      });
    }
  }

  return results.sort((a, b) => {
    if (b.matchedBy.length !== a.matchedBy.length) {
      return b.matchedBy.length - a.matchedBy.length;
    }
    return b.transactionDate.localeCompare(a.transactionDate);
  });
}

export function computeMachineLinkStatus(
  links: MachineRhpLinkEntry[],
  machineRecordId: string
): RhpLinkStatus {
  const machineLinks = links.filter(
    (l) => l.machineRecordId === machineRecordId && l.linkStatus !== 'Unlinked'
  );
  if (machineLinks.some((l) => l.linkStatus === 'Linked')) {
    return 'Linked';
  }
  if (machineLinks.some((l) => l.linkStatus === 'Pending Confirmation')) {
    return 'Pending Confirmation';
  }
  return 'Not Linked';
}

export function buildInitialBranchSeedEntries(
  timestamp: string,
  actorEmail = 'SYSTEM'
): BranchMasterEntry[] {
  return DEFAULT_BRANCH_MASTER_SEEDS.map((item) => ({
    branchId: item.branchId,
    province: item.province,
    branchName: item.branchName,
    active: true,
    createdAt: timestamp,
    createdBy: actorEmail,
    updatedAt: timestamp,
    updatedBy: actorEmail,
  }));
}

export function buildMovementCorrectionLookup(
  movements: MachineLocationHistoryEntry[]
): Set<string> {
  const correctedIds = new Set<string>();
  for (const m of movements) {
    if (m.correctionOfMovementId) {
      correctedIds.add(m.correctionOfMovementId);
    }
  }
  return correctedIds;
}

export function computeMachineDashboardStats(
  records: MachineRecord[],
  links: MachineRhpLinkEntry[]
) {
  let inStorageCount = 0;
  let underInspectionCount = 0;
  let redemptionProcessingCount = 0;
  let linkedCount = 0;
  let unlinkedOrPendingCount = 0;

  const byProvince = new Map<string, number>();
  const byBranch = new Map<string, { province: string; branch: string; count: number }>();
  const byIntakeType = new Map<MachineIntakeType, number>();
  const byMachineStatus = new Map<MachineStatus, number>();

  for (const rec of records) {
    if (rec.currentMachineStatus === 'In Storage') inStorageCount += 1;
    if (rec.currentMachineStatus === 'Under Inspection') underInspectionCount += 1;
    if (rec.currentMachineStatus === 'Redemption Processing') redemptionProcessingCount += 1;

    const effectiveLinkStatus =
      links.length > 0
        ? computeMachineLinkStatus(links, rec.machineRecordId)
        : rec.currentRhpLinkStatus;

    if (effectiveLinkStatus === 'Linked') {
      linkedCount += 1;
    } else {
      unlinkedOrPendingCount += 1;
    }

    const prov = rec.currentProvince || 'ไม่ระบุจังหวัด';
    byProvince.set(prov, (byProvince.get(prov) || 0) + 1);

    const branchKey = `${prov}::${rec.currentBranch || 'ไม่ระบุสาขา'}`;
    const existingBranch = byBranch.get(branchKey) || {
      province: prov,
      branch: rec.currentBranch || 'ไม่ระบุสาขา',
      count: 0,
    };
    existingBranch.count += 1;
    byBranch.set(branchKey, existingBranch);

    byIntakeType.set(rec.latestIntakeType, (byIntakeType.get(rec.latestIntakeType) || 0) + 1);
    byMachineStatus.set(
      rec.currentMachineStatus,
      (byMachineStatus.get(rec.currentMachineStatus) || 0) + 1
    );
  }

  return {
    totalMachines: records.length,
    inStorageCount,
    underInspectionCount,
    redemptionProcessingCount,
    linkedCount,
    unlinkedOrPendingCount,
    byProvince: Array.from(byProvince.entries())
      .map(([province, count]) => ({ province, count }))
      .sort((a, b) => b.count - a.count),
    byBranch: Array.from(byBranch.values()).sort((a, b) => b.count - a.count),
    byIntakeType: Array.from(byIntakeType.entries()).map(([intakeType, count]) => ({
      intakeType,
      count,
    })),
    byMachineStatus: Array.from(byMachineStatus.entries()).map(([status, count]) => ({
      status,
      count,
    })),
  };
}
