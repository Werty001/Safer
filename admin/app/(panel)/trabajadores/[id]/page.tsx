'use client';

import { Badge, Button, Grid, Heading, Input, Table, Text } from '@chakra-ui/react';
import NextLink from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import Select from '@/components/Select';
import { useSession } from '@/components/SessionProvider';
import { type EmployeeDetail, employeesApi } from '@/lib/employees';
import { formatDate } from '@/lib/format';
import { type Site, orgApi } from '@/lib/org';
import { useOrg } from '../../PanelShell';

type Edit = { first_name: string; last_name: string; job_title: string; email: string; phone: string; employee_number: string };

export default function EmployeePage() {
  const t = useTranslations('employees');
  const { id } = useParams<{ id: string }>();
  const { companyId } = useOrg();
  const { can } = useSession();
  const manage = can('employees.manage');
  const [e, setE] = useState<EmployeeDetail | null>(null);
  const [sites, setSites] = useState<Site[]>([]);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [place, setPlace] = useState<{ site_id: string; from: string } | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setE(await employeesApi.get(id));
    } catch (err) {
      setError((err as Error).message);
    }
  }, [id]);
  useEffect(() => {
    // Fetching on mount: the state is set after the request, not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  useEffect(() => {
    if (manage && can('org.view')) void orgApi.sites(companyId).then(setSites, () => setSites([]));
  }, [companyId, manage, can]);

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
      setNotice(done);
      setEdit(null);
      setPlace(null);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!e) return error ? <Text role="alert" color="fg.error">{error}</Text> : <Loading />;
  const editable = manage && e.status !== 'terminated';

  return (
    <>
      <PageHeader
        title={`${e.last_name}, ${e.first_name}`}
        description={
          <>
            <NextLink href="/trabajadores">{t('back')}</NextLink> · {e.cuil} · {e.contractor_name ?? t('originOwn')}{' '}
            {!e.enabled && <Badge colorPalette="red">{e.status === 'terminated' ? t('statuses.terminated') : t('notEnabled')}</Badge>}
          </>
        }
        actions={
          editable && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setEdit({ first_name: e.first_name, last_name: e.last_name, job_title: e.job_title ?? '', email: e.email ?? '', phone: e.phone ?? '', employee_number: e.employee_number ?? '' })}
              >
                {t('edit')}
              </Button>
              <Button size="sm" variant="outline" colorPalette="red" loading={busy} onClick={() => window.confirm(t('terminateConfirm')) && void run(() => employeesApi.terminate(id), t('terminated'))}>
                {t('terminate')}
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
      {edit ? (
        <Grid templateColumns={{ base: '1fr', md: '1fr 1fr 1fr' }} gap="3" mb="4" p="4" borderWidth="1px" borderRadius="md" alignItems="end">
          {(['first_name', 'last_name', 'job_title', 'employee_number', 'email', 'phone'] as const).map((k) => (
            <Field key={k} label={t(k === 'first_name' ? 'firstName' : k === 'last_name' ? 'lastName' : k === 'job_title' ? 'jobTitle' : k === 'employee_number' ? 'employeeNumber' : k)}>
              <Input value={edit[k]} onChange={(ev) => setEdit({ ...edit, [k]: ev.target.value })} />
            </Field>
          ))}
          <Button loading={busy} onClick={() => void run(() => employeesApi.update(id, Object.fromEntries(Object.entries(edit).filter(([, v]) => v.trim() !== ''))), t('saved'))}>
            {t('save')}
          </Button>
          <Button variant="outline" onClick={() => setEdit(null)}>
            {t('cancel')}
          </Button>
        </Grid>
      ) : (
        <Grid templateColumns={{ base: '1fr', md: '1fr 1fr 1fr' }} gap="3" mb="6">
          {[
            [t('jobTitle'), e.job_title],
            [t('employeeNumber'), e.employee_number],
            [t('nationalId'), e.national_id],
            [t('email'), e.email],
            [t('phone'), e.phone],
            [t('hireDate'), e.hire_date ? formatDate(e.hire_date) : null],
            [t('status'), t(`statuses.${e.status}`)],
            [t('terminationDate'), e.termination_date ? formatDate(e.termination_date) : null],
          ].map(([label, value]) => (
            <div key={label}>
              <Text textStyle="xs" color="fg.muted">
                {label}
              </Text>
              <Text>{value || '—'}</Text>
            </div>
          ))}
        </Grid>
      )}

      <Heading size="md" mb="2">
        {t('workplaces')}
      </Heading>
      {editable && !place && sites.length > 0 && (
        <Button size="xs" variant="outline" mb="2" onClick={() => setPlace({ site_id: sites[0].id, from: new Date().toISOString().slice(0, 10) })}>
          {t('addWorkplace')}
        </Button>
      )}
      {place && (
        <Grid templateColumns={{ base: '1fr', md: '2fr 1fr auto auto' }} gap="3" mb="3" alignItems="end">
          <Field label={t('site')}>
            <Select label={t('site')} width="100%" value={place.site_id} onChange={(v) => setPlace({ ...place, site_id: v })}>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('from')}>
            <Input type="date" value={place.from} onChange={(ev) => setPlace({ ...place, from: ev.target.value })} />
          </Field>
          <Button loading={busy} disabled={!place.from} onClick={() => void run(() => employeesApi.addWorkplace(id, { site_id: place.site_id, from: place.from }), t('workplaceAdded'))}>
            {t('save')}
          </Button>
          <Button variant="outline" onClick={() => setPlace(null)}>
            {t('cancel')}
          </Button>
        </Grid>
      )}
      {e.workplaces.length === 0 ? (
        <Text color="fg.muted" mb="6">{t('noWorkplaces')}</Text>
      ) : (
        <Table.Root size="sm" mb="6">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('workplace')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('from')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('to')}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {e.workplaces.map((w) => (
              <Table.Row key={w.id}>
                <Table.Cell>
                  {w.site_name ?? w.field_work_name} {w.active && <Badge colorPalette="green">{t('current')}</Badge>}
                </Table.Cell>
                <Table.Cell>{formatDate(w.from)}</Table.Cell>
                <Table.Cell>{w.to ? formatDate(w.to) : ''}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      )}

      <Heading size="md" mb="2">
        {t('riskProfiles')}
      </Heading>
      {e.risk_profiles.length === 0 ? (
        <Text color="fg.muted">{t('noProfiles')}</Text>
      ) : (
        <Table.Root size="sm">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('profile')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('from')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('to')}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {e.risk_profiles.map((p) => (
              <Table.Row key={p.id}>
                <Table.Cell>
                  {p.risk_profile_id.slice(0, 8)} {p.active && <Badge colorPalette="green">{t('current')}</Badge>}
                </Table.Cell>
                <Table.Cell>{formatDate(p.assigned_from)}</Table.Cell>
                <Table.Cell>{p.assigned_to ? formatDate(p.assigned_to) : ''}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      )}
    </>
  );
}
