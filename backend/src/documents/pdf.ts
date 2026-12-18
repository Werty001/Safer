import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** A4 PDF rendering with pdfmake (no browser needed: see docs/adr/0005-pdf.md). */
export type PdfMeta = { companyName: string; kindLabel: string; code: string; url: string; version: number; issuedAt: Date; contentHash: string; brandColor: string };
export type PdfSection = { heading?: string; rows?: [string, string][]; paragraphs?: string[] };
export type PdfBody = { title: string; sections: PdfSection[] };

/** Resolved from the working directory (the backend folder, in development and in the container), so it loads the same way as CommonJS or ESM. */
const require_ = createRequire(join(process.cwd(), 'noop.js'));
type PdfMake = {
  addFonts: (fonts: Record<string, Record<string, string>>) => void;
  setUrlAccessPolicy: (fn: (url: string) => boolean) => void;
  setLocalAccessPolicy: (fn: (path: string) => boolean) => void;
  createPdf: (doc: unknown) => { getBuffer: () => Promise<Buffer> };
};
let pdfmake: PdfMake | null = null;

function engine(): PdfMake {
  if (pdfmake) return pdfmake;
  const lib = require_('pdfmake') as PdfMake;
  const fonts = join(dirname(require_.resolve('pdfmake/package.json')), 'fonts', 'Roboto');
  lib.setUrlAccessPolicy(() => false);
  lib.setLocalAccessPolicy((p) => p.startsWith(fonts));
  lib.addFonts({ Roboto: { normal: join(fonts, 'Roboto-Regular.ttf'), bold: join(fonts, 'Roboto-Medium.ttf'), italics: join(fonts, 'Roboto-Italic.ttf'), bolditalics: join(fonts, 'Roboto-MediumItalic.ttf') } });
  pdfmake = lib;
  return lib;
}

const formatDate = (d: Date) => new Intl.DateTimeFormat('es-AR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' }).format(d);

/** The footer carries the verification URL, its QR, the page number and a short hash of the content (the PDF cannot contain its own hash). */
export async function renderPdf(body: PdfBody, meta: PdfMeta): Promise<Buffer> {
  const content: unknown[] = [
    { text: meta.companyName, color: meta.brandColor, bold: true, fontSize: 11 },
    { text: body.title, fontSize: 20, bold: true, margin: [0, 4, 0, 4] },
    { text: `${meta.kindLabel} · versión ${meta.version} · ${formatDate(meta.issuedAt)}`, color: '#555555', fontSize: 9, margin: [0, 0, 0, 16] },
  ];
  for (const s of body.sections) {
    if (s.heading) content.push({ text: s.heading, bold: true, fontSize: 13, color: meta.brandColor, margin: [0, 10, 0, 4] });
    if (s.rows?.length) content.push({ table: { widths: ['32%', '*'], body: s.rows.map(([k, v]) => [{ text: k, bold: true }, { text: v }]) }, layout: 'lightHorizontalLines' });
    for (const p of s.paragraphs ?? []) content.push({ text: p, margin: [0, 4, 0, 4] });
  }
  const doc = {
    pageSize: 'A4',
    pageMargins: [48, 56, 48, 96],
    defaultStyle: { font: 'Roboto', fontSize: 10 },
    info: { title: body.title, producer: 'Safer', creator: 'Safer', author: meta.companyName },
    content,
    footer: (page: number, pages: number) => ({
      margin: [48, 8, 48, 0],
      columns: [
        { qr: meta.url, fit: 56, width: 60 },
        { width: '*', margin: [8, 4, 0, 0], stack: [{ text: `Documento emitido por Safer · Verificar en ${meta.url}`, fontSize: 8 }, { text: `Código ${meta.code} · contenido ${meta.contentHash}`, fontSize: 8, color: '#555555' }] },
        { width: 60, text: `Página ${page} de ${pages}`, alignment: 'right', fontSize: 8 },
      ],
    }),
  };
  return engine().createPdf(doc).getBuffer();
}
