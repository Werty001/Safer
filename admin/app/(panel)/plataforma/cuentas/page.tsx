'use client';

import { Badge, Button, Grid, Input, Table, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import Select from '@/components/Select';
import { useSession } from '@/components/SessionProvider';
import { type Account, type NewAccount, accountsApi } from '@/lib/auth';

type Draft = { kind: 'company' | 'consultancy'; name: string; admin_name: string; admin_email: string; legal_name: string; tax_id: string };
const EMPTY: Draft = { kind: 'consultancy', name: '', admin_name: '', admin_email: '', legal_name: '', tax_id: '' };

export default function AccountsPage() {
  const t = useTranslations('accounts');
  const { me, reload } = useSession();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setAccounts(await accountsApi.list());
    } catch (e) {
      setError((e as Error).message);
      setAccounts([]);
    }
  }, []);
  useEffect(() => {
    // Fetching on mount: the state is set after the request, not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function create() {
    if (!draft) return;
    setBusy(true);
    setError('');
    setNotice('');
    const body: NewAccount = {
      kind: draft.kind,
      name: draft.kind === 'company' ? draft.legal_name.trim() : draft.name.trim(),
      admin_name: draft.admin_name.trim(),
      admin_email: draft.admin_email.trim(),
      ...(draft.kind === 'company' ? { company: { legal_name: draft.legal_name.trim(), tax_id: draft.tax_id.trim() } } : {}),
    };
    try {
      const res = await accountsApi.create(body);
      setNotice(t(res.admin.invited ? 'created' : 'createdExisting', { email: res.admin.email }));
      setDraft(null);
      await Promise.all([load(), reload()]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!me?.user.platform_admin) return <Text color="fg.muted">{t('platformOnly')}</Text>;
  if (!accounts) return <Loading />;
  const valid = draft && draft.admin_name.trim() && draft.admin_email.trim() && (draft.kind === 'company' ? draft.legal_name.trim() && draft.tax_id.trim() : draft.name.trim());

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <Button size="sm" onClick={() => setDraft({ ...EMPTY })}>
            {t('new')}
          </Button>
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
        <Grid templateColumns={{ base: '1fr', md: '1fr 1fr' }} gap="3" mb="4" p="4" borderWidth="1px" borderRadius="md" alignItems="end">
          <Field label={t('kind')} required>
            <Select label={t('kind')} width="100%" value={draft.kind} onChange={(v) => setDraft({ ...draft, kind: v as Draft['kind'] })}>
              <option value="consultancy">{t('kinds.consultancy')}</option>
              <option value="company">{t('kinds.company')}</option>
            </Select>
          </Field>
          {draft.kind === 'consultancy' ? (
            <Field label={t('name')} required>
              <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </Field>
          ) : (
            <>
              <Field label={t('companyName')} required>
                <Input value={draft.legal_name} onChange={(e) => setDraft({ ...draft, legal_name: e.target.value })} />
              </Field>
              <Field label={t('taxId')} required>
                <Input value={draft.tax_id} onChange={(e) => setDraft({ ...draft, tax_id: e.target.value })} />
              </Field>
            </>
          )}
          <Field label={t('adminName')} required>
            <Input value={draft.admin_name} onChange={(e) => setDraft({ ...draft, admin_name: e.target.value })} />
          </Field>
          <Field label={t('adminEmail')} required>
            <Input type="email" value={draft.admin_email} onChange={(e) => setDraft({ ...draft, admin_email: e.target.value })} />
          </Field>
          <Button loading={busy} disabled={!valid} onClick={() => void create()}>
            {t('create')}
          </Button>
          <Button variant="outline" onClick={() => setDraft(null)}>
            {t('cancel')}
          </Button>
        </Grid>
      )}
      {accounts.length === 0 ? (
        <Text color="fg.muted">{t('empty')}</Text>
      ) : (
        <Table.Root size="sm">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('name')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('kind')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('companies')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('admins')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('status')}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {accounts.map((a) => (
              <Table.Row key={a.id}>
                <Table.Cell>{a.name}</Table.Cell>
                <Table.Cell>{t(`kinds.${a.kind}`)}</Table.Cell>
                <Table.Cell>{a.companies}</Table.Cell>
                <Table.Cell>{a.admins.map((x) => x.email).join(', ')}</Table.Cell>
                <Table.Cell>
                  <Badge colorPalette={a.status === 'active' ? 'green' : 'orange'}>{t(`statuses.${a.status}`)}</Badge>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      )}
    </>
  );
}
