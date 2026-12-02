import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  History,
  Link2,
  MapPin,
  RefreshCw,
  Search,
  Shield,
  Unlink,
  X,
} from 'lucide-react';
import { apiClient, type UserAuthProfile } from '../services/apiClient.ts';
import {
  ALL_MACHINE_CONDITIONS,
  ALL_MACHINE_STATUSES,
  type AuditLogEntry,
  type MachineCondition,
  type MachineLocationHistoryEntry,
  type MachineRecord,
  type MachineStatus,
  type MachineTrackingSnapshot,
  type RhpCandidateContractMatch,
  type RhpTransaction,
} from '../types/rhp.ts';
import {
  buildMovementCorrectionLookup,
  computeMachineLinkStatus,
  MACHINE_CONDITION_META,
  MACHINE_INTAKE_META,
  MACHINE_STATUS_META,
  RHP_LINK_STATUS_META,
} from '../utils/machineTracking.ts';
import { formatBangkokDate } from '../utils/rhpCalculator.ts';

export type MachineDetailTab =
  | 'overview'
  | 'move'
  | 'status'
  | 'rhp-links'
  | 'returns'
  | 'movements'
  | 'status-history'
  | 'audit';

interface MachineDetailModalProps {
  open: boolean;
  machineRecordId: string | null;
  initialTab?: MachineDetailTab;
  initialCorrectionMovement?: MachineLocationHistoryEntry | null;
  snapshot: MachineTrackingSnapshot;
  rhpTransactions: RhpTransaction[];
  machineAuditLogs: AuditLogEntry[];
  userProfile: UserAuthProfile | null;
  onClose: () => void;
  onMutated: () => Promise<void>;
}

const RISK_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  Approved: { label: 'Approved (อนุมัติแล้ว)', cls: 'text-emerald-700 border-emerald-200 bg-emerald-50' },
  Pending: { label: 'Pending (รอพิจารณา)', cls: 'text-amber-700 border-amber-200 bg-amber-50' },
  'Not Approved': { label: 'Not Approved (ไม่อนุมัติ)', cls: 'text-red-700 border-red-200 bg-red-50' },
};

export function MachineDetailModal({
  open,
  machineRecordId,
  initialTab = 'overview',
  initialCorrectionMovement = null,
  snapshot,
  rhpTransactions,
  machineAuditLogs,
  userProfile,
  onClose,
  onMutated,
}: MachineDetailModalProps) {
  const [tab, setTab] = useState<MachineDetailTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Edit metadata form
  const [editCustomerId, setEditCustomerId] = useState('');
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editModel, setEditModel] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editOrigContract, setEditOrigContract] = useState('');
  const [editCondition, setEditCondition] = useState<MachineCondition>('Normal');
  const [editRemarks, setEditRemarks] = useState('');
  const [editReason, setEditReason] = useState('');

  // Move / Correction form
  const [moveProvince, setMoveProvince] = useState('');
  const [moveBranch, setMoveBranch] = useState('');
  const [movedAt, setMovedAt] = useState(formatBangkokDate());
  const [movementReason, setMovementReason] = useState('');
  const [movedBy, setMovedBy] = useState('');
  const [receivedBy, setReceivedBy] = useState('');
  const [moveRemarks, setMoveRemarks] = useState('');
  const [correctionOfMovementId, setCorrectionOfMovementId] = useState<string | null>(null);

  // Machine Status form
  const [nextMachineStatus, setNextMachineStatus] = useState<MachineStatus>('In Storage');
  const [statusReason, setStatusReason] = useState('');

  // RHP Candidate Lookup
  const [lookupLoading, setLookupLoading] = useState(false);
  const [candidates, setCandidates] = useState<RhpCandidateContractMatch[]>([]);
  const [rhpLinkRemarks, setRhpLinkRemarks] = useState('');
  const [manualRhpSearch, setManualRhpSearch] = useState('');

  const machine: MachineRecord | null = useMemo(
    () =>
      machineRecordId
        ? snapshot.records.find((r) => r.machineRecordId === machineRecordId) || null
        : null,
    [machineRecordId, snapshot.records]
  );

  const returnHistory = useMemo(
    () =>
      machine
        ? snapshot.returnHistory
            .filter((h) => h.machineRecordId === machine.machineRecordId)
            .slice()
            .reverse()
        : [],
    [machine, snapshot.returnHistory]
  );

  const locationHistory = useMemo(
    () =>
      machine
        ? snapshot.locationHistory
            .filter((m) => m.machineRecordId === machine.machineRecordId)
            .slice()
            .reverse()
        : [],
    [machine, snapshot.locationHistory]
  );

  const statusHistory = useMemo(
    () =>
      machine
        ? snapshot.statusHistory
            .filter((s) => s.machineRecordId === machine.machineRecordId)
            .slice()
            .reverse()
        : [],
    [machine, snapshot.statusHistory]
  );

  const machineLinks = useMemo(
    () =>
      machine
        ? snapshot.rhpLinks.filter((l) => l.machineRecordId === machine.machineRecordId)
        : [],
    [machine, snapshot.rhpLinks]
  );

  const activeLinks = useMemo(
    () => machineLinks.filter((l) => l.linkStatus !== 'Unlinked'),
    [machineLinks]
  );

  const effectiveLinkStatus = useMemo(
    () => (machine ? computeMachineLinkStatus(snapshot.rhpLinks, machine.machineRecordId) : 'Not Linked'),
    [machine, snapshot.rhpLinks]
  );

  const correctedMovementIds = useMemo(
    () => buildMovementCorrectionLookup(locationHistory),
    [locationHistory]
  );

  const scopedAuditLogs = useMemo(() => {
    if (!machine) return [];
    const prefix = `MACHINE:${machine.machineRecordId}`;
    return machineAuditLogs.filter((l) => l.targetContractId === prefix);
  }, [machine, machineAuditLogs]);

  const activeBranches = useMemo(
    () => snapshot.branches.filter((b) => b.active),
    [snapshot.branches]
  );

  const provinces = useMemo(
    () => Array.from(new Set(activeBranches.map((b) => b.province))).sort(),
    [activeBranches]
  );

  const branchesInSelectedProvince = useMemo(
    () => activeBranches.filter((b) => b.province === moveProvince),
    [activeBranches, moveProvince]
  );

  const rhpTxById = useMemo(
    () => new Map(rhpTransactions.map((tx) => [tx.rhpContractId, tx])),
    [rhpTransactions]
  );

  useEffect(() => {
    if (!open || !machine) return;
    setTab(initialTab);
    setNotice(null);
    setError(null);

    setEditCustomerId(machine.customerId);
    setEditCustomerName(machine.customerName);
    setEditModel(machine.machineModel);
    setEditBrand(machine.brand);
    setEditOrigContract(machine.originalContractNumber);
    setEditCondition(machine.latestCondition);
    setEditRemarks(machine.remarks || '');
    setEditReason('');

    setNextMachineStatus(machine.currentMachineStatus);
    setStatusReason('');

    if (initialCorrectionMovement) {
      setMoveProvince(initialCorrectionMovement.toProvince);
      setMoveBranch(initialCorrectionMovement.toBranch);
      setMovedAt(initialCorrectionMovement.movedAt || formatBangkokDate());
      setMovedBy(initialCorrectionMovement.movedBy || userProfile?.displayName || userProfile?.email || '');
      setReceivedBy(initialCorrectionMovement.receivedBy || '');
      setMovementReason('');
      setMoveRemarks('');
      setCorrectionOfMovementId(initialCorrectionMovement.movementId);
    } else {
      const defaultProv = machine.currentProvince || provinces[0] || '';
      const matchingBranch = activeBranches.find((b) => b.province === defaultProv);
      setMoveProvince(defaultProv);
      setMoveBranch(matchingBranch?.branchName || machine.currentBranch || '');
      setMovedAt(formatBangkokDate());
      setMovedBy(userProfile?.displayName || userProfile?.email || '');
      setReceivedBy('');
      setMovementReason('');
      setMoveRemarks('');
      setCorrectionOfMovementId(null);
    }
  }, [
    open,
    machine,
    initialTab,
    initialCorrectionMovement,
    provinces,
    activeBranches,
    userProfile?.displayName,
    userProfile?.email,
  ]);

  const loadCandidates = async () => {
    if (!machine) return;
    setLookupLoading(true);
    setError(null);
    try {
      const res = await apiClient.lookupMachineAndRhp({
        serial: machine.machineSerialNumber,
        customerId: machine.customerId,
        originalContractNumber: machine.originalContractNumber,
      });
      setCandidates(res.candidateRhpContracts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถค้นหาสัญญา RHP ที่เกี่ยวข้องได้');
    } finally {
      setLookupLoading(false);
    }
  };

  useEffect(() => {
    if (open && tab === 'rhp-links' && machine) {
      void loadCandidates();
    }
  }, [open, tab, machine?.machineRecordId]);

  if (!open || !machine) return null;

  const canEdit = Boolean(userProfile?.canEditMachine);
  const canMove = Boolean(userProfile?.canMoveMachine);
  const canUpdateStatus = Boolean(userProfile?.canUpdateMachineStatus);
  const canConfirmLink = Boolean(userProfile?.canConfirmRhpLink);

  const handleSaveMetadata = async () => {
    if (!editReason.trim()) {
      setError('กรุณาระบุเหตุผลประกอบการแก้ไขข้อมูล (Edit Reason)');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.updateMachineMetadata(machine.machineRecordId, {
        customerId: editCustomerId.trim(),
        customerName: editCustomerName.trim(),
        machineModel: editModel.trim(),
        brand: editBrand.trim(),
        originalContractNumber: editOrigContract.trim(),
        latestCondition: editCondition,
        remarks: editRemarks.trim(),
        editReason: editReason.trim(),
      });
      setEditReason('');
      setNotice('บันทึกการแก้ไขข้อมูลเครื่องจักรและประวัติ Audit เรียบร้อยแล้ว');
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกการแก้ไขได้');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordMovement = async () => {
    if (!moveProvince.trim() || !moveBranch.trim()) {
      setError('กรุณาเลือกจังหวัดและสาขาปลายทาง');
      return;
    }
    if (!movementReason.trim()) {
      setError('กรุณาระบุเหตุผลการเคลื่อนย้ายหรือแก้ไขประวัติ');
      return;
    }
    if (!movedBy.trim() || !receivedBy.trim()) {
      setError('กรุณาระบุชื่อผู้ดำเนินการเคลื่อนย้ายและผู้รับมอบเครื่องจักร');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.moveMachineLocation(machine.machineRecordId, {
        toProvince: moveProvince,
        toBranch: moveBranch,
        movedAt,
        movementReason: movementReason.trim(),
        movedBy: movedBy.trim(),
        receivedBy: receivedBy.trim(),
        remarks: moveRemarks.trim(),
        correctionOfMovementId: correctionOfMovementId || undefined,
      });
      setMovementReason('');
      setMoveRemarks('');
      setCorrectionOfMovementId(null);
      setNotice(
        `บันทึกรายการเคลื่อนย้าย ${res.movement.movementId} สำเร็จ (Append-Only History)`
      );
      await onMutated();
      setTab('movements');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกการเคลื่อนย้ายได้');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateStatus = async () => {
    if (!statusReason.trim()) {
      setError('กรุณาระบุเหตุผลการเปลี่ยนสถานะเครื่องจักร');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.changeMachineStatus(machine.machineRecordId, {
        newStatus: nextMachineStatus,
        reason: statusReason.trim(),
      });
      setStatusReason('');
      setNotice(
        `อัปเดตสถานะเครื่องจักรเป็น "${MACHINE_STATUS_META[nextMachineStatus].thaiLabel}" แล้ว (สถานะสัญญา RHP ไม่เปลี่ยนแปลง)`
      );
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนสถานะเครื่องจักรได้');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkAction = async (payload: {
    action: 'confirm_link' | 'mark_pending' | 'unlink';
    rhpContractId?: string;
    linkId?: string;
  }) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.manageMachineRhpLink(machine.machineRecordId, {
        ...payload,
        remarks: rhpLinkRemarks.trim() || undefined,
      });
      setRhpLinkRemarks('');
      setNotice(
        payload.action === 'confirm_link'
          ? `ยืนยันการเชื่อมโยงกับสัญญา ${payload.rhpContractId} เรียบร้อยแล้ว`
          : payload.action === 'mark_pending'
            ? `บันทึกสัญญา ${payload.rhpContractId} เป็นสถานะรอการยืนยัน (Pending Confirmation)`
            : 'ยกเลิกการเชื่อมโยงสัญญา RHP รายการนี้แล้ว (คงประวัติการยกเลิกไว้)'
      );
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถดำเนินการเชื่อมโยงสัญญา RHP ได้');
    } finally {
      setBusy(false);
    }
  };

  const extraMatchedFromLocal = rhpTransactions
    .filter((tx) => !tx.isDeleted && tx.transactionStatus !== 'Deleted')
    .filter((tx) => {
      const q = manualRhpSearch.trim().toLowerCase();
      if (!q) return false;
      return (
        tx.rhpContractId.toLowerCase().includes(q) ||
        tx.originalContractNumber.toLowerCase().includes(q) ||
        tx.customerId.toLowerCase().includes(q) ||
        tx.customerName.toLowerCase().includes(q) ||
        tx.machineSerialNumber.toLowerCase().includes(q)
      );
    });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`รายละเอียดเครื่องจักร ${machine.machineRecordId}`}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Modal Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-[#0F2942] px-5 py-4 text-white">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-base font-bold tracking-wide">
                {machine.machineRecordId}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-sm font-semibold text-amber-200">
                SN: {machine.machineSerialNumber}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-200">
              {machine.brand} {machine.machineModel} · ลูกค้า: {machine.customerName} (
              <span className="font-mono">{machine.customerId}</span>) · สัญญาเดิม:{' '}
              <span className="font-mono">{machine.originalContractNumber}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-200 hover:bg-white/10 hover:text-white"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Three Independent Status Banners */}
        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3 md:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-slate-500">
              1. สถานะเครื่องจักร (Machine Status)
            </p>
            <p className={`mt-1 text-xs font-bold ${MACHINE_STATUS_META[machine.currentMachineStatus].toneClass}`}>
              {machine.currentMachineStatus} · {MACHINE_STATUS_META[machine.currentMachineStatus].thaiLabel}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              สถานที่ปัจจุบัน: {machine.currentProvince} / {machine.currentBranch}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-slate-500">
              2. สถานะการเชื่อมโยง RHP (RHP Link Status)
            </p>
            <p className={`mt-1 text-xs font-bold ${RHP_LINK_STATUS_META[effectiveLinkStatus].toneClass}`}>
              {effectiveLinkStatus} · {RHP_LINK_STATUS_META[effectiveLinkStatus].thaiLabel}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              สัญญาที่เชื่อมโยง/รอยืนยัน: <span className="font-mono font-semibold">{activeLinks.length}</span> รายการ
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-slate-500">
              3. สถานะการพิจารณา RHP (RHP Review Status - Read Only)
            </p>
            {activeLinks.length === 0 ? (
              <p className="mt-1 text-xs font-medium text-slate-500">
                ยังไม่มีสัญญา RHP ที่เชื่อมโยง
              </p>
            ) : (
              <div className="mt-1 space-y-1">
                {activeLinks.slice(0, 2).map((lnk) => {
                  const liveTx = rhpTxById.get(lnk.rhpContractId);
                  const liveStatus = liveTx?.riskControlStatus || lnk.rhpReviewStatusSnapshot || 'Pending';
                  const meta = RISK_STATUS_LABEL[liveStatus] || RISK_STATUS_LABEL.Pending;
                  return (
                    <div key={lnk.linkId} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-semibold text-[#0F2942]">{lnk.rhpContractId}</span>
                      <span className={`rounded border px-1.5 py-0.5 font-semibold ${meta.cls}`}>
                        {liveStatus}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-white px-5 py-2">
          {[
            { id: 'overview' as const, label: 'ข้อมูลเครื่องจักร & แก้ไข', icon: Edit3 },
            { id: 'move' as const, label: 'ย้ายสถานที่ (Province/Branch)', icon: ArrowRightLeft },
            { id: 'status' as const, label: 'เปลี่ยนสถานะเครื่องจักร', icon: ClipboardCheck },
            { id: 'rhp-links' as const, label: `เชื่อมโยง RHP (${activeLinks.length})`, icon: Link2 },
            { id: 'returns' as const, label: `ประวัติรับคืน (${returnHistory.length})`, icon: History },
            { id: 'movements' as const, label: `ประวัติย้าย (${locationHistory.length})`, icon: MapPin },
            { id: 'status-history' as const, label: `ประวัติสถานะ (${statusHistory.length})`, icon: Shield },
            { id: 'audit' as const, label: `Audit (${scopedAuditLogs.length})`, icon: History },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setError(null);
                  setNotice(null);
                }}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#0F2942] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {notice && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </div>
              <button type="button" onClick={() => setNotice(null)} className="rounded p-0.5 hover:bg-emerald-100">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
              <button type="button" onClick={() => setError(null)} className="rounded p-0.5 hover:bg-red-100">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Tab 1: Overview & Edit */}
          {tab === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-slate-500">ประเภทการรับเครื่องจักรล่าสุด:</span>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {MACHINE_INTAKE_META[machine.latestIntakeType].thaiLabel}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">{machine.latestIntakeType}</p>
                </div>
                <div>
                  <span className="text-slate-500">วันที่รับเครื่องจักรล่าสุด / จำนวนครั้ง:</span>
                  <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                    {machine.latestDateReceived} · รับคืน {machine.intakeCount} ครั้ง
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">บันทึกข้อมูลล่าสุด:</span>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-800">
                    {machine.updatedAt} ({machine.updatedBy})
                  </p>
                </div>
              </div>

              {machine.duplicateOverride && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <span className="font-semibold">รายการนี้ถูกบันทึกด้วย Super Admin Duplicate Override:</span>{' '}
                  {machine.duplicateOverrideReason || '-'}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                <div>
                  <label className="block font-semibold text-slate-700">รหัสลูกค้า (Customer ID)</label>
                  <input
                    type="text"
                    value={editCustomerId}
                    onChange={(e) => setEditCustomerId(e.target.value)}
                    disabled={!canEdit || busy}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">ชื่อลูกค้า (Customer Name)</label>
                  <input
                    type="text"
                    value={editCustomerName}
                    onChange={(e) => setEditCustomerName(e.target.value)}
                    disabled={!canEdit || busy}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">เลขตัวถัง / Serial Number (Business Key)</label>
                  <input
                    type="text"
                    value={machine.machineSerialNumber}
                    disabled
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 font-mono font-semibold text-slate-700"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">เลขที่สัญญาเดิม (Original Contract Number)</label>
                  <input
                    type="text"
                    value={editOrigContract}
                    onChange={(e) => setEditOrigContract(e.target.value)}
                    disabled={!canEdit || busy}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">ยี่ห้อ (Brand)</label>
                  <input
                    type="text"
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    disabled={!canEdit || busy}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">รุ่นเครื่องจักร (Machine Model)</label>
                  <input
                    type="text"
                    value={editModel}
                    onChange={(e) => setEditModel(e.target.value)}
                    disabled={!canEdit || busy}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">สภาพเครื่องจักรล่าสุด (Condition)</label>
                  <select
                    value={editCondition}
                    onChange={(e) => setEditCondition(e.target.value as MachineCondition)}
                    disabled={!canEdit || busy}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 disabled:bg-slate-100"
                  >
                    {ALL_MACHINE_CONDITIONS.map((cond) => (
                      <option key={cond} value={cond}>
                        {cond} · {MACHINE_CONDITION_META[cond].thaiLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">หมายเหตุ (Remarks)</label>
                  <input
                    type="text"
                    value={editRemarks}
                    onChange={(e) => setEditRemarks(e.target.value)}
                    disabled={!canEdit || busy}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 disabled:bg-slate-100"
                  />
                </div>
              </div>

              {canEdit ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <label className="block font-semibold text-slate-800">
                    เหตุผลการแก้ไขข้อมูล (Edit Reason) <span className="text-red-600">*</span>
                  </label>
                  <div className="mt-2 flex flex-col gap-3 sm:flex-row">
                    <input
                      type="text"
                      value={editReason}
                      onChange={(e) => setEditReason(e.target.value)}
                      placeholder="ระบุเหตุผลในการแก้ไขข้อมูลเครื่องจักรเพื่อบันทึก Audit Log..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveMetadata()}
                      disabled={busy}
                      className="whitespace-nowrap rounded-lg bg-[#0F2942] px-4 py-2 font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-50"
                    >
                      {busy ? 'กำลังบันทึก...' : 'บันทึกการแก้ไขข้อมูล'}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  สิทธิ์ของคุณสามารถดูข้อมูลได้เท่านั้น (เฉพาะ Super Admin หรือ Risk Control ที่แก้ไขข้อมูลเครื่องจักรได้)
                </p>
              )}
            </div>
          )}

          {/* Tab 2: Move Location (Province + Branch) */}
          {tab === 'move' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="font-semibold text-slate-900">
                  ตำแหน่งสถานที่ตั้งปัจจุบัน:{' '}
                  <span className="text-[#0F2942]">
                    {machine.currentProvince} / {machine.currentBranch}
                  </span>
                </p>
                <p className="mt-1 text-slate-600">
                  การบันทึกการย้ายทุกครั้งจะเพิ่มแถวใหม่ใน Machine_Location_History โดยไม่เขียนทับหรือลบประวัติเดิม
                </p>
              </div>

              {correctionOfMovementId && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-amber-950">
                  <span>
                    กำลังสร้างรายการแก้ไขประวัติย้อนหลังสำหรับ{' '}
                    <span className="font-mono font-bold">{correctionOfMovementId}</span> (แถวเดิมจะยังคงอยู่ครบถ้วน)
                  </span>
                  <button
                    type="button"
                    onClick={() => setCorrectionOfMovementId(null)}
                    className="font-semibold underline"
                  >
                    สลับเป็นการย้ายสถานที่ปกติ
                  </button>
                </div>
              )}

              {canMove ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block font-semibold text-slate-700">
                      จังหวัดปลายทาง (Province) <span className="text-red-600">*</span>
                    </label>
                    <select
                      value={moveProvince}
                      onChange={(e) => {
                        const prov = e.target.value;
                        setMoveProvince(prov);
                        const firstBranch = activeBranches.find((b) => b.province === prov);
                        setMoveBranch(firstBranch?.branchName || '');
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                    >
                      {provinces.map((prov) => (
                        <option key={prov} value={prov}>
                          {prov}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">
                      สาขาปลายทาง (Branch) <span className="text-red-600">*</span>
                    </label>
                    <select
                      value={moveBranch}
                      onChange={(e) => setMoveBranch(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                    >
                      {branchesInSelectedProvince.map((b) => (
                        <option key={b.branchId} value={b.branchName}>
                          {b.branchName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">วันที่เคลื่อนย้าย (Moved Date)</label>
                    <input
                      type="date"
                      value={movedAt}
                      onChange={(e) => setMovedAt(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">
                      เหตุผลการเคลื่อนย้าย <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={movementReason}
                      onChange={(e) => setMovementReason(e.target.value)}
                      placeholder="เช่น ส่งเก็บลานจอดสาขา / ส่งซ่อมตรวจเช็คสภาพ / แก้ไขข้อมูล..."
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">
                      ผู้ดำเนินการ / ผู้เคลื่อนย้าย (Moved By) <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={movedBy}
                      onChange={(e) => setMovedBy(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">
                      ผู้รับมอบปลายทาง (Received By) <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={receivedBy}
                      onChange={(e) => setReceivedBy(e.target.value)}
                      placeholder="ระบุชื่อเจ้าหน้าที่/ผู้จัดการสาขาผู้รับเครื่องจักร"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700">หมายเหตุเพิ่มเติม</label>
                    <input
                      type="text"
                      value={moveRemarks}
                      onChange={(e) => setMoveRemarks(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div className="flex justify-end sm:col-span-2">
                    <button
                      type="button"
                      onClick={() => void handleRecordMovement()}
                      disabled={busy}
                      className="whitespace-nowrap rounded-lg bg-[#0F2942] px-5 py-2.5 font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-50"
                    >
                      {busy
                        ? 'กำลังบันทึก...'
                        : correctionOfMovementId
                          ? 'บันทึกรายการแก้ไขประวัติการย้าย (Append Row)'
                          : 'บันทึกการย้ายสถานที่ตั้งเครื่องจักร'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">
                  สิทธิ์ของคุณไม่สามารถบันทึกการเคลื่อนย้ายเครื่องจักรได้ (เฉพาะ Super Admin หรือ Risk Control)
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Machine Status Change */}
          {tab === 'status' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="font-semibold text-slate-900">
                  การเปลี่ยนสถานะเครื่องจักร (Machine Status Separation)
                </p>
                <p className="mt-1 text-slate-600">
                  การเปลี่ยน Machine Status จะบันทึกเฉพาะสถานะทางกายภาพ/การจัดการเครื่องจักรเท่านั้น และจะไม่เปลี่ยนแปลง RHP Review Status หรือ RHP Link Status โดยอัตโนมัติ
                </p>
              </div>

              {canUpdateStatus ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {ALL_MACHINE_STATUSES.map((st) => {
                      const meta = MACHINE_STATUS_META[st];
                      const selected = nextMachineStatus === st;
                      return (
                        <label
                          key={st}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 ${
                            selected
                              ? 'border-[#0F2942] bg-slate-50'
                              : 'border-slate-200 hover:bg-slate-50/70'
                          }`}
                        >
                          <input
                            type="radio"
                            name="machine-status"
                            checked={selected}
                            onChange={() => setNextMachineStatus(st)}
                            className="mt-0.5"
                          />
                          <div>
                            <p className="font-semibold text-slate-900">{st}</p>
                            <p className="font-medium text-slate-700">{meta.thaiLabel}</p>
                            <p className="mt-0.5 text-[11px] text-slate-500">{meta.description}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row">
                    <input
                      type="text"
                      value={statusReason}
                      onChange={(e) => setStatusReason(e.target.value)}
                      placeholder="ระบุเหตุผลการเปลี่ยนสถานะเครื่องจักร (จำเป็น)..."
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => void handleUpdateStatus()}
                      disabled={busy || nextMachineStatus === machine.currentMachineStatus}
                      className="whitespace-nowrap rounded-lg bg-[#0F2942] px-5 py-2 font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-50"
                    >
                      {busy ? 'กำลังบันทึก...' : 'ยืนยันเปลี่ยนสถานะเครื่องจักร'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">
                  บัญชีของคุณยังไม่ได้รับสิทธิ์เปลี่ยนสถานะเครื่องจักร (Super Admin / Risk Control หรือ Approver ที่ได้รับมอบสิทธิ์จาก Super Admin)
                </div>
              )}
            </div>
          )}

          {/* Tab 4: RHP Contract Linking */}
          {tab === 'rhp-links' && (
            <div className="space-y-5 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="font-semibold text-slate-900">
                  การเชื่อมโยงกับสัญญาปรับโครงสร้างหนี้ RHP (Manual Confirmation Required)
                </p>
                <p className="mt-1 text-slate-600">
                  ระบบช่วยค้นหาสัญญา RHP ที่ตรงกันจาก Customer ID, Serial Number หรือ Original Contract Number เพื่อประกอบการตัดสินใจ แต่จะไม่ผูกหรือแก้ไขข้อมูลสัญญา RHP โดยอัตโนมัติจนกว่าผู้มีสิทธิ์จะกดยืนยัน
                </p>
              </div>

              {/* Current Links Table */}
              <div>
                <h4 className="mb-2 font-semibold text-slate-900">รายการเชื่อมโยงในปัจจุบัน และประวัติการเชื่อมโยง</h4>
                {machineLinks.length === 0 ? (
                  <div className="rounded-lg border border-slate-200 p-5 text-center text-slate-500">
                    ยังไม่มีรายการเชื่อมโยงสัญญา RHP สำหรับเครื่องจักรนี้
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2.5 font-semibold">Link ID</th>
                          <th className="px-3 py-2.5 font-semibold">RHP Contract ID</th>
                          <th className="px-3 py-2.5 font-semibold">สัญญาเดิม / ลูกค้า</th>
                          <th className="px-3 py-2.5 font-semibold">RHP Review Status (Read-Only)</th>
                          <th className="px-3 py-2.5 font-semibold">Link Status</th>
                          <th className="px-3 py-2.5 font-semibold">ผู้ยืนยัน / หมายเหตุ</th>
                          {canConfirmLink && <th className="px-3 py-2.5 text-right font-semibold">จัดการ</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {machineLinks.map((lnk) => {
                          const liveTx = rhpTxById.get(lnk.rhpContractId);
                          const rhpReview = liveTx?.riskControlStatus || lnk.rhpReviewStatusSnapshot || 'Pending';
                          return (
                            <tr key={lnk.linkId} className="hover:bg-slate-50">
                              <td className="px-3 py-2.5 font-mono text-slate-600">{lnk.linkId}</td>
                              <td className="px-3 py-2.5 font-mono font-semibold text-[#0F2942]">
                                {lnk.rhpContractId}
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="font-mono">{lnk.originalContractNumber}</div>
                                <div className="text-[11px] text-slate-500">
                                  {lnk.customerName} ({lnk.customerId})
                                </div>
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-slate-800">{rhpReview}</td>
                              <td className="px-3 py-2.5">
                                <span
                                  className={`font-semibold ${
                                    lnk.linkStatus === 'Linked'
                                      ? 'text-emerald-700'
                                      : lnk.linkStatus === 'Pending Confirmation'
                                        ? 'text-amber-700'
                                        : 'text-slate-500'
                                  }`}
                                >
                                  {lnk.linkStatus}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-[11px] text-slate-600">
                                <div>{lnk.confirmedBy || lnk.updatedBy}</div>
                                <div>{lnk.remarks || '-'}</div>
                              </td>
                              {canConfirmLink && (
                                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                  <div className="inline-flex gap-1.5">
                                    {lnk.linkStatus === 'Pending Confirmation' && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          void handleLinkAction({
                                            action: 'confirm_link',
                                            rhpContractId: lnk.rhpContractId,
                                            linkId: lnk.linkId,
                                          })
                                        }
                                        className="rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                                      >
                                        ยืนยันเชื่อมโยง
                                      </button>
                                    )}
                                    {lnk.linkStatus !== 'Unlinked' && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          void handleLinkAction({
                                            action: 'unlink',
                                            linkId: lnk.linkId,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                                      >
                                        <Unlink className="h-3 w-3" />
                                        ยกเลิกเชื่อมโยง
                                      </button>
                                    )}
                                  </div>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Candidate RHP Search & Link Creation */}
              {canConfirmLink && (
                <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-semibold text-slate-900">
                      สัญญา RHP ที่ระบบแนะนำ (Matched by Customer ID / Serial / Original Contract)
                    </h4>
                    <button
                      type="button"
                      onClick={() => void loadCandidates()}
                      disabled={lookupLoading}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${lookupLoading ? 'animate-spin' : ''}`} />
                      ค้นหาสัญญา RHP ใหม่
                    </button>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700">
                      หมายเหตุประกอบการเชื่อมโยง (Link Remarks)
                    </label>
                    <input
                      type="text"
                      value={rhpLinkRemarks}
                      onChange={(e) => setRhpLinkRemarks(e.target.value)}
                      placeholder="ระบุหมายเหตุก่อนกดยืนยันหรือรอการยืนยัน (ถ้ามี)..."
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                    />
                  </div>

                  {lookupLoading ? (
                    <p className="py-4 text-center text-slate-500">กำลังค้นหาสัญญา RHP จากฐานข้อมูล...</p>
                  ) : candidates.length === 0 ? (
                    <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center text-slate-600">
                      ไม่พบสัญญา RHP ที่ตรงกันอัตโนมัติจากฐานข้อมูลสัญญาปัจจุบัน (หรือยังไม่ได้เชื่อมต่อ Google Sheets)
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                          <tr>
                            <th className="px-3 py-2 font-semibold">RHP Contract ID</th>
                            <th className="px-3 py-2 font-semibold">Original Contract</th>
                            <th className="px-3 py-2 font-semibold">Customer / Serial</th>
                            <th className="px-3 py-2 font-semibold">RHP Review Status</th>
                            <th className="px-3 py-2 font-semibold">เกณฑ์ที่ตรงกัน</th>
                            <th className="px-3 py-2 text-right font-semibold">การดำเนินการ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {candidates.map((cand) => {
                            const existingActive = activeLinks.find(
                              (l) => l.rhpContractId === cand.rhpContractId
                            );
                            return (
                              <tr key={cand.rhpContractId} className="hover:bg-slate-50">
                                <td className="px-3 py-2.5 font-mono font-semibold text-[#0F2942]">
                                  {cand.rhpContractId}
                                </td>
                                <td className="px-3 py-2.5 font-mono">{cand.originalContractNumber}</td>
                                <td className="px-3 py-2.5">
                                  <div>
                                    {cand.customerName} ({cand.customerId})
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-500">
                                    SN: {cand.machineSerialNumber}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 font-semibold text-slate-800">
                                  {cand.riskControlStatus}
                                </td>
                                <td className="px-3 py-2.5 text-[11px] text-slate-600">
                                  {cand.matchedBy.join(' · ')}
                                </td>
                                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                  {existingActive?.linkStatus === 'Linked' ? (
                                    <span className="font-semibold text-emerald-700">เชื่อมโยงอยู่แล้ว</span>
                                  ) : (
                                    <div className="inline-flex gap-1.5">
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          void handleLinkAction({
                                            action: 'confirm_link',
                                            rhpContractId: cand.rhpContractId,
                                            linkId: existingActive?.linkId,
                                          })
                                        }
                                        className="rounded bg-[#0F2942] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E3A5F]"
                                      >
                                        ยืนยันเชื่อมโยง
                                      </button>
                                      {!existingActive && (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() =>
                                            void handleLinkAction({
                                              action: 'mark_pending',
                                              rhpContractId: cand.rhpContractId,
                                            })
                                          }
                                          className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                                        >
                                          พักรอการยืนยัน
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Manual Contract Search */}
                  {rhpTransactions.length > 0 && (
                    <div className="border-t border-slate-200 pt-3">
                      <label className="block font-medium text-slate-700">
                        ค้นหาสัญญา RHP อื่นเพิ่มเติมในฐานข้อมูล Phase 1
                      </label>
                      <div className="relative mt-1">
                        <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={manualRhpSearch}
                          onChange={(e) => setManualRhpSearch(e.target.value)}
                          placeholder="พิมพ์เลขที่สัญญา RHP, รหัสลูกค้า, ชื่อลูกค้า หรือ Serial Number..."
                          className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-slate-900"
                        />
                      </div>
                      {extraMatchedFromLocal.length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          {extraMatchedFromLocal.slice(0, 6).map((tx) => (
                            <div
                              key={tx.rhpContractId}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                            >
                              <div>
                                <span className="font-mono font-semibold text-[#0F2942]">
                                  {tx.rhpContractId}
                                </span>{' '}
                                · {tx.customerName} ({tx.customerId}) · SN:{' '}
                                <span className="font-mono">{tx.machineSerialNumber}</span> · RHP Review:{' '}
                                <span className="font-semibold">{tx.riskControlStatus || 'Pending'}</span>
                              </div>
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleLinkAction({
                                      action: 'confirm_link',
                                      rhpContractId: tx.rhpContractId,
                                    })
                                  }
                                  className="rounded bg-[#0F2942] px-2.5 py-1 text-[11px] font-semibold text-white"
                                >
                                  ยืนยันเชื่อมโยง
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleLinkAction({
                                      action: 'mark_pending',
                                      rhpContractId: tx.rhpContractId,
                                    })
                                  }
                                  className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900"
                                >
                                  รอยืนยัน
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Tab 5: Return History */}
          {tab === 'returns' && (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Intake ID</th>
                    <th className="px-3 py-2.5 font-semibold">ประเภทการรับ</th>
                    <th className="px-3 py-2.5 font-semibold">วันที่รับจริง</th>
                    <th className="px-3 py-2.5 font-semibold">สภาพเครื่อง</th>
                    <th className="px-3 py-2.5 font-semibold">จังหวัด / สาขา</th>
                    <th className="px-3 py-2.5 font-semibold">ผู้รับ / หมายเหตุ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {returnHistory.map((h) => (
                    <tr key={h.intakeId}>
                      <td className="px-3 py-2.5 font-mono font-semibold text-[#0F2942]">
                        <div>{h.intakeId}</div>
                        {h.isRepeatReturn && (
                          <span className="text-[10px] font-semibold text-amber-700">
                            Repeat Return
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-slate-900">
                          {MACHINE_INTAKE_META[h.intakeType].thaiLabel}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">{h.intakeType}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums">{h.actualDateReceived}</td>
                      <td className="px-3 py-2.5">
                        <span className={`font-semibold ${MACHINE_CONDITION_META[h.machineCondition].toneClass}`}>
                          {h.machineCondition}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        {h.province} / {h.branch}
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-slate-600">
                        <div>ผู้รับ: {h.receivedBy}</div>
                        <div>{h.remarks || '-'}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 6: Location Movement History (Append-Only) */}
          {tab === 'movements' && (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Movement ID</th>
                    <th className="px-3 py-2.5 font-semibold">จากสถานที่</th>
                    <th className="px-3 py-2.5 font-semibold">ไปยังสถานที่</th>
                    <th className="px-3 py-2.5 font-semibold">วันที่ย้าย</th>
                    <th className="px-3 py-2.5 font-semibold">เหตุผล</th>
                    <th className="px-3 py-2.5 font-semibold">ผู้ย้าย / ผู้รับ</th>
                    {canMove && <th className="px-3 py-2.5 text-right font-semibold">แก้ไขย้อนหลัง</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {locationHistory.map((m) => {
                    const isSuperseded = correctedMovementIds.has(m.movementId);
                    return (
                      <tr key={m.movementId} className={isSuperseded ? 'bg-slate-50/70' : ''}>
                        <td className="px-3 py-2.5 font-mono font-semibold text-[#0F2942]">
                          <div>{m.movementId}</div>
                          {m.correctionOfMovementId && (
                            <span className="text-[10px] text-amber-700">
                              Correction of {m.correctionOfMovementId}
                            </span>
                          )}
                          {isSuperseded && (
                            <span className="block text-[10px] text-slate-500">
                              มีรายการแก้ไขเพิ่มเติมภายหลัง
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">
                          {m.fromProvince} / {m.fromBranch}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-900">
                          {m.toProvince} / {m.toBranch}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums">{m.movedAt}</td>
                        <td className="px-3 py-2.5 text-slate-700">
                          <div>{m.movementReason}</div>
                          {m.remarks && <div className="text-[11px] text-slate-500">{m.remarks}</div>}
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-600">
                          <div>ย้าย: {m.movedBy}</div>
                          <div>รับ: {m.receivedBy}</div>
                        </td>
                        {canMove && (
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setCorrectionOfMovementId(m.movementId);
                                setMoveProvince(m.toProvince);
                                setMoveBranch(m.toBranch);
                                setMovedAt(m.movedAt);
                                setMovedBy(m.movedBy);
                                setReceivedBy(m.receivedBy);
                                setMovementReason('');
                                setTab('move');
                              }}
                              className="whitespace-nowrap rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              บันทึก Correction
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 7: Machine Status History */}
          {tab === 'status-history' && (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">วันเวลา</th>
                    <th className="px-3 py-2.5 font-semibold">สถานะเดิม → สถานะใหม่</th>
                    <th className="px-3 py-2.5 font-semibold">เหตุผล</th>
                    <th className="px-3 py-2.5 font-semibold">ผู้ดำเนินการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {statusHistory.map((st) => (
                    <tr key={st.statusHistoryId}>
                      <td className="px-3 py-2.5 font-mono text-slate-600 tabular-nums">
                        {st.changedAt}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                        {st.oldStatus} → <span className="text-[#0F2942]">{st.newStatus}</span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{st.reason}</td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {st.changedBy} ({st.changedByRole})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 8: Machine Audit Log */}
          {tab === 'audit' && (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              {scopedAuditLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  ยังไม่มีประวัติ Audit Log สำหรับเครื่องจักรนี้
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">วันเวลา</th>
                      <th className="px-3 py-2.5 font-semibold">ผู้ดำเนินการ</th>
                      <th className="px-3 py-2.5 font-semibold">หัวข้อเปลี่ยนแปลง</th>
                      <th className="px-3 py-2.5 font-semibold">ค่าเดิม → ค่าใหม่</th>
                      <th className="px-3 py-2.5 font-semibold">เหตุผล</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {scopedAuditLogs.map((log, i) => (
                      <tr key={`${log.timestamp}-${i}`}>
                        <td className="px-3 py-2.5 font-mono text-slate-600 tabular-nums">
                          {log.timestamp}
                        </td>
                        <td className="px-3 py-2.5 font-mono">{log.actor}</td>
                        <td className="px-3 py-2.5 font-medium text-slate-900">{log.fieldChanged}</td>
                        <td className="px-3 py-2.5 font-mono text-slate-700">
                          {log.oldValue} → <span className="font-semibold text-slate-900">{log.newValue}</span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">{log.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
