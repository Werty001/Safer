/**
 * Spanish (es-AR) e-mail templates (SF-006). Pure functions: they return subject, text and HTML and send nothing.
 * The mail service arrives with SF-003. Text uses voseo and the terms of docs/glossary.md.
 */
export type MailContent = { subject: string; text: string; html: string };

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The logo the admin serves; e-mail clients need an absolute address. */
const logoUrl = () => `${(process.env.ADMIN_URL ?? 'http://localhost:3100').replace(/\/+$/, '')}/brand/logo.png`;

function layout(subject: string, paragraphs: string[], action?: { label: string; url: string }, footer?: string): MailContent {
  const text = [...paragraphs, ...(action ? [`${action.label}: ${action.url}`] : []), ...(footer ? [footer] : []), 'Safer'].join('\n\n');
  const html = [
    '<div style="font-family:system-ui,sans-serif;max-width:560px">',
    `<p><img src="${escapeHtml(logoUrl())}" alt="Safer" height="40" style="height:40px;width:auto;border:0"></p>`,
    ...paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`),
    ...(action ? [`<p><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:10px 18px;background:#1B7F5A;color:#fff;border-radius:6px;text-decoration:none">${escapeHtml(action.label)}</a></p>`] : []),
    ...(footer ? [`<p style="color:#4A5A52;font-size:13px">${escapeHtml(footer)}</p>`] : []),
    '<p style="color:#4A5A52;font-size:13px">Safer</p>',
    '</div>',
  ].join('');
  return { subject, text, html };
}

export function inviteEmail(input: { name?: string | null; companyName: string; url: string; validHours: number }): MailContent {
  return layout(
    `Te invitaron a Safer: ${input.companyName}`,
    [`Hola${input.name ? ` ${input.name}` : ''},`, `Te invitaron a sumarte a ${input.companyName} en Safer. Creá tu contraseña para empezar.`],
    { label: 'Crear contraseña', url: input.url },
    `El enlace es válido por ${input.validHours} horas. Si no esperabas esta invitación, ignorá este correo.`,
  );
}

export function resetPasswordEmail(input: { name?: string | null; url: string; validMinutes: number }): MailContent {
  return layout(
    'Restablecé tu contraseña de Safer',
    [`Hola${input.name ? ` ${input.name}` : ''},`, 'Recibimos un pedido para restablecer tu contraseña.'],
    { label: 'Elegir una contraseña nueva', url: input.url },
    `El enlace funciona una sola vez y vence en ${input.validMinutes} minutos. Si no lo pediste vos, ignorá este correo.`,
  );
}

export function alertEmail(input: { title: string; detail: string; url?: string }): MailContent {
  return layout(`Alerta de Safer: ${input.title}`, [input.title, input.detail], input.url ? { label: 'Ver en Safer', url: input.url } : undefined);
}
