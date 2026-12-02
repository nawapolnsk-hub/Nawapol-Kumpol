import { useMemo, useState } from 'react';
import {
  Building2,
  Eye,
  Filter,
  Link2,
  MapPin,
  PlusCircle,
  RefreshCw,
  Search,
  Truck,
} from 'lucide-react';
import type {
  MachineIntakeType,
  MachineRecord,
  MachineStatus,
  MachineTrackingSnapshot,
  RhpLinkStatus,
  RhpTransaction,
} from '../types/rhp.ts';
import {
  ALL_MACHINE_INTAKE_TYPES,
  ALL_MACHINE_STATUSES,
  ALL_RHP_LINK_STATUSES,
} from '../types/rhp.ts';
import {
  computeMachineDashboardStats,
  computeMachineLinkStatus,
  MACHINE_INTAKE_META,
  MACHINE_STATUS_META,
  RHP_LINK_STATUS_META,
} from '../utils/machineTracking.ts';

interface MachineLocationDashboardViewProps {
  snapshot: MachineTrackingSnapshot;
  rhpTransactions: RhpTransaction[];
  loading: boolean;
  canRegisterMachine: boolean;
  onRefresh: () => Promise<void>;
  onNavigateRegister: () => void;
  onSelectMachine: (machineRecordId: string) => void;
}

export function MachineLocationDashboardView({
  snapshot,
  rhpTransactions,
  loading,
  canRegisterMachine,
  onRefresh,
  onNavigateRegister,
  onSelectMachine,
}: MachineLocationDashboardViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [intakeFilter, setIntakeFilter] = useState<'ALL' | MachineIntakeType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | MachineStatus>('ALL');
  const [linkStatusFilter, setLinkStatusFilter] = useState<'ALL' | RhpLinkStatus>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const stats = useMemo(
    () => computeMachineDashboardStats(snapshot.records, snapshot.rhpLinks),
    [snapshot.records, snapshot.rhpLinks]
  );

  const provinceOptions = useMemo(() => {
    const set = new Set<string>();
    for (const b of snapshot.branches) if (b.active) set.add(b.province);
    for (const r of snapshot.records) if (r.currentProvince) set.add(r.currentProvince);
    return Array.from(set).sort();
  }, [snapshot.branches, snapshot.records]);

  const branchOptions = useMemo(() => {
    const set = new Set<string>();
    for (const b of snapshot.branches) {
      if (b.active && (provinceFilter === 'ALL' || b.province === provinceFilter)) {
        set.add(b.branchName);
      }
    }
    for (const r of snapshot.records) {
      if (r.currentBranch && (provinceFilter === 'ALL' || r.currentProvince === provinceFilter)) {
        set.add(r.currentBranch);
      }
    }
    return Array.from(set).sort();
  }, [snapshot.branches, snapshot.records, provinceFilter]);

  const linkedContractsByMachine = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const l of snapshot.rhpLinks) {
      if (l.linkStatus === 'Unlinked') continue;
      const list = map.get(l.machineRecordId) || [];
      list.push(l.rhpContractId);
      map.set(l.machineRecordId, list);
    }
    return map;
  }, [snapshot.rhpLinks]);

  const rhpReviewMap = useMemo(
    () => new Map(rhpTransactions.map((tx) => [tx.rhpContractId, tx.riskControlStatus || 'Pending'])),
    [rhpTransactions]
  );

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return snapshot.records.filter((rec) => {
      if (provinceFilter !== 'ALL' && rec.currentProvince !== provinceFilter) return false;
      if (branchFilter !== 'ALL' && rec.currentBranch !== branchFilter) return false;
      if (intakeFilter !== 'ALL' && rec.latestIntakeType !== intakeFilter) return false;
      if (statusFilter !== 'ALL' && rec.currentMachineStatus !== statusFilter) return false;

      const effectiveLinkStatus = computeMachineLinkStatus(snapshot.rhpLinks, rec.machineRecordId);
      if (linkStatusFilter !== 'ALL' && effectiveLinkStatus !== linkStatusFilter) return false;

      if (dateFrom && rec.latestDateReceived < dateFrom) return false;
      if (dateTo && rec.latestDateReceived > dateTo) return false;

      if (q) {
        const linkedIds = linkedContractsByMachine.get(rec.machineRecordId) || [];
        const hay = [
          rec.machineRecordId,
          rec.machineSerialNumber,
          rec.machineModel,
          rec.brand,
          rec.customerId,
          rec.customerName,
          rec.originalContractNumber,
          rec.currentProvince,
          rec.currentBranch,
          ...linkedIds,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    snapshot.records,
    snapshot.rhpLinks,
    provinceFilter,
    branchFilter,
    intakeFilter,
    statusFilter,
    linkStatusFilter,
    dateFrom,
    dateTo,
    searchTerm,
    linkedContractsByMachine,
  ]);

  const renderLinkedReviewSummary = (rec: MachineRecord) => {
    const linked = snapshot.rhpLinks.filter(
      (l) => l.machineRecordId === rec.machineRecordId && l.linkStatus !== 'Unlinked'
    );
    if (linked.length === 0) {
      return <span className="text-slate-400">-</span>;
    }
    return (
      <div className="space-y-0.5">
        {linked.slice(0, 2).map((l) => {
          const rhpReview = rhpReviewMap.get(l.rhpContractId) || l.rhpReviewStatusSnapshot || 'Pending';
          return (
            <div key={l.linkId} className="font-mono text-[11px]">
              <span className="font-semibold text-[#0F2942]">{l.rhpContractId}</span>{' '}
              <span className="text-slate-500">({rhpReview})</span>
            </div>
          );
        })}
        {linked.length > 2 && (
          <div className="text-[10px] text-slate-500">+{linked.length - 2} สัญญา</div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Dashboard ติดตามสถานที่ตั้งและสถานะเครื่องจักรยึดคืน / ส่งคืน
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            แสดงสถิติจริงจากฐานข้อมูลเครื่องจักร (Province + Branch) แยกอิสระจากสถานะการพิจารณาสัญญา RHP
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            รีเฟรชข้อมูล
          </button>
          {canRegisterMachine && (
            <button
              type="button"
              onClick={onNavigateRegister}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A5F]"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              ลงทะเบียนรับเครื่องจักร
            </button>
          )}
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">เครื่องจักรทั้งหมด</p>
          <p className="mt-2 font-mono text-2xl font-bold text-[#0F2942] tabular-nums">
            {stats.totalMachines}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Total Records</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">อยู่ระหว่างจัดเก็บ</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {stats.inStorageCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">In Storage</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">อยู่ระหว่างตรวจสอบ</p>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {stats.underInspectionCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Under Inspection</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">ดำเนินการไถ่ถอน</p>
          <p className="mt-2 font-mono text-2xl font-bold text-blue-700 tabular-nums">
            {stats.redemptionProcessingCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Redemption Processing</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">เชื่อมโยง RHP แล้ว</p>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {stats.linkedCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">RHP Linked</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">ยังไม่เชื่อม / รอยืนยัน</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-700 tabular-nums">
            {stats.unlinkedOrPendingCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Unlinked / Pending</p>
        </div>
      </div>

      {/* Empty State or Breakdowns */}
      {snapshot.records.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <Truck className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            ยังไม่มีข้อมูลเครื่องจักรยึดคืนหรือรับคืนในระบบ
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
            ระบบแสดงเฉพาะข้อมูลจริงที่ถูกบันทึกโดยเจ้าหน้าที่ Risk Control เท่านั้น ไม่มีข้อมูลจำลอง
            เริ่มต้นด้วยการลงทะเบียนเครื่องจักรยึดคืนหรือเครื่องจักรที่ลูกค้าส่งคืน
          </p>
          {canRegisterMachine && (
            <button
              type="button"
              onClick={onNavigateRegister}
              className="mt-4 inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A5F]"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              ลงทะเบียนเครื่องจักรเครื่องแรก
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Breakdown Grid */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* By Province */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <MapPin className="h-4 w-4 text-[#0F2942]" />
                <h3 className="text-xs font-bold text-slate-900">
                  จำนวนเครื่องจักรแยกตามจังหวัด (By Province)
                </h3>
              </div>
              <div className="mt-3 max-h-56 space-y-2 overflow-y-auto text-xs">
                {stats.byProvince.map((item) => (
                  <button
                    key={item.province}
                    type="button"
                    onClick={() => {
                      setProvinceFilter(item.province);
                      setBranchFilter('ALL');
                    }}
                    className="flex w-full items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-left hover:border-slate-300 hover:bg-slate-50"
                  >
                    <span className="font-medium text-slate-800">{item.province}</span>
                    <span className="font-mono font-bold text-[#0F2942] tabular-nums">
                      {item.count} คัน
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* By Branch */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <Building2 className="h-4 w-4 text-[#0F2942]" />
                <h3 className="text-xs font-bold text-slate-900">
                  จำนวนเครื่องจักรแยกตามสาขา (By Branch)
                </h3>
              </div>
              <div className="mt-3 max-h-56 space-y-2 overflow-y-auto text-xs">
                {stats.byBranch.map((item) => (
                  <button
                    key={`${item.province}-${item.branch}`}
                    type="button"
                    onClick={() => {
                      setProvinceFilter(item.province);
                      setBranchFilter(item.branch);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-left hover:border-slate-300 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{item.branch}</p>
                      <p className="text-[11px] text-slate-500">{item.province}</p>
                    </div>
                    <span className="shrink-0 font-mono font-bold text-[#0F2942] tabular-nums">
                      {item.count} คัน
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* By Intake Type & Status */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <Link2 className="h-4 w-4 text-[#0F2942]" />
                <h3 className="text-xs font-bold text-slate-900">
                  สรุปตามประเภทการรับคืน และสถานะเครื่องจักร
                </h3>
              </div>
              <div className="mt-3 space-y-3 text-xs">
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold text-slate-500">ประเภทการรับเครื่องจักร</p>
                  <div className="space-y-1.5">
                    {ALL_MACHINE_INTAKE_TYPES.map((type) => {
                      const found = stats.byIntakeType.find((x) => x.intakeType === type);
                      return (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setIntakeFilter(type)}
                          className="flex w-full items-center justify-between rounded-lg border border-slate-100 px-3 py-1.5 text-left hover:bg-slate-50"
                        >
                          <span className="text-slate-700">{MACHINE_INTAKE_META[type].shortThai}</span>
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            {found?.count || 0}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="border-t border-slate-100 pt-2.5">
                  <p className="mb-1.5 text-[11px] font-semibold text-slate-500">สถานะเครื่องจักร</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {stats.byMachineStatus.map((item) => (
                      <button
                        key={item.status}
                        type="button"
                        onClick={() => setStatusFilter(item.status)}
                        className="flex items-center justify-between rounded border border-slate-100 px-2.5 py-1.5 text-left hover:bg-slate-50"
                      >
                        <span className="truncate text-[11px] text-slate-700">
                          {MACHINE_STATUS_META[item.status].shortThai}
                        </span>
                        <span className="ml-1 font-mono font-bold text-[#0F2942] tabular-nums">
                          {item.count}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Search & Multi-Filter Explorer */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-[#0F2942]" />
                <h3 className="text-sm font-bold text-slate-900">
                  ค้นหาและกรองเครื่องจักรตามสถานที่ตั้งและสัญญา (Drill-Down)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setProvinceFilter('ALL');
                  setBranchFilter('ALL');
                  setIntakeFilter('ALL');
                  setStatusFilter('ALL');
                  setLinkStatusFilter('ALL');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="text-xs font-semibold text-[#0F2942] hover:underline"
              >
                ล้างตัวกรองทั้งหมด
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative sm:col-span-2">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="ค้นหา Customer ID, ชื่อลูกค้า, Serial Number, สัญญาเดิม หรือ RHP Contract ID..."
                  className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-slate-900"
                />
              </div>

              <select
                value={provinceFilter}
                onChange={(e) => {
                  setProvinceFilter(e.target.value);
                  setBranchFilter('ALL');
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
              >
                <option value="ALL">ทุกจังหวัด (All Provinces)</option>
                {provinceOptions.map((prov) => (
                  <option key={prov} value={prov}>
                    {prov}
                  </option>
                ))}
              </select>

              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
              >
                <option value="ALL">ทุกสาขา (All Branches)</option>
                {branchOptions.map((br) => (
                  <option key={br} value={br}>
                    {br}
                  </option>
                ))}
              </select>

              <select
                value={intakeFilter}
                onChange={(e) => setIntakeFilter(e.target.value as 'ALL' | MachineIntakeType)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
              >
                <option value="ALL">ทุกประเภทการรับเครื่องจักร</option>
                {ALL_MACHINE_INTAKE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {MACHINE_INTAKE_META[t].shortThai}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | MachineStatus)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
              >
                <option value="ALL">ทุก Machine Status</option>
                {ALL_MACHINE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s} · {MACHINE_STATUS_META[s].shortThai}
                  </option>
                ))}
              </select>

              <select
                value={linkStatusFilter}
                onChange={(e) => setLinkStatusFilter(e.target.value as 'ALL' | RhpLinkStatus)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
              >
                <option value="ALL">ทุก RHP Link Status</option>
                {ALL_RHP_LINK_STATUSES.map((ls) => (
                  <option key={ls} value={ls}>
                    {ls} · {RHP_LINK_STATUS_META[ls].thaiLabel}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  aria-label="วันที่รับเครื่องจาก"
                  className="rounded-lg border border-slate-300 px-2 py-2 font-mono text-[11px] text-slate-900"
                />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  aria-label="วันที่รับเครื่องถึง"
                  className="rounded-lg border border-slate-300 px-2 py-2 font-mono text-[11px] text-slate-900"
                />
              </div>
            </div>

            {/* Filtered Table */}
            <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
              {filteredRecords.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  ไม่พบรายการเครื่องจักรที่ตรงกับเงื่อนไขการค้นหา
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-3 font-semibold">Machine ID / Serial</th>
                      <th className="px-3 py-3 font-semibold">ลูกค้า / สัญญาเดิม</th>
                      <th className="px-3 py-3 font-semibold">จังหวัด / สาขาปัจจุบัน</th>
                      <th className="px-3 py-3 font-semibold">วันที่รับล่าสุด</th>
                      <th className="px-3 py-3 font-semibold">Machine Status</th>
                      <th className="px-3 py-3 font-semibold">RHP Link Status</th>
                      <th className="px-3 py-3 font-semibold">RHP Contract / Review</th>
                      <th className="px-3 py-3 text-right font-semibold">รายละเอียด</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRecords.map((rec) => {
                      const effLink = computeMachineLinkStatus(snapshot.rhpLinks, rec.machineRecordId);
                      return (
                        <tr key={rec.machineRecordId} className="hover:bg-slate-50/80">
                          <td className="px-3 py-2.5">
                            <div className="font-mono font-semibold text-[#0F2942]">
                              {rec.machineRecordId}
                            </div>
                            <div className="font-mono text-[11px] text-slate-700">
                              SN: {rec.machineSerialNumber}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {rec.brand} {rec.machineModel}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-slate-900">{rec.customerName}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {rec.customerId} · {rec.originalContractNumber}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-900">{rec.currentProvince}</div>
                            <div className="text-[11px] text-slate-600">{rec.currentBranch}</div>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-700 tabular-nums">
                            {rec.latestDateReceived}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={`font-semibold ${MACHINE_STATUS_META[rec.currentMachineStatus].toneClass}`}>
                              {rec.currentMachineStatus}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={`font-semibold ${RHP_LINK_STATUS_META[effLink].toneClass}`}>
                              {effLink}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">{renderLinkedReviewSummary(rec)}</td>
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => onSelectMachine(rec.machineRecordId)}
                              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2942] hover:bg-slate-50"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              ดูรายละเอียด
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
