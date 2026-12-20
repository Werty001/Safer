'use client';

import { Button, Input, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import Field from '@/components/Field';
import { useSession } from '@/components/SessionProvider';
import { signaturesApi } from '@/lib/signatures';

/** The matrícula of an HSE professional. It is printed next to their signature on documents. */
export default function ProfessionalRegistration() {
  const t = useTranslations('signature');
  const { me, reload } = useSession();
  const [value, setValue] = useState(me?.user.professional_registration ?? '');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      await signaturesApi.setRegistration(value);
      await reload();
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Field label={t('registration')} helper={t('registrationHelp')}>
        <Input value={value} onChange={(e) => setValue(e.target.value)} maxWidth="320px" />
      </Field>
      <Button alignSelf="start" loading={busy} onClick={() => void save()}>
        {t('saveRegistration')}
      </Button>
      {saved && (
        <Text role="status" color="fg.success">
          {t('registrationSaved')}
        </Text>
      )}
      {error && (
        <Text role="alert" color="fg.error">
          {error}
        </Text>
      )}
    </>
  );
}
