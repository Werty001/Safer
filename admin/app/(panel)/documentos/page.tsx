'use client';

import { Badge, Button, Input, Table, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import { useSession } from '@/components/SessionProvider';
import { API } from '@/lib/api';
import { type IssuedDocument, documentsApi } from '@/lib/documents';
import { formatDate } from '@/lib/format';
import { useOrg } from '../PanelShell';

export default function DocumentsPage() {
  const t = useTranslations('documents');
  const { companyId } = useOrg();
  const { can } = useSession();
  const [items, setItems] = useState<IssuedDocument[] | null>(null);
  const [voiding, setVoiding] = useState<{ id: string; reason: string } | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await documentsApi.list(companyId));
    } catch (e) {
      setError((e as Error).message);
      setItems([]);
    }
  }, [companyId]);
  useEffect(() => {
    // Fetching on mount: the state is set after the request, not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function confirmVoid() {
    if (!voiding) return;
    setBusy(true);
    setError('');
    try {
      await documentsApi.voidDoc(voiding.id, voiding.reason);
      setVoiding(null);
      setNotice(t('voided'));
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!items) return <Loading />;

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      {error && (
        <Text role="alert" color="fg.error" mb="3">
          {error}
        </Text>
      )}
      {notice && (
        <Text role="status" color="fg.success" mb="3">
          {notice}
        </Text>
      )}
      {items.length === 0 ? (
        <Text color="fg.muted">{t('empty')}</Text>
      ) : (
        <Table.Root size="sm">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('document')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('subject')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('issued')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('status')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('actions')}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {items.map((d) => (
              <Table.Row key={d.id}>
                <Table.Cell>{`${d.title} · ${t('version', { version: d.version })}`}</Table.Cell>
                <Table.Cell>{d.public_subject}</Table.Cell>
                <Table.Cell>{formatDate(d.issued_at)}</Table.Cell>
                <Table.Cell>
                  <Badge colorPalette={d.status === 'valid' ? 'green' : d.status === 'superseded' ? 'orange' : 'red'}>{t(`statuses.${d.status}`)}</Badge>
                </Table.Cell>
                <Table.Cell>
                  <Button size="xs" variant="outline" asChild>
                    <a href={`${API}/v1/documents/${d.id}`} target="_blank" rel="noreferrer">
                      {t('open')}
                    </a>
                  </Button>
                  {can('documents.issue') && d.status !== 'voided' && (
                    <Button size="xs" variant="outline" colorPalette="red" ms="2" onClick={() => setVoiding({ id: d.id, reason: '' })}>
                      {t('void')}
                    </Button>
                  )}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      )}
      {voiding && (
        <div>
          <Text mt="4" mb="2">
            {t('voidWhy')}
          </Text>
          <Input aria-label={t('voidWhy')} value={voiding.reason} onChange={(e) => setVoiding({ ...voiding, reason: e.target.value })} maxWidth="480px" />
          <Button mt="2" colorPalette="red" loading={busy} disabled={voiding.reason.trim().length < 3} onClick={() => void confirmVoid()}>
            {t('confirmVoid')}
          </Button>
          <Button mt="2" ms="2" variant="outline" onClick={() => setVoiding(null)}>
            {t('cancel')}
          </Button>
        </div>
      )}
    </>
  );
}
