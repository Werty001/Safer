import { AppError } from '../i18n/app-error';

export type SignatureMethod = 'drawn' | 'pin' | 'drawn_pin' | 'firma_digital';
export type StrokePoint = { x: number; y: number; t: number };
export type StrokeData = { width: number; height: number; strokes: StrokePoint[][] };

/** What the signer produced. Providers turn it into the data stored with the signature. */
export type SignatureInput = { method: SignatureMethod; strokeData?: StrokeData; imagePng?: Buffer; providerToken?: string };
export type PreparedSignature = { strokeData: StrokeData | null; imagePng: Buffer | null; providerRef: string | null };

/**
 * A way of signing. The drawn signature is the only one now; a firma digital provider (licensed certificate) plugs in
 * here after the legal review, and no caller (PPE, training, audits) changes: they call `SignaturesService.sign`.
 */
export interface SignatureProvider {
  readonly methods: readonly SignatureMethod[];
  prepare(input: SignatureInput): Promise<PreparedSignature>;
}

export const MIN_POINTS = 20;
export const MAX_POINTS = 6000;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function validateStrokes(data: StrokeData | undefined): StrokeData {
  const ok = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
  if (!data || !Array.isArray(data.strokes) || !ok(data.width) || !ok(data.height) || data.width <= 0 || data.height <= 0) throw new AppError('SIGNATURE_EMPTY', 400);
  let points = 0;
  for (const stroke of data.strokes) {
    if (!Array.isArray(stroke)) throw new AppError('SIGNATURE_EMPTY', 400);
    for (const p of stroke) {
      if (!p || !ok(p.x) || !ok(p.y) || !ok(p.t)) throw new AppError('SIGNATURE_EMPTY', 400);
      points++;
    }
  }
  if (points < MIN_POINTS || points > MAX_POINTS) throw new AppError('SIGNATURE_EMPTY', 400);
  return data;
}

/** A signature drawn with a finger or a pen. Needs at least 20 points so an accidental tap is not a signature. */
export class DrawnSignatureProvider implements SignatureProvider {
  readonly methods = ['drawn'] as const;
  async prepare(input: SignatureInput): Promise<PreparedSignature> {
    const strokeData = validateStrokes(input.strokeData);
    if (input.imagePng && !input.imagePng.subarray(0, 8).equals(PNG)) throw new AppError('SIGNATURE_IMAGE_INVALID', 400);
    return { strokeData, imagePng: input.imagePng ?? null, providerRef: null };
  }
}

/** Placeholder until the legal review says which documents need firma digital and with which provider. */
export class FirmaDigitalProvider implements SignatureProvider {
  readonly methods = ['firma_digital'] as const;
  async prepare(): Promise<PreparedSignature> {
    throw new AppError('SIGNATURE_METHOD_UNSUPPORTED', 501);
  }
}
