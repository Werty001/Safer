'use client';

import { Badge, Text } from '@chakra-ui/react';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import CenteredCard from '@/components/CenteredCard';
import Loading from '@/components/Loading';
import { formatDate } from '@/lib/format';
import { type Verification, documentsApi } from '@/lib/documents';

/** The public page a document's QR opens. No sign-in: it shows only what the API allows (masked name, dates, status). */
export default function VerifyPage() {
  const t = useTranslations('verify');
  const { code } = useParams<{ code: string }>();
  const [doc, setDoc] = useState<Verification | null>(null);
  const [missing, setMissing] = useState(false);
  const [match, setMatch] = useState<boolean | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    documentsApi.verify(code).then(setDoc, () => setMissing(true));
  }, [code]);

  async function compare(file: File | undefined) {
    if (!file) return;
    setError('');
    setMatch(null);
    try {
      setMatch((await documentsApi.check(code, file)).match);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (missing) {
    return (
      <CenteredCard title={t('notFoundTitle')}>
        <Text>{t('notFound')}</Text>
      </CenteredCard>
    );
  }
  if (!doc) return <Loading />;
  const palette = doc.status === 'valid' ? 'green' : doc.status === 'superseded' ? 'orange' : 'red';

  return (
    <CenteredCard title={doc.kind_label}>
      <Badge colorPalette={palette} width="fit-content" size="lg">
        {t(`status.${doc.status}`)}
      </Badge>
      {doc.status === 'superseded' && <Text>{t('supersededBy', { version: doc.superseded_by_version ?? 0 })}</Text>}
      <Text>{t('company', { name: doc.company_name })}</Text>
      <Text>{t('subject', { subject: doc.subject })}</Text>
      <Text>{t('issued', { date: formatDate(doc.issued_at), version: doc.version })}</Text>
      <Text textStyle="sm" color="fg.muted">
        {t('compareHelp')}
      </Text>
      <input type="file" accept="application/pdf,.pdf" aria-label={t('compareFile')} onChange={(e) => void compare(e.target.files?.[0])} />
      {match === true && (
        <Text role="status" color="fg.success">
          {t('match')}
        </Text>
      )}
      {match === false && (
        <Text role="alert" color="fg.error">
          {t('noMatch')}
        </Text>
      )}
      {error && (
        <Text role="alert" color="fg.error">
          {error}
        </Text>
      )}
    </CenteredCard>
  );
}
