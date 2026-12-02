import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  ClipboardCheck,
  Database,
  Eye,
  Link2,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  UploadCloud,
  X,
} from 'lucide-react';
import { apiClient, type UserAuthProfile } from '../services/apiClient.ts';
import {
  ALL_MACHINE_INTAKE_TYPES,
  ALL_MACHINE_STATUSES,
  ALL_RHP_LINK_STATUSES,
  type MachineIntakeType,
  type MachineStatus,
  type MachineTrackingSnapshot,
  type RhpLinkStatus,
  type RhpTransaction,
} from '../types/rhp.ts';
import {
  computeMachineLinkStatus,
  MACHINE_CONDITION_META,
  MACHINE_INTAKE_META,
  MACHINE_STATUS_META,
  RHP_LINK_STATUS_META,
} from '../utils/machineTracking.ts';
import type { MachineDetailTab } from './MachineDetailModal.tsx';

interface MachineDatabaseViewProps {
  snapshot: MachineTrackingSnapshot;
  rhpTransactions: RhpTransaction[];
  spreadsheetConnected: boolean;
  loading: boolean;
  userProfile: UserAuthProfile | null;
  onRefresh: () => Promise<void>;
  onNavigateRegister: () => void;
  onOpenMachine: (machineRecordId: string, initialTab?: MachineDetailTab) => void;
}

export function MachineDatabaseView({
  snapshot,
  rhpTransactions,
  spreadsheetConnected,
  loading,
  userProfile,
  onRefresh,
  onNavigateRegister,
  onOpenMachine,
}: MachineDatabaseViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [intakeFilter, setIntakeFilter] = useState<'ALL' | MachineIntakeType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | MachineStatus>('ALL');
  const [linkFilter, setLinkFilter] = useState<'ALL' | RhpLinkStatus>('ALL');

  const [showBranchModal, setShowBranchModal] = useState(false);
  const [newProvince, setNewProvince] = useState('');
  const [newBranchName, setNewBranchName] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canRegister = Boolean(userProfile?.canRegisterMachine);
  const canMove = Boolean(userProfile?.canMoveMachine);
  const canUpdateStatus = Boolean(userProfile?.canUpdateMachineStatus);
  const canConfirmLink = Boolean(userProfile?.canConfirmRhpLink);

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

  const rhpTxMap = useMemo(
    () => new Map(rhpTransactions.map((tx) => [tx.rhpContractId, tx])),
    [rhpTransactions]
  );

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return snapshot.records.filter((rec) => {
      if (provinceFilter !== 'ALL' && rec.currentProvince !== provinceFilter) return false;
      if (branchFilter !== 'ALL' && rec.currentBranch !== branchFilter) return false;
      if (intakeFilter !== 'ALL' && rec.latestIntakeType !== intakeFilter) return false;
      if (statusFilter !== 'ALL' && rec.currentMachineStatus !== statusFilter) return false;

      const effLink = computeMachineLinkStatus(snapshot.rhpLinks, rec.machineRecordId);
      if (linkFilter !== 'ALL' && effLink !== linkFilter) return false;

      if (q) {
        const linkedIds = snapshot.rhpLinks
          .filter((l) => l.machineRecordId === rec.machineRecordId && l.linkStatus !== 'Unlinked')
          .map((l) => l.rhpContractId);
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
    linkFilter,
    searchTerm,
  ]);

  const handleAddBranch = async () => {
    if (!newProvince.trim() || !newBranchName.trim()) {
      setError('กรุณาระบุจังหวัดและชื่อสาขาใหม่');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.addBranchMaster({
        province: newProvince.trim(),
        branchName: newBranchName.trim(),
      });
      setNewProvince('');
      setNewBranchName('');
      setNotice(`เพิ่มสาขา "${res.branch.branchName} (${res.branch.province})" เรียบร้อยแล้ว`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถเพิ่มสาขาได้');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncSheets = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.syncMachinesToSheets();
      setNotice('ซิงก์ข้อมูลฐานข้อมูลเครื่องจักรทั้ง 6 แท็บลง Google Sheets เรียบร้อยแล้ว');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถซิงก์ข้อมูลไปยัง Google Sheets ได้');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            ฐานข้อมูลเครื่องจักรยึดคืนและรับคืน (Machine Database)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            แสดง Machine Record ID (<span className="font-mono">MCH YYYY-XXXX</span>), Serial Number, สถานที่ตั้งล่าสุด (Province + Branch) และ 3 สถานะแยกอิสระ
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBranchModal(true)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Building2 className="h-3.5 w-3.5" />
            สาขา/จังหวัด ({snapshot.branches.filter((b) => b.active).length})
          </button>
          {canRegister && spreadsheetConnected && (
            <button
              type="button"
              onClick={() => void handleSyncSheets()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 disabled:opacity-50"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              ซิงก์ 6 แท็บ Sheets
            </button>
          )}
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            รีเฟรช
          </button>
          {canRegister && (
            <button
              type="button"
              onClick={onNavigateRegister}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A5F]"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              ลงทะเบียนเครื่องจักร
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="rounded p-0.5 hover:bg-emerald-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="rounded p-0.5 hover:bg-red-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Search & Filter Controls */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="ค้นหา Machine ID, Serial, ลูกค้า, สัญญาเดิม, RHP Contract ID..."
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
          <option value="ALL">ทุกจังหวัด</option>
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
          <option value="ALL">ทุกสาขา</option>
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
          <option value="ALL">ทุกประเภทรับเข้า</option>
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
              {s}
            </option>
          ))}
        </select>
        <select
          value={linkFilter}
          onChange={(e) => setLinkFilter(e.target.value as 'ALL' | RhpLinkStatus)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 lg:col-span-2"
        >
          <option value="ALL">ทุก RHP Link Status</option>
          {ALL_RHP_LINK_STATUSES.map((ls) => (
            <option key={ls} value={ls}>
              {ls} · {RHP_LINK_STATUS_META[ls].thaiLabel}
            </option>
          ))}
        </select>
        <div className="flex items-center justify-between text-slate-500 lg:col-span-4">
          <span>
            แสดงผล <span className="font-mono font-bold text-slate-900">{filteredRecords.length}</span>{' '}
            จากทั้งหมด <span className="font-mono font-bold text-slate-900">{snapshot.records.length}</span>{' '}
            รายการ
          </span>
          {(searchTerm ||
            provinceFilter !== 'ALL' ||
            branchFilter !== 'ALL' ||
            intakeFilter !== 'ALL' ||
            statusFilter !== 'ALL' ||
            linkFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setProvinceFilter('ALL');
                setBranchFilter('ALL');
                setIntakeFilter('ALL');
                setStatusFilter('ALL');
                setLinkFilter('ALL');
              }}
              className="font-semibold text-[#0F2942] hover:underline"
            >
              ล้างตัวกรอง
            </button>
          )}
        </div>
      </div>

      {/* Main Database Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filteredRecords.length === 0 ? (
          <div className="p-12 text-center">
            <Database className="mx-auto h-10 w-10 text-slate-300" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">
              {snapshot.records.length === 0
                ? 'ยังไม่มีข้อมูลเครื่องจักรในฐานข้อมูล'
                : 'ไม่พบเครื่องจักรที่ตรงกับเงื่อนไขการค้นหา'}
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              {snapshot.records.length === 0
                ? 'เริ่มต้นด้วยการลงทะเบียนเครื่องจักรยึดคืนหรือรับคืนจากเมนู Register Repossessed Machine'
                : 'ลองปรับคำค้นหาหรือล้างตัวกรองเพื่อดูข้อมูลเครื่องจักรทั้งหมด'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3.5 py-3 font-semibold">Machine Record ID / Serial</th>
                  <th className="px-3.5 py-3 font-semibold">ลูกค้า / สัญญาเดิม</th>
                  <th className="px-3.5 py-3 font-semibold">ประเภทการรับ &amp; สภาพ</th>
                  <th className="px-3.5 py-3 font-semibold">จังหวัด / สาขาปัจจุบัน</th>
                  <th className="px-3.5 py-3 font-semibold">1. Machine Status</th>
                  <th className="px-3.5 py-3 font-semibold">2. RHP Link Status</th>
                  <th className="px-3.5 py-3 font-semibold">3. RHP Review Status</th>
                  <th className="px-3.5 py-3 text-right font-semibold">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.map((rec) => {
                  const effLink = computeMachineLinkStatus(snapshot.rhpLinks, rec.machineRecordId);
                  const activeLinks = snapshot.rhpLinks.filter(
                    (l) => l.machineRecordId === rec.machineRecordId && l.linkStatus !== 'Unlinked'
                  );
                  return (
                    <tr key={rec.machineRecordId} className="hover:bg-slate-50/80">
                      <td className="px-3.5 py-3">
                        <div className="font-mono font-bold text-[#0F2942]">
                          {rec.machineRecordId}
                        </div>
                        <div className="font-mono text-[11px] font-semibold text-slate-800">
                          SN: {rec.machineSerialNumber}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {rec.brand} {rec.machineModel} · รับคืน {rec.intakeCount} ครั้ง
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-medium text-slate-900">{rec.customerName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {rec.customerId} · {rec.originalContractNumber}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-medium text-slate-800">
                          {MACHINE_INTAKE_META[rec.latestIntakeType].shortThai}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {rec.latestDateReceived} ·{' '}
                          <span className={MACHINE_CONDITION_META[rec.latestCondition].toneClass}>
                            {rec.latestCondition}
                          </span>
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-semibold text-slate-900">{rec.currentProvince}</div>
                        <div className="text-[11px] text-slate-600">{rec.currentBranch}</div>
                      </td>
                      <td className="px-3.5 py-3">
                        <span className={`font-semibold ${MACHINE_STATUS_META[rec.currentMachineStatus].toneClass}`}>
                          {rec.currentMachineStatus}
                        </span>
                      </td>
                      <td className="px-3.5 py-3">
                        <span className={`font-semibold ${RHP_LINK_STATUS_META[effLink].toneClass}`}>
                          {effLink}
                        </span>
                      </td>
                      <td className="px-3.5 py-3">
                        {activeLinks.length === 0 ? (
                          <span className="text-slate-400">ไม่มีสัญญาเชื่อมโยง</span>
                        ) : (
                          <div className="space-y-0.5">
                            {activeLinks.slice(0, 2).map((l) => {
                              const liveTx = rhpTxMap.get(l.rhpContractId);
                              const rev =
                                liveTx?.riskControlStatus || l.rhpReviewStatusSnapshot || 'Pending';
                              return (
                                <div key={l.linkId} className="font-mono text-[11px]">
                                  <span className="font-semibold text-[#0F2942]">
                                    {l.rhpContractId}
                                  </span>
                                  : <span className="font-semibold text-slate-800">{rev}</span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenMachine(rec.machineRecordId, 'overview')}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
                            title="ดูรายละเอียดและแก้ไข"
                          >
                            <Eye className="h-3 w-3" />
                            รายละเอียด
                          </button>
                          {canMove && (
                            <button
                              type="button"
                              onClick={() => onOpenMachine(rec.machineRecordId, 'move')}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-[#0F2942] hover:bg-slate-50"
                              title="ย้ายสถานที่ตั้ง"
                            >
                              <ArrowRightLeft className="h-3 w-3" />
                              ย้าย
                            </button>
                          )}
                          {canUpdateStatus && (
                            <button
                              type="button"
                              onClick={() => onOpenMachine(rec.machineRecordId, 'status')}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              title="เปลี่ยนสถานะเครื่องจักร"
                            >
                              <ClipboardCheck className="h-3 w-3" />
                              สถานะ
                            </button>
                          )}
                          {canConfirmLink && (
                            <button
                              type="button"
                              onClick={() => onOpenMachine(rec.machineRecordId, 'rhp-links')}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-50"
                              title="เชื่อมโยงสัญญา RHP"
                            >
                              <Link2 className="h-3 w-3" />
                              RHP
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Branch_Master Management Modal */}
      {showBranchModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  รายชื่อจังหวัดและสาขา (Branch_Master)
                </h3>
                <p className="text-xs text-slate-500">
                  ข้อมูลอ้างอิง Province + Branch สำหรับการรับเข้าและเคลื่อนย้ายเครื่องจักร
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBranchModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 text-xs">
              {canRegister && (
                <div className="mb-4 grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
                  <input
                    type="text"
                    value={newProvince}
                    onChange={(e) => setNewProvince(e.target.value)}
                    placeholder="จังหวัดใหม่..."
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-900"
                  />
                  <input
                    type="text"
                    value={newBranchName}
                    onChange={(e) => setNewBranchName(e.target.value)}
                    placeholder="ชื่อสาขาใหม่..."
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddBranch()}
                    disabled={busy}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0F2942] px-3 py-1.5 font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    เพิ่มสาขาใหม่
                  </button>
                </div>
              )}

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Branch ID</th>
                      <th className="px-3 py-2 font-semibold">จังหวัด (Province)</th>
                      <th className="px-3 py-2 font-semibold">ชื่อสาขา (Branch)</th>
                      <th className="px-3 py-2 font-semibold">สถานะ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {snapshot.branches.map((b) => (
                      <tr key={b.branchId}>
                        <td className="px-3 py-2 font-mono text-slate-600">{b.branchId}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">{b.province}</td>
                        <td className="px-3 py-2 text-slate-800">{b.branchName}</td>
                        <td className="px-3 py-2 font-semibold text-emerald-700">
                          {b.active ? 'Active' : 'Inactive'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
