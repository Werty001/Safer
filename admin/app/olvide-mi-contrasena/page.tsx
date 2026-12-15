'use client';

import { Button, Input, Link, Text } from '@chakra-ui/react';
import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import CenteredCard from '@/components/CenteredCard';
import Field from '@/components/Field';
import { authApi } from '@/lib/auth';

export default function ForgotPasswordPage() {
  const t = useTranslations('forgot');
  const tc = useTranslations('common');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await authApi.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError((err as Error).message || tc('somethingWentWrong'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <CenteredCard title={t('title')}>
      {sent ? (
        <Text>{t('sent')}</Text>
      ) : (
        <form onSubmit={submit}>
          <div style={{ display: 'grid', gap: '16px' }}>
            <Text color="fg.muted" textStyle="sm">
              {t('help')}
            </Text>
            <Field label={t('email')} required>
              <Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {error && (
              <Text role="alert" color="fg.error" textStyle="sm">
                {error}
              </Text>
            )}
            <Button type="submit" loading={busy} disabled={!email}>
              {t('submit')}
            </Button>
          </div>
        </form>
      )}
      <Link asChild textStyle="sm">
        <NextLink href="/">{t('back')}</NextLink>
      </Link>
    </CenteredCard>
  );
}
