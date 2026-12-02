import type {
  AuditLogEntry,
  BranchMasterEntry,
  MachineCondition,
  MachineIntakeType,
  MachineLocationHistoryEntry,
  MachineRecord,
  MachineReturnHistoryEntry,
  MachineRhpLinkEntry,
  MachineStatus,
  MachineStatusHistoryEntry,
  MachineTrackingSnapshot,
  RhpLinkStatus,
  RiskControlReviewStatus,
} from '../types/rhp.ts';
import { formatBangkokTimestamp } from '../utils/rhpCalculator.ts';
import { buildInitialBranchSeedEntries } from '../utils/machineTracking.ts';
import { appendAuditLogsToSheet, getSpreadsheetMetadata, sheetsFetch } from './sheetsService.ts';

export const MACHINE_SHEET_NAMES = {
  RECORDS: 'Machine_Records',
  RETURNS: 'Machine_Return_History',
  LOCATIONS: 'Machine_Location_History',
  RHP_LINKS: 'Machine_RHP_Links',
  STATUS_HISTORY: 'Machine_Status_History',
  BRANCHES: 'Branch_Master',
} as const;

export const MACHINE_RECORD_HEADERS = [
  'Machine Record ID',
  'Machine Serial Number',
  'Machine Model',
  'Brand',
  'Original Contract Number',
  'Customer ID',
  'Customer Name',
  'Current Province',
  'Current Branch',
  'Current Machine Status',
  'Current RHP Link Status',
  'Latest Intake Type',
  'Latest Date Received',
  'Latest Condition',
  'Intake Count',
  'Duplicate Override',
  'Duplicate Override Reason',
  'Remarks',
  'Created At',
  'Created By',
  'Updated At',
  'Updated By',
];

export const MACHINE_RETURN_HEADERS = [
  'Intake ID',
  'Machine Record ID',
  'Machine Serial Number',
  'Customer ID',
  'Customer Name',
  'Original Contract Number',
  'Intake Type',
  'Actual Date Received',
  'Received By',
  'Machine Condition',
  'Province',
  'Branch',
  'Remarks',
  'Is Repeat Return',
  'Created At',
  'Created By',
];

export const MACHINE_LOCATION_HEADERS = [
  'Movement ID',
  'Machine Record ID',
  'Machine Serial Number',
  'From Province',
  'From Branch',
  'To Province',
  'To Branch',
  'Moved At',
  'Movement Reason',
  'Moved By',
  'Received By',
  'Remarks',
  'Correction Of Movement ID',
  'Created At',
  'Created By',
];

export const MACHINE_RHP_LINK_HEADERS = [
  'Link ID',
  'Machine Record ID',
  'Machine Serial Number',
  'RHP Contract ID',
  'Original Contract Number',
  'Customer ID',
  'Customer Name',
  'RHP Review Status Snapshot',
  'Link Status',
  'Confirmed By',
  'Confirmed At',
  'Remarks',
  'Created At',
  'Created By',
  'Updated At',
  'Updated By',
];

export const MACHINE_STATUS_HEADERS = [
  'Status History ID',
  'Machine Record ID',
  'Machine Serial Number',
  'Old Status',
  'New Status',
  'Reason',
  'Changed At',
  'Changed By',
  'Changed By Role',
];

export const BRANCH_MASTER_HEADERS = [
  'Branch ID',
  'Province',
  'Branch Name',
  'Active',
  'Created At',
  'Created By',
  'Updated At',
  'Updated By',
];

const HEADER_MAP: Record<string, string[]> = {
  [MACHINE_SHEET_NAMES.RECORDS]: MACHINE_RECORD_HEADERS,
  [MACHINE_SHEET_NAMES.RETURNS]: MACHINE_RETURN_HEADERS,
  [MACHINE_SHEET_NAMES.LOCATIONS]: MACHINE_LOCATION_HEADERS,
  [MACHINE_SHEET_NAMES.RHP_LINKS]: MACHINE_RHP_LINK_HEADERS,
  [MACHINE_SHEET_NAMES.STATUS_HISTORY]: MACHINE_STATUS_HEADERS,
  [MACHINE_SHEET_NAMES.BRANCHES]: BRANCH_MASTER_HEADERS,
};

function toMachineRecordRow(rec: MachineRecord): Array<string | number> {
  return [
    rec.machineRecordId,
    rec.machineSerialNumber,
    rec.machineModel,
    rec.brand,
    rec.originalContractNumber,
    rec.customerId,
    rec.customerName,
    rec.currentProvince,
    rec.currentBranch,
    rec.currentMachineStatus,
    rec.currentRhpLinkStatus,
    rec.latestIntakeType,
    rec.latestDateReceived,
    rec.latestCondition,
    rec.intakeCount,
    rec.duplicateOverride ? 'TRUE' : 'FALSE',
    rec.duplicateOverrideReason || '',
    rec.remarks || '',
    rec.createdAt,
    rec.createdBy,
    rec.updatedAt,
    rec.updatedBy,
  ];
}

function toMachineReturnRow(item: MachineReturnHistoryEntry): Array<string | number> {
  return [
    item.intakeId,
    item.machineRecordId,
    item.machineSerialNumber,
    item.customerId,
    item.customerName,
    item.originalContractNumber,
    item.intakeType,
    item.actualDateReceived,
    item.receivedBy,
    item.machineCondition,
    item.province,
    item.branch,
    item.remarks || '',
    item.isRepeatReturn ? 'TRUE' : 'FALSE',
    item.createdAt,
    item.createdBy,
  ];
}

function toMachineLocationRow(item: MachineLocationHistoryEntry): Array<string | number> {
  return [
    item.movementId,
    item.machineRecordId,
    item.machineSerialNumber,
    item.fromProvince,
    item.fromBranch,
    item.toProvince,
    item.toBranch,
    item.movedAt,
    item.movementReason,
    item.movedBy,
    item.receivedBy,
    item.remarks || '',
    item.correctionOfMovementId || '',
    item.createdAt,
    item.createdBy,
  ];
}

function toMachineRhpLinkRow(item: MachineRhpLinkEntry): Array<string | number> {
  return [
    item.linkId,
    item.machineRecordId,
    item.machineSerialNumber,
    item.rhpContractId,
    item.originalContractNumber,
    item.customerId,
    item.customerName,
    item.rhpReviewStatusSnapshot,
    item.linkStatus,
    item.confirmedBy || '',
    item.confirmedAt || '',
    item.remarks || '',
    item.createdAt,
    item.createdBy,
    item.updatedAt,
    item.updatedBy,
  ];
}

function toMachineStatusRow(item: MachineStatusHistoryEntry): Array<string | number> {
  return [
    item.statusHistoryId,
    item.machineRecordId,
    item.machineSerialNumber,
    item.oldStatus,
    item.newStatus,
    item.reason,
    item.changedAt,
    item.changedBy,
    item.changedByRole,
  ];
}

function toBranchMasterRow(item: BranchMasterEntry): Array<string | number> {
  return [
    item.branchId,
    item.province,
    item.branchName,
    item.active ? 'TRUE' : 'FALSE',
    item.createdAt,
    item.createdBy,
    item.updatedAt,
    item.updatedBy,
  ];
}

export async function ensureMachineWorksheetsAndHeaders(
  accessToken: string,
  spreadsheetId: string,
  actorEmail: string,
  seedBranches?: BranchMasterEntry[]
): Promise<void> {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const existingTitles = new Set(meta.sheets.map((s) => s.properties.title));
  const requiredTabs = Object.values(MACHINE_SHEET_NAMES);
  const missingTabs = requiredTabs.filter((t) => !existingTitles.has(t));

  if (missingTabs.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map((title) => ({
            addSheet: {
              properties: { title, gridProperties: { frozenRowCount: 1 } },
            },
          })),
        }),
      }
    );
  }

  const updatedMeta = missingTabs.length > 0 ? await getSpreadsheetMetadata(accessToken, spreadsheetId) : meta;

  const ranges = requiredTabs.map((t) => `ranges=${encodeURIComponent(`${t}!A1:Z1`)}`).join('&');
  const batchGet = await sheetsFetch<{
    valueRanges?: Array<{ range: string; values?: string[][] }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${ranges}`,
    accessToken
  );

  const valueUpdates: Array<{ range: string; values: unknown[][] }> = [];
  const formatRequests: unknown[] = [];

  for (let i = 0; i < requiredTabs.length; i++) {
    const tab = requiredTabs[i];
    const existingRow = batchGet.valueRanges?.[i]?.values?.[0];
    const expected = HEADER_MAP[tab];
    if (!existingRow || existingRow.length < expected.length) {
      valueUpdates.push({
        range: `${tab}!A1`,
        values: [expected],
      });
      const sheetObj = updatedMeta.sheets.find((s) => s.properties.title === tab);
      if (sheetObj) {
        formatRequests.push({
          repeatCell: {
            range: {
              sheetId: sheetObj.properties.sheetId,
              startRowIndex: 0,
              endRowIndex: 1,
            },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0.059, green: 0.161, blue: 0.259 },
                textFormat: {
                  foregroundColor: { red: 1, green: 1, blue: 1 },
                  bold: true,
                },
              },
            },
            fields: 'userEnteredFormat(backgroundColor,textFormat)',
          },
        });
      }
    }
  }

  // Seed Branch_Master only if empty
  const branchRead = await sheetsFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`${MACHINE_SHEET_NAMES.BRANCHES}!A2:H5`)}`,
    accessToken
  );

  if (!branchRead.values || branchRead.values.length === 0) {
    const seeds =
      seedBranches && seedBranches.length > 0
        ? seedBranches
        : buildInitialBranchSeedEntries(formatBangkokTimestamp(), actorEmail);
    valueUpdates.push({
      range: `${MACHINE_SHEET_NAMES.BRANCHES}!A2`,
      values: seeds.map(toBranchMasterRow),
    });
  }

  if (valueUpdates.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: valueUpdates,
        }),
      }
    );
  }

  if (formatRequests.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests: formatRequests }),
      }
    );
  }
}

export async function readMachineTrackingFromSheets(
  accessToken: string,
  spreadsheetId: string
): Promise<Omit<MachineTrackingSnapshot, 'runningNumbers'>> {
  const ranges = [
    `${MACHINE_SHEET_NAMES.RECORDS}!A2:V`,
    `${MACHINE_SHEET_NAMES.RETURNS}!A2:P`,
    `${MACHINE_SHEET_NAMES.LOCATIONS}!A2:O`,
    `${MACHINE_SHEET_NAMES.RHP_LINKS}!A2:P`,
    `${MACHINE_SHEET_NAMES.STATUS_HISTORY}!A2:I`,
    `${MACHINE_SHEET_NAMES.BRANCHES}!A2:H`,
  ]
    .map((r) => `ranges=${encodeURIComponent(r)}`)
    .join('&');

  const data = await sheetsFetch<{
    valueRanges?: Array<{ values?: string[][] }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${ranges}`,
    accessToken
  );

  const recRows = data.valueRanges?.[0]?.values || [];
  const retRows = data.valueRanges?.[1]?.values || [];
  const locRows = data.valueRanges?.[2]?.values || [];
  const linkRows = data.valueRanges?.[3]?.values || [];
  const statusRows = data.valueRanges?.[4]?.values || [];
  const branchRows = data.valueRanges?.[5]?.values || [];

  const records: MachineRecord[] = recRows
    .filter((r) => r[0] && r[1])
    .map((r) => ({
      machineRecordId: String(r[0] || '').trim(),
      machineSerialNumber: String(r[1] || '').trim(),
      machineModel: String(r[2] || '').trim(),
      brand: String(r[3] || '').trim(),
      originalContractNumber: String(r[4] || '').trim(),
      customerId: String(r[5] || '').trim(),
      customerName: String(r[6] || '').trim(),
      currentProvince: String(r[7] || '').trim(),
      currentBranch: String(r[8] || '').trim(),
      currentMachineStatus: (r[9] || 'Received') as MachineStatus,
      currentRhpLinkStatus: (r[10] || 'Not Linked') as RhpLinkStatus,
      latestIntakeType: (r[11] || 'Repossessed due to Payment Default') as MachineIntakeType,
      latestDateReceived: String(r[12] || '').trim(),
      latestCondition: (r[13] || 'Pending Inspection') as MachineCondition,
      intakeCount: Math.max(1, Number(r[14]) || 1),
      duplicateOverride: String(r[15] || '').trim().toUpperCase() === 'TRUE',
      duplicateOverrideReason: String(r[16] || '').trim() || undefined,
      remarks: String(r[17] || '').trim(),
      createdAt: String(r[18] || '').trim(),
      createdBy: String(r[19] || '').trim(),
      updatedAt: String(r[20] || '').trim(),
      updatedBy: String(r[21] || '').trim(),
    }));

  const returnHistory: MachineReturnHistoryEntry[] = retRows
    .filter((r) => r[0] && r[1])
    .map((r) => ({
      intakeId: String(r[0] || '').trim(),
      machineRecordId: String(r[1] || '').trim(),
      machineSerialNumber: String(r[2] || '').trim(),
      customerId: String(r[3] || '').trim(),
      customerName: String(r[4] || '').trim(),
      originalContractNumber: String(r[5] || '').trim(),
      intakeType: (r[6] || 'Repossessed due to Payment Default') as MachineIntakeType,
      actualDateReceived: String(r[7] || '').trim(),
      receivedBy: String(r[8] || '').trim(),
      machineCondition: (r[9] || 'Pending Inspection') as MachineCondition,
      province: String(r[10] || '').trim(),
      branch: String(r[11] || '').trim(),
      remarks: String(r[12] || '').trim(),
      isRepeatReturn: String(r[13] || '').trim().toUpperCase() === 'TRUE',
      createdAt: String(r[14] || '').trim(),
      createdBy: String(r[15] || '').trim(),
    }));

  const locationHistory: MachineLocationHistoryEntry[] = locRows
    .filter((r) => r[0] && r[1])
    .map((r) => ({
      movementId: String(r[0] || '').trim(),
      machineRecordId: String(r[1] || '').trim(),
      machineSerialNumber: String(r[2] || '').trim(),
      fromProvince: String(r[3] || '').trim(),
      fromBranch: String(r[4] || '').trim(),
      toProvince: String(r[5] || '').trim(),
      toBranch: String(r[6] || '').trim(),
      movedAt: String(r[7] || '').trim(),
      movementReason: String(r[8] || '').trim(),
      movedBy: String(r[9] || '').trim(),
      receivedBy: String(r[10] || '').trim(),
      remarks: String(r[11] || '').trim(),
      correctionOfMovementId: String(r[12] || '').trim() || undefined,
      createdAt: String(r[13] || '').trim(),
      createdBy: String(r[14] || '').trim(),
    }));

  const rhpLinks: MachineRhpLinkEntry[] = linkRows
    .filter((r) => r[0] && r[1])
    .map((r) => ({
      linkId: String(r[0] || '').trim(),
      machineRecordId: String(r[1] || '').trim(),
      machineSerialNumber: String(r[2] || '').trim(),
      rhpContractId: String(r[3] || '').trim(),
      originalContractNumber: String(r[4] || '').trim(),
      customerId: String(r[5] || '').trim(),
      customerName: String(r[6] || '').trim(),
      rhpReviewStatusSnapshot: (r[7] || 'Pending') as RiskControlReviewStatus,
      linkStatus: (r[8] || 'Pending Confirmation') as MachineRhpLinkEntry['linkStatus'],
      confirmedBy: String(r[9] || '').trim(),
      confirmedAt: String(r[10] || '').trim(),
      remarks: String(r[11] || '').trim(),
      createdAt: String(r[12] || '').trim(),
      createdBy: String(r[13] || '').trim(),
      updatedAt: String(r[14] || '').trim(),
      updatedBy: String(r[15] || '').trim(),
    }));

  const statusHistory: MachineStatusHistoryEntry[] = statusRows
    .filter((r) => r[0] && r[1])
    .map((r) => ({
      statusHistoryId: String(r[0] || '').trim(),
      machineRecordId: String(r[1] || '').trim(),
      machineSerialNumber: String(r[2] || '').trim(),
      oldStatus: (r[3] || 'New') as MachineStatus | 'New',
      newStatus: (r[4] || 'Received') as MachineStatus,
      reason: String(r[5] || '').trim(),
      changedAt: String(r[6] || '').trim(),
      changedBy: String(r[7] || '').trim(),
      changedByRole: String(r[8] || '').trim(),
    }));

  const branches: BranchMasterEntry[] = branchRows
    .filter((r) => r[0] && r[1] && r[2])
    .map((r) => ({
      branchId: String(r[0] || '').trim(),
      province: String(r[1] || '').trim(),
      branchName: String(r[2] || '').trim(),
      active: String(r[3] || 'TRUE').trim().toUpperCase() !== 'FALSE',
      createdAt: String(r[4] || '').trim(),
      createdBy: String(r[5] || '').trim(),
      updatedAt: String(r[6] || '').trim(),
      updatedBy: String(r[7] || '').trim(),
    }));

  return {
    records,
    returnHistory,
    locationHistory,
    rhpLinks,
    statusHistory,
    branches,
  };
}

export interface MachineSheetWriteDelta {
  upsertRecord?: MachineRecord;
  appendReturns?: MachineReturnHistoryEntry[];
  appendLocations?: MachineLocationHistoryEntry[];
  upsertLinks?: MachineRhpLinkEntry[];
  appendStatuses?: MachineStatusHistoryEntry[];
  upsertBranch?: BranchMasterEntry;
  appendAuditLogs?: AuditLogEntry[];
}

/**
 * Persists Phase 2 multi-worksheet updates with pre-write row snapshot tracking
 * and best-effort compensating rollback if any Google Sheets request fails mid-flight.
 * (Google Sheets REST API does not provide native ACID transactions.)
 */
export async function applyMachineDeltaToSheetsWithRollback(
  accessToken: string,
  spreadsheetId: string,
  actorEmail: string,
  delta: MachineSheetWriteDelta,
  seedBranches?: BranchMasterEntry[]
): Promise<void> {
  await ensureMachineWorksheetsAndHeaders(accessToken, spreadsheetId, actorEmail, seedBranches);

  const existingRanges = [
    `${MACHINE_SHEET_NAMES.RECORDS}!A2:V`,
    `${MACHINE_SHEET_NAMES.RETURNS}!A2:P`,
    `${MACHINE_SHEET_NAMES.LOCATIONS}!A2:O`,
    `${MACHINE_SHEET_NAMES.RHP_LINKS}!A2:P`,
    `${MACHINE_SHEET_NAMES.STATUS_HISTORY}!A2:I`,
    `${MACHINE_SHEET_NAMES.BRANCHES}!A2:H`,
  ]
    .map((r) => `ranges=${encodeURIComponent(r)}`)
    .join('&');

  const preRead = await sheetsFetch<{
    valueRanges?: Array<{ values?: string[][] }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${existingRanges}`,
    accessToken
  );

  const preRecords = preRead.valueRanges?.[0]?.values || [];
  const preReturnsCount = (preRead.valueRanges?.[1]?.values || []).length;
  const preLocationsCount = (preRead.valueRanges?.[2]?.values || []).length;
  const preLinks = preRead.valueRanges?.[3]?.values || [];
  const preStatusCount = (preRead.valueRanges?.[4]?.values || []).length;
  const preBranches = preRead.valueRanges?.[5]?.values || [];

  const rollbackActions: Array<() => Promise<void>> = [];

  try {
    // 1. Upsert Machine_Records (PUT existing row or append)
    if (delta.upsertRecord) {
      const targetId = delta.upsertRecord.machineRecordId;
      const idx = preRecords.findIndex((r) => String(r[0] || '').trim() === targetId);
      if (idx >= 0) {
        const sheetRow = idx + 2;
        const prevRow = [...preRecords[idx]];
        await sheetsFetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
            spreadsheetId
          )}/values/${encodeURIComponent(
            `${MACHINE_SHEET_NAMES.RECORDS}!A${sheetRow}:V${sheetRow}`
          )}?valueInputOption=USER_ENTERED`,
          accessToken,
          {
            method: 'PUT',
            body: JSON.stringify({ values: [toMachineRecordRow(delta.upsertRecord)] }),
          }
        );
        rollbackActions.push(async () => {
          await sheetsFetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
              spreadsheetId
            )}/values/${encodeURIComponent(
              `${MACHINE_SHEET_NAMES.RECORDS}!A${sheetRow}:V${sheetRow}`
            )}?valueInputOption=USER_ENTERED`,
            accessToken,
            {
              method: 'PUT',
              body: JSON.stringify({ values: [prevRow] }),
            }
          );
        });
      } else {
        const appendedRowNumber = preRecords.length + 2;
        await sheetsFetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
            spreadsheetId
          )}/values/${encodeURIComponent(
            `${MACHINE_SHEET_NAMES.RECORDS}!A:V`
          )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
          accessToken,
          {
            method: 'POST',
            body: JSON.stringify({ values: [toMachineRecordRow(delta.upsertRecord)] }),
          }
        );
        rollbackActions.push(async () => {
          await sheetsFetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
              spreadsheetId
            )}/values/${encodeURIComponent(
              `${MACHINE_SHEET_NAMES.RECORDS}!A${appendedRowNumber}:V${appendedRowNumber}`
            )}:clear`,
            accessToken,
            { method: 'POST', body: JSON.stringify({}) }
          );
        });
      }
    }

    // 2. Append Machine_Return_History (strictly append-only)
    if (delta.appendReturns && delta.appendReturns.length > 0) {
      const startRow = preReturnsCount + 2;
      const endRow = startRow + delta.appendReturns.length - 1;
      await sheetsFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}/values/${encodeURIComponent(
          `${MACHINE_SHEET_NAMES.RETURNS}!A:P`
        )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ values: delta.appendReturns.map(toMachineReturnRow) }),
        }
      );
      rollbackActions.push(async () => {
        await sheetsFetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
            spreadsheetId
          )}/values/${encodeURIComponent(
            `${MACHINE_SHEET_NAMES.RETURNS}!A${startRow}:P${endRow}`
          )}:clear`,
          accessToken,
          { method: 'POST', body: JSON.stringify({}) }
        );
      });
    }

    // 3. Append Machine_Location_History (strictly append-only)
    if (delta.appendLocations && delta.appendLocations.length > 0) {
      const startRow = preLocationsCount + 2;
      const endRow = startRow + delta.appendLocations.length - 1;
      await sheetsFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}/values/${encodeURIComponent(
          `${MACHINE_SHEET_NAMES.LOCATIONS}!A:O`
        )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ values: delta.appendLocations.map(toMachineLocationRow) }),
        }
      );
      rollbackActions.push(async () => {
        await sheetsFetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
            spreadsheetId
          )}/values/${encodeURIComponent(
            `${MACHINE_SHEET_NAMES.LOCATIONS}!A${startRow}:O${endRow}`
          )}:clear`,
          accessToken,
          { method: 'POST', body: JSON.stringify({}) }
        );
      });
    }

    // 4. Upsert Machine_RHP_Links
    if (delta.upsertLinks && delta.upsertLinks.length > 0) {
      let nextAppendRow = preLinks.length + 2;
      for (const link of delta.upsertLinks) {
        const idx = preLinks.findIndex((r) => String(r[0] || '').trim() === link.linkId);
        if (idx >= 0) {
          const sheetRow = idx + 2;
          const prevRow = [...preLinks[idx]];
          await sheetsFetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
              spreadsheetId
            )}/values/${encodeURIComponent(
              `${MACHINE_SHEET_NAMES.RHP_LINKS}!A${sheetRow}:P${sheetRow}`
            )}?valueInputOption=USER_ENTERED`,
            accessToken,
            {
              method: 'PUT',
              body: JSON.stringify({ values: [toMachineRhpLinkRow(link)] }),
            }
          );
          rollbackActions.push(async () => {
            await sheetsFetch(
              `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
                spreadsheetId
              )}/values/${encodeURIComponent(
                `${MACHINE_SHEET_NAMES.RHP_LINKS}!A${sheetRow}:P${sheetRow}`
              )}?valueInputOption=USER_ENTERED`,
              accessToken,
              {
                method: 'PUT',
                body: JSON.stringify({ values: [prevRow] }),
              }
            );
          });
        } else {
          const appendedRowNumber = nextAppendRow;
          nextAppendRow += 1;
          await sheetsFetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
              spreadsheetId
            )}/values/${encodeURIComponent(
              `${MACHINE_SHEET_NAMES.RHP_LINKS}!A:P`
            )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
            accessToken,
            {
              method: 'POST',
              body: JSON.stringify({ values: [toMachineRhpLinkRow(link)] }),
            }
          );
          rollbackActions.push(async () => {
            await sheetsFetch(
              `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
                spreadsheetId
              )}/values/${encodeURIComponent(
                `${MACHINE_SHEET_NAMES.RHP_LINKS}!A${appendedRowNumber}:P${appendedRowNumber}`
              )}:clear`,
              accessToken,
              { method: 'POST', body: JSON.stringify({}) }
            );
          });
        }
      }
    }

    // 5. Append Machine_Status_History (strictly append-only)
    if (delta.appendStatuses && delta.appendStatuses.length > 0) {
      const startRow = preStatusCount + 2;
      const endRow = startRow + delta.appendStatuses.length - 1;
      await sheetsFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}/values/${encodeURIComponent(
          `${MACHINE_SHEET_NAMES.STATUS_HISTORY}!A:I`
        )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ values: delta.appendStatuses.map(toMachineStatusRow) }),
        }
      );
      rollbackActions.push(async () => {
        await sheetsFetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
            spreadsheetId
          )}/values/${encodeURIComponent(
            `${MACHINE_SHEET_NAMES.STATUS_HISTORY}!A${startRow}:I${endRow}`
          )}:clear`,
          accessToken,
          { method: 'POST', body: JSON.stringify({}) }
        );
      });
    }

    // 6. Upsert Branch_Master
    if (delta.upsertBranch) {
      const idx = preBranches.findIndex(
        (r) => String(r[0] || '').trim() === delta.upsertBranch!.branchId
      );
      if (idx >= 0) {
        const sheetRow = idx + 2;
        const prevRow = [...preBranches[idx]];
        await sheetsFetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
            spreadsheetId
          )}/values/${encodeURIComponent(
            `${MACHINE_SHEET_NAMES.BRANCHES}!A${sheetRow}:H${sheetRow}`
          )}?valueInputOption=USER_ENTERED`,
          accessToken,
          {
            method: 'PUT',
            body: JSON.stringify({ values: [toBranchMasterRow(delta.upsertBranch)] }),
          }
        );
        rollbackActions.push(async () => {
          await sheetsFetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
              spreadsheetId
            )}/values/${encodeURIComponent(
              `${MACHINE_SHEET_NAMES.BRANCHES}!A${sheetRow}:H${sheetRow}`
            )}?valueInputOption=USER_ENTERED`,
            accessToken,
            {
              method: 'PUT',
              body: JSON.stringify({ values: [prevRow] }),
            }
          );
        });
      } else {
        const appendedRowNumber = preBranches.length + 2;
        await sheetsFetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
            spreadsheetId
          )}/values/${encodeURIComponent(
            `${MACHINE_SHEET_NAMES.BRANCHES}!A:H`
          )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
          accessToken,
          {
            method: 'POST',
            body: JSON.stringify({ values: [toBranchMasterRow(delta.upsertBranch)] }),
          }
        );
        rollbackActions.push(async () => {
          await sheetsFetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
              spreadsheetId
            )}/values/${encodeURIComponent(
              `${MACHINE_SHEET_NAMES.BRANCHES}!A${appendedRowNumber}:H${appendedRowNumber}`
            )}:clear`,
            accessToken,
            { method: 'POST', body: JSON.stringify({}) }
          );
        });
      }
    }

    // 7. Append Audit_Log
    if (delta.appendAuditLogs && delta.appendAuditLogs.length > 0) {
      await appendAuditLogsToSheet(accessToken, spreadsheetId, delta.appendAuditLogs);
    }
  } catch (err) {
    // Best-effort compensating rollback in reverse order so Google Sheets doesn't keep half-written state
    for (let i = rollbackActions.length - 1; i >= 0; i--) {
      try {
        await rollbackActions[i]();
      } catch {
        // Best effort compensation
      }
    }
    throw err;
  }
}

export async function syncFullMachineSnapshotToSheets(
  accessToken: string,
  spreadsheetId: string,
  snapshot: MachineTrackingSnapshot,
  actorEmail: string
): Promise<void> {
  await ensureMachineWorksheetsAndHeaders(accessToken, spreadsheetId, actorEmail, snapshot.branches);
  const existing = await readMachineTrackingFromSheets(accessToken, spreadsheetId);

  const existingRecIds = new Set(existing.records.map((r) => r.machineRecordId));
  const missingRecords = snapshot.records.filter((r) => !existingRecIds.has(r.machineRecordId));
  if (missingRecords.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(
        `${MACHINE_SHEET_NAMES.RECORDS}!A:V`
      )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ values: missingRecords.map(toMachineRecordRow) }),
      }
    );
  }

  const existingRetIds = new Set(existing.returnHistory.map((r) => r.intakeId));
  const missingReturns = snapshot.returnHistory.filter((r) => !existingRetIds.has(r.intakeId));
  if (missingReturns.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(
        `${MACHINE_SHEET_NAMES.RETURNS}!A:P`
      )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ values: missingReturns.map(toMachineReturnRow) }),
      }
    );
  }

  const existingLocIds = new Set(existing.locationHistory.map((r) => r.movementId));
  const missingLocs = snapshot.locationHistory.filter((r) => !existingLocIds.has(r.movementId));
  if (missingLocs.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(
        `${MACHINE_SHEET_NAMES.LOCATIONS}!A:O`
      )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ values: missingLocs.map(toMachineLocationRow) }),
      }
    );
  }

  const existingLinkIds = new Set(existing.rhpLinks.map((r) => r.linkId));
  const missingLinks = snapshot.rhpLinks.filter((r) => !existingLinkIds.has(r.linkId));
  if (missingLinks.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(
        `${MACHINE_SHEET_NAMES.RHP_LINKS}!A:P`
      )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ values: missingLinks.map(toMachineRhpLinkRow) }),
      }
    );
  }

  const existingStatusIds = new Set(existing.statusHistory.map((r) => r.statusHistoryId));
  const missingStatuses = snapshot.statusHistory.filter(
    (r) => !existingStatusIds.has(r.statusHistoryId)
  );
  if (missingStatuses.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(
        `${MACHINE_SHEET_NAMES.STATUS_HISTORY}!A:I`
      )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ values: missingStatuses.map(toMachineStatusRow) }),
      }
    );
  }
}
