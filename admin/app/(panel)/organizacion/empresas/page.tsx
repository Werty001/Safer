'use client';

import { Badge, Button, Grid, Input, Table, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import { useSession } from '@/components/SessionProvider';
import { type Company, orgApi } from '@/lib/org';

type Draft = { id: string | null; legal_name: string; tax_id: string; industry_code: string };
const EMPTY: Draft = { id: null, legal_name: '', tax_id: '', industry_code: '' };

export default function CompaniesPage() {
  const t = useTranslations('companies');
  const { me, reload } = useSession();
  // Consultancy administrators and platform administrators create companies; the API decides in the end.
  const canManage = !!me && (me.user.platform_admin || me.tenants.some((x) => x.kind === 'consultancy'));
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setCompanies(await orgApi.companies());
    } catch (e) {
      setError((e as Error).message);
      setCompanies([]);
    }
  }, []);
  useEffect(() => {
    // Fetching on mount: the state is set after the request, not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError('');
    setNotice('');
    const body = { legal_name: draft.legal_name.trim(), tax_id: draft.tax_id.trim(), industry_code: draft.industry_code.trim() || undefined };
    try {
      if (draft.id) await orgApi.updateCompany(draft.id, body);
      else await orgApi.createCompany(body);
      setNotice(draft.id ? t('saved') : t('created'));
      setDraft(null);
      await Promise.all([load(), reload()]); // the company switcher in the header lists the new company
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!companies) return <Loading />;

  return (
    <>
      <PageHeader
        title={t('title')}
        description={canManage ? t('description') : t('readOnly')}
        actions={
          canManage && (
            <Button size="sm" onClick={() => setDraft({ ...EMPTY })}>
              {t('new')}
            </Button>
          )
        }
      />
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
      {draft && (
        <Grid templateColumns={{ base: '1fr', md: '2fr 1fr 1fr auto auto' }} gap="3" mb="4" p="4" borderWidth="1px" borderRadius="md" alignItems="end">
          <Field label={t('legalName')} required>
            <Input value={draft.legal_name} onChange={(e) => setDraft({ ...draft, legal_name: e.target.value })} />
          </Field>
          <Field label={t('taxId')} required>
            <Input value={draft.tax_id} onChange={(e) => setDraft({ ...draft, tax_id: e.target.value })} />
          </Field>
          <Field label={t('industry')}>
            <Input value={draft.industry_code} onChange={(e) => setDraft({ ...draft, industry_code: e.target.value })} />
          </Field>
          <Button loading={busy} disabled={!draft.legal_name.trim() || !draft.tax_id.trim()} onClick={() => void save()}>
            {t('save')}
          </Button>
          <Button variant="outline" onClick={() => setDraft(null)}>
            {t('cancel')}
          </Button>
        </Grid>
      )}
      {companies.length === 0 ? (
        <Text color="fg.muted">{t('empty')}</Text>
      ) : (
        <Table.Root size="sm">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('legalName')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('taxId')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('industry')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('country')}</Table.ColumnHeader>
              <Table.ColumnHeader />
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {companies.map((c) => (
              <Table.Row key={c.id}>
                <Table.Cell>
                  {c.legal_name} {c.archived_at && <Badge>{t('archived')}</Badge>}
                </Table.Cell>
                <Table.Cell>{c.tax_id}</Table.Cell>
                <Table.Cell>{c.industry_code ?? ''}</Table.Cell>
                <Table.Cell>{c.country}</Table.Cell>
                <Table.Cell textAlign="end">
                  {canManage && (
                    <Button size="xs" variant="outline" onClick={() => setDraft({ id: c.id, legal_name: c.legal_name, tax_id: c.tax_id, industry_code: c.industry_code ?? '' })}>
                      {t('edit')}
                    </Button>
                  )}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      )}
    </>
  );
}
