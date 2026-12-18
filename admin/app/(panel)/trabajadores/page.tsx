'use client';

import { Badge, Button, Grid, Input, Table, Text } from '@chakra-ui/react';
import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import Select from '@/components/Select';
import { useSession } from '@/components/SessionProvider';
import { type Employee, type ImportResult, employeesApi } from '@/lib/employees';
import { useOrg } from '../PanelShell';

const PAGE = 50;
type Form = { first_name: string; last_name: string; cuil: string; job_title: string };
const EMPTY: Form = { first_name: '', last_name: '', cuil: '', job_title: '' };

export default function EmployeesPage() {
  const t = useTranslations('employees');
  const { companyId } = useOrg();
  const { can } = useSession();
  const manage = can('employees.manage');
  const [items, setItems] = useState<Employee[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [origin, setOrigin] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [wizard, setWizard] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await employeesApi.list(companyId, { q, status: status || undefined, own_only: origin === 'own' ? 'true' : undefined, limit: PAGE, offset });
      setItems(res.items);
      setTotal(res.total);
    } catch (e) {
      setError((e as Error).message);
      setItems([]);
    }
  }, [companyId, q, status, origin, offset]);
  useEffect(() => {
    // Fetching on mount and when a filter changes: the state is set after the request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function guard(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const create = () =>
    guard(async () => {
      if (!form) return;
      await employeesApi.create(companyId, { first_name: form.first_name, last_name: form.last_name, cuil: form.cuil, ...(form.job_title ? { job_title: form.job_title } : {}) });
      setNotice(t('created'));
      setForm(null);
      await load();
    });

  const check = () =>
    guard(async () => {
      if (!file) return;
      setPreview(await employeesApi.importCsv(companyId, file, 'dry-run'));
    });

  const commit = () =>
    guard(async () => {
      if (!file) return;
      const res = await employeesApi.importCsv(companyId, file, 'commit');
      setPreview(res);
      if (res.committed) {
        setNotice(t('importDone', { created: res.to_create, updated: res.to_update }));
        setWizard(false);
        setFile(null);
        setPreview(null);
        await load();
      }
    });

  if (!items) return <Loading />;

  return (
    <>
      <PageHeader
        title={manage ? t('title') : t('titleOwn')}
        description={t('description')}
        actions={
          manage && (
            <>
              <Button size="sm" variant="outline" onClick={() => setWizard(!wizard)}>
                {t('import')}
              </Button>
              <Button size="sm" onClick={() => setForm({ ...EMPTY })}>
                {t('new')}
              </Button>
            </>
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
        <Grid templateColumns={{ base: '1fr', md: '1fr 1fr 1fr 1fr auto auto' }} gap="3" mb="4" p="4" borderWidth="1px" borderRadius="md" alignItems="end">
          <Field label={t('firstName')} required>
            <Input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} />
          </Field>
          <Field label={t('lastName')} required>
            <Input value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} />
          </Field>
          <Field label={t('cuil')} required>
            <Input value={form.cuil} onChange={(e) => setForm({ ...form, cuil: e.target.value })} />
          </Field>
          <Field label={t('jobTitle')}>
            <Input value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} />
          </Field>
          <Button loading={busy} disabled={!form.first_name.trim() || !form.last_name.trim() || !form.cuil.trim()} onClick={() => void create()}>
            {t('save')}
          </Button>
          <Button variant="outline" onClick={() => setForm(null)}>
            {t('cancel')}
          </Button>
        </Grid>
      )}
      {wizard && (
        <Grid gap="3" mb="4" p="4" borderWidth="1px" borderRadius="md">
          <Text textStyle="sm" color="fg.muted">
            {t('importHelp')}
          </Text>
          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            aria-label={t('importFile')}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setPreview(null);
            }}
          />
          <div>
            <Button size="sm" loading={busy} disabled={!file} onClick={() => void check()}>
              {t('importCheck')}
            </Button>
            {preview && preview.errors.length === 0 && (
              <Button size="sm" ms="2" loading={busy} onClick={() => void commit()}>
                {t('importConfirm', { created: preview.to_create, updated: preview.to_update })}
              </Button>
            )}
          </div>
          {preview && preview.errors.length === 0 && (
            <Text role="status" color="fg.success">
              {t('importOk', { rows: preview.rows, created: preview.to_create, updated: preview.to_update })}
            </Text>
          )}
          {preview && preview.profiles_ignored > 0 && <Text textStyle="sm">{t('importProfilesIgnored', { n: preview.profiles_ignored })}</Text>}
          {preview && preview.errors.length > 0 && (
            <>
              <Text role="alert" color="fg.error">
                {t('importErrors', { n: preview.errors.length })}
              </Text>
              <Table.Root size="sm">
                <Table.Header>
                  <Table.Row>
                    <Table.ColumnHeader>{t('row')}</Table.ColumnHeader>
                    <Table.ColumnHeader>{t('field')}</Table.ColumnHeader>
                    <Table.ColumnHeader>{t('problem')}</Table.ColumnHeader>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {preview.errors.slice(0, 100).map((e, i) => (
                    <Table.Row key={`${e.row}-${e.field}-${i}`}>
                      <Table.Cell>{e.row}</Table.Cell>
                      <Table.Cell>{e.field}</Table.Cell>
                      <Table.Cell>{e.message}</Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Root>
            </>
          )}
        </Grid>
      )}
      <Grid templateColumns={{ base: '1fr', md: '2fr 1fr 1fr' }} gap="3" mb="4">
        <Input
          aria-label={t('search')}
          placeholder={t('search')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
        />
        <Select
          label={t('status')}
          width="100%"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setOffset(0);
          }}
        >
          <option value="">{t('statusDefault')}</option>
          <option value="terminated">{t('statuses.terminated')}</option>
          <option value="all">{t('statusAll')}</option>
        </Select>
        {manage && (
          <Select
            label={t('origin')}
            width="100%"
            value={origin}
            onChange={(v) => {
              setOrigin(v);
              setOffset(0);
            }}
          >
            <option value="">{t('originAll')}</option>
            <option value="own">{t('originOwn')}</option>
          </Select>
        )}
      </Grid>
      {items.length === 0 ? (
        <Text color="fg.muted">{t('empty')}</Text>
      ) : (
        <Table.Root size="sm">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('name')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('cuil')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('employeeNumber')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('jobTitle')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('origin')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('status')}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {items.map((e) => (
              <Table.Row key={e.id}>
                <Table.Cell>
                  <NextLink href={`/trabajadores/${e.id}`}>
                    {`${e.last_name}, ${e.first_name}`}
                  </NextLink>
                </Table.Cell>
                <Table.Cell>{e.cuil}</Table.Cell>
                <Table.Cell>{e.employee_number ?? ''}</Table.Cell>
                <Table.Cell>{e.job_title ?? ''}</Table.Cell>
                <Table.Cell>{e.contractor_name ?? t('originOwn')}</Table.Cell>
                <Table.Cell>
                  {e.enabled ? <Badge colorPalette="green">{t(`statuses.${e.status}`)}</Badge> : <Badge colorPalette="red">{e.status === 'terminated' ? t('statuses.terminated') : t('notEnabled')}</Badge>}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      )}
      <Text textStyle="sm" color="fg.muted" mt="3">
        {t('showing', { from: total === 0 ? 0 : offset + 1, to: offset + items.length, total })}
        <Button size="xs" variant="outline" ms="3" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
          {t('previous')}
        </Button>
        <Button size="xs" variant="outline" ms="2" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>
          {t('next')}
        </Button>
      </Text>
    </>
  );
}
