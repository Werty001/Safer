'use client';

import { Button, Input, Link, Text } from '@chakra-ui/react';
import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import CenteredCard from '@/components/CenteredCard';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import { useSession } from '@/components/SessionProvider';
import { ApiError } from '@/lib/api';
import { authApi } from '@/lib/auth';

export default function SignInPage() {
  const t = useTranslations('signIn');
  const tc = useTranslations('common');
  const router = useRouter();
  const { status, accept } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status === 'in') router.replace('/organizacion/establecimientos');
  }, [status, router]);

  if (status !== 'out') return <Loading />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const recovery = /^[a-z0-9]{5}-[a-z0-9]{5}$/i.test(code.trim());
      const res = await authApi.login({
        email,
        password,
        ...(needsCode && code ? (recovery ? { recovery_code: code.trim() } : { totp_code: code.trim() }) : {}),
      });
      accept(res);
    } catch (err) {
      const api = err instanceof ApiError ? err : null;
      if (api?.code === 'TWO_FACTOR_REQUIRED') {
        setNeedsCode(true);
        setError('');
      } else {
        setError(api?.message ?? tc('somethingWentWrong'));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <CenteredCard title={t('title')}>
      <form onSubmit={submit}>
        <div style={{ display: 'grid', gap: '16px' }}>
          <Field label={t('email')} required>
            <Input type="email" autoComplete="username" placeholder={t('emailPlaceholder')} value={email} onChange={(e) => setEmail(e.target.value)} disabled={needsCode} />
          </Field>
          <Field label={t('password')} required>
            <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={needsCode} />
          </Field>
          {needsCode && (
            <Field label={t('code')} helper={t('codeHelp')} required>
              <Input autoComplete="one-time-code" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
            </Field>
          )}
          {error && (
            <Text role="alert" color="fg.error" textStyle="sm">
              {error}
            </Text>
          )}
          <Button type="submit" loading={busy} disabled={!email || !password || (needsCode && !code)}>
            {t('submit')}
          </Button>
          <Link asChild textStyle="sm">
            <NextLink href="/olvide-mi-contrasena">{t('forgot')}</NextLink>
          </Link>
        </div>
      </form>
    </CenteredCard>
  );
}
