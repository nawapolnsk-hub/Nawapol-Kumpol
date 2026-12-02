import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Edit3,
  Eye,
  FileText,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiClient, type UserAuthProfile } from '../services/apiClient.ts';
import {
  ALL_RISK_CONTROL_STATUSES,
  type AmortizationRow,
  type AuditLogEntry,
  type ConnectionStatus,
  type RhpTransaction,
  type RiskControlReviewStatus,
  type RiskControlStatusHistoryEntry,
} from '../types/rhp.ts';
import { calculateRhpFinancials, formatPercent, formatTHB } from '../utils/rhpCalculator.ts';
import {
  canUserDeleteTransaction,
  canUserUpdateRiskControlStatus,
  normalizeRiskControlStatus,
  RISK_CONTROL_STATUS_META,
} from '../utils/transactionLifecycle.ts';
import { ConfirmationModal } from './ConfirmationModal.tsx';
import { PdfPreviewModal } from './PdfPreviewModal.tsx';

interface TransactionDatabaseViewProps {
  isPortalAuthenticated: boolean;
  hasSheetsAccess: boolean;
  reconnectLoading?: boolean;
  userProfile: UserAuthProfile | null;
  connection: ConnectionStatus;
  transactions: RhpTransaction[];
  schedulesByContract: Record<string, AmortizationRow[]>;
  auditLogs: AuditLogEntry[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onRequireSetup: () => void;
  onReconnectSheets: () => Promise<void>;
}

export function TransactionDatabaseView({
  isPortalAuthenticated,
  hasSheetsAccess,
  reconnectLoading = false,
  userProfile,
  connection,
  transactions,
  schedulesByContract,
  auditLogs,
  loading,
  onRefresh,
  onRequireSetup,
  onReconnectSheets,
}: TransactionDatabaseViewProps) {
  const [subTab, setSubTab] = useState<'records' | 'deleted' | 'audit'>('records');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterMonth, setFilterMonth] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [filterRiskStatus, setFilterRiskStatus] = useState<'All' | RiskControlReviewStatus>('All');
  const [filterReviewFrom, setFilterReviewFrom] = useState('');
  const [filterReviewTo, setFilterReviewTo] = useState('');

  const [selectedTx, setSelectedTx] = useState<RhpTransaction | null>(null);
  const [selectedHistory, setSelectedHistory] = useState<RiskControlStatusHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [pdfTx, setPdfTx] = useState<RhpTransaction | null>(null);

  // Risk Control Review Status Modal & Confirmation state
  const [reviewingTx, setReviewingTx] = useState<RhpTransaction | null>(null);
  const [reviewStatusDraft, setReviewStatusDraft] = useState<RiskControlReviewStatus>('Pending');
  const [reviewRemarksDraft, setReviewRemarksDraft] = useState('');
  const [confirmRiskReviewOpen, setConfirmRiskReviewOpen] = useState(false);

  // Amendment / Edit modal state
  const [editingTx, setEditingTx] = useState<RhpTransaction | null>(null);
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editRate, setEditRate] = useState(0);
  const [editReason, setEditReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [confirmApproveTx, setConfirmApproveTx] = useState<RhpTransaction | null>(null);
  const [confirmAmendOpen, setConfirmAmendOpen] = useState(false);

  // Soft Delete & Restore modal state
  const [deletingTx, setDeletingTx] = useState<RhpTransaction | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [restoringTx, setRestoringTx] = useState<RhpTransaction | null>(null);
  const [restoreReason, setRestoreReason] = useState('');

  const isSuperAdmin = userProfile?.role === 'Super Admin';
  const canEditDraft = Boolean(
    userProfile?.canEditDraft ||
      userProfile?.role === 'Super Admin' ||
      userProfile?.role === 'Risk Control'
  );
  const canUpdateRiskControlStatus = canUserUpdateRiskControlStatus(userProfile?.role);

  const activeTransactions = useMemo(
    () => transactions.filter((tx) => !tx.isDeleted && tx.transactionStatus !== 'Deleted'),
    [transactions]
  );

  const deletedTransactions = useMemo(
    () =>
      transactions
        .filter((tx) => tx.isDeleted || tx.transactionStatus === 'Deleted')
        .slice()
        .reverse(),
    [transactions]
  );

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const tx of activeTransactions) {
      if (tx.transactionDate.length >= 4) {
        years.add(tx.transactionDate.slice(0, 4));
      }
    }
    return Array.from(years).sort().reverse();
  }, [activeTransactions]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeTransactions
      .filter((tx) => {
        const rcStatus = normalizeRiskControlStatus(tx.riskControlStatus);
        if (filterRiskStatus !== 'All' && rcStatus !== filterRiskStatus) return false;
        if (filterDate && tx.transactionDate !== filterDate) return false;
        if (filterYear && !tx.transactionDate.startsWith(filterYear)) return false;
        if (filterMonth && tx.transactionDate.slice(5, 7) !== filterMonth) return false;

        if (filterReviewFrom || filterReviewTo) {
          const reviewedDate = (tx.riskControlReviewedAt || tx.lastUpdated || tx.timestamp || '').slice(0, 10);
          if (!reviewedDate) return false;
          if (filterReviewFrom && reviewedDate < filterReviewFrom) return false;
          if (filterReviewTo && reviewedDate > filterReviewTo) return false;
        }

        if (!q) return true;
        return (
          tx.rhpContractId.toLowerCase().includes(q) ||
          tx.customerId.toLowerCase().includes(q) ||
          tx.customerName.toLowerCase().includes(q) ||
          tx.machineSerialNumber.toLowerCase().includes(q) ||
          tx.originalContractNumber.toLowerCase().includes(q) ||
          (tx.riskControlRemarks || '').toLowerCase().includes(q)
        );
      })
      .slice()
      .reverse();
  }, [
    activeTransactions,
    searchQuery,
    filterRiskStatus,
    filterDate,
    filterMonth,
    filterYear,
    filterReviewFrom,
    filterReviewTo,
  ]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      filterDate ||
      filterMonth ||
      filterYear ||
      filterRiskStatus !== 'All' ||
      filterReviewFrom ||
      filterReviewTo
  );

  const clearAllFilters = () => {
    setSearchQuery('');
    setFilterDate('');
    setFilterMonth('');
    setFilterYear('');
    setFilterRiskStatus('All');
    setFilterReviewFrom('');
    setFilterReviewTo('');
  };

  const openDetailModal = async (tx: RhpTransaction) => {
    setSelectedTx(tx);
    setSelectedHistory(tx.riskControlHistory || []);
    setHistoryLoading(true);
    try {
      const res = await apiClient.getRiskControlHistory(tx.rhpContractId);
      setSelectedHistory(res.history);
    } catch {
      // Keep hydrated tx.riskControlHistory on fallback
    } finally {
      setHistoryLoading(false);
    }
  };

  const openRiskReviewModal = (tx: RhpTransaction) => {
    if (!canUpdateRiskControlStatus) return;
    setReviewingTx(tx);
    setReviewStatusDraft(normalizeRiskControlStatus(tx.riskControlStatus));
    setReviewRemarksDraft(tx.riskControlRemarks || '');
    setActionError(null);
    setActionNotice(null);
  };

  const handleCommitRiskControlStatus = async () => {
    if (!reviewingTx || !canUpdateRiskControlStatus) return;
    setActionBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await apiClient.updateRiskControlStatus(reviewingTx.rhpContractId, {
        status: reviewStatusDraft,
        remarks: reviewRemarksDraft.trim(),
      });
      const updatedTx = res.transaction;
      setReviewingTx(null);
      setConfirmRiskReviewOpen(false);
      if (selectedTx?.rhpContractId === updatedTx.rhpContractId) {
        setSelectedTx(updatedTx);
        setSelectedHistory(updatedTx.riskControlHistory || res.review.history);
      }
      await onRefresh();
      const meta = RISK_CONTROL_STATUS_META[reviewStatusDraft];
      setActionNotice(
        `อัปเดตสถานะการพิจารณา ${updatedTx.rhpContractId} เป็น ${meta.upperLabel} (${meta.thaiLabel}) เรียบร้อยแล้ว`
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถบันทึกสถานะการพิจารณาของฝ่าย Risk Control ได้'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const getScheduleForTx = (tx: RhpTransaction): AmortizationRow[] => {
    const stored = schedulesByContract[tx.rhpContractId];
    if (stored && stored.length > 0) return stored;
    return calculateRhpFinancials({
      machineCost: tx.machineCost,
      processingFee: tx.processingFee,
      arOverride: tx.ar,
      arOverrideReason: '',
      interestRate: tx.interestRate,
      interestMethod: tx.interestMethod,
      installmentPeriod: tx.installmentPeriod,
      downPaymentMode: 'percentage',
      downPaymentPercentage: tx.downPaymentPercentage,
      downPaymentAmount: tx.downPaymentAmount,
    }).schedule;
  };

  const handleApproveTransaction = async (tx: RhpTransaction) => {
    setActionBusy(true);
    setActionError(null);
    try {
      await apiClient.updateTransaction(tx.rhpContractId, {
        action: 'approve',
        amendmentReason: 'อนุมัติรายการปรับโครงสร้างสัญญา',
      });
      await onRefresh();
      if (selectedTx?.rhpContractId === tx.rhpContractId) {
        setSelectedTx(null);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'ไม่สามารถอนุมัติสัญญาได้');
    } finally {
      setActionBusy(false);
    }
  };

  const openEditModal = (tx: RhpTransaction) => {
    setEditingTx(tx);
    setEditCustomerName(tx.customerName);
    setEditRate(tx.interestRate);
    setEditReason('');
    setActionError(null);
  };

  const handleCommitAmendment = async () => {
    if (!editingTx) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await apiClient.updateTransaction(editingTx.rhpContractId, {
        action: editingTx.transactionStatus === 'Approved' ? 'amend' : 'update',
        amendmentReason: editReason.trim(),
        customerName: editCustomerName.trim(),
        financialInput: {
          machineCost: editingTx.machineCost,
          processingFee: editingTx.processingFee,
          arOverride: editingTx.ar,
          arOverrideReason: '',
          interestRate: editRate,
          interestMethod: editingTx.interestMethod,
          installmentPeriod: editingTx.installmentPeriod,
          downPaymentMode: 'percentage',
          downPaymentPercentage: editingTx.downPaymentPercentage,
          downPaymentAmount: editingTx.downPaymentAmount,
        },
      });
      setEditingTx(null);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกการแก้ไขได้');
    } finally {
      setActionBusy(false);
    }
  };

  const openDeleteModal = (tx: RhpTransaction) => {
    setDeletingTx(tx);
    setDeleteReason('');
    setActionError(null);
    setActionNotice(null);
  };

  const handleConfirmSoftDelete = async () => {
    if (!deletingTx || !deleteReason.trim()) return;
    setActionBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      await apiClient.softDeleteTransaction(deletingTx.rhpContractId, deleteReason.trim());
      const removedId = deletingTx.rhpContractId;
      setDeletingTx(null);
      setDeleteReason('');
      if (selectedTx?.rhpContractId === removedId) {
        setSelectedTx(null);
      }
      await onRefresh();
      setActionNotice(`ลบรายการ ${removedId} เรียบร้อยแล้ว (Soft Delete พร้อมบันทึก Audit Log)`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'ไม่สามารถลบรายการปรับโครงสร้างสัญญาได้');
    } finally {
      setActionBusy(false);
    }
  };

  const openRestoreModal = (tx: RhpTransaction) => {
    setRestoringTx(tx);
    setRestoreReason('กู้คืนรายการปรับโครงสร้างสัญญาโดยผู้ดูแลระบบ');
    setActionError(null);
    setActionNotice(null);
  };

  const handleConfirmRestore = async () => {
    if (!restoringTx) return;
    setActionBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await apiClient.restoreTransaction(
        restoringTx.rhpContractId,
        restoreReason.trim() || 'กู้คืนรายการปรับโครงสร้างสัญญาโดยผู้ดูแลระบบ'
      );
      const restoredId = restoringTx.rhpContractId;
      setRestoringTx(null);
      setRestoreReason('');
      await onRefresh();
      setActionNotice(
        `กู้คืนรายการ ${restoredId} กลับเป็นสถานะ ${res.transaction.transactionStatus} เรียบร้อยแล้ว`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'ไม่สามารถกู้คืนรายการได้');
    } finally {
      setActionBusy(false);
    }
  };

  if (!isPortalAuthenticated || !connection.connected || !hasSheetsAccess) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <Database className="mx-auto h-10 w-10 text-slate-400" />
        <h3 className="mt-3 text-base font-semibold text-slate-900">
          {!isPortalAuthenticated
            ? 'กรุณาเข้าสู่ระบบ MAX SANY RHP PORTAL เพื่อเข้าถึงฐานข้อมูล'
            : !hasSheetsAccess
              ? 'สิทธิ์เชื่อมต่อ Google Sheets หมดอายุชั่วคราว'
              : 'ยังไม่ได้เชื่อมต่อฐานข้อมูล Google Sheets'}
        </h3>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-600">
          {!isPortalAuthenticated
            ? 'เข้าสู่ระบบด้วยบัญชี Google ขององค์กรเพื่อดูรายการปรับโครงสร้างสัญญาและออกเอกสาร PDF'
            : !hasSheetsAccess
              ? 'เซสชัน MAX SANY RHP PORTAL ของคุณยังคงทำงานอยู่ กรุณากด Reconnect Google เพื่อต่ออายุสิทธิ์เชื่อมต่อ Google Sheets'
              : 'เชื่อมต่อสเปรดชีต RHP_Restructuring_Database เพื่อค้นหา ดูรายละเอียดย้อนหลัง อนุมัติสัญญา และออกเอกสาร PDF จากฐานข้อมูลจริงของบริษัท'}
        </p>
        {isPortalAuthenticated && !hasSheetsAccess ? (
          <button
            type="button"
            onClick={() => void onReconnectSheets()}
            disabled={reconnectLoading}
            className="mt-5 inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-amber-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reconnectLoading ? 'animate-spin' : ''}`} />
            {reconnectLoading ? 'กำลังเชื่อมต่อใหม่...' : 'Reconnect Google'}
          </button>
        ) : (
          <button
            type="button"
            onClick={onRequireSetup}
            className="mt-5 whitespace-nowrap rounded-lg bg-[#0F2942] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1E3A5F]"
          >
            ตั้งค่าและเชื่อมต่อ Google Sheets
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setSubTab('records')}
            className={`whitespace-nowrap rounded-md px-4 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'records'
                ? 'bg-white text-[#0F2942] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            รายการปรับโครงสร้างสัญญา ({activeTransactions.length})
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setSubTab('deleted')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-4 py-1.5 text-xs font-semibold transition-colors ${
                subTab === 'deleted'
                  ? 'bg-white text-red-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              รายการที่ถูกลบ ({deletedTransactions.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-4 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'audit'
                ? 'bg-white text-[#0F2942] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            ประวัติการแก้ไข (Audit_Log · {auditLogs.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          ซิงก์ข้อมูลล่าสุด
        </button>
      </div>

      {actionNotice && (
        <div className="flex items-center justify-between gap-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="rounded p-0.5 text-emerald-700 hover:bg-emerald-100"
            aria-label="ปิดการแจ้งเตือน"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {actionError && (
        <div className="flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="rounded p-0.5 text-red-600 hover:bg-red-100"
            aria-label="ปิดข้อผิดพลาด"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {subTab === 'records' ? (
        <>
          {/* Search & Filters */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="relative md:col-span-4">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ค้นหา RHP ID, รหัส/ชื่อลูกค้า, Serial, สัญญาเดิม, หมายเหตุ..."
                  className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-[#0F2942] focus:outline-none"
                />
              </div>

              <div className="md:col-span-3">
                <select
                  value={filterRiskStatus}
                  onChange={(e) =>
                    setFilterRiskStatus(e.target.value as 'All' | RiskControlReviewStatus)
                  }
                  aria-label="กรองตามสถานะ Risk Control"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
                >
                  <option value="All">All Status (ทุกสถานะ Risk Control)</option>
                  <option value="Approved">Approved (ผ่านการพิจารณา)</option>
                  <option value="Pending">Pending (อยู่ระหว่างพิจารณา)</option>
                  <option value="Not Approved">Not Approved (ไม่ผ่านการพิจารณา)</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <input
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  aria-label="กรองตามวันที่สร้างรายการ"
                  title="วันที่สร้างรายการ"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800"
                />
              </div>

              <div className="md:col-span-1">
                <select
                  value={filterMonth}
                  onChange={(e) => setFilterMonth(e.target.value)}
                  aria-label="กรองตามเดือน"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
                >
                  <option value="">ทุกเดือน</option>
                  {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => (
                    <option key={m} value={m}>
                      ด.{m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  value={filterYear}
                  onChange={(e) => setFilterYear(e.target.value)}
                  aria-label="กรองตามปี"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <option value="">ทุกปี</option>
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      ปี {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Risk Control Review Date Range & Quick Status Segmented Filter */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['All', ...ALL_RISK_CONTROL_STATUSES] as const).map((st) => {
                  const active = filterRiskStatus === st;
                  const count =
                    st === 'All'
                      ? activeTransactions.length
                      : activeTransactions.filter(
                          (tx) => normalizeRiskControlStatus(tx.riskControlStatus) === st
                        ).length;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setFilterRiskStatus(st)}
                      className={`whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors tabular-nums ${
                        active
                          ? 'border-[#0F2942] bg-[#0F2942] text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {st === 'All' ? 'All Status' : st} ({count})
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                <span className="font-medium">ช่วงวันที่พิจารณา:</span>
                <input
                  type="date"
                  value={filterReviewFrom}
                  onChange={(e) => setFilterReviewFrom(e.target.value)}
                  aria-label="วันที่เปลี่ยนสถานะเริ่มต้น"
                  className="rounded-md border border-slate-300 px-2 py-1 font-mono text-[11px] text-slate-800"
                />
                <span>ถึง</span>
                <input
                  type="date"
                  value={filterReviewTo}
                  onChange={(e) => setFilterReviewTo(e.target.value)}
                  aria-label="วันที่เปลี่ยนสถานะสิ้นสุด"
                  className="rounded-md border border-slate-300 px-2 py-1 font-mono text-[11px] text-slate-800"
                />
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    ล้างตัวกรอง
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Transaction Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">
                กำลังโหลดข้อมูลจาก Google Sheets...
              </div>
            ) : filteredTransactions.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                ไม่พบรายการปรับโครงสร้างสัญญาที่ตรงกับเงื่อนไขการค้นหา
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">เลขที่สัญญา RHP</th>
                      <th className="px-4 py-3 font-semibold">วันที่ทำรายการ</th>
                      <th className="px-4 py-3 font-semibold">ลูกค้า</th>
                      <th className="px-4 py-3 font-semibold">Serial / สัญญาเดิม</th>
                      <th className="px-4 py-3 text-right font-semibold">ยอด AR (THB)</th>
                      <th className="px-4 py-3 text-right font-semibold">ค่างวด/เดือน</th>
                      <th className="px-4 py-3 font-semibold">สถานะ Risk Control</th>
                      <th className="px-4 py-3 text-right font-semibold">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTransactions.map((tx) => {
                      const rcStatus = normalizeRiskControlStatus(tx.riskControlStatus);
                      const rcMeta = RISK_CONTROL_STATUS_META[rcStatus];
                      const rcTone =
                        rcStatus === 'Approved'
                          ? 'text-emerald-700'
                          : rcStatus === 'Not Approved'
                            ? 'text-red-700'
                            : 'text-amber-700';

                      return (
                        <tr key={tx.rhpContractId} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 font-mono font-semibold text-[#0F2942] whitespace-nowrap">
                            {tx.rhpContractId}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                            {tx.transactionDate}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900">{tx.customerName}</div>
                            <div className="font-mono text-[11px] text-slate-500">{tx.customerId}</div>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                            <div>SN: {tx.machineSerialNumber}</div>
                            <div>Orig: {tx.originalContractNumber}</div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatTHB(tx.ar)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                            {formatTHB(tx.monthlyInstallment)}
                            <div className="text-[11px] font-normal text-slate-500">
                              {tx.installmentPeriod} งวด · {tx.interestMethod}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className={`font-semibold whitespace-nowrap ${rcTone}`}>
                              {rcMeta.upperLabel}
                              <span className="ml-1.5 text-[11px] font-medium">
                                ({rcMeta.shortThai})
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                              {(tx.riskControlReviewedAt || tx.lastUpdated || tx.timestamp).slice(0, 16)}
                              {tx.riskControlRemarks ? ' · มีหมายเหตุ' : ''}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void openDetailModal(tx)}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Eye className="h-3 w-3" />
                                ดูรายละเอียด
                              </button>
                              {canUpdateRiskControlStatus && (
                                <button
                                  type="button"
                                  onClick={() => openRiskReviewModal(tx)}
                                  className="inline-flex items-center gap-1 rounded border border-[#0F2942]/30 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-[#0F2942] hover:bg-slate-100"
                                >
                                  <ClipboardCheck className="h-3 w-3" />
                                  กำหนดสถานะ
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setPdfTx(tx)}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F2942] hover:bg-slate-50"
                              >
                                <FileText className="h-3 w-3" />
                                PDF
                              </button>
                              {(tx.transactionStatus === 'Draft' ||
                                tx.transactionStatus === 'Revision Required') &&
                                userProfile?.canApprove && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmApproveTx(tx)}
                                    className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    อนุมัติ
                                  </button>
                                )}
                              {(((tx.transactionStatus === 'Draft' ||
                                tx.transactionStatus === 'Revision Required') &&
                                canEditDraft) ||
                                (tx.transactionStatus === 'Approved' && userProfile?.canApprove)) && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(tx)}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                  title={
                                    tx.transactionStatus === 'Approved'
                                      ? 'ขอแก้ไขรายการที่อนุมัติแล้ว (บันทึก Audit Log)'
                                      : 'แก้ไขรายการสัญญาเพื่อนำเสนอใหม่อีกครั้ง'
                                  }
                                >
                                  {tx.transactionStatus === 'Approved' ? (
                                    <Lock className="h-3 w-3 text-amber-600" />
                                  ) : (
                                    <Edit3 className="h-3 w-3" />
                                  )}
                                  แก้ไข
                                </button>
                              )}
                              {canUserDeleteTransaction(userProfile, tx) && (
                                <button
                                  type="button"
                                  onClick={() => openDeleteModal(tx)}
                                  className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
                                  title="ลบรายการ (Soft Delete)"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  ลบ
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
        </>
      ) : subTab === 'deleted' && isSuperAdmin ? (
        /* Admin Deleted Records Table */
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5">
            <h3 className="text-xs font-semibold text-slate-900">
              รายการที่ถูกลบชั่วคราว (Soft Deleted Records — เฉพาะผู้ดูแลระบบ)
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              ข้อมูลและตารางค่างวดยังคงถูกเก็บรักษาใน Google Sheets สามารถกดกู้คืนเพื่อนำกลับมาใช้งานในสถานะเดิมได้
            </p>
          </div>
          {deletedTransactions.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              ไม่มีรายการที่ถูกลบในฐานข้อมูล
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">เลขที่สัญญา RHP</th>
                    <th className="px-4 py-3 font-semibold">ลูกค้า / สัญญาเดิม</th>
                    <th className="px-4 py-3 font-semibold">สถานะก่อนลบ</th>
                    <th className="px-4 py-3 font-semibold">วันเวลาที่ลบ</th>
                    <th className="px-4 py-3 font-semibold">ผู้ลบ</th>
                    <th className="px-4 py-3 font-semibold">เหตุผลการลบ</th>
                    <th className="px-4 py-3 text-right font-semibold">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {deletedTransactions.map((tx) => (
                    <tr key={tx.rhpContractId} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono font-semibold text-slate-700 whitespace-nowrap">
                        {tx.rhpContractId}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{tx.customerName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {tx.customerId} · Orig: {tx.originalContractNumber}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-semibold text-slate-700">
                        {tx.previousStatus || (tx.approvedBy ? 'Approved' : 'Draft')}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                        {tx.deletedAt || tx.lastUpdated}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">{tx.deletedBy || '-'}</td>
                      <td className="px-4 py-3 text-slate-700">{tx.deletionReason || '-'}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openDetailModal(tx)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3 w-3" />
                            ดูรายละเอียด
                          </button>
                          <button
                            type="button"
                            onClick={() => openRestoreModal(tx)}
                            disabled={actionBusy}
                            className="inline-flex items-center gap-1 rounded bg-[#0F2942] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-50"
                          >
                            <RotateCcw className="h-3 w-3" />
                            กู้คืน (Restore)
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Audit Log Table */
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {auditLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              ยังไม่มีประวัติการแก้ไขข้อมูลในชีต Audit_Log
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">วันเวลา</th>
                    <th className="px-4 py-3 font-semibold">ผู้ดำเนินการ</th>
                    <th className="px-4 py-3 font-semibold">เลขที่สัญญา</th>
                    <th className="px-4 py-3 font-semibold">รายการที่แก้ไข</th>
                    <th className="px-4 py-3 font-semibold">ค่าเดิม</th>
                    <th className="px-4 py-3 font-semibold">ค่าใหม่</th>
                    <th className="px-4 py-3 font-semibold">เหตุผล</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                        {log.timestamp}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-800">{log.actor}</td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#0F2942] whitespace-nowrap">
                        {log.targetContractId}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{log.fieldChanged}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-500">{log.oldValue}</td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                        {log.newValue}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{log.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Detail Modal */}
      {selectedTx && (() => {
        const detailRcStatus = normalizeRiskControlStatus(selectedTx.riskControlStatus);
        const detailRcMeta = RISK_CONTROL_STATUS_META[detailRcStatus];
        const detailHistory =
          selectedHistory.length > 0 ? selectedHistory : selectedTx.riskControlHistory || [];

        const detailBannerClass =
          detailRcStatus === 'Approved'
            ? 'border-emerald-200 bg-emerald-50/70'
            : detailRcStatus === 'Not Approved'
              ? 'border-red-200 bg-red-50/70'
              : 'border-amber-200 bg-amber-50/70';

        const detailTextClass =
          detailRcStatus === 'Approved'
            ? 'text-emerald-800'
            : detailRcStatus === 'Not Approved'
              ? 'text-red-800'
              : 'text-amber-800';

        return (
          <div
            className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                <div>
                  <h3 className="font-mono text-base font-bold text-[#0F2942]">
                    {selectedTx.rhpContractId}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedTx.customerName} ({selectedTx.customerId}) · สถานะเอกสาร:{' '}
                    <span className="font-semibold text-slate-800">
                      {selectedTx.transactionStatus}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {canUpdateRiskControlStatus &&
                    !selectedTx.isDeleted &&
                    selectedTx.transactionStatus !== 'Deleted' && (
                      <button
                        type="button"
                        onClick={() => openRiskReviewModal(selectedTx)}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        เปลี่ยนสถานะ Risk Control
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => setPdfTx(selectedTx)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E3A5F]"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    ดาวน์โหลด PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTx(null)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto p-6">
                {/* Risk Control Review Status Card */}
                <div className={`rounded-xl border p-4 ${detailBannerClass}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
                        Risk Control Review Status / สถานะการพิจารณาโดยฝ่ายควบคุมความเสี่ยง
                      </p>
                      <p className={`mt-1 text-base font-bold ${detailTextClass}`}>
                        {detailRcMeta.upperLabel} — {detailRcMeta.thaiLabel}
                      </p>
                    </div>
                    <div className="text-right text-[11px] text-slate-600 tabular-nums">
                      <div>
                        พิจารณาล่าสุด:{' '}
                        <span className="font-mono font-semibold text-slate-900">
                          {selectedTx.riskControlReviewedAt ||
                            selectedTx.lastUpdated ||
                            selectedTx.timestamp}
                        </span>
                      </div>
                      <div>
                        ผู้ดำเนินการ:{' '}
                        <span className="font-mono font-semibold text-slate-900">
                          {selectedTx.riskControlReviewedByName
                            ? `${selectedTx.riskControlReviewedByName} (${selectedTx.riskControlReviewedBy})`
                            : selectedTx.riskControlReviewedBy || selectedTx.createdBy || '-'}
                        </span>
                      </div>
                    </div>
                  </div>
                  {selectedTx.riskControlRemarks && (
                    <div className="mt-3 rounded-lg border border-slate-200/80 bg-white/80 px-3.5 py-2.5 text-xs text-slate-800">
                      <span className="font-semibold text-slate-700">
                        หมายเหตุผลการพิจารณา (Review Remarks):{' '}
                      </span>
                      {selectedTx.riskControlRemarks}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
                  <div>
                    <span className="text-slate-500">Machine Serial</span>
                    <p className="font-mono font-semibold text-slate-900">
                      {selectedTx.machineSerialNumber}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Original Contract</span>
                    <p className="font-mono font-semibold text-slate-900">
                      {selectedTx.originalContractNumber}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">ยอด AR</span>
                    <p className="font-mono font-bold text-[#0F2942] tabular-nums">
                      {formatTHB(selectedTx.ar)} THB
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">ค่างวดต่อเดือน</span>
                    <p className="font-mono font-bold text-emerald-700 tabular-nums">
                      {formatTHB(selectedTx.monthlyInstallment)} THB
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">เงินดาวน์</span>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatTHB(selectedTx.downPaymentAmount)} THB (
                      {formatPercent(selectedTx.downPaymentPercentage, 2)})
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">ยอดจัดไฟแนนซ์</span>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatTHB(selectedTx.financedPrincipal)} THB
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">ดอกเบี้ยรวม / วิธีคิด</span>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatTHB(selectedTx.totalInterest)} THB ({selectedTx.interestMethod})
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">ผู้จัดทำ / ผู้อนุมัติ</span>
                    <p className="font-mono text-slate-700">
                      {selectedTx.createdBy} / {selectedTx.approvedBy || '-'}
                    </p>
                  </div>
                </div>

                {/* Append-Only Risk Control Status History */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-900">
                      ประวัติการเปลี่ยนสถานะ (Risk Control Status History)
                    </h4>
                    {historyLoading && (
                      <span className="text-[11px] text-slate-500">กำลังโหลดประวัติ...</span>
                    )}
                  </div>
                  {detailHistory.length === 0 ? (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
                      ยังไม่มีประวัติการเปลี่ยนสถานะ (สถานะเริ่มต้น: Pending)
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600">
                          <tr className="border-b border-slate-200">
                            <th className="px-3 py-2 font-semibold">วันเวลาที่ดำเนินการ</th>
                            <th className="px-3 py-2 font-semibold">สถานะเดิม</th>
                            <th className="px-3 py-2 font-semibold">สถานะใหม่</th>
                            <th className="px-3 py-2 font-semibold">ผู้ดำเนินการ</th>
                            <th className="px-3 py-2 font-semibold">หมายเหตุ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detailHistory.map((item, idx) => (
                            <tr key={`${item.reviewedAt}-${idx}`}>
                              <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                                {item.reviewedAt}
                              </td>
                              <td className="px-3 py-2 font-medium text-slate-600 whitespace-nowrap">
                                {item.oldStatus}
                              </td>
                              <td
                                className={`px-3 py-2 font-semibold whitespace-nowrap ${
                                  item.newStatus === 'Approved'
                                    ? 'text-emerald-700'
                                    : item.newStatus === 'Not Approved'
                                      ? 'text-red-700'
                                      : 'text-amber-700'
                                }`}
                              >
                                {item.newStatus}
                              </td>
                              <td className="px-3 py-2 font-mono text-slate-700">
                                {item.reviewedByName
                                  ? `${item.reviewedByName} (${item.reviewedBy})`
                                  : item.reviewedBy}
                              </td>
                              <td className="px-3 py-2 text-slate-700">{item.remarks || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-700">
                      <tr className="border-b border-slate-200">
                        <th className="px-3 py-2 text-center font-semibold">งวด</th>
                        <th className="px-3 py-2 text-right font-semibold">เงินต้นก่อนชำระ</th>
                        <th className="px-3 py-2 text-right font-semibold">เงินต้นชำระ</th>
                        <th className="px-3 py-2 text-right font-semibold">ดอกเบี้ย</th>
                        <th className="px-3 py-2 text-right font-semibold">ยอดชำระ</th>
                        <th className="px-3 py-2 text-right font-semibold">คงเหลือ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {getScheduleForTx(selectedTx).map((r) => (
                        <tr key={r.installmentNo}>
                          <td className="px-3 py-1.5 text-center">{r.installmentNo}</td>
                          <td className="px-3 py-1.5 text-right">{formatTHB(r.beginningPrincipal)}</td>
                          <td className="px-3 py-1.5 text-right">{formatTHB(r.principalPaid)}</td>
                          <td className="px-3 py-1.5 text-right">{formatTHB(r.interestPaid)}</td>
                          <td className="px-3 py-1.5 text-right font-semibold text-[#0F2942]">
                            {formatTHB(r.monthlyPayment)}
                          </td>
                          <td className="px-3 py-1.5 text-right">{formatTHB(r.endingPrincipal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Edit / Post-Approval Amendment Modal */}
      {editingTx && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                {editingTx.transactionStatus === 'Approved'
                  ? `แก้ไขรายการที่อนุมัติแล้ว (${editingTx.rhpContractId})`
                  : `แก้ไขรายการร่าง (${editingTx.rhpContractId})`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 px-6 py-5 text-xs">
              {editingTx.transactionStatus === 'Approved' && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  สัญญานี้ได้รับการอนุมัติแล้ว การแก้ไขจะถูกบันทึกประวัติ (ค่าเดิม → ค่าใหม่ และเหตุผล) ลงในชีต
                  Audit_Log เพื่อตรวจสอบย้อนหลัง
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700">ชื่อผู้เช่าซื้อ</label>
                <input
                  type="text"
                  value={editCustomerName}
                  onChange={(e) => setEditCustomerName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700">อัตราดอกเบี้ย (% ต่อปี)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editRate}
                  onChange={(e) => setEditRate(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700">
                  เหตุผลในการแก้ไข{' '}
                  {editingTx.transactionStatus === 'Approved' && (
                    <span className="text-red-600">*</span>
                  )}
                </label>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="ระบุเหตุผลการแก้ไขเพื่อบันทึกใน Audit_Log..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={
                  actionBusy ||
                  (editingTx.transactionStatus === 'Approved' && !editReason.trim())
                }
                onClick={() => setConfirmAmendOpen(true)}
                className="rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-50"
              >
                บันทึกการแก้ไข
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmationModal
        open={Boolean(confirmApproveTx)}
        title={`ยืนยันการอนุมัติสัญญา ${confirmApproveTx?.rhpContractId || ''}`}
        description="เมื่ออนุมัติแล้ว สถานะใน Transaction_Records จะเปลี่ยนเป็น Approved และไม่สามารถแก้ไขได้โดยตรง"
        details={[
          `ลูกค้า: ${confirmApproveTx?.customerName || ''}`,
          `ยอด AR: ${formatTHB(confirmApproveTx?.ar || 0)} THB`,
          `ค่างวด/เดือน: ${formatTHB(confirmApproveTx?.monthlyInstallment || 0)} THB`,
        ]}
        busy={actionBusy}
        onCancel={() => setConfirmApproveTx(null)}
        onConfirm={() => {
          const target = confirmApproveTx;
          setConfirmApproveTx(null);
          if (target) void handleApproveTransaction(target);
        }}
      />

      <ConfirmationModal
        open={confirmAmendOpen}
        title={`ยืนยันการแก้ไขสัญญา ${editingTx?.rhpContractId || ''}`}
        description="ระบบจะอัปเดตข้อมูลและตารางผ่อนชำระใน Google Sheets พร้อมบันทึกประวัติการเปลี่ยนแปลงทั้งหมดลงในชีต Audit_Log"
        details={[
          `เหตุผล: ${editReason || 'แก้ไขรายการ Draft'}`,
          `อัตราดอกเบี้ยใหม่: ${formatPercent(editRate, 2)}`,
        ]}
        tone="warning"
        busy={actionBusy}
        onCancel={() => setConfirmAmendOpen(false)}
        onConfirm={() => {
          setConfirmAmendOpen(false);
          void handleCommitAmendment();
        }}
      />

      {/* Bilingual Soft Delete Confirmation Modal */}
      {deletingTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-lg bg-red-100 p-2 text-red-700">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 id="delete-modal-title" className="text-base font-semibold text-slate-900">
                    คุณต้องการลบรายการปรับโครงสร้างสัญญานี้ใช่หรือไม่?
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Are you sure you want to delete this restructuring transaction?
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeletingTx(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5 text-xs">
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">เลขที่สัญญา RHP (RHP Contract ID):</span>
                  <span className="font-mono font-bold text-[#0F2942]">{deletingTx.rhpContractId}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">รหัสลูกค้า (Customer ID):</span>
                  <span className="font-mono font-semibold text-slate-900">{deletingTx.customerId}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">ชื่อผู้เช่าซื้อ (Customer Name):</span>
                  <span className="font-semibold text-slate-900">{deletingTx.customerName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">เลขที่สัญญาเดิม (Original Contract Number):</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {deletingTx.originalContractNumber}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">สถานะปัจจุบัน (Current Status):</span>
                  <span
                    className={`font-semibold ${
                      deletingTx.transactionStatus === 'Approved'
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {deletingTx.transactionStatus}
                  </span>
                </div>
              </div>

              {deletingTx.transactionStatus === 'Approved' ? (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
                  คำเตือน: สัญญานี้ได้รับการอนุมัติแล้ว (Approved) การลบแบบ Soft Delete จะเก็บข้อมูลเดิมและตารางค่างวดไว้ในฐานข้อมูลพร้อมบันทึกประวัติใน Audit_Log
                </div>
              ) : (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-600">
                  ระบบจะเปลี่ยนสถานะเป็น Deleted (Soft Delete) เพื่อซ่อนจากหน้าหลัก โดยยังคงเก็บแถวข้อมูลและตารางผ่อนชำระไว้เพื่อการตรวจสอบและกู้คืนโดยผู้ดูแลระบบ
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700">
                  เหตุผลในการลบ (Deletion Reason) <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="ระบุเหตุผลในการลบรายการเพื่อบันทึกใน Audit_Log..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setDeletingTx(null)}
                disabled={actionBusy}
                className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                ยกเลิก (Cancel)
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmSoftDelete()}
                disabled={actionBusy || !deleteReason.trim()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {actionBusy ? 'กำลังลบ...' : 'ยืนยันการลบ (Confirm Delete)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Restore Confirmation Modal */}
      {restoringTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
              <div>
                <h3 id="restore-modal-title" className="text-base font-semibold text-slate-900">
                  ยืนยันการกู้คืนรายการ ({restoringTx.rhpContractId})
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Restore deleted transaction back to active status
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestoringTx(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5 text-xs">
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-700">
                <div>
                  ลูกค้า: <span className="font-semibold text-slate-900">{restoringTx.customerName}</span> (
                  {restoringTx.customerId})
                </div>
                <div>
                  สถานะที่จะกู้คืนกลับ:{' '}
                  <span className="font-semibold text-[#0F2942]">
                    {restoringTx.previousStatus || (restoringTx.approvedBy ? 'Approved' : 'Draft')}
                  </span>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700">
                  เหตุผลในการกู้คืน (บันทึกใน Audit_Log)
                </label>
                <input
                  type="text"
                  value={restoreReason}
                  onChange={(e) => setRestoreReason(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setRestoringTx(null)}
                disabled={actionBusy}
                className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmRestore()}
                disabled={actionBusy}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {actionBusy ? 'กำลังกู้คืน...' : 'ยืนยันการกู้คืน (Restore)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Risk Control Review Status Modal */}
      {reviewingTx && canUpdateRiskControlStatus && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rc-status-modal-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
              <div>
                <h3 id="rc-status-modal-title" className="text-base font-semibold text-slate-900">
                  กำหนดสถานะการพิจารณา (Risk Control Review Status)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  เลขที่สัญญา <span className="font-mono font-bold text-[#0F2942]">{reviewingTx.rhpContractId}</span> ·{' '}
                  {reviewingTx.customerName} ({reviewingTx.customerId})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewingTx(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <span className="text-slate-600">สถานะปัจจุบัน (Current Status):</span>
                <span className="font-semibold text-slate-900">
                  {RISK_CONTROL_STATUS_META[normalizeRiskControlStatus(reviewingTx.riskControlStatus)].upperLabel} —{' '}
                  {RISK_CONTROL_STATUS_META[normalizeRiskControlStatus(reviewingTx.riskControlStatus)].shortThai}
                </span>
              </div>

              <div className="space-y-2">
                <label className="block font-semibold text-slate-700">
                  เลือกสถานะผลการพิจารณาใหม่ (Select Status)
                </label>
                <div className="space-y-2">
                  {ALL_RISK_CONTROL_STATUSES.map((statusOption) => {
                    const meta = RISK_CONTROL_STATUS_META[statusOption];
                    const selected = reviewStatusDraft === statusOption;
                    const boxClass = selected
                      ? statusOption === 'Approved'
                        ? 'border-emerald-700 bg-emerald-50/70'
                        : statusOption === 'Not Approved'
                          ? 'border-red-700 bg-red-50/70'
                          : 'border-amber-600 bg-amber-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50';

                    const titleClass =
                      statusOption === 'Approved'
                        ? 'text-emerald-800'
                        : statusOption === 'Not Approved'
                          ? 'text-red-800'
                          : 'text-amber-800';

                    return (
                      <label
                        key={statusOption}
                        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${boxClass}`}
                      >
                        <input
                          type="radio"
                          name="rc-review-status"
                          value={statusOption}
                          checked={selected}
                          onChange={() => setReviewStatusDraft(statusOption)}
                          className="mt-0.5 h-4 w-4 accent-[#0F2942]"
                        />
                        <div className="flex-1">
                          <div className={`font-bold ${titleClass}`}>
                            {meta.upperLabel} — {meta.thaiLabel}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-600">{meta.description}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-semibold text-slate-700">
                    หมายเหตุผลการพิจารณา (Review Remarks — ไม่บังคับ)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setReviewRemarksDraft(RISK_CONTROL_STATUS_META[reviewStatusDraft].sampleRemark)
                    }
                    className="text-[11px] font-medium text-[#0F2942] underline hover:text-[#1E3A5F]"
                  >
                    ใส่ข้อความตัวอย่าง
                  </button>
                </div>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={reviewRemarksDraft}
                  onChange={(e) => setReviewRemarksDraft(e.target.value)}
                  placeholder="ระบุหมายเหตุหรือเงื่อนไขประกอบการพิจารณาสำหรับฝ่ายขาย (ถ้ามี)..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0F2942] focus:outline-none"
                />
                {reviewStatusDraft === 'Not Approved' && !reviewRemarksDraft.trim() && (
                  <p className="mt-1 text-[11px] text-amber-700">
                    แนะนำให้ระบุหมายเหตุประกอบเมื่อเลือก Not Approved เพื่อแจ้งเหตุผลให้ฝ่ายขายทราบ
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setReviewingTx(null)}
                disabled={actionBusy}
                className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmRiskReviewOpen(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-50"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                บันทึกสถานะการพิจารณา
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmationModal
        open={confirmRiskReviewOpen && Boolean(reviewingTx)}
        title={`ยืนยันการเปลี่ยนสถานะ Risk Control (${reviewingTx?.rhpContractId || ''})`}
        description="ระบบจะบันทึกสถานะล่าสุด ชื่อผู้ดำเนินการ วันเวลา และเก็บประวัติการเปลี่ยนแปลงแบบย้อนหลังโดยไม่เขียนทับรายการเดิม"
        details={[
          `ลูกค้า: ${reviewingTx?.customerName || ''} (${reviewingTx?.customerId || ''})`,
          `สถานะเดิม: ${normalizeRiskControlStatus(reviewingTx?.riskControlStatus)}`,
          `สถานะใหม่: ${reviewStatusDraft} (${RISK_CONTROL_STATUS_META[reviewStatusDraft].thaiLabel})`,
          `หมายเหตุ: ${reviewRemarksDraft.trim() || '(ไม่ได้ระบุหมายเหตุ)'}`,
        ]}
        tone={reviewStatusDraft === 'Not Approved' ? 'warning' : 'primary'}
        busy={actionBusy}
        onCancel={() => setConfirmRiskReviewOpen(false)}
        onConfirm={() => {
          void handleCommitRiskControlStatus();
        }}
      />

      <PdfPreviewModal
        open={Boolean(pdfTx)}
        transaction={pdfTx}
        schedule={pdfTx ? getScheduleForTx(pdfTx) : []}
        onClose={() => setPdfTx(null)}
      />
    </div>
  );
}
