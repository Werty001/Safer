/**
 * Permission keys (SF-003): key, Spanish label and description for the roles editor. Checked by `@RequirePermission`.
 * Keep the system roles below and the seed in db/migrations/003_identity.sql in step: `roles.spec.ts` fails if they differ.
 */
export const PERMISSIONS = [
  { key: 'org.view', module: 'Organización', label: 'Ver la organización', description: 'Ver empresas, establecimientos, sectores y obras.' },
  { key: 'org.manage', module: 'Organización', label: 'Gestionar la organización', description: 'Crear y modificar empresas, establecimientos, sectores y obras.' },
  { key: 'users.view', module: 'Usuarios', label: 'Ver usuarios', description: 'Ver los usuarios de la empresa y sus roles.' },
  { key: 'users.manage', module: 'Usuarios', label: 'Gestionar usuarios', description: 'Invitar usuarios y cambiar sus roles.' },
  { key: 'roles.manage', module: 'Usuarios', label: 'Gestionar roles', description: 'Crear y editar roles personalizados.' },
  { key: 'risks.view', module: 'Riesgos', label: 'Ver riesgos', description: 'Ver el mapa de riesgos y los perfiles de riesgo.' },
  { key: 'risks.manage', module: 'Riesgos', label: 'Gestionar riesgos', description: 'Crear y modificar evaluaciones, perfiles y controles de riesgo.' },
  { key: 'employees.view', module: 'Empleados', label: 'Ver empleados', description: 'Ver la ficha de los empleados.' },
  { key: 'employees.manage', module: 'Empleados', label: 'Gestionar empleados', description: 'Dar de alta y modificar empleados.' },
  { key: 'training.view', module: 'Capacitación', label: 'Ver capacitaciones', description: 'Ver capacitaciones y su cumplimiento.' },
  { key: 'training.manage', module: 'Capacitación', label: 'Gestionar capacitaciones', description: 'Crear y planificar capacitaciones.' },
  { key: 'training.deliver', module: 'Capacitación', label: 'Dictar capacitaciones', description: 'Registrar la asistencia y firmar como instructor.' },
  { key: 'ppe.view', module: 'EPP', label: 'Ver EPP', description: 'Ver el catálogo y las entregas de EPP.' },
  { key: 'ppe.manage', module: 'EPP', label: 'Gestionar EPP', description: 'Administrar el catálogo y el stock de EPP.' },
  { key: 'ppe.issue', module: 'EPP', label: 'Entregar EPP', description: 'Registrar la entrega de EPP y firmar la constancia.' },
  { key: 'tools.view', module: 'Herramientas', label: 'Ver herramientas', description: 'Ver herramientas y su asignación.' },
  { key: 'tools.manage', module: 'Herramientas', label: 'Gestionar herramientas', description: 'Administrar herramientas e inspecciones.' },
  { key: 'audits.view', module: 'Auditorías', label: 'Ver auditorías', description: 'Ver auditorías y sus resultados.' },
  { key: 'audits.run', module: 'Auditorías', label: 'Realizar auditorías', description: 'Ejecutar auditorías en campo y registrar hallazgos.' },
  { key: 'audits.manage', module: 'Auditorías', label: 'Gestionar auditorías', description: 'Crear listas de verificación y planificar auditorías.' },
  { key: 'actions.view', module: 'Acciones', label: 'Ver acciones correctivas', description: 'Ver hallazgos y acciones correctivas.' },
  { key: 'actions.manage', module: 'Acciones', label: 'Gestionar acciones correctivas', description: 'Asignar, actualizar y cerrar acciones correctivas.' },
  { key: 'documents.view', module: 'Documentos', label: 'Ver documentos', description: 'Ver constancias, permisos y certificados emitidos.' },
  { key: 'documents.issue', module: 'Documentos', label: 'Emitir documentos', description: 'Emitir constancias, permisos de trabajo y certificados.' },
  { key: 'legal.view', module: 'Legal', label: 'Ver obligaciones legales', description: 'Ver el paquete legal y las obligaciones.' },
  { key: 'legal.manage', module: 'Legal', label: 'Gestionar obligaciones legales', description: 'Administrar paquetes legales y obligaciones.' },
  { key: 'dashboards.view', module: 'Tableros', label: 'Ver tableros', description: 'Ver tableros de cumplimiento e informes.' },
  { key: 'audit_log.view', module: 'Registro', label: 'Ver el registro de auditoría', description: 'Consultar el registro de cambios.' },
  { key: 'contractors.view', module: 'Contratistas', label: 'Ver contratistas', description: 'Ver contratistas y su documentación.' },
  { key: 'contractors.manage', module: 'Contratistas', label: 'Gestionar contratistas', description: 'Dar de alta contratistas y gestionar su personal.' },
  { key: 'self.view', module: 'Autogestión', label: 'Ver lo propio', description: 'Ver las propias obligaciones, constancias y capacitaciones.' },
  { key: 'self.sign', module: 'Autogestión', label: 'Firmar lo propio', description: 'Firmar las propias constancias y capacitaciones.' },
] as const;

export type Permission = (typeof PERMISSIONS)[number]['key'];
export const ALL_PERMISSIONS: Permission[] = PERMISSIONS.map((p) => p.key);
export const isPermission = (value: unknown): value is Permission => ALL_PERMISSIONS.includes(value as Permission);

const views = ALL_PERMISSIONS.filter((k) => k.endsWith('.view') && k !== 'audit_log.view');

/** System roles (SF-003). The migration seeds exactly these; `roles.spec.ts` checks it. */
export const SYSTEM_ROLES: Record<string, { name: string; permissions: Permission[] }> = {
  platform_admin: { name: 'Administrador de plataforma', permissions: [...ALL_PERMISSIONS] },
  hse_manager: { name: 'Responsable HSE', permissions: [...ALL_PERMISSIONS] },
  auditor: {
    name: 'Auditor',
    permissions: ['org.view', 'risks.view', 'employees.view', 'ppe.view', 'tools.view', 'training.view', 'documents.view', 'legal.view', 'dashboards.view', 'audits.view', 'audits.run', 'actions.view', 'self.view', 'self.sign'],
  },
  supervisor: {
    name: 'Supervisor',
    permissions: ['org.view', 'risks.view', 'employees.view', 'training.view', 'training.deliver', 'ppe.view', 'ppe.issue', 'tools.view', 'audits.view', 'actions.view', 'actions.manage', 'documents.view', 'self.view', 'self.sign'],
  },
  worker: { name: 'Trabajador', permissions: ['self.view', 'self.sign'] },
  contractor_admin: { name: 'Administrador contratista', permissions: ['contractors.view', 'employees.view', 'employees.manage', 'self.view', 'self.sign'] },
  viewer: { name: 'Consulta', permissions: views },
};
export const HSE_MANAGER = 'hse_manager';
