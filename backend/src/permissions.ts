/**
 * Permission keys (SF-003 completes this list). Labels are Spanish and shown in the roles editor.
 * Keep keys in sync with the system roles in the identity migration.
 */
export const PERMISSIONS = [
  { key: 'org.view', label: 'Ver la organización', description: 'Ver empresas, establecimientos, sectores y obras.' },
  { key: 'org.manage', label: 'Gestionar la organización', description: 'Crear y modificar empresas, establecimientos, sectores y obras.' },
] as const;

export type Permission = (typeof PERMISSIONS)[number]['key'];
