'use client';

import { Badge, Button, Grid, HStack, Input, Table, Text, Textarea } from '@chakra-ui/react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import Select from '@/components/Select';
import { formatDate } from '@/lib/format';
import { FIELD_WORK_STATUSES, type FieldWork, type GeoPoint, type Site, isOverdue, orgApi, todayAr } from '@/lib/org';
import { useOrg } from '../../PanelShell';

const GeoMap = dynamic(() => import('@/components/GeoMap'), { ssr: false });

type Draft = { id?: string; name: string; code: string; work_type: string; description: string; address: string; site_id: string; start_date: string; planned_end_date: string; status: 'planned' | 'active' | 'suspended'; location: GeoPoint | null };
const empty = (): Draft => ({ name: '', code: '', work_type: '', description: '', address: '', site_id: '', start_date: todayAr(), planned_end_date: todayAr(), status: 'planned', location: null });

export default function FieldWorksPage() {
  const t = useTranslations('fieldWorks');
  const tc = useTranslations('common');
  const { companyId } = useOrg();
  const [items, setItems] = useState<FieldWork[] | null>(null);
  const [sites, setSites] = useState<Site[]>([]);
  const [status, setStatus] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, siteList] = await Promise.all([orgApi.fieldWorks(companyId, { status: status || undefined }), orgApi.sites(companyId)]);
      setItems(list);
      setSites(siteList);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [companyId, status]);
  useEffect(() => {
    // Fetching on mount: the state is set after the request, not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const markers = useMemo(
    () => (items ?? []).filter((f) => f.location).map((f) => ({ id: f.id, position: f.location as GeoPoint, label: f.name, color: isOverdue(f) ? '#BF3825' : '#1B7F5A' })),
    [items],
  );

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError('');
    try {
      const body: Record<string, unknown> = {
        name: draft.name,
        code: draft.code || undefined,
        work_type: draft.work_type || undefined,
        description: draft.description || undefined,
        address: draft.address || undefined,
        site_id: draft.site_id || (draft.id ? null : undefined),
        start_date: draft.start_date,
        planned_end_date: draft.planned_end_date,
        status: draft.status,
        location: draft.location ?? (draft.id ? null : undefined),
      };
      if (draft.id) await orgApi.updateFieldWork(draft.id, body);
      else await orgApi.createFieldWork(companyId, body);
      setDraft(null);
      setPicking(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function act(fn: () => Promise<unknown>) {
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!items) return <Loading />;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => draft && setDraft({ ...draft, [k]: v });

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <>
            <Select label={t('statusFilter')} value={status} onChange={setStatus} width="180px">
              <option value="">{t('allStatuses')}</option>
              {FIELD_WORK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`status.${s}`)}
                </option>
              ))}
            </Select>
            <Button size="sm" onClick={() => setDraft(empty())}>
              {t('new')}
            </Button>
          </>
        }
      />
      {error && (
        <Text role="alert" color="fg.error" mb="3">
          {error}
        </Text>
      )}
      <Grid templateColumns={{ base: '1fr', xl: '3fr 2fr' }} gap="6">
        <div>
          {draft && (
            <Grid templateColumns="1fr 1fr" gap="3" mb="4" p="4" borderWidth="1px" borderRadius="md">
              <Field label={t('name')} required>
                <Input value={draft.name} onChange={(e) => set('name', e.target.value)} />
              </Field>
              <Field label={t('code')}>
                <Input value={draft.code} onChange={(e) => set('code', e.target.value)} />
              </Field>
              <Field label={t('workType')}>
                <Input value={draft.work_type} onChange={(e) => set('work_type', e.target.value)} />
              </Field>
              <Field label={t('site')}>
                <Select label={t('site')} value={draft.site_id} onChange={(v) => set('site_id', v)} width="100%">
                  <option value="">{t('noSite')}</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('startDate')} required>
                <Input type="date" value={draft.start_date} onChange={(e) => set('start_date', e.target.value)} />
              </Field>
              <Field label={t('plannedEnd')} required error={draft.planned_end_date < draft.start_date ? t('datesInvalid') : undefined}>
                <Input type="date" value={draft.planned_end_date} onChange={(e) => set('planned_end_date', e.target.value)} />
              </Field>
              <Field label={t('address')}>
                <Input value={draft.address} onChange={(e) => set('address', e.target.value)} />
              </Field>
              <Field label={t('statusLabel')}>
                <Select label={t('statusLabel')} value={draft.status} onChange={(v) => set('status', v as Draft['status'])} width="100%">
                  {(['planned', 'active', 'suspended'] as const).map((s) => (
                    <option key={s} value={s}>
                      {t(`status.${s}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              <div style={{ gridColumn: '1 / -1' }}>
                <Field label={t('descriptionLabel')}>
                  <Textarea value={draft.description} onChange={(e) => set('description', e.target.value)} />
                </Field>
              </div>
              <HStack gridColumn="1 / -1">
                <Button size="xs" variant={picking ? 'solid' : 'outline'} onClick={() => setPicking((v) => !v)}>
                  {t('pickPoint')}
                </Button>
                {draft.location && (
                  <Button size="xs" variant="ghost" onClick={() => set('location', null)}>
                    {t('clearPoint')}
                  </Button>
                )}
                <Button size="sm" onClick={save} loading={busy} disabled={!draft.name.trim() || draft.planned_end_date < draft.start_date}>
                  {tc('save')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setDraft(null);
                    setPicking(false);
                  }}
                >
                  {tc('cancel')}
                </Button>
              </HStack>
            </Grid>
          )}
          <Table.Root size="sm">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>{t('name')}</Table.ColumnHeader>
                <Table.ColumnHeader>{t('statusLabel')}</Table.ColumnHeader>
                <Table.ColumnHeader>{t('startDate')}</Table.ColumnHeader>
                <Table.ColumnHeader>{t('plannedEnd')}</Table.ColumnHeader>
                <Table.ColumnHeader>{t('actualEnd')}</Table.ColumnHeader>
                <Table.ColumnHeader />
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {items.map((f) => (
                <Table.Row key={f.id}>
                  <Table.Cell>{f.name}</Table.Cell>
                  <Table.Cell>
                    <HStack>
                      <Badge>{t(`status.${f.status}`)}</Badge>
                      {isOverdue(f) && <Badge colorPalette="red">{t('overdue')}</Badge>}
                    </HStack>
                  </Table.Cell>
                  <Table.Cell>{formatDate(f.start_date)}</Table.Cell>
                  <Table.Cell>{formatDate(f.planned_end_date)}</Table.Cell>
                  <Table.Cell>{f.actual_end_date ? formatDate(f.actual_end_date) : ''}</Table.Cell>
                  <Table.Cell textAlign="end">
                    <HStack justify="flex-end">
                      {f.status !== 'closed' && (
                        <>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() =>
                              setDraft({
                                id: f.id,
                                name: f.name,
                                code: f.code ?? '',
                                work_type: f.work_type ?? '',
                                description: f.description ?? '',
                                address: f.address ?? '',
                                site_id: f.site_id ?? '',
                                start_date: f.start_date,
                                planned_end_date: f.planned_end_date,
                                status: f.status as Draft['status'],
                                location: f.location,
                              })
                            }
                          >
                            {tc('edit')}
                          </Button>
                          <Button size="xs" colorPalette="red" variant="ghost" onClick={() => window.confirm(t('confirmClose', { name: f.name })) && act(() => orgApi.closeFieldWork(f.id))}>
                            {t('close')}
                          </Button>
                        </>
                      )}
                      {f.status === 'closed' && (
                        <Button size="xs" variant="outline" onClick={() => window.confirm(t('confirmReopen', { name: f.name })) && act(() => orgApi.updateFieldWork(f.id, { status: 'active' }))}>
                          {t('reopen')}
                        </Button>
                      )}
                    </HStack>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
          {items.length === 0 && (
            <Text color="fg.muted" mt="3">
              {t('empty')}
            </Text>
          )}
        </div>
        <GeoMap label={t('mapLabel')} markers={markers} pick={picking ? 'point' : null} pickedPoint={draft?.location} onPickPoint={(p) => set('location', p)} height={420} />
      </Grid>
    </>
  );
}
