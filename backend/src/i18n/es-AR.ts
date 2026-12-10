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
} as const;

export type ErrorCode = keyof typeof ERRORS;

/** Replaces `{name}` placeholders in a catalogue message. */
export function messageFor(code: ErrorCode, params: Record<string, string | number> = {}): string {
  return ERRORS[code].replace(/\{(\w+)\}/g, (whole, key: string) => (key in params ? String(params[key]) : whole));
}
