'use client';

import { Badge, Button, Grid, Input, Table, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import { useSession } from '@/components/SessionProvider';
import { type Contractor, contractorsApi } from '@/lib/contractors';
import { formatDate } from '@/lib/format';
import { useOrg } from '../PanelShell';

type Form = { id: string | null; legal_name: string; tax_id: string; contact_email: string; art_insurer: string; art_policy_number: string; art_policy_valid_until: string };
const EMPTY: Form = { id: null, legal_name: '', tax_id: '', contact_email: '', art_insurer: '', art_policy_number: '', art_policy_valid_until: '' };
type Action = { id: string; kind: 'block' | 'invite'; reason: string; email: string; name: string };
const STATUS_COLOR = { pending: 'orange', approved: 'green', blocked: 'red' } as const;

export default function ContractorsPage() {
  const t = useTranslations('contractors');
  const { companyId } = useOrg();
  const { can } = useSession();
  const manage = can('contractors.manage');
  const [items, setItems] = useState<Contractor[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await contractorsApi.list(companyId));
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

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
      setNotice(done);
      setForm(null);
      setAction(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const save = () => {
    if (!form) return;
    const body = {
      legal_name: form.legal_name.trim(),
      tax_id: form.tax_id.trim(),
      ...(form.contact_email.trim() ? { contact_email: form.contact_email.trim() } : {}),
      ...(form.art_insurer.trim() ? { art_insurer: form.art_insurer.trim() } : {}),
      ...(form.art_policy_number.trim() ? { art_policy_number: form.art_policy_number.trim() } : {}),
      ...(form.art_policy_valid_until ? { art_policy_valid_until: form.art_policy_valid_until } : {}),
    };
    void run(() => (form.id ? contractorsApi.update(form.id, body) : contractorsApi.create(companyId, body)), form.id ? t('saved') : t('created'));
  };

  if (!items) return <Loading />;

  return (
    <>
      <PageHeader
        title={manage ? t('title') : t('titleOwn')}
        description={manage ? t('description') : t('descriptionOwn')}
        actions={
          manage && (
            <Button size="sm" onClick={() => setForm({ ...EMPTY })}>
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
      {form && (
        <Grid templateColumns={{ base: '1fr', md: '2fr 1fr 2fr' }} gap="3" mb="4" p="4" borderWidth="1px" borderRadius="md" alignItems="end">
          <Field label={t('legalName')} required>
            <Input value={form.legal_name} onChange={(e) => setForm({ ...form, legal_name: e.target.value })} />
          </Field>
          <Field label={t('taxId')} required>
            <Input value={form.tax_id} onChange={(e) => setForm({ ...form, tax_id: e.target.value })} />
          </Field>
          <Field label={t('contactEmail')}>
            <Input type="email" value={form.contact_email} onChange={(e) => setForm({ ...form, contact_email: e.target.value })} />
          </Field>
          <Field label={t('artInsurer')}>
            <Input value={form.art_insurer} onChange={(e) => setForm({ ...form, art_insurer: e.target.value })} />
          </Field>
          <Field label={t('artPolicy')}>
            <Input value={form.art_policy_number} onChange={(e) => setForm({ ...form, art_policy_number: e.target.value })} />
          </Field>
          <Field label={t('artValidUntil')}>
            <Input type="date" value={form.art_policy_valid_until} onChange={(e) => setForm({ ...form, art_policy_valid_until: e.target.value })} />
          </Field>
          <Button loading={busy} disabled={!form.legal_name.trim() || !form.tax_id.trim()} onClick={save}>
            {t('save')}
          </Button>
          <Button variant="outline" onClick={() => setForm(null)}>
            {t('cancel')}
          </Button>
        </Grid>
      )}
      {action && (
        <Grid templateColumns={{ base: '1fr', md: action.kind === 'block' ? '3fr auto auto' : '1fr 1fr auto auto' }} gap="3" mb="4" p="4" borderWidth="1px" borderRadius="md" alignItems="end">
          {action.kind === 'block' ? (
            <Field label={t('blockReason')} required>
              <Input value={action.reason} onChange={(e) => setAction({ ...action, reason: e.target.value })} />
            </Field>
          ) : (
            <>
              <Field label={t('adminName')} required>
                <Input value={action.name} onChange={(e) => setAction({ ...action, name: e.target.value })} />
              </Field>
              <Field label={t('adminEmail')} required>
                <Input type="email" value={action.email} onChange={(e) => setAction({ ...action, email: e.target.value })} />
              </Field>
            </>
          )}
          <Button
            loading={busy}
            disabled={action.kind === 'block' ? !action.reason.trim() : !action.name.trim() || !action.email.trim()}
            onClick={() =>
              void (action.kind === 'block'
                ? run(() => contractorsApi.block(action.id, action.reason.trim()), t('blocked'))
                : run(() => contractorsApi.inviteAdmin(action.id, { email: action.email.trim(), display_name: action.name.trim() }), t('invited', { email: action.email.trim() })))
            }
          >
            {action.kind === 'block' ? t('block') : t('invite')}
          </Button>
          <Button variant="outline" onClick={() => setAction(null)}>
            {t('cancel')}
          </Button>
        </Grid>
      )}
      {items.length === 0 ? (
        <Text color="fg.muted">{t('empty')}</Text>
      ) : (
        <Table.Root size="sm">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('legalName')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('taxId')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('status')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('art')}</Table.ColumnHeader>
              <Table.ColumnHeader />
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {items.map((c) => (
              <Table.Row key={c.id}>
                <Table.Cell>{c.legal_name}</Table.Cell>
                <Table.Cell>{c.tax_id}</Table.Cell>
                <Table.Cell>
                  <Badge colorPalette={STATUS_COLOR[c.status]}>{t(`statuses.${c.status}`)}</Badge>
                </Table.Cell>
                <Table.Cell>
                  {c.art_insurer ?? ''}{' '}
                  {c.art_status === 'expired' && <Badge colorPalette="red">{t('artExpired')}</Badge>}
                  {c.art_status === 'valid' && c.art_policy_valid_until && <Text as="span">{t('artUntil', { date: formatDate(c.art_policy_valid_until) })}</Text>}
                  {c.art_status === 'missing' && <Text as="span" color="fg.muted">{t('artMissing')}</Text>}
                </Table.Cell>
                <Table.Cell textAlign="end">
                  {manage && (
                    <>
                      <Button
                        size="xs"
                        variant="outline"
                        me="1"
                        onClick={() =>
                          setForm({
                            id: c.id,
                            legal_name: c.legal_name,
                            tax_id: c.tax_id,
                            contact_email: c.contact_email ?? '',
                            art_insurer: c.art_insurer ?? '',
                            art_policy_number: c.art_policy_number ?? '',
                            art_policy_valid_until: c.art_policy_valid_until ?? '',
                          })
                        }
                      >
                        {t('edit')}
                      </Button>
                      {c.status !== 'approved' && (
                        <Button size="xs" variant="outline" me="1" onClick={() => void run(() => contractorsApi.approve(c.id), t('approved'))}>
                          {t('approve')}
                        </Button>
                      )}
                      {c.status !== 'blocked' && (
                        <Button size="xs" variant="outline" me="1" onClick={() => setAction({ id: c.id, kind: 'block', reason: '', email: '', name: '' })}>
                          {t('block')}
                        </Button>
                      )}
                      <Button size="xs" variant="outline" onClick={() => setAction({ id: c.id, kind: 'invite', reason: '', email: c.contact_email ?? '', name: '' })}>
                        {t('inviteAdmin')}
                      </Button>
                    </>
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
