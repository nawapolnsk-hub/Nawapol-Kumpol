import { useMemo, useState } from 'react';
import { ArrowRight, History, MapPin, RefreshCw, Search } from 'lucide-react';
import type { UserAuthProfile } from '../services/apiClient.ts';
import type { MachineLocationHistoryEntry, MachineTrackingSnapshot } from '../types/rhp.ts';
import { buildMovementCorrectionLookup } from '../utils/machineTracking.ts';
import type { MachineDetailTab } from './MachineDetailModal.tsx';

interface MachineMovementHistoryViewProps {
  snapshot: MachineTrackingSnapshot;
  loading: boolean;
  userProfile: UserAuthProfile | null;
  onRefresh: () => Promise<void>;
  onOpenMachine: (
    machineRecordId: string,
    initialTab?: MachineDetailTab,
    correctionTarget?: MachineLocationHistoryEntry | null
  ) => void;
}

export function MachineMovementHistoryView({
  snapshot,
  loading,
  userProfile,
  onRefresh,
  onOpenMachine,
}: MachineMovementHistoryViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('ALL');
  const [onlyCorrections, setOnlyCorrections] = useState(false);

  const canMove = Boolean(userProfile?.canMoveMachine);

  const correctedIds = useMemo(
    () => buildMovementCorrectionLookup(snapshot.locationHistory),
    [snapshot.locationHistory]
  );

  const provinceOptions = useMemo(() => {
    const set = new Set<string>();
    for (const m of snapshot.locationHistory) {
      if (m.fromProvince && m.fromProvince !== 'Initial Intake') set.add(m.fromProvince);
      if (m.toProvince) set.add(m.toProvince);
    }
    return Array.from(set).sort();
  }, [snapshot.locationHistory]);

  const orderedMovements = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return snapshot.locationHistory
      .slice()
      .reverse()
      .filter((m) => {
        if (onlyCorrections && !m.correctionOfMovementId && !correctedIds.has(m.movementId)) {
          return false;
        }
        if (
          provinceFilter !== 'ALL' &&
          m.fromProvince !== provinceFilter &&
          m.toProvince !== provinceFilter
        ) {
          return false;
        }
        if (q) {
          const hay = [
            m.movementId,
            m.machineRecordId,
            m.machineSerialNumber,
            m.fromProvince,
            m.fromBranch,
            m.toProvince,
            m.toBranch,
            m.movementReason,
            m.movedBy,
            m.receivedBy,
            m.correctionOfMovementId || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [snapshot.locationHistory, searchTerm, provinceFilter, onlyCorrections, correctedIds]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            ประวัติการเคลื่อนย้ายเครื่องจักร (Machine Movement History — Append-Only)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            บันทึกการย้ายสถานที่ (Province + Branch) แบบ Append-Only ไม่ลบหรือเขียนทับประวัติเดิม
            สามารถบันทึก Correction แบบตรวจสอบย้อนหลังได้
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          รีเฟรชประวัติ
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-12">
        <div className="relative sm:col-span-6">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="ค้นหา Movement ID, Machine Record ID, Serial Number, จังหวัด, สาขา หรือผู้รับ..."
            className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-slate-900"
          />
        </div>
        <div className="sm:col-span-3">
          <select
            value={provinceFilter}
            onChange={(e) => setProvinceFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
          >
            <option value="ALL">ทุกจังหวัด (ต้นทาง/ปลายทาง)</option>
            {provinceOptions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center sm:col-span-3">
          <label className="flex cursor-pointer items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={onlyCorrections}
              onChange={(e) => setOnlyCorrections(e.target.checked)}
            />
            <span>เฉพาะรายการที่มี Correction</span>
          </label>
        </div>
      </div>

      {/* History Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {orderedMovements.length === 0 ? (
          <div className="p-12 text-center">
            <History className="mx-auto h-10 w-10 text-slate-300" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">
              {snapshot.locationHistory.length === 0
                ? 'ยังไม่มีประวัติการเคลื่อนย้ายเครื่องจักร'
                : 'ไม่พบประวัติการเคลื่อนย้ายที่ตรงกับคำค้นหา'}
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              เมื่อมีการลงทะเบียนรับเครื่องจักรหรือย้ายสถานที่ (Province + Branch) ระบบจะบันทึกประวัติการเคลื่อนย้ายแบบถาวรที่นี่
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3.5 py-3 font-semibold">Movement ID</th>
                  <th className="px-3.5 py-3 font-semibold">Machine ID / Serial</th>
                  <th className="px-3.5 py-3 font-semibold">ต้นทาง → ปลายทาง (Province / Branch)</th>
                  <th className="px-3.5 py-3 font-semibold">วันที่ย้าย</th>
                  <th className="px-3.5 py-3 font-semibold">เหตุผล &amp; หมายเหตุ</th>
                  <th className="px-3.5 py-3 font-semibold">ผู้ดำเนินการ / ผู้รับ</th>
                  <th className="px-3.5 py-3 text-right font-semibold">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orderedMovements.map((m) => {
                  const isSuperseded = correctedIds.has(m.movementId);
                  return (
                    <tr
                      key={m.movementId}
                      className={`hover:bg-slate-50/80 ${isSuperseded ? 'bg-slate-50/60' : ''}`}
                    >
                      <td className="px-3.5 py-3 font-mono font-semibold text-[#0F2942]">
                        <div>{m.movementId}</div>
                        {m.correctionOfMovementId && (
                          <div className="text-[10px] font-semibold text-amber-700">
                            Correction of {m.correctionOfMovementId}
                          </div>
                        )}
                        {isSuperseded && (
                          <div className="text-[10px] font-normal text-slate-500">
                            ถูกแก้ไขเพิ่มเติมภายหลัง
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-mono font-semibold text-slate-900">
                          {m.machineRecordId}
                        </div>
                        <div className="font-mono text-[11px] text-slate-600">
                          SN: {m.machineSerialNumber}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-slate-600">
                            {m.fromProvince} / {m.fromBranch}
                          </span>
                          <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="font-semibold text-[#0F2942]">
                            {m.toProvince} / {m.toBranch}
                          </span>
                        </div>
                      </td>
                      <td className="px-3.5 py-3 font-mono text-slate-700 tabular-nums">
                        {m.movedAt}
                      </td>
                      <td className="px-3.5 py-3 text-slate-700">
                        <div>{m.movementReason}</div>
                        {m.remarks && (
                          <div className="text-[11px] text-slate-500">{m.remarks}</div>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-[11px] text-slate-600">
                        <div>ผู้ย้าย: {m.movedBy}</div>
                        <div>ผู้รับ: {m.receivedBy}</div>
                      </td>
                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenMachine(m.machineRecordId, 'movements')}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <MapPin className="h-3 w-3" />
                            ดูเครื่องจักร
                          </button>
                          {canMove && (
                            <button
                              type="button"
                              onClick={() => onOpenMachine(m.machineRecordId, 'move', m)}
                              className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                            >
                              แก้ไขย้อนหลัง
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
    </div>
  );
}
