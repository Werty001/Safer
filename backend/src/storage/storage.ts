import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { mkdir, readFile, writeFile } from 'fs/promises';
import { dirname, join, resolve } from 'path';

/**
 * Private file storage for evidence (photos, PDFs). Files are write-once: `put` refuses to replace an existing key,
 * and there is no delete. Nothing is public: files are served by the API after the access check.
 */
export type ObjectStorage = {
  driver: 'local' | 's3';
  /** Stores the file. Throws `ObjectExistsError` when the key is already taken. */
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  /** The file, or null when it is not there. */
  get(key: string): Promise<Buffer | null>;
};

export class ObjectExistsError extends Error {}

export function safeObjectKey(key: string): string | null {
  if (!/^[a-z0-9][a-z0-9/_.-]{0,200}$/i.test(key)) return null;
  if (key.includes('..') || key.endsWith('/')) return null;
  return key;
}

export function uploadsDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.UPLOADS_DIR?.trim() || join(process.cwd(), 'uploads');
}

export function createObjectStorage(env: NodeJS.ProcessEnv = process.env): ObjectStorage {
  const driver = (env.STORAGE_DRIVER ?? 'local').trim();
  if (driver === 's3') return s3Storage(env);
  if (driver !== 'local') throw new Error(`STORAGE_DRIVER must be "local" or "s3" (got ${driver})`);
  return localStorage(uploadsDir(env));
}

let cached: ObjectStorage | undefined;

export function objectStorage(): ObjectStorage {
  if (!cached) cached = createObjectStorage(process.env);
  return cached;
}

/** Tests replace the process-wide storage. Pass undefined to build it again from env. */
export function setObjectStorageForTests(storage: ObjectStorage | undefined) {
  cached = storage;
}

function localStorage(root: string): ObjectStorage {
  const base = resolve(root);
  const fullPath = (key: string) => {
    const safe = safeObjectKey(key);
    if (!safe) throw new Error('Unsafe object key');
    const full = resolve(base, safe);
    if (!full.startsWith(base + '/')) throw new Error('Unsafe object key');
    return full;
  };
  return {
    driver: 'local',
    async put(key, body) {
      const full = fullPath(key);
      await mkdir(dirname(full), { recursive: true });
      try {
        await writeFile(full, body, { flag: 'wx' });
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw new ObjectExistsError(key);
        throw err;
      }
    },
    async get(key) {
      try {
        return await readFile(fullPath(key));
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw err;
      }
    },
  };
}

function s3Storage(env: NodeJS.ProcessEnv): ObjectStorage {
  const bucket = required(env, 'S3_BUCKET');
  const client = new S3Client({
    region: (env.S3_REGION ?? 'auto').trim() || 'auto',
    endpoint: required(env, 'S3_ENDPOINT'),
    forcePathStyle: (env.S3_FORCE_PATH_STYLE ?? 'true') !== 'false',
    credentials: { accessKeyId: required(env, 'S3_ACCESS_KEY_ID'), secretAccessKey: required(env, 'S3_SECRET_ACCESS_KEY') },
  });
  const safe = (key: string) => {
    const k = safeObjectKey(key);
    if (!k) throw new Error('Unsafe object key');
    return k;
  };
  return {
    driver: 's3',
    async put(key, body, contentType) {
      try {
        // IfNoneMatch '*': the store refuses to overwrite an existing object.
        await client.send(new PutObjectCommand({ Bucket: bucket, Key: safe(key), Body: body, ContentType: contentType, IfNoneMatch: '*' }));
      } catch (err: unknown) {
        const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (status === 412) throw new ObjectExistsError(key);
        throw err;
      }
    },
    async get(key) {
      try {
        const out = await client.send(new GetObjectCommand({ Bucket: bucket, Key: safe(key) }));
        return out.Body ? Buffer.from(await out.Body.transformToByteArray()) : null;
      } catch (err: unknown) {
        if ((err as { name?: string }).name === 'NoSuchKey') return null;
        throw err;
      }
    },
  };
}

function required(env: NodeJS.ProcessEnv, key: string): string {
  const value = (env[key] ?? '').trim();
  if (!value) throw new Error(`${key} is required when STORAGE_DRIVER=s3`);
  return value;
}
