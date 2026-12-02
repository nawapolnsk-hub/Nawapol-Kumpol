import {
  ALL_MACHINE_CONDITIONS,
  ALL_MACHINE_INTAKE_TYPES,
  ALL_MACHINE_STATUSES,
  type AuditLogEntry,
  type BranchMasterEntry,
  type MachineCondition,
  type MachineIntakeType,
  type MachineLocationHistoryEntry,
  type MachineRecord,
  type MachineRhpLinkEntry,
  type MachineStatus,
  type MachineStatusHistoryEntry,
  type MachineTrackingSnapshot,
  type RhpLinkStatus,
  type RhpTransaction,
  type UserRole,
} from '../types/rhp.ts';
import { formatBangkokTimestamp } from '../utils/rhpCalculator.ts';
import {
  allocateNextSequenceId,
  buildInitialBranchSeedEntries,
  computeMachineLinkStatus,
  isValidIsoDate,
  normalizeSerialKey,
} from '../utils/machineTracking.ts';
import { LifecycleRuleError } from '../utils/transactionLifecycle.ts';
import type { MachineSheetWriteDelta } from './machineSheetsService.ts';

export class DuplicateMachineSerialError extends Error {
  statusCode = 409;
  errorCode = 'DUPLICATE_MACHINE_SERIAL' as const;
  existingMachine: MachineRecord;
  returnHistory: MachineTrackingSnapshot['returnHistory'];

  constructor(
    message: string,
    existingMachine: MachineRecord,
    returnHistory: MachineTrackingSnapshot['returnHistory']
  ) {
    super(message);
    this.existingMachine = existingMachine;
    this.returnHistory = returnHistory;
  }
}

export interface MachineActorContext {
  email: string;
  displayName?: string;
  role: UserRole;
  canRegisterMachine: boolean;
  canEditMachine: boolean;
  canConfirmRhpLink: boolean;
  canMoveMachine: boolean;
  canUpdateMachineStatus: boolean;
  canOverrideDuplicateMachine: boolean;
}

export interface RegisterMachineInput {
  mode?: 'create' | 'repeat_return';
  targetMachineRecordId?: string;
  customerId: string;
  customerName: string;
  machineSerialNumber: string;
  machineModel: string;
  brand: string;
  originalContractNumber: string;
  intakeType: MachineIntakeType;
  actualDateReceived: string;
  receivedBy: string;
  machineCondition: MachineCondition;
  province: string;
  branch: string;
  remarks?: string;
  duplicateOverride?: boolean;
  duplicateOverrideReason?: string;
  rhpLinkAction?: 'none' | 'pending_confirmation' | 'confirm_link';
  selectedRhpContracts?: Array<{
    rhpContractId: string;
    linkAction?: 'pending_confirmation' | 'confirm_link';
    remarks?: string;
  }>;
}

export function cloneMachineTrackingSnapshot(
  snapshot: MachineTrackingSnapshot
): MachineTrackingSnapshot {
  return {
    records: snapshot.records.map((r) => ({ ...r })),
    returnHistory: snapshot.returnHistory.map((r) => ({ ...r })),
    locationHistory: snapshot.locationHistory.map((r) => ({ ...r })),
    rhpLinks: snapshot.rhpLinks.map((r) => ({ ...r })),
    statusHistory: snapshot.statusHistory.map((r) => ({ ...r })),
    branches: snapshot.branches.map((r) => ({ ...r })),
    runningNumbers: { ...(snapshot.runningNumbers || {}) },
  };
}

export function ensureSeededBranches(snapshot: MachineTrackingSnapshot): void {
  if (!snapshot.branches || snapshot.branches.length === 0) {
    snapshot.branches = buildInitialBranchSeedEntries(formatBangkokTimestamp(), 'SYSTEM');
  }
}

export function registerMachineIntakeInSnapshot(params: {
  snapshot: MachineTrackingSnapshot;
  rhpTransactions: RhpTransaction[];
  actor: MachineActorContext;
  input: RegisterMachineInput;
  now?: Date;
}): {
  nextSnapshot: MachineTrackingSnapshot;
  record: MachineRecord;
  intakeEvent: MachineTrackingSnapshot['returnHistory'][number];
  locationEvent: MachineLocationHistoryEntry | null;
  statusEvent: MachineStatusHistoryEntry | null;
  createdLinks: MachineRhpLinkEntry[];
  auditEntries: AuditLogEntry[];
  delta: MachineSheetWriteDelta;
} {
  const { actor, input, rhpTransactions } = params;
  if (!actor.canRegisterMachine) {
    throw new LifecycleRuleError(
      'คุณไม่มีสิทธิ์ลงทะเบียนเครื่องจักรยึดคืน/รับคืน (เฉพาะ Super Admin หรือ Risk Control)',
      403
    );
  }

  const mode = input.mode === 'repeat_return' ? 'repeat_return' : 'create';
  const duplicateOverride = Boolean(input.duplicateOverride);
  const duplicateOverrideReason = String(input.duplicateOverrideReason || '').trim();

  if (duplicateOverride) {
    if (!actor.canOverrideDuplicateMachine || actor.role !== 'Super Admin') {
      throw new LifecycleRuleError(
        'เฉพาะ Super Admin เท่านั้นที่สามารถยกเว้นการตรวจสอบ Serial Number ซ้ำได้',
        403
      );
    }
    if (!duplicateOverrideReason) {
      throw new LifecycleRuleError(
        'กรุณาระบุเหตุผลประกอบการยกเว้นตรวจสอบ Serial Number ซ้ำเพื่อบันทึก Audit Log',
        400
      );
    }
  }

  const customerId = String(input.customerId || '').trim();
  const customerName = String(input.customerName || '').trim();
  const machineSerialNumber = String(input.machineSerialNumber || '').trim();
  const machineModel = String(input.machineModel || '').trim();
  const brand = String(input.brand || '').trim();
  const originalContractNumber = String(input.originalContractNumber || '').trim();
  const intakeType = input.intakeType;
  const actualDateReceived = String(input.actualDateReceived || '').trim();
  const receivedBy = String(input.receivedBy || '').trim();
  const machineCondition = input.machineCondition;
  const province = String(input.province || '').trim();
  const branch = String(input.branch || '').trim();
  const remarks = String(input.remarks || '').trim().slice(0, 1000);

  if (
    !customerId ||
    !customerName ||
    !machineSerialNumber ||
    !machineModel ||
    !brand ||
    !originalContractNumber ||
    !receivedBy ||
    !province ||
    !branch
  ) {
    throw new LifecycleRuleError('กรุณากรอกข้อมูลเครื่องจักร ลูกค้า ผู้รับคืน และสถานที่จัดเก็บให้ครบถ้วน', 400);
  }

  if (!ALL_MACHINE_INTAKE_TYPES.includes(intakeType)) {
    throw new LifecycleRuleError(
      'ประเภทการรับคืนต้องเป็น Repossessed due to Payment Default หรือ Voluntary Return by Customer เท่านั้น',
      400
    );
  }

  if (!ALL_MACHINE_CONDITIONS.includes(machineCondition)) {
    throw new LifecycleRuleError('สภาพเครื่องจักรไม่ถูกต้องตามรายการที่กำหนด', 400);
  }

  if (!isValidIsoDate(actualDateReceived)) {
    throw new LifecycleRuleError('รูปแบบวันที่รับเครื่องจักรไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)', 400);
  }

  const next = cloneMachineTrackingSnapshot(params.snapshot);
  ensureSeededBranches(next);

  const now = params.now ?? new Date();
  const nowStr = formatBangkokTimestamp(now);
  const normSerial = normalizeSerialKey(machineSerialNumber);
  const matchingExisting = next.records.filter(
    (r) => normalizeSerialKey(r.machineSerialNumber) === normSerial
  );

  // Selected RHP contracts MUST exist in Phase 1 database (never fabricated, never modified)
  const linkAction = input.rhpLinkAction || 'none';
  const selectedContracts = Array.isArray(input.selectedRhpContracts)
    ? input.selectedRhpContracts
    : [];

  const resolvedRhpTargets: Array<{
    tx: RhpTransaction;
    action: 'pending_confirmation' | 'confirm_link';
    remarks: string;
  }> = [];
  for (const sel of selectedContracts) {
    const cid = String(sel.rhpContractId || '').trim();
    if (!cid) continue;
    const effectiveAction =
      sel.linkAction === 'confirm_link' || sel.linkAction === 'pending_confirmation'
        ? sel.linkAction
        : linkAction === 'confirm_link'
          ? 'confirm_link'
          : 'pending_confirmation';
    if (effectiveAction === 'confirm_link' && !actor.canConfirmRhpLink) {
      throw new LifecycleRuleError('คุณไม่มีสิทธิ์ยืนยันการเชื่อมโยงสัญญา RHP', 403);
    }
    const foundTx = rhpTransactions.find(
      (t) => t.rhpContractId === cid && !t.isDeleted && t.transactionStatus !== 'Deleted'
    );
    if (!foundTx) {
      throw new LifecycleRuleError(`ไม่พบเลขที่สัญญา RHP "${cid}" ในฐานข้อมูล RHP`, 404);
    }
    resolvedRhpTargets.push({
      tx: foundTx,
      action: effectiveAction,
      remarks: String(sel.remarks || '').trim().slice(0, 500),
    });
  }

  if (linkAction === 'confirm_link' && !actor.canConfirmRhpLink) {
    throw new LifecycleRuleError('คุณไม่มีสิทธิ์ยืนยันการเชื่อมโยงสัญญา RHP', 403);
  }
  if (linkAction === 'confirm_link' && resolvedRhpTargets.length === 0) {
    throw new LifecycleRuleError('กรุณาเลือกสัญญา RHP ที่ต้องการยืนยันการเชื่อมโยงอย่างน้อย 1 รายการ', 400);
  }

  let record: MachineRecord;
  let locationEvent: MachineLocationHistoryEntry | null = null;
  let statusEvent: MachineStatusHistoryEntry | null = null;
  const createdLinks: MachineRhpLinkEntry[] = [];
  const auditEntries: AuditLogEntry[] = [];

  if (mode === 'repeat_return') {
    const existing = input.targetMachineRecordId
      ? next.records.find((r) => r.machineRecordId === input.targetMachineRecordId)
      : matchingExisting[0];

    if (!existing) {
      throw new LifecycleRuleError('ไม่พบ Machine Record เดิมสำหรับการบันทึกการรับคืนซ้ำ', 404);
    }
    if (normalizeSerialKey(existing.machineSerialNumber) !== normSerial) {
      throw new LifecycleRuleError('Serial Number ไม่ตรงกับ Machine Record เดิมที่เลือก', 400);
    }

    const intakeAlloc = allocateNextSequenceId({
      prefix: 'INT',
      existingIds: next.returnHistory.map((h) => h.intakeId),
      runningNumbers: next.runningNumbers,
      now,
    });
    next.runningNumbers[intakeAlloc.key] = intakeAlloc.nextNumber;

    const intakeEvent: MachineTrackingSnapshot['returnHistory'][number] = {
      intakeId: intakeAlloc.id,
      machineRecordId: existing.machineRecordId,
      machineSerialNumber: existing.machineSerialNumber,
      customerId,
      customerName,
      originalContractNumber,
      intakeType,
      actualDateReceived,
      receivedBy,
      machineCondition,
      province,
      branch,
      remarks,
      isRepeatReturn: true,
      createdAt: nowStr,
      createdBy: actor.email,
    };
    next.returnHistory.push(intakeEvent);

    // If repeat return arrives at a different location than previous currentProvince/currentBranch, log movement
    if (existing.currentProvince !== province || existing.currentBranch !== branch) {
      const movAlloc = allocateNextSequenceId({
        prefix: 'MOV',
        existingIds: next.locationHistory.map((m) => m.movementId),
        runningNumbers: next.runningNumbers,
        now,
      });
      next.runningNumbers[movAlloc.key] = movAlloc.nextNumber;
      locationEvent = {
        movementId: movAlloc.id,
        machineRecordId: existing.machineRecordId,
        machineSerialNumber: existing.machineSerialNumber,
        fromProvince: existing.currentProvince,
        fromBranch: existing.currentBranch,
        toProvince: province,
        toBranch: branch,
        movedAt: nowStr,
        movementReason: `รับคืนเครื่องจักรครั้งที่ ${existing.intakeCount + 1} (${intakeAlloc.id})`,
        movedBy: receivedBy,
        receivedBy,
        remarks,
        createdAt: nowStr,
        createdBy: actor.email,
      };
      next.locationHistory.push(locationEvent);
    }

    // Re-entering Risk Control possession resets Machine Status to Received if previously Released/Other
    const prevStatus = existing.currentMachineStatus;
    const nextMachineStatus: MachineStatus =
      prevStatus === 'Redeemed / Released' || prevStatus === 'Other Disposition'
        ? 'Received'
        : prevStatus;

    if (nextMachineStatus !== prevStatus) {
      const mstAlloc = allocateNextSequenceId({
        prefix: 'MST',
        existingIds: next.statusHistory.map((s) => s.statusHistoryId),
        runningNumbers: next.runningNumbers,
        now,
      });
      next.runningNumbers[mstAlloc.key] = mstAlloc.nextNumber;
      statusEvent = {
        statusHistoryId: mstAlloc.id,
        machineRecordId: existing.machineRecordId,
        machineSerialNumber: existing.machineSerialNumber,
        oldStatus: prevStatus,
        newStatus: nextMachineStatus,
        reason: `รับคืนเครื่องจักรเข้าความดูแลอีกครั้ง (${intakeAlloc.id})`,
        changedAt: nowStr,
        changedBy: actor.email,
        changedByRole: actor.role,
      };
      next.statusHistory.push(statusEvent);
    }

    // Create optional RHP links if explicitly chosen by user
    for (const target of resolvedRhpTargets) {
      const duplicateLink = next.rhpLinks.find(
        (l) =>
          l.machineRecordId === existing.machineRecordId &&
          l.rhpContractId === target.tx.rhpContractId &&
          l.linkStatus !== 'Unlinked'
      );
      if (!duplicateLink) {
        const lnkAlloc = allocateNextSequenceId({
          prefix: 'LNK',
          existingIds: next.rhpLinks.map((l) => l.linkId),
          runningNumbers: next.runningNumbers,
          now,
        });
        next.runningNumbers[lnkAlloc.key] = lnkAlloc.nextNumber;
        const linkRow: MachineRhpLinkEntry = {
          linkId: lnkAlloc.id,
          machineRecordId: existing.machineRecordId,
          machineSerialNumber: existing.machineSerialNumber,
          rhpContractId: target.tx.rhpContractId,
          originalContractNumber: target.tx.originalContractNumber,
          customerId: target.tx.customerId,
          customerName: target.tx.customerName,
          rhpReviewStatusSnapshot: target.tx.riskControlStatus || 'Pending',
          linkStatus: target.action === 'confirm_link' ? 'Linked' : 'Pending Confirmation',
          confirmedBy: target.action === 'confirm_link' ? actor.email : '',
          confirmedAt: target.action === 'confirm_link' ? nowStr : '',
          remarks: target.remarks,
          createdAt: nowStr,
          createdBy: actor.email,
          updatedAt: nowStr,
          updatedBy: actor.email,
        };
        next.rhpLinks.push(linkRow);
        createdLinks.push(linkRow);
      }
    }

    let nextLinkStatus: RhpLinkStatus = computeMachineLinkStatus(
      next.rhpLinks,
      existing.machineRecordId
    );
    if (nextLinkStatus === 'Not Linked' && linkAction === 'pending_confirmation') {
      nextLinkStatus = 'Pending Confirmation';
    }

    const updatedRecord: MachineRecord = {
      ...existing,
      machineModel,
      brand,
      originalContractNumber,
      customerId,
      customerName,
      currentProvince: province,
      currentBranch: branch,
      currentMachineStatus: nextMachineStatus,
      currentRhpLinkStatus: nextLinkStatus,
      latestIntakeType: intakeType,
      latestDateReceived: actualDateReceived,
      latestCondition: machineCondition,
      intakeCount: existing.intakeCount + 1,
      remarks: remarks || existing.remarks,
      updatedAt: nowStr,
      updatedBy: actor.email,
    };

    const recIdx = next.records.findIndex((r) => r.machineRecordId === existing.machineRecordId);
    next.records[recIdx] = updatedRecord;
    record = updatedRecord;

    auditEntries.push({
      timestamp: nowStr,
      actor: actor.email,
      targetContractId: `MACHINE:${record.machineRecordId}`,
      fieldChanged: 'Machine Repeat Return Intake',
      oldValue: `Intake #${existing.intakeCount}`,
      newValue: `${intakeAlloc.id} (${intakeType} · ${province} / ${branch})`,
      reason: remarks || `บันทึกการรับคืนครั้งที่ ${record.intakeCount} สำหรับ S/N ${record.machineSerialNumber}`,
    });

    return {
      nextSnapshot: next,
      record,
      intakeEvent,
      locationEvent,
      statusEvent,
      createdLinks,
      auditEntries,
      delta: {
        upsertRecord: record,
        appendReturns: [intakeEvent],
        appendLocations: locationEvent ? [locationEvent] : undefined,
        upsertLinks: createdLinks.length > 0 ? createdLinks : undefined,
        appendStatuses: statusEvent ? [statusEvent] : undefined,
        appendAuditLogs: auditEntries,
      },
    };
  }

  // mode === 'create'
  if (matchingExisting.length > 0 && !duplicateOverride) {
    const firstMatch = matchingExisting[0];
    const existingReturns = next.returnHistory.filter(
      (h) => h.machineRecordId === firstMatch.machineRecordId
    );
    throw new DuplicateMachineSerialError(
      `พบเครื่องจักร Serial Number "${firstMatch.machineSerialNumber}" (${firstMatch.machineRecordId}) อยู่ในฐานข้อมูลแล้ว กรุณาบันทึกเป็นรายการรับคืนซ้ำใน Machine Record เดิมแทนการสร้างรายการใหม่`,
      firstMatch,
      existingReturns
    );
  }

  const mchAlloc = allocateNextSequenceId({
    prefix: 'MCH',
    existingIds: next.records.map((r) => r.machineRecordId),
    runningNumbers: next.runningNumbers,
    now,
  });
  next.runningNumbers[mchAlloc.key] = mchAlloc.nextNumber;

  const intakeAlloc = allocateNextSequenceId({
    prefix: 'INT',
    existingIds: next.returnHistory.map((h) => h.intakeId),
    runningNumbers: next.runningNumbers,
    now,
  });
  next.runningNumbers[intakeAlloc.key] = intakeAlloc.nextNumber;

  const movAlloc = allocateNextSequenceId({
    prefix: 'MOV',
    existingIds: next.locationHistory.map((m) => m.movementId),
    runningNumbers: next.runningNumbers,
    now,
  });
  next.runningNumbers[movAlloc.key] = movAlloc.nextNumber;

  const mstAlloc = allocateNextSequenceId({
    prefix: 'MST',
    existingIds: next.statusHistory.map((s) => s.statusHistoryId),
    runningNumbers: next.runningNumbers,
    now,
  });
  next.runningNumbers[mstAlloc.key] = mstAlloc.nextNumber;

  for (const target of resolvedRhpTargets) {
    const lnkAlloc = allocateNextSequenceId({
      prefix: 'LNK',
      existingIds: next.rhpLinks.map((l) => l.linkId),
      runningNumbers: next.runningNumbers,
      now,
    });
    next.runningNumbers[lnkAlloc.key] = lnkAlloc.nextNumber;

    const linkRow: MachineRhpLinkEntry = {
      linkId: lnkAlloc.id,
      machineRecordId: mchAlloc.id,
      machineSerialNumber,
      rhpContractId: target.tx.rhpContractId,
      originalContractNumber: target.tx.originalContractNumber,
      customerId: target.tx.customerId,
      customerName: target.tx.customerName,
      rhpReviewStatusSnapshot: target.tx.riskControlStatus || 'Pending',
      linkStatus: target.action === 'confirm_link' ? 'Linked' : 'Pending Confirmation',
      confirmedBy: target.action === 'confirm_link' ? actor.email : '',
      confirmedAt: target.action === 'confirm_link' ? nowStr : '',
      remarks: target.remarks,
      createdAt: nowStr,
      createdBy: actor.email,
      updatedAt: nowStr,
      updatedBy: actor.email,
    };
    next.rhpLinks.push(linkRow);
    createdLinks.push(linkRow);
  }

  let initialLinkStatus: RhpLinkStatus = computeMachineLinkStatus(next.rhpLinks, mchAlloc.id);
  if (initialLinkStatus === 'Not Linked' && linkAction === 'pending_confirmation') {
    initialLinkStatus = 'Pending Confirmation';
  }

  record = {
    machineRecordId: mchAlloc.id,
    machineSerialNumber,
    machineModel,
    brand,
    originalContractNumber,
    customerId,
    customerName,
    currentProvince: province,
    currentBranch: branch,
    currentMachineStatus: 'Received',
    currentRhpLinkStatus: initialLinkStatus,
    latestIntakeType: intakeType,
    latestDateReceived: actualDateReceived,
    latestCondition: machineCondition,
    intakeCount: 1,
    duplicateOverride,
    duplicateOverrideReason: duplicateOverride ? duplicateOverrideReason : undefined,
    remarks,
    createdAt: nowStr,
    createdBy: actor.email,
    updatedAt: nowStr,
    updatedBy: actor.email,
  };
  next.records.push(record);

  const intakeEvent: MachineTrackingSnapshot['returnHistory'][number] = {
    intakeId: intakeAlloc.id,
    machineRecordId: record.machineRecordId,
    machineSerialNumber: record.machineSerialNumber,
    customerId,
    customerName,
    originalContractNumber,
    intakeType,
    actualDateReceived,
    receivedBy,
    machineCondition,
    province,
    branch,
    remarks,
    isRepeatReturn: false,
    createdAt: nowStr,
    createdBy: actor.email,
  };
  next.returnHistory.push(intakeEvent);

  locationEvent = {
    movementId: movAlloc.id,
    machineRecordId: record.machineRecordId,
    machineSerialNumber: record.machineSerialNumber,
    fromProvince: 'Initial Intake',
    fromBranch: 'Customer / Field',
    toProvince: province,
    toBranch: branch,
    movedAt: nowStr,
    movementReason: `รับเครื่องจักรเข้าระบบครั้งแรก (${intakeAlloc.id})`,
    movedBy: receivedBy,
    receivedBy,
    remarks,
    createdAt: nowStr,
    createdBy: actor.email,
  };
  next.locationHistory.push(locationEvent);

  statusEvent = {
    statusHistoryId: mstAlloc.id,
    machineRecordId: record.machineRecordId,
    machineSerialNumber: record.machineSerialNumber,
    oldStatus: 'New',
    newStatus: 'Received',
    reason: `ลงทะเบียนรับคืนเครื่องจักร (${intakeType})`,
    changedAt: nowStr,
    changedBy: actor.email,
    changedByRole: actor.role,
  };
  next.statusHistory.push(statusEvent);

  auditEntries.push({
    timestamp: nowStr,
    actor: actor.email,
    targetContractId: `MACHINE:${record.machineRecordId}`,
    fieldChanged: duplicateOverride
      ? 'Machine Duplicate Check Override'
      : 'Machine Registration',
    oldValue: duplicateOverride ? matchingExisting.map((m) => m.machineRecordId).join(', ') : 'New',
    newValue: `${record.machineRecordId} (S/N: ${record.machineSerialNumber} · ${intakeType})`,
    reason: duplicateOverride ? duplicateOverrideReason : remarks || `รับเครื่องจักรเข้าจัดเก็บที่ ${province} / ${branch}`,
  });

  const confirmedCreatedLinks = createdLinks.filter((l) => l.linkStatus === 'Linked');
  if (confirmedCreatedLinks.length > 0) {
    auditEntries.push({
      timestamp: nowStr,
      actor: actor.email,
      targetContractId: `MACHINE:${record.machineRecordId}`,
      fieldChanged: 'Machine RHP Link Confirmation',
      oldValue: 'Not Linked',
      newValue: confirmedCreatedLinks.map((l) => l.rhpContractId).join(', '),
      reason: 'ผู้ใช้งานตรวจสอบและยืนยันการเชื่อมโยงสัญญา RHP ในขั้นตอนลงทะเบียน',
    });
  }

  return {
    nextSnapshot: next,
    record,
    intakeEvent,
    locationEvent,
    statusEvent,
    createdLinks,
    auditEntries,
    delta: {
      upsertRecord: record,
      appendReturns: [intakeEvent],
      appendLocations: [locationEvent],
      upsertLinks: createdLinks.length > 0 ? createdLinks : undefined,
      appendStatuses: [statusEvent],
      appendAuditLogs: auditEntries,
    },
  };
}

export function updateMachineMetadataInSnapshot(params: {
  snapshot: MachineTrackingSnapshot;
  actor: MachineActorContext;
  machineRecordId: string;
  input: {
    machineModel?: string;
    brand?: string;
    customerId?: string;
    customerName?: string;
    originalContractNumber?: string;
    latestCondition?: MachineCondition;
    remarks?: string;
    editReason: string;
  };
  now?: Date;
}): {
  nextSnapshot: MachineTrackingSnapshot;
  record: MachineRecord;
  auditEntries: AuditLogEntry[];
  delta: MachineSheetWriteDelta;
} {
  const { actor, machineRecordId, input } = params;
  if (!actor.canEditMachine) {
    throw new LifecycleRuleError(
      'คุณไม่มีสิทธิ์แก้ไขข้อมูลเครื่องจักร (เฉพาะ Super Admin หรือ Risk Control)',
      403
    );
  }

  const editReason = String(input.editReason || '').trim();
  if (!editReason) {
    throw new LifecycleRuleError('กรุณาระบุเหตุผลในการแก้ไขข้อมูลเครื่องจักรเพื่อบันทึก Audit Log', 400);
  }

  const next = cloneMachineTrackingSnapshot(params.snapshot);
  const idx = next.records.findIndex((r) => r.machineRecordId === machineRecordId);
  if (idx === -1) {
    throw new LifecycleRuleError(`ไม่พบ Machine Record ${machineRecordId}`, 404);
  }

  const existing = next.records[idx];
  const nextModel = String(input.machineModel ?? existing.machineModel).trim();
  const nextBrand = String(input.brand ?? existing.brand).trim();
  const nextCustId = String(input.customerId ?? existing.customerId).trim();
  const nextCustName = String(input.customerName ?? existing.customerName).trim();
  const nextOrigContract = String(
    input.originalContractNumber ?? existing.originalContractNumber
  ).trim();
  const nextCondition = input.latestCondition ?? existing.latestCondition;
  const nextRemarks = String(input.remarks ?? existing.remarks).trim().slice(0, 1000);

  if (!nextModel || !nextBrand || !nextCustId || !nextCustName || !nextOrigContract) {
    throw new LifecycleRuleError('ข้อมูลเครื่องจักรและลูกค้าต้องไม่เป็นค่าว่าง', 400);
  }
  if (!ALL_MACHINE_CONDITIONS.includes(nextCondition)) {
    throw new LifecycleRuleError('สภาพเครื่องจักรไม่ถูกต้อง', 400);
  }

  const nowStr = formatBangkokTimestamp(params.now ?? new Date());
  const updated: MachineRecord = {
    ...existing,
    machineModel: nextModel,
    brand: nextBrand,
    customerId: nextCustId,
    customerName: nextCustName,
    originalContractNumber: nextOrigContract,
    latestCondition: nextCondition,
    remarks: nextRemarks,
    updatedAt: nowStr,
    updatedBy: actor.email,
  };
  next.records[idx] = updated;

  const auditEntries: AuditLogEntry[] = [
    {
      timestamp: nowStr,
      actor: actor.email,
      targetContractId: `MACHINE:${machineRecordId}`,
      fieldChanged: 'Machine Record Updated',
      oldValue: `${existing.brand} ${existing.machineModel} (${existing.customerName})`,
      newValue: `${updated.brand} ${updated.machineModel} (${updated.customerName})`,
      reason: editReason,
    },
  ];

  return {
    nextSnapshot: next,
    record: updated,
    auditEntries,
    delta: {
      upsertRecord: updated,
      appendAuditLogs: auditEntries,
    },
  };
}

export function moveMachineLocationInSnapshot(params: {
  snapshot: MachineTrackingSnapshot;
  actor: MachineActorContext;
  machineRecordId: string;
  input: {
    toProvince: string;
    toBranch: string;
    movedAt?: string;
    movementReason: string;
    movedBy: string;
    receivedBy: string;
    remarks?: string;
    correctionOfMovementId?: string;
  };
  now?: Date;
}): {
  nextSnapshot: MachineTrackingSnapshot;
  record: MachineRecord;
  movement: MachineLocationHistoryEntry;
  auditEntries: AuditLogEntry[];
  delta: MachineSheetWriteDelta;
} {
  const { actor, machineRecordId, input } = params;
  if (!actor.canMoveMachine) {
    throw new LifecycleRuleError(
      'คุณไม่มีสิทธิ์บันทึกการเคลื่อนย้ายเครื่องจักร (เฉพาะ Super Admin หรือ Risk Control)',
      403
    );
  }

  const next = cloneMachineTrackingSnapshot(params.snapshot);
  const idx = next.records.findIndex((r) => r.machineRecordId === machineRecordId);
  if (idx === -1) {
    throw new LifecycleRuleError(`ไม่พบ Machine Record ${machineRecordId}`, 404);
  }

  const existing = next.records[idx];
  const toProvince = String(input.toProvince || '').trim();
  const toBranch = String(input.toBranch || '').trim();
  const movementReason = String(input.movementReason || '').trim();
  const movedBy = String(input.movedBy || '').trim();
  const receivedBy = String(input.receivedBy || '').trim();
  const remarks = String(input.remarks || '').trim().slice(0, 1000);
  const correctionOfMovementId = String(input.correctionOfMovementId || '').trim() || undefined;

  if (!toProvince || !toBranch || !movementReason || !movedBy || !receivedBy) {
    throw new LifecycleRuleError(
      'กรุณากรอกจังหวัดปลายทาง สาขาปลายทาง เหตุผล ผู้รับผิดชอบ และผู้รับมอบเครื่องจักรให้ครบถ้วน',
      400
    );
  }

  if (correctionOfMovementId) {
    const origMov = next.locationHistory.find(
      (m) => m.movementId === correctionOfMovementId && m.machineRecordId === machineRecordId
    );
    if (!origMov) {
      throw new LifecycleRuleError(`ไม่พบประวัติการเคลื่อนย้าย ${correctionOfMovementId} ที่ต้องการแก้ไข`, 404);
    }
  } else if (existing.currentProvince === toProvince && existing.currentBranch === toBranch) {
    throw new LifecycleRuleError('สถานที่ตั้งปลายทางต้องแตกต่างจากจังหวัดและสาขาปัจจุบันของเครื่องจักร', 400);
  }

  const now = params.now ?? new Date();
  const nowStr = formatBangkokTimestamp(now);
  const movedAt = String(input.movedAt || '').trim() || nowStr;

  const movAlloc = allocateNextSequenceId({
    prefix: 'MOV',
    existingIds: next.locationHistory.map((m) => m.movementId),
    runningNumbers: next.runningNumbers,
    now,
  });
  next.runningNumbers[movAlloc.key] = movAlloc.nextNumber;

  const movement: MachineLocationHistoryEntry = {
    movementId: movAlloc.id,
    machineRecordId: existing.machineRecordId,
    machineSerialNumber: existing.machineSerialNumber,
    fromProvince: existing.currentProvince,
    fromBranch: existing.currentBranch,
    toProvince,
    toBranch,
    movedAt,
    movementReason,
    movedBy,
    receivedBy,
    remarks,
    correctionOfMovementId,
    createdAt: nowStr,
    createdBy: actor.email,
  };
  next.locationHistory.push(movement);

  const updatedRecord: MachineRecord = {
    ...existing,
    currentProvince: toProvince,
    currentBranch: toBranch,
    updatedAt: nowStr,
    updatedBy: actor.email,
  };
  next.records[idx] = updatedRecord;

  const auditEntries: AuditLogEntry[] = [
    {
      timestamp: nowStr,
      actor: actor.email,
      targetContractId: `MACHINE:${machineRecordId}`,
      fieldChanged: correctionOfMovementId
        ? 'Machine Movement Correction'
        : 'Machine Location Movement',
      oldValue: `${existing.currentProvince} / ${existing.currentBranch}`,
      newValue: `${toProvince} / ${toBranch} (${movAlloc.id}${correctionOfMovementId ? ` · แก้ไขจาก ${correctionOfMovementId}` : ''})`,
      reason: movementReason,
    },
  ];

  return {
    nextSnapshot: next,
    record: updatedRecord,
    movement,
    auditEntries,
    delta: {
      upsertRecord: updatedRecord,
      appendLocations: [movement],
      appendAuditLogs: auditEntries,
    },
  };
}

export function changeMachineStatusInSnapshot(params: {
  snapshot: MachineTrackingSnapshot;
  actor: MachineActorContext;
  machineRecordId: string;
  input: {
    newStatus: MachineStatus;
    reason: string;
  };
  now?: Date;
}): {
  nextSnapshot: MachineTrackingSnapshot;
  record: MachineRecord;
  statusEntry: MachineStatusHistoryEntry;
  auditEntries: AuditLogEntry[];
  delta: MachineSheetWriteDelta;
} {
  const { actor, machineRecordId, input } = params;
  if (!actor.canUpdateMachineStatus) {
    throw new LifecycleRuleError(
      'บทบาทของคุณไม่มีสิทธิ์เปลี่ยนสถานะเครื่องจักร (ติดต่อ Super Admin เพื่อตรวจสอบสิทธิ์)',
      403
    );
  }

  if (!ALL_MACHINE_STATUSES.includes(input.newStatus)) {
    throw new LifecycleRuleError('สถานะเครื่องจักรที่เลือกไม่ถูกต้อง', 400);
  }

  const reason = String(input.reason || '').trim();
  if (!reason) {
    throw new LifecycleRuleError('กรุณาระบุเหตุผลในการเปลี่ยนสถานะเครื่องจักรเพื่อบันทึกประวัติ', 400);
  }

  const next = cloneMachineTrackingSnapshot(params.snapshot);
  const idx = next.records.findIndex((r) => r.machineRecordId === machineRecordId);
  if (idx === -1) {
    throw new LifecycleRuleError(`ไม่พบ Machine Record ${machineRecordId}`, 404);
  }

  const existing = next.records[idx];
  if (existing.currentMachineStatus === input.newStatus) {
    throw new LifecycleRuleError(`เครื่องจักรอยู่ในสถานะ ${input.newStatus} อยู่แล้ว`, 400);
  }

  const now = params.now ?? new Date();
  const nowStr = formatBangkokTimestamp(now);

  const mstAlloc = allocateNextSequenceId({
    prefix: 'MST',
    existingIds: next.statusHistory.map((s) => s.statusHistoryId),
    runningNumbers: next.runningNumbers,
    now,
  });
  next.runningNumbers[mstAlloc.key] = mstAlloc.nextNumber;

  const statusEntry: MachineStatusHistoryEntry = {
    statusHistoryId: mstAlloc.id,
    machineRecordId: existing.machineRecordId,
    machineSerialNumber: existing.machineSerialNumber,
    oldStatus: existing.currentMachineStatus,
    newStatus: input.newStatus,
    reason,
    changedAt: nowStr,
    changedBy: actor.email,
    changedByRole: actor.role,
  };
  next.statusHistory.push(statusEntry);

  // STRICT STATUS ISOLATION: NEVER changes currentRhpLinkStatus or any Phase 1 RHP Review Status
  const updatedRecord: MachineRecord = {
    ...existing,
    currentMachineStatus: input.newStatus,
    updatedAt: nowStr,
    updatedBy: actor.email,
  };
  next.records[idx] = updatedRecord;

  const auditEntries: AuditLogEntry[] = [
    {
      timestamp: nowStr,
      actor: actor.email,
      targetContractId: `MACHINE:${machineRecordId}`,
      fieldChanged: 'Machine Status Change',
      oldValue: existing.currentMachineStatus,
      newValue: input.newStatus,
      reason,
    },
  ];

  return {
    nextSnapshot: next,
    record: updatedRecord,
    statusEntry,
    auditEntries,
    delta: {
      upsertRecord: updatedRecord,
      appendStatuses: [statusEntry],
      appendAuditLogs: auditEntries,
    },
  };
}

export function manageMachineRhpLinkInSnapshot(params: {
  snapshot: MachineTrackingSnapshot;
  rhpTransactions: RhpTransaction[];
  actor: MachineActorContext;
  machineRecordId: string;
  input: {
    action: 'confirm_link' | 'mark_pending' | 'unlink';
    rhpContractId?: string;
    linkId?: string;
    remarks?: string;
  };
  now?: Date;
}): {
  nextSnapshot: MachineTrackingSnapshot;
  record: MachineRecord;
  linkEntry: MachineRhpLinkEntry | null;
  auditEntries: AuditLogEntry[];
  delta: MachineSheetWriteDelta;
} {
  const { actor, machineRecordId, input, rhpTransactions } = params;
  if (!actor.canConfirmRhpLink) {
    throw new LifecycleRuleError(
      'คุณไม่มีสิทธิ์จัดการหรือยืนยันการเชื่อมโยงสัญญา RHP (เฉพาะ Super Admin หรือ Risk Control)',
      403
    );
  }

  const next = cloneMachineTrackingSnapshot(params.snapshot);
  const idx = next.records.findIndex((r) => r.machineRecordId === machineRecordId);
  if (idx === -1) {
    throw new LifecycleRuleError(`ไม่พบ Machine Record ${machineRecordId}`, 404);
  }

  const existing = next.records[idx];
  const now = params.now ?? new Date();
  const nowStr = formatBangkokTimestamp(now);
  const remarks = String(input.remarks || '').trim().slice(0, 1000);
  const prevLinkStatus = existing.currentRhpLinkStatus;
  let affectedLink: MachineRhpLinkEntry | null = null;
  const auditEntries: AuditLogEntry[] = [];

  if (input.action === 'unlink') {
    const linkIdx = next.rhpLinks.findIndex(
      (l) =>
        l.machineRecordId === machineRecordId &&
        (input.linkId ? l.linkId === input.linkId : l.rhpContractId === input.rhpContractId) &&
        l.linkStatus !== 'Unlinked'
    );
    if (linkIdx === -1) {
      throw new LifecycleRuleError('ไม่พบรายการเชื่อมโยงสัญญา RHP ที่ต้องการยกเลิก', 404);
    }
    if (!remarks) {
      throw new LifecycleRuleError('กรุณาระบุเหตุผลในการยกเลิกการเชื่อมโยงสัญญา RHP', 400);
    }
    const prevLink = next.rhpLinks[linkIdx];
    affectedLink = {
      ...prevLink,
      linkStatus: 'Unlinked',
      remarks,
      updatedAt: nowStr,
      updatedBy: actor.email,
    };
    next.rhpLinks[linkIdx] = affectedLink;

    const recomputed = computeMachineLinkStatus(next.rhpLinks, machineRecordId);
    const updatedRecord: MachineRecord = {
      ...existing,
      currentRhpLinkStatus: recomputed,
      updatedAt: nowStr,
      updatedBy: actor.email,
    };
    next.records[idx] = updatedRecord;

    auditEntries.push({
      timestamp: nowStr,
      actor: actor.email,
      targetContractId: `MACHINE:${machineRecordId}`,
      fieldChanged: 'Machine RHP Unlink',
      oldValue: `${prevLink.rhpContractId} (${prevLink.linkStatus})`,
      newValue: `${prevLink.rhpContractId} (Unlinked) -> ${recomputed}`,
      reason: remarks,
    });

    return {
      nextSnapshot: next,
      record: updatedRecord,
      linkEntry: affectedLink,
      auditEntries,
      delta: {
        upsertRecord: updatedRecord,
        upsertLinks: [affectedLink],
        appendAuditLogs: auditEntries,
      },
    };
  }

  // confirm_link or mark_pending
  const rhpContractId = String(input.rhpContractId || '').trim();
  if (!rhpContractId) {
    if (input.action === 'mark_pending') {
      const updatedRecord: MachineRecord = {
        ...existing,
        currentRhpLinkStatus:
          computeMachineLinkStatus(next.rhpLinks, machineRecordId) === 'Linked'
            ? 'Linked'
            : 'Pending Confirmation',
        updatedAt: nowStr,
        updatedBy: actor.email,
      };
      next.records[idx] = updatedRecord;
      auditEntries.push({
        timestamp: nowStr,
        actor: actor.email,
        targetContractId: `MACHINE:${machineRecordId}`,
        fieldChanged: 'Machine RHP Link Pending',
        oldValue: prevLinkStatus,
        newValue: updatedRecord.currentRhpLinkStatus,
        reason: remarks || 'ตั้งสถานะเป็นรอการยืนยันความสัมพันธ์สัญญา RHP',
      });
      return {
        nextSnapshot: next,
        record: updatedRecord,
        linkEntry: null,
        auditEntries,
        delta: {
          upsertRecord: updatedRecord,
          appendAuditLogs: auditEntries,
        },
      };
    }
    throw new LifecycleRuleError('กรุณาเลือกเลขที่สัญญา RHP ที่ต้องการเชื่อมโยง', 400);
  }

  const targetTx = rhpTransactions.find(
    (t) => t.rhpContractId === rhpContractId && !t.isDeleted && t.transactionStatus !== 'Deleted'
  );
  if (!targetTx) {
    throw new LifecycleRuleError(`ไม่พบเลขที่สัญญา RHP "${rhpContractId}" ในระบบ RHP`, 404);
  }

  const existingLinkIdx = next.rhpLinks.findIndex(
    (l) =>
      l.machineRecordId === machineRecordId &&
      l.rhpContractId === rhpContractId &&
      l.linkStatus !== 'Unlinked'
  );

  const desiredLinkState: MachineRhpLinkEntry['linkStatus'] =
    input.action === 'confirm_link' ? 'Linked' : 'Pending Confirmation';

  if (existingLinkIdx >= 0) {
    const prevLink = next.rhpLinks[existingLinkIdx];
    affectedLink = {
      ...prevLink,
      rhpReviewStatusSnapshot: targetTx.riskControlStatus || prevLink.rhpReviewStatusSnapshot,
      linkStatus: desiredLinkState,
      confirmedBy: input.action === 'confirm_link' ? actor.email : prevLink.confirmedBy,
      confirmedAt: input.action === 'confirm_link' ? nowStr : prevLink.confirmedAt,
      remarks: remarks || prevLink.remarks,
      updatedAt: nowStr,
      updatedBy: actor.email,
    };
    next.rhpLinks[existingLinkIdx] = affectedLink;
  } else {
    const lnkAlloc = allocateNextSequenceId({
      prefix: 'LNK',
      existingIds: next.rhpLinks.map((l) => l.linkId),
      runningNumbers: next.runningNumbers,
      now,
    });
    next.runningNumbers[lnkAlloc.key] = lnkAlloc.nextNumber;

    affectedLink = {
      linkId: lnkAlloc.id,
      machineRecordId: existing.machineRecordId,
      machineSerialNumber: existing.machineSerialNumber,
      rhpContractId: targetTx.rhpContractId,
      originalContractNumber: targetTx.originalContractNumber,
      customerId: targetTx.customerId,
      customerName: targetTx.customerName,
      rhpReviewStatusSnapshot: targetTx.riskControlStatus || 'Pending',
      linkStatus: desiredLinkState,
      confirmedBy: input.action === 'confirm_link' ? actor.email : '',
      confirmedAt: input.action === 'confirm_link' ? nowStr : '',
      remarks,
      createdAt: nowStr,
      createdBy: actor.email,
      updatedAt: nowStr,
      updatedBy: actor.email,
    };
    next.rhpLinks.push(affectedLink);
  }

  // STRICT STATUS ISOLATION: NEVER changes currentMachineStatus or Phase 1 RhpTransaction
  const recomputed = computeMachineLinkStatus(next.rhpLinks, machineRecordId);
  const updatedRecord: MachineRecord = {
    ...existing,
    currentRhpLinkStatus: recomputed,
    updatedAt: nowStr,
    updatedBy: actor.email,
  };
  next.records[idx] = updatedRecord;

  auditEntries.push({
    timestamp: nowStr,
    actor: actor.email,
    targetContractId: `MACHINE:${machineRecordId}`,
    fieldChanged:
      input.action === 'confirm_link'
        ? 'Machine RHP Link Confirmation'
        : 'Machine RHP Link Pending',
    oldValue: prevLinkStatus,
    newValue: `${recomputed} (${targetTx.rhpContractId})`,
    reason:
      remarks ||
      (input.action === 'confirm_link'
        ? `ยืนยันเชื่อมโยงกับสัญญา ${targetTx.rhpContractId}`
        : `บันทึกความสัมพันธ์รอการยืนยันกับสัญญา ${targetTx.rhpContractId}`),
  });

  return {
    nextSnapshot: next,
    record: updatedRecord,
    linkEntry: affectedLink,
    auditEntries,
    delta: {
      upsertRecord: updatedRecord,
      upsertLinks: [affectedLink],
      appendAuditLogs: auditEntries,
    },
  };
}

export function addBranchMasterInSnapshot(params: {
  snapshot: MachineTrackingSnapshot;
  actor: MachineActorContext;
  province: string;
  branchName: string;
  now?: Date;
}): {
  nextSnapshot: MachineTrackingSnapshot;
  branch: BranchMasterEntry;
  auditEntries: AuditLogEntry[];
  delta: MachineSheetWriteDelta;
} {
  const { actor } = params;
  if (!actor.canRegisterMachine) {
    throw new LifecycleRuleError(
      'คุณไม่มีสิทธิ์เพิ่มข้อมูลจังหวัด/สาขา (เฉพาะ Super Admin หรือ Risk Control)',
      403
    );
  }

  const province = String(params.province || '').trim();
  const branchName = String(params.branchName || '').trim();
  if (!province || !branchName) {
    throw new LifecycleRuleError('กรุณาระบุชื่อจังหวัดและชื่อสาขาให้ครบถ้วน', 400);
  }

  const next = cloneMachineTrackingSnapshot(params.snapshot);
  ensureSeededBranches(next);

  const dup = next.branches.find(
    (b) =>
      b.province.trim().toLowerCase() === province.toLowerCase() &&
      b.branchName.trim().toLowerCase() === branchName.toLowerCase()
  );
  if (dup) {
    throw new LifecycleRuleError(`สาขา "${branchName}" ในจังหวัด "${province}" มีอยู่ในระบบแล้ว`, 409);
  }

  const nowStr = formatBangkokTimestamp(params.now ?? new Date());
  let maxNum = 0;
  for (const b of next.branches) {
    const m = /^BRN-(\d+)$/i.exec(b.branchId);
    if (m) maxNum = Math.max(maxNum, Number(m[1]) || 0);
  }
  const branchId = `BRN-${String(maxNum + 1).padStart(3, '0')}`;

  const branch: BranchMasterEntry = {
    branchId,
    province,
    branchName,
    active: true,
    createdAt: nowStr,
    createdBy: actor.email,
    updatedAt: nowStr,
    updatedBy: actor.email,
  };
  next.branches.push(branch);

  const auditEntries: AuditLogEntry[] = [
    {
      timestamp: nowStr,
      actor: actor.email,
      targetContractId: `BRANCH:${branchId}`,
      fieldChanged: 'Branch Master Added',
      oldValue: '-',
      newValue: `${province} / ${branchName}`,
      reason: 'เพิ่มข้อมูลสาขาและจังหวัดสำหรับติดตามเครื่องจักร',
    },
  ];

  return {
    nextSnapshot: next,
    branch,
    auditEntries,
    delta: {
      upsertBranch: branch,
      appendAuditLogs: auditEntries,
    },
  };
}
