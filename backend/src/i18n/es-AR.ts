/**
 * The one catalogue of API messages (SF-006). Every error response carries a stable `code` and the Spanish
 * `message` listed here. Clients branch on the code, people read the message. Terms follow docs/glossary.md.
 * Add a code here before throwing it: `AppError` only accepts codes of this catalogue.
 */
export const ERRORS = {
  // Generic, produced from the HTTP status when nothing more specific applies.
  VALIDATION_ERROR: 'Los datos enviados no son válidos.',
  UNAUTHORIZED: 'Necesitás iniciar sesión.',
  FORBIDDEN: 'No tenés permiso para hacer esto.',
  NOT_FOUND: 'No encontramos lo que buscás.',
  CONFLICT: 'La operación entra en conflicto con el estado actual.',
  TOO_MANY_REQUESTS: 'Demasiados intentos. Probá de nuevo en unos minutos.',
  INTERNAL_ERROR: 'Ocurrió un error inesperado. Probá de nuevo más tarde.',
  // Organisation (SF-002).
  FIELD_WORK_DATES_INVALID: 'La fecha de fin prevista no puede ser anterior a la fecha de inicio.',
  FIELD_WORK_CLOSED: 'La obra está cerrada y no se puede modificar.',
  GEOJSON_INVALID: 'La ubicación no es válida. Se espera un punto o un polígono en WGS84.',
  FIELD_WORK_ALREADY_CLOSED: 'La obra ya está cerrada.',
  FIELD_WORK_END_BEFORE_START: 'La fecha real de fin no puede ser anterior a la fecha de inicio.',
  PARENT_AREA_INVALID: 'El sector superior no existe en este establecimiento.',
  SITE_INVALID: 'El establecimiento indicado no existe en esta empresa.',
  COMPANY_TAX_ID_DUPLICATE: 'Ya existe una empresa con ese CUIT.',
  TENANT_SINGLE_COMPANY: 'Una cuenta de tipo empresa solo puede tener una empresa.',
  COMPANY_REQUIRED: 'Indicá la empresa con el encabezado X-Company-Id.',
  // Identity (SF-003).
  INVALID_CREDENTIALS: 'El correo o la contraseña no son correctos.',
  ROLE_IS_SYSTEM: 'Los roles del sistema no se pueden editar ni eliminar.',
  CONTRACTOR_TAX_ID_DUPLICATE: 'Ya existe un contratista con ese CUIT.',
  CONTRACTOR_STATUS_UNCHANGED: 'El contratista ya tiene ese estado.',
  // Employees (SF-008).
  CUIL_INVALID: 'El CUIL no es válido. Revisá los 11 dígitos y el dígito verificador.',
  EMPLOYEE_CUIL_DUPLICATE: 'Ya existe un empleado con ese CUIL.',
  EMPLOYEE_TERMINATED: 'El empleado está dado de baja y no se puede modificar.',
  ASSIGNMENT_OVERLAP: 'El empleado ya tiene asignado ese perfil de riesgo.',
  WORKPLACE_TARGET_INVALID: 'Indicá un establecimiento o una obra de esta empresa (solo uno de los dos).',
  DATES_INVALID: 'Las fechas no son válidas: la fecha de fin no puede ser anterior a la de inicio.',
  CONTRACTOR_NOT_FOUND: 'El contratista indicado no existe en esta empresa.',
  IMPORT_FILE_INVALID: 'El archivo está vacío o no es un CSV con encabezado y filas.',
  IMPORT_XLSX_UNSUPPORTED: 'Por ahora solo se aceptan archivos CSV. En Excel usá Guardar como, CSV UTF-8.',
  IMPORT_TOO_MANY_ROWS: 'El archivo tiene más de 5000 filas. Dividilo en partes.',
  IMPORT_COLUMNS_MISSING: 'Faltan columnas obligatorias: cuil, nombre y apellido.',
  IMPORT_CUIL_DUPLICATE_IN_FILE: 'El CUIL está repetido en el archivo.',
  IMPORT_NAME_REQUIRED: 'Faltan el nombre o el apellido.',
  IMPORT_DNI_INVALID: 'El DNI debe tener entre 6 y 9 dígitos.',
  IMPORT_DATE_INVALID: 'La fecha no es válida. Usá AAAA-MM-DD o DD/MM/AAAA.',
  IMPORT_EMAIL_INVALID: 'El correo electrónico no es válido.',
  IMPORT_CUIL_OTHER_SCOPE: 'Ese CUIL ya existe y pertenece a otra empresa o contratista.',
  REASON_REQUIRED: 'Indicá el motivo del cambio.',
  RECORD_NOT_FOUND: 'El registro no existe.',
  RECORD_EXISTS: 'El registro ya existe.',
  RECORD_VOIDED: 'El registro está anulado y no admite más cambios.',
  EVIDENCE_REQUIRED: 'Adjuntá un archivo.',
  EVIDENCE_TYPE_UNSUPPORTED: 'Formato no admitido. Subí una imagen JPEG o PNG, o un PDF.',
  EVIDENCE_TOO_LARGE: 'El archivo supera el máximo de 15 MB.',
  EVIDENCE_INVALID: 'El archivo está dañado o no coincide con su formato.',
  TWO_FACTOR_REQUIRED: 'Ingresá el código de verificación de tu aplicación de autenticación.',
  TWO_FACTOR_INVALID: 'El código de verificación no es correcto.',
  TWO_FACTOR_SETUP_REQUIRED: 'Tu rol exige verificación en dos pasos. Activala para continuar.',
  TWO_FACTOR_NOT_STARTED: 'Primero iniciá la configuración de la verificación en dos pasos.',
  TWO_FACTOR_ALREADY_ENABLED: 'La verificación en dos pasos ya está activada.',
  TWO_FACTOR_MANDATORY: 'Tu rol exige verificación en dos pasos: no se puede desactivar.',
  LINK_INVALID: 'El enlace no es válido o ya venció. Pedí uno nuevo.',
  PASSWORD_WEAK: 'La contraseña debe tener entre 10 y 72 caracteres y no puede ser igual a tu correo.',
  MEMBERSHIP_EXISTS: 'Esa persona ya pertenece a esta empresa.',
  ROLE_INVALID: 'El rol indicado no existe.',
  ROLE_NOT_ASSIGNABLE: 'No podés asignar ese rol.',
  ROLE_IN_USE: 'El rol está asignado a usuarios y no se puede eliminar.',
  ROLE_PERMISSION_ESCALATION: 'No podés otorgar permisos que vos no tenés.',
  ROLE_PERMISSIONS_INVALID: 'Alguno de los permisos indicados no existe.',
  RISK_METHOD_INVALID: 'El método de evaluación no es válido: {detail}.',
  RISK_LEVELS_INVALID: 'Los niveles de riesgo deben cubrir todos los puntajes sin huecos ni superposiciones ({detail}).',
  RISK_FACTORS_INVALID: 'Falta un valor válido para el factor {detail}.',
  RISK_METHOD_BUILTIN: 'Los métodos incluidos no se editan: personalizá una copia.',
  RISK_METHOD_NOT_FOUND: 'No existe ese método de evaluación.',
  SIGNATURE_EMPTY: 'La firma está vacía o es demasiado corta. Volvé a firmar.',
  SIGNATURE_IMAGE_INVALID: 'La imagen de la firma no es válida.',
  SIGNATURE_METHOD_UNSUPPORTED: 'Ese método de firma todavía no está disponible.',
  SIGNATURE_DATE_INVALID: 'La fecha de la firma no es válida.',
  SIGNER_REQUIRED: 'Indicá quién firma.',
  SIGNER_NOT_FOUND: 'No encontramos a la persona que firma.',
  PACK_NOT_FOUND: 'No existe ese paquete de la industria.',
  HAZARD_CODE_DUPLICATE: 'Ya existe un peligro con ese código.',
  HAZARD_CATEGORY_INVALID: 'La categoría indicada no existe.',
  ROLE_NAME_DUPLICATE: 'Ya existe un rol con ese nombre.',
} as const;

export type ErrorCode = keyof typeof ERRORS;

/** Replaces `{name}` placeholders in a catalogue message. */
export function messageFor(code: ErrorCode, params: Record<string, string | number> = {}): string {
  return ERRORS[code].replace(/\{(\w+)\}/g, (whole, key: string) => (key in params ? String(params[key]) : whole));
}
