'use client';

import { Button, Flex, Grid, HStack, Input, Table, Text } from '@chakra-ui/react';
import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import StatusBadge from '@/components/StatusBadge';
import { useOrg } from '../../PanelShell';
import { type GeoPoint, type GeoPolygon, type Site, orgApi } from '@/lib/org';

const GeoMap = dynamic(() => import('@/components/GeoMap'), { ssr: false });

type Draft = { id?: string; name: string; code: string; address: string; location: GeoPoint | null; boundary: GeoPolygon | null };
const EMPTY: Draft = { name: '', code: '', address: '', location: null, boundary: null };

export default function SitesPage() {
  const t = useTranslations('sites');
  const tc = useTranslations('common');
  const { companyId } = useOrg();
  const [sites, setSites] = useState<Site[] | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [mode, setMode] = useState<'point' | 'polygon' | null>(null);
  const [ring, setRing] = useState<[number, number][]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setSites(await orgApi.sites(companyId, showArchived));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [companyId, showArchived]);
  useEffect(() => {
    // Fetching on mount: the state is set after the request, not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const markers = useMemo(() => (sites ?? []).filter((s) => s.location && !s.archived_at).map((s) => ({ id: s.id, position: s.location as GeoPoint, label: s.name })), [sites]);
  const polygons = useMemo(() => (sites ?? []).flatMap((s) => (s.boundary && !s.archived_at && s.id !== draft?.id ? [s.boundary] : [])), [sites, draft?.id]);
  const draftPolygons = draft?.boundary ? [...polygons, draft.boundary] : polygons;

  function closeRing() {
    if (!draft || ring.length < 3) return;
    setDraft({ ...draft, boundary: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } });
    setRing([]);
    setMode(null);
  }

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError('');
    try {
      const body = { name: draft.name, code: draft.code || undefined, address: draft.address || undefined, location: draft.location, boundary: draft.boundary };
      if (draft.id) await orgApi.updateSite(draft.id, body);
      else await orgApi.createSite(companyId, { ...body, location: draft.location ?? undefined, boundary: draft.boundary ?? undefined });
      setDraft(null);
      setMode(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function archive(site: Site) {
    if (!window.confirm(t('confirmArchive', { name: site.name }))) return;
    try {
      await orgApi.archiveSite(site.id);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!sites) return <Loading />;

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => setShowArchived((v) => !v)}>
              {showArchived ? t('hideArchived') : t('showArchived')}
            </Button>
            <Button size="sm" onClick={() => setDraft({ ...EMPTY })}>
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
      <Grid templateColumns={{ base: '1fr', xl: '1fr 1fr' }} gap="6">
        <div>
          {draft && (
            <Flex direction="column" gap="3" mb="4" p="4" borderWidth="1px" borderRadius="md">
              <Field label={t('name')} required>
                <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </Field>
              <HStack>
                <Field label={t('code')}>
                  <Input value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} />
                </Field>
                <Field label={t('address')}>
                  <Input value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} />
                </Field>
              </HStack>
              <HStack wrap="wrap">
                <Button size="xs" variant={mode === 'point' ? 'solid' : 'outline'} onClick={() => setMode(mode === 'point' ? null : 'point')}>
                  {t('pickPoint')}
                </Button>
                <Button size="xs" variant={mode === 'polygon' ? 'solid' : 'outline'} onClick={() => setMode(mode === 'polygon' ? null : 'polygon')}>
                  {t('drawBoundary')}
                </Button>
                {mode === 'polygon' && (
                  <Button size="xs" onClick={closeRing} disabled={ring.length < 3}>
                    {t('closeBoundary', { count: ring.length })}
                  </Button>
                )}
                {draft.location && (
                  <Button size="xs" variant="ghost" onClick={() => setDraft({ ...draft, location: null })}>
                    {t('clearPoint')}
                  </Button>
                )}
                {draft.boundary && (
                  <Button size="xs" variant="ghost" onClick={() => setDraft({ ...draft, boundary: null })}>
                    {t('clearBoundary')}
                  </Button>
                )}
              </HStack>
              <HStack>
                <Button size="sm" onClick={save} loading={busy} disabled={!draft.name.trim()}>
                  {tc('save')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setDraft(null);
                    setMode(null);
                    setRing([]);
                  }}
                >
                  {tc('cancel')}
                </Button>
              </HStack>
            </Flex>
          )}
          <Table.Root size="sm">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>{t('name')}</Table.ColumnHeader>
                <Table.ColumnHeader>{t('code')}</Table.ColumnHeader>
                <Table.ColumnHeader>{t('status')}</Table.ColumnHeader>
                <Table.ColumnHeader />
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {sites.map((s) => (
                <Table.Row key={s.id}>
                  <Table.Cell>
                    <NextLink href={`/organizacion/establecimientos/${s.id}`}>{s.name}</NextLink>
                  </Table.Cell>
                  <Table.Cell>{s.code}</Table.Cell>
                  <Table.Cell>
                    <StatusBadge ok={!s.archived_at} label={s.archived_at ? t('archived') : t('active')} />
                  </Table.Cell>
                  <Table.Cell textAlign="end">
                    {!s.archived_at && (
                      <HStack justify="flex-end">
                        <Button size="xs" variant="outline" onClick={() => setDraft({ id: s.id, name: s.name, code: s.code ?? '', address: s.address ?? '', location: s.location, boundary: s.boundary })}>
                          {tc('edit')}
                        </Button>
                        <Button size="xs" variant="ghost" colorPalette="red" onClick={() => archive(s)}>
                          {t('archive')}
                        </Button>
                      </HStack>
                    )}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
          {sites.length === 0 && (
            <Text color="fg.muted" mt="3">
              {t('empty')}
            </Text>
          )}
        </div>
        <GeoMap
          label={t('mapLabel')}
          markers={markers}
          polygons={draftPolygons}
          pick={mode}
          pickedPoint={draft?.location}
          draftRing={ring}
          onPickPoint={(p) => draft && setDraft({ ...draft, location: p })}
          onAddVertex={(v) => setRing((r) => [...r, v])}
          height={420}
        />
      </Grid>
    </>
  );
}
