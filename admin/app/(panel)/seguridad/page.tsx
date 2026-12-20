'use client';

import { Alert, Badge, Button, Code, Image, Input, Stack, Text } from '@chakra-ui/react';
import QRCode from 'qrcode';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import Field from '@/components/Field';
import PageHeader from '@/components/PageHeader';
import ProfessionalRegistration from '@/components/ProfessionalRegistration';
import { useSession } from '@/components/SessionProvider';
import { authApi } from '@/lib/auth';

/** Second factor: set up an authenticator app, see the recovery codes once, or switch it off when the role allows. */
export default function SecurityPage() {
  const t = useTranslations('security');
  const { me, reload } = useSession();
  const [setup, setSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [qr, setQr] = useState('');
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [password, setPassword] = useState('');
  const [disabling, setDisabling] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!setup) return;
    let live = true;
    void QRCode.toDataURL(setup.otpauth_uri, { margin: 1, width: 192 }).then((url) => live && setQr(url));
    return () => {
      live = false;
    };
  }, [setup]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!me) return null;
  const enabled = me.two_factor.enabled;

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <Stack gap="4" maxWidth="520px">
        <Text>
          {t('status')} <Badge colorPalette={enabled ? 'green' : 'orange'}>{enabled ? t('on') : t('off')}</Badge>
          {me.two_factor.required && !enabled ? ` · ${t('requiredForRole')}` : ''}
        </Text>
        {error && (
          <Text role="alert" color="fg.error">
            {error}
          </Text>
        )}

        {recovery && (
          <Alert.Root status="success">
            <Alert.Content>
              <Alert.Title>{t('recoveryTitle')}</Alert.Title>
              <Alert.Description>
                <Text mb="2">{t('recoveryHelp')}</Text>
                <Stack gap="1">
                  {recovery.map((c) => (
                    <Code key={c}>{c}</Code>
                  ))}
                </Stack>
              </Alert.Description>
            </Alert.Content>
          </Alert.Root>
        )}

        {!enabled && !setup && (
          <Button alignSelf="flex-start" loading={busy} onClick={() => run(async () => setSetup(await authApi.twoFactorSetup()))}>
            {t('start')}
          </Button>
        )}

        {!enabled && setup && (
          <Stack gap="3">
            <Text>{t('scan')}</Text>
            {qr && <Image src={qr} width="192px" height="192px" alt={t('qrAlt')} />}
            <Text textStyle="sm" color="fg.muted">
              {t('manual')} <Code>{setup.secret}</Code>
            </Text>
            <Field label={t('code')} helper={t('codeHelp')}>
              <Input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
            <Button
              alignSelf="flex-start"
              loading={busy}
              disabled={code.trim().length < 6}
              onClick={() =>
                run(async () => {
                  const res = await authApi.twoFactorEnable(code.trim());
                  setRecovery(res.recovery_codes);
                  setSetup(null);
                  setCode('');
                  await reload();
                })
              }
            >
              {t('enable')}
            </Button>
          </Stack>
        )}

        {enabled && !me.two_factor.required && !disabling && (
          <Button alignSelf="flex-start" variant="outline" onClick={() => setDisabling(true)}>
            {t('disable')}
          </Button>
        )}
        {enabled && disabling && (
          <Stack gap="3">
            <Field label={t('password')}>
              <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Field label={t('code')} helper={t('codeHelp')}>
              <Input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
            <Button
              alignSelf="flex-start"
              colorPalette="red"
              loading={busy}
              disabled={!password || code.trim().length < 6}
              onClick={() =>
                run(async () => {
                  await authApi.twoFactorDisable(password, code.trim());
                  setDisabling(false);
                  setPassword('');
                  setCode('');
                  await reload();
                })
              }
            >
              {t('confirmDisable')}
            </Button>
          </Stack>
        )}
        <ProfessionalRegistration />
      </Stack>
    </>
  );
}
