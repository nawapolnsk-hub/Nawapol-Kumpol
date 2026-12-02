import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  Plus,
  Search,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react';
import { ApiClientError, apiClient, type UserAuthProfile } from '../services/apiClient.ts';
import {
  ALL_MACHINE_CONDITIONS,
  ALL_MACHINE_INTAKE_TYPES,
  type MachineCondition,
  type MachineIntakeType,
  type MachineRecord,
  type MachineReturnHistoryEntry,
  type MachineTrackingSnapshot,
  type RhpCandidateContractMatch,
} from '../types/rhp.ts';
import {
  MACHINE_CONDITION_META,
  MACHINE_INTAKE_META,
  normalizeSerialKey,
} from '../utils/machineTracking.ts';
import { formatBangkokDate } from '../utils/rhpCalculator.ts';

interface MachineRegisterViewProps {
  snapshot: MachineTrackingSnapshot;
  userProfile: UserAuthProfile | null;
  onRegistered: () => Promise<void>;
  onNavigateDatabase: () => void;
  onSelectMachine: (machineRecordId: string) => void;
}

export function MachineRegisterView({
  snapshot,
  userProfile,
  onRegistered,
  onNavigateDatabase,
  onSelectMachine,
}: MachineRegisterViewProps) {
  const canRegister = Boolean(userProfile?.canRegisterMachine);
  const canOverrideDuplicate = Boolean(userProfile?.canOverrideDuplicateMachine);

  const activeBranches = useMemo(
    () => snapshot.branches.filter((b) => b.active),
    [snapshot.branches]
  );

  const provinces = useMemo(
    () => Array.from(new Set(activeBranches.map((b) => b.province))).sort(),
    [activeBranches]
  );

  const [intakeType, setIntakeType] = useState<MachineIntakeType>(
    'Repossessed due to Payment Default'
  );
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [machineSerialNumber, setMachineSerialNumber] = useState('');
  const [machineModel, setMachineModel] = useState('');
  const [brand, setBrand] = useState('SANY');
  const [originalContractNumber, setOriginalContractNumber] = useState('');
  const [actualDateReceived, setActualDateReceived] = useState(formatBangkokDate());
  const [receivedBy, setReceivedBy] = useState(
    userProfile?.displayName || userProfile?.email || ''
  );
  const [condition, setCondition] = useState<MachineCondition>('Normal');
  const [province, setProvince] = useState(provinces[0] || 'กรุงเทพมหานคร');
  const [branch, setBranch] = useState('');
  const [remarks, setRemarks] = useState('');

  // Quick Add Branch Modal state
  const [showAddBranch, setShowAddBranch] = useState(false);
  const [newBranchProvince, setNewBranchProvince] = useState('');
  const [newBranchName, setNewBranchName] = useState('');
  const [branchBusy, setBranchBusy] = useState(false);

  // Lookup & Duplicate Handling
  const [lookupBusy, setLookupBusy] = useState(false);
  const [hasCheckedLookup, setHasCheckedLookup] = useState(false);
  const [existingMachineMatch, setExistingMachineMatch] = useState<MachineRecord | null>(null);
  const [existingReturnHistory, setExistingReturnHistory] = useState<MachineReturnHistoryEntry[]>(
    []
  );
  const [candidateRhpContracts, setCandidateRhpContracts] = useState<RhpCandidateContractMatch[]>(
    []
  );
  const [intakeMode, setIntakeMode] = useState<
    'new_machine' | 'repeat_return' | 'override_duplicate'
  >('new_machine');
  const [duplicateOverrideReason, setDuplicateOverrideReason] = useState('');
  const [rhpActionsByContract, setRhpActionsByContract] = useState<
    Record<string, 'confirm_link' | 'pending_confirmation' | 'none'>
  >({});

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    machineRecordId: string;
    intakeId: string;
    serial: string;
    linkedCount: number;
  } | null>(null);

  const branchesInProvince = useMemo(
    () => activeBranches.filter((b) => b.province === province),
    [activeBranches, province]
  );

  useEffect(() => {
    if (!provinces.includes(province) && provinces.length > 0) {
      setProvince(provinces[0]);
    }
  }, [provinces, province]);

  useEffect(() => {
    if (
      branchesInProvince.length > 0 &&
      !branchesInProvince.some((b) => b.branchName === branch)
    ) {
      setBranch(branchesInProvince[0].branchName);
    }
  }, [branchesInProvince, branch]);

  useEffect(() => {
    if (!receivedBy && (userProfile?.displayName || userProfile?.email)) {
      setReceivedBy(userProfile.displayName || userProfile.email);
    }
  }, [receivedBy, userProfile?.displayName, userProfile?.email]);

  if (!canRegister) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-8 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-amber-700" />
        <h3 className="mt-3 text-base font-semibold text-amber-950">
          จำกัดสิทธิ์การลงทะเบียนเครื่องจักร (Risk Control &amp; Super Admin Only)
        </h3>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-amber-900">
          บทบาทของคุณไม่สามารถลงทะเบียนเครื่องจักรยึดคืนหรือรับคืนได้ สามารถดูข้อมูลได้ที่หน้า Machine Location Dashboard และ Machine Database
        </p>
      </div>
    );
  }

  const runLookupCheck = async () => {
    const cleanSerial = machineSerialNumber.trim();
    const cleanCust = customerId.trim();
    const cleanOrig = originalContractNumber.trim();
    if (!cleanSerial && !cleanCust && !cleanOrig) {
      setError('กรุณากรอก Serial Number, Customer ID หรือเลขที่สัญญาเดิมก่อนตรวจสอบ');
      return;
    }

    setLookupBusy(true);
    setError(null);
    try {
      const res = await apiClient.lookupMachineAndRhp({
        serial: cleanSerial,
        customerId: cleanCust,
        originalContractNumber: cleanOrig,
      });
      setHasCheckedLookup(true);
      setExistingMachineMatch(res.exactMachineMatch);
      setExistingReturnHistory(res.returnHistory);
      setCandidateRhpContracts(res.candidateRhpContracts);

      if (res.exactMachineMatch) {
        setIntakeMode('repeat_return');
      } else {
        setIntakeMode('new_machine');
      }

      // Default all candidate RHP actions to 'none' so system NEVER auto-links
      const initialActions: Record<string, 'confirm_link' | 'pending_confirmation' | 'none'> = {};
      for (const c of res.candidateRhpContracts) {
        initialActions[c.rhpContractId] = 'none';
      }
      setRhpActionsByContract(initialActions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบ Serial Number และสัญญา RHP ได้');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleAddBranch = async () => {
    if (!newBranchProvince.trim() || !newBranchName.trim()) {
      setError('กรุณาระบุชื่อจังหวัดและชื่อสาขาใหม่ให้ครบถ้วน');
      return;
    }
    setBranchBusy(true);
    setError(null);
    try {
      const res = await apiClient.addBranchMaster({
        province: newBranchProvince.trim(),
        branchName: newBranchName.trim(),
      });
      setProvince(res.branch.province);
      setBranch(res.branch.branchName);
      setNewBranchProvince('');
      setNewBranchName('');
      setShowAddBranch(false);
      await onRegistered();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถเพิ่มสาขาใหม่ได้');
    } finally {
      setBranchBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreatedResult(null);

    if (
      !customerId.trim() ||
      !customerName.trim() ||
      !machineSerialNumber.trim() ||
      !machineModel.trim() ||
      !brand.trim() ||
      !originalContractNumber.trim() ||
      !actualDateReceived.trim() ||
      !receivedBy.trim() ||
      !province.trim() ||
      !branch.trim()
    ) {
      setError('กรุณากรอกข้อมูลที่จำเป็นให้ครบถ้วนทุกช่องก่อนบันทึก');
      return;
    }

    if (intakeMode === 'override_duplicate' && !duplicateOverrideReason.trim()) {
      setError('กรุณาระบุเหตุผลในการยกเว้นตรวจสอบ Serial Number ซ้ำ (Super Admin Override Reason)');
      return;
    }

    const selectedRhpContracts = candidateRhpContracts
      .map((c) => {
        const chosen = rhpActionsByContract[c.rhpContractId] || 'none';
        if (chosen === 'none') return null;
        return {
          rhpContractId: c.rhpContractId,
          linkAction: chosen,
        };
      })
      .filter(
        (item): item is { rhpContractId: string; linkAction: 'confirm_link' | 'pending_confirmation' } =>
          item !== null
      );

    const hasConfirmedLink = selectedRhpContracts.some((s) => s.linkAction === 'confirm_link');
    const hasPendingLink = selectedRhpContracts.some(
      (s) => s.linkAction === 'pending_confirmation'
    );
    const rhpLinkAction: 'none' | 'pending_confirmation' | 'confirm_link' = hasConfirmedLink
      ? 'confirm_link'
      : hasPendingLink
        ? 'pending_confirmation'
        : 'none';

    setSubmitting(true);
    try {
      const res = await apiClient.registerMachine({
        mode: intakeMode === 'repeat_return' ? 'repeat_return' : 'create',
        targetMachineRecordId:
          intakeMode === 'repeat_return' ? existingMachineMatch?.machineRecordId : undefined,
        duplicateOverride: intakeMode === 'override_duplicate',
        duplicateOverrideReason:
          intakeMode === 'override_duplicate' ? duplicateOverrideReason.trim() : undefined,
        intakeType,
        customerId: customerId.trim(),
        customerName: customerName.trim(),
        machineSerialNumber: machineSerialNumber.trim(),
        machineModel: machineModel.trim(),
        brand: brand.trim(),
        originalContractNumber: originalContractNumber.trim(),
        actualDateReceived: actualDateReceived.trim(),
        receivedBy: receivedBy.trim(),
        machineCondition: condition,
        province: province.trim(),
        branch: branch.trim(),
        remarks: remarks.trim(),
        rhpLinkAction,
        selectedRhpContracts,
      });

      setCreatedResult({
        machineRecordId: res.record.machineRecordId,
        intakeId: res.intakeEvent.intakeId,
        serial: res.record.machineSerialNumber,
        linkedCount: res.createdLinks.length,
      });

      // Reset form cleanly for next entry
      setCustomerId('');
      setCustomerName('');
      setMachineSerialNumber('');
      setMachineModel('');
      setOriginalContractNumber('');
      setRemarks('');
      setDuplicateOverrideReason('');
      setHasCheckedLookup(false);
      setExistingMachineMatch(null);
      setExistingReturnHistory([]);
      setCandidateRhpContracts([]);
      setRhpActionsByContract({});
      setIntakeMode('new_machine');

      await onRegistered();
    } catch (err) {
      if (err instanceof ApiClientError && err.errorCode === 'DUPLICATE_MACHINE_SERIAL') {
        setError(err.message);
        if (err.details?.existingMachine) {
          setExistingMachineMatch(err.details.existingMachine);
          setExistingReturnHistory(err.details.returnHistory || []);
          setHasCheckedLookup(true);
          setIntakeMode('repeat_return');
        }
      } else {
        setError(err instanceof Error ? err.message : 'ไม่สามารถลงทะเบียนเครื่องจักรได้');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Detect live local duplicate hint even before clicking lookup button
  const localSerialMatch = useMemo(() => {
    const key = normalizeSerialKey(machineSerialNumber);
    if (!key) return null;
    return (
      snapshot.records.find((r) => normalizeSerialKey(r.machineSerialNumber) === key) || null
    );
  }, [machineSerialNumber, snapshot.records]);

  return (
    <div className="space-y-6">
      {createdResult && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-xs text-emerald-950">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div>
              <p className="text-sm font-bold text-emerald-950">
                บันทึกการรับเครื่องจักรเข้าสู่ระบบเรียบร้อยแล้ว
              </p>
              <p className="mt-1">
                Machine Record ID:{' '}
                <span className="font-mono font-bold">{createdResult.machineRecordId}</span> · Intake
                ID: <span className="font-mono font-bold">{createdResult.intakeId}</span> · Serial:{' '}
                <span className="font-mono font-semibold">{createdResult.serial}</span>
                {createdResult.linkedCount > 0 &&
                  ` · เชื่อมโยง/รอยืนยันสัญญา RHP ${createdResult.linkedCount} รายการ`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onSelectMachine(createdResult.machineRecordId)}
              className="whitespace-nowrap rounded-lg bg-[#0F2942] px-3.5 py-2 font-semibold text-white hover:bg-[#1E3A5F]"
            >
              เปิดดูข้อมูลเครื่องจักร
            </button>
            <button
              type="button"
              onClick={onNavigateDatabase}
              className="whitespace-nowrap rounded-lg border border-emerald-300 bg-white px-3.5 py-2 font-semibold text-emerald-900 hover:bg-emerald-100"
            >
              ไปที่ Machine Database
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="rounded p-0.5 hover:bg-red-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
        {/* Section 1: Intake Type (Strictly 2 Options) */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Truck className="h-5 w-5 text-[#0F2942]" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ลงทะเบียนเครื่องจักรยึดคืนและรับคืน (Machine Intake Registration)
              </h2>
              <p className="text-xs text-slate-500">
                ระบุประเภทการรับเครื่องจักร ข้อมูลลูกค้า ข้อมูลเครื่องจักร และสถานที่จัดเก็บ (Province + Branch)
              </p>
            </div>
          </div>

          <div className="mt-4">
            <label className="block text-xs font-semibold text-slate-800">
              1. ประเภทการรับเครื่องจักร (Intake Type) <span className="text-red-600">*</span>
            </label>
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {ALL_MACHINE_INTAKE_TYPES.map((type) => {
                const meta = MACHINE_INTAKE_META[type];
                const selected = intakeType === type;
                return (
                  <label
                    key={type}
                    className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 text-xs ${
                      selected
                        ? 'border-[#0F2942] bg-slate-50'
                        : 'border-slate-200 hover:bg-slate-50/70'
                    }`}
                  >
                    <input
                      type="radio"
                      name="intake-type"
                      checked={selected}
                      onChange={() => setIntakeType(type)}
                      className="mt-0.5"
                    />
                    <div>
                      <p className="font-bold text-slate-900">{meta.thaiLabel}</p>
                      <p className="font-mono text-[11px] text-[#0F2942]">{meta.value}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{meta.description}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Section 2: Customer & Machine Info */}
          <div className="mt-6 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block font-semibold text-slate-700">
                รหัสลูกค้า (Customer ID) <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                placeholder="เช่น CUST-00125"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-slate-900"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700">
                ชื่อลูกค้า (Customer Name) <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="ชื่อ-นามสกุล หรือชื่อบริษัทลูกค้า"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700">
                เลขที่สัญญาเดิม (Original Contract Number) <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={originalContractNumber}
                onChange={(e) => setOriginalContractNumber(e.target.value)}
                placeholder="เช่น HP-2024-8891"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-slate-900"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700">
                เลขตัวถัง / Machine Serial Number <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={machineSerialNumber}
                onChange={(e) => {
                  setMachineSerialNumber(e.target.value);
                  setHasCheckedLookup(false);
                }}
                placeholder="เช่น SY215C-88412"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono font-semibold text-slate-900"
                required
              />
              {localSerialMatch && !hasCheckedLookup && (
                <p className="mt-1 text-[11px] font-semibold text-amber-700">
                  พบ Serial นี้ในระบบแล้ว ({localSerialMatch.machineRecordId}) กรุณากดปุ่มตรวจสอบด้านล่าง
                </p>
              )}
            </div>

            <div>
              <label className="block font-semibold text-slate-700">
                ยี่ห้อ (Brand) <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="เช่น SANY"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700">
                รุ่นเครื่องจักร (Machine Model) <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={machineModel}
                onChange={(e) => setMachineModel(e.target.value)}
                placeholder="เช่น SY215C, SY135C"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700">
                วันที่รับเครื่องจักรจริง (Actual Date Received) <span className="text-red-600">*</span>
              </label>
              <input
                type="date"
                value={actualDateReceived}
                onChange={(e) => setActualDateReceived(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-slate-900"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700">
                ผู้รับเครื่องจักร (Received By) <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={receivedBy}
                onChange={(e) => setReceivedBy(e.target.value)}
                placeholder="ชื่อเจ้าหน้าที่ผู้ตรวจรับเครื่องจักร"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700">
                สภาพเครื่องจักรเมื่อรับเข้า (Condition) <span className="text-red-600">*</span>
              </label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as MachineCondition)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
              >
                {ALL_MACHINE_CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c} · {MACHINE_CONDITION_META[c].thaiLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Section 3: Location strictly Province + Branch */}
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900">
                สถานที่จัดเก็บเครื่องจักรปัจจุบัน (Province + Branch เท่านั้น)
              </p>
              <button
                type="button"
                onClick={() => setShowAddBranch((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F2942] hover:bg-slate-100"
              >
                <Plus className="h-3 w-3" />
                เพิ่มจังหวัด/สาขาใหม่
              </button>
            </div>

            {showAddBranch && (
              <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs sm:grid-cols-3">
                <input
                  type="text"
                  value={newBranchProvince}
                  onChange={(e) => setNewBranchProvince(e.target.value)}
                  placeholder="ชื่อจังหวัด (เช่น สระบุรี)"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900"
                />
                <input
                  type="text"
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  placeholder="ชื่อสาขา (เช่น สาขาสระบุรี)"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleAddBranch()}
                    disabled={branchBusy}
                    className="flex-1 rounded-lg bg-[#0F2942] px-3 py-1.5 font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-50"
                  >
                    {branchBusy ? 'กำลังเพิ่ม...' : 'บันทึกสาขา'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddBranch(false)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700"
                  >
                    ยกเลิก
                  </button>
                </div>
              </div>
            )}

            <div className="mt-3 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
              <div>
                <label className="block font-semibold text-slate-700">
                  จังหวัด (Province) <span className="text-red-600">*</span>
                </label>
                <select
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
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
                  สาขา (Branch) <span className="text-red-600">*</span>
                </label>
                <select
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                >
                  {branchesInProvince.map((b) => (
                    <option key={b.branchId} value={b.branchName}>
                      {b.branchName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700">หมายเหตุ (Remarks)</label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="รายละเอียดเพิ่มเติมประกอบการรับเครื่องจักร (ถ้ามี)..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                />
              </div>
            </div>
          </div>

          {/* Step 2 Trigger: Check Duplicate & Lookup RHP */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <div className="text-xs text-slate-600">
              ขั้นตอนถัดไป: ตรวจสอบ Serial Number ซ้ำ และค้นหาสัญญาปรับโครงสร้างหนี้ RHP ที่เกี่ยวข้อง
            </div>
            <button
              type="button"
              onClick={() => void runLookupCheck()}
              disabled={lookupBusy}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-[#0F2942] bg-white px-4 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 disabled:opacity-50"
            >
              <Search className="h-3.5 w-3.5" />
              {lookupBusy
                ? 'กำลังตรวจสอบ...'
                : 'ตรวจสอบ Serial ซ้ำ & ค้นหาสัญญา RHP'}
            </button>
          </div>
        </div>

        {/* Duplicate Warning & Repeat Return / Super Admin Override Panel */}
        {(existingMachineMatch || localSerialMatch) && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-xs text-amber-950">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div className="flex-1 space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-amber-950">
                    ตรวจพบ Serial Number นี้ในฐานข้อมูลเครื่องจักรแล้ว
                  </h3>
                  {(() => {
                    const m = existingMachineMatch || localSerialMatch!;
                    return (
                      <p className="mt-1 leading-relaxed">
                        Machine Record ID:{' '}
                        <span className="font-mono font-bold">{m.machineRecordId}</span> · Serial:{' '}
                        <span className="font-mono font-bold">{m.machineSerialNumber}</span> ·
                        รับคืนมาแล้ว <span className="font-mono font-bold">{m.intakeCount}</span>{' '}
                        ครั้ง · ตำแหน่งปัจจุบัน: {m.currentProvince} / {m.currentBranch} (สถานะ:{' '}
                        <span className="font-semibold">{m.currentMachineStatus}</span>)
                      </p>
                    );
                  })()}
                </div>

                {existingReturnHistory.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-white/80 p-3">
                    <p className="mb-1.5 font-semibold text-slate-800">ประวัติการรับคืนเดิมของเครื่องจักรนี้:</p>
                    <div className="space-y-1">
                      {existingReturnHistory.map((h) => (
                        <div key={h.intakeId} className="font-mono text-[11px] text-slate-700">
                          {h.intakeId} · {h.actualDateReceived} · {h.intakeType} · {h.province}/
                          {h.branch}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="font-semibold">เลือกวิธีการดำเนินการ:</p>
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-amber-300 bg-white p-3">
                    <input
                      type="radio"
                      name="duplicate-mode"
                      checked={intakeMode === 'repeat_return'}
                      onChange={() => setIntakeMode('repeat_return')}
                      className="mt-0.5"
                    />
                    <div>
                      <p className="font-bold text-[#0F2942]">
                        บันทึกเป็นการรับคืนซ้ำ (Repeat Return) บนทะเบียน{' '}
                        {(existingMachineMatch || localSerialMatch)?.machineRecordId} (แนะนำ)
                      </p>
                      <p className="text-[11px] text-slate-600">
                        ไม่สร้าง Machine Record ซ้ำ แต่สร้าง Intake Event ใหม่และคงประวัติการรับคืนเดิมทั้งหมดไว้
                      </p>
                    </div>
                  </label>

                  {canOverrideDuplicate ? (
                    <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-amber-300 bg-white p-3">
                      <input
                        type="radio"
                        name="duplicate-mode"
                        checked={intakeMode === 'override_duplicate'}
                        onChange={() => setIntakeMode('override_duplicate')}
                        className="mt-0.5"
                      />
                      <div className="flex-1">
                        <p className="font-bold text-red-800">
                          Super Admin Duplicate Override (บังคับสร้าง Machine Record ใหม่พร้อมบันทึก Audit Log)
                        </p>
                        <p className="text-[11px] text-slate-600">
                          ใช้เฉพาะกรณีจำเป็นที่ได้รับอนุมัติเป็นลายลักษณ์อักษร (ต้องระบุเหตุผล)
                        </p>
                        {intakeMode === 'override_duplicate' && (
                          <input
                            type="text"
                            value={duplicateOverrideReason}
                            onChange={(e) => setDuplicateOverrideReason(e.target.value)}
                            placeholder="ระบุเหตุผล Super Admin Duplicate Override..."
                            className="mt-2 w-full rounded-lg border border-red-300 px-3 py-1.5 text-xs text-slate-900"
                          />
                        )}
                      </div>
                    </label>
                  ) : (
                    <p className="text-[11px] text-amber-900">
                      หมายเหตุ: ระบบป้องกันการสร้าง Machine Record ซ้ำสำหรับ Serial เดิม (เฉพาะ Super Admin เท่านั้นที่สามารถทำ Duplicate Override พร้อมระบุเหตุผลได้)
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Candidate RHP Contracts Panel (Manual Confirmation Required) */}
        {hasCheckedLookup && (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Link2 className="h-4 w-4 text-[#0F2942]" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  สัญญาปรับโครงสร้างหนี้ RHP ที่พบในระบบ (Manual Confirmation Required)
                </h3>
                <p className="text-[11px] text-slate-500">
                  ระบบจะไม่เชื่อมโยงสัญญา RHP โดยอัตโนมัติ กรุณาตรวจสอบและเลือกยืนยันด้วยตนเอง (หรือข้ามไปเชื่อมโยงภายหลังได้)
                </p>
              </div>
            </div>

            {candidateRhpContracts.length === 0 ? (
              <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-center text-slate-600">
                ไม่พบสัญญา RHP ที่ตรงกับ Customer ID, Serial Number หรือ Original Contract Number ในฐานข้อมูลปัจจุบัน (จะบันทึก Machine Record ในสถานะ Not Linked)
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">RHP Contract ID</th>
                      <th className="px-3 py-2.5 font-semibold">Original Contract</th>
                      <th className="px-3 py-2.5 font-semibold">Customer / Serial</th>
                      <th className="px-3 py-2.5 font-semibold">RHP Review Status</th>
                      <th className="px-3 py-2.5 font-semibold">การเชื่อมโยง (เลือกโดยผู้ใช้)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {candidateRhpContracts.map((cand) => {
                      const val = rhpActionsByContract[cand.rhpContractId] || 'none';
                      return (
                        <tr key={cand.rhpContractId}>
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
                          <td className="px-3 py-2.5">
                            <select
                              value={val}
                              onChange={(e) =>
                                setRhpActionsByContract((prev) => ({
                                  ...prev,
                                  [cand.rhpContractId]: e.target.value as
                                    | 'confirm_link'
                                    | 'pending_confirmation'
                                    | 'none',
                                }))
                              }
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
                            >
                              <option value="none">ยังไม่เชื่อมโยง (Not Linked)</option>
                              <option value="pending_confirmation">
                                บันทึกรอยืนยัน (Pending Confirmation)
                              </option>
                              <option value="confirm_link">
                                ยืนยันเชื่อมโยงสัญญานี้ (Confirm Link)
                              </option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Submit Footer */}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#0F2942] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {submitting
              ? 'กำลังบันทึกข้อมูลเครื่องจักร...'
              : intakeMode === 'repeat_return'
                ? 'บันทึกการรับคืนซ้ำเข้า Machine Record เดิม'
                : 'ยืนยันลงทะเบียนเครื่องจักร'}
          </button>
        </div>
      </form>
    </div>
  );
}
