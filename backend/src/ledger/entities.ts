import type { Permission } from '../permissions';

/**
 * The provable entities and who may read their history. A module registers its entity here when it starts writing to
 * the ledger (for example `ppe_issuance` → `ppe.view`). `audit_log.view` reads every entity's history.
 */
export const RECORD_ENTITIES: Record<string, Permission> = {};

export function registerRecordEntity(entity: string, viewPermission: Permission) {
  RECORD_ENTITIES[entity] = viewPermission;
}
