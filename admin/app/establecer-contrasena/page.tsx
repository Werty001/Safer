'use client';

import { Button, Input, Link, Text } from '@chakra-ui/react';
import NextLink from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense, useState } from 'react';
import CenteredCard from '@/components/CenteredCard';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import { authApi } from '@/lib/auth';

/** Where the link of an invitation or a password reset lands: `/establecer-contrasena?token=…`. */
function SetPassword() {
  const t = useTranslations('setPassword');
  const tc = useTranslations('common');
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const mismatch = repeat !== '' && repeat !== password;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await authApi.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError((err as Error).message || tc('somethingWentWrong'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <CenteredCard title={t('title')}>
      {!token ? (
        <Text role="alert" color="fg.error">
          {t('missingToken')}
        </Text>
      ) : done ? (
        <>
          <Text>{t('done')}</Text>
          <Button asChild>
            <NextLink href="/">{t('goToSignIn')}</NextLink>
          </Button>
        </>
      ) : (
        <form onSubmit={submit}>
          <div style={{ display: 'grid', gap: '16px' }}>
            <Field label={t('password')} helper={t('rules')} required>
              <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Field label={t('repeat')} error={mismatch ? t('mismatch') : undefined} required>
              <Input type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
            </Field>
            {error && (
              <Text role="alert" color="fg.error" textStyle="sm">
                {error}
              </Text>
            )}
            <Button type="submit" loading={busy} disabled={password.length < 10 || password !== repeat}>
              {t('submit')}
            </Button>
          </div>
        </form>
      )}
      <Link asChild textStyle="sm">
        <NextLink href="/olvide-mi-contrasena">{t('requestNew')}</NextLink>
      </Link>
    </CenteredCard>
  );
}

export default function SetPasswordPage() {
  return (
    <Suspense fallback={<Loading />}>
      <SetPassword />
    </Suspense>
  );
}
