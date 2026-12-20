'use client';

import { Badge, Button, Card, Heading, Table, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import { useSession } from '@/components/SessionProvider';
import { type CompanyHazard, type Industry, type PackResult, type RiskProfile, type UpdateDiff, libraryApi } from '@/lib/library';
import { useOrg } from '../PanelShell';

export default function HazardsPage() {
  const t = useTranslations('hazards');
  const { companyId } = useOrg();
  const { can } = useSession();
  const manage = can('risks.manage');
  const [industries, setIndustries] = useState<Industry[]>([]);
  const [profiles, setProfiles] = useState<RiskProfile[] | null>(null);
  const [hazards, setHazards] = useState<CompanyHazard[]>([]);
  const [preview, setPreview] = useState<{ industry: string; result: PackResult } | null>(null);
  const [diff, setDiff] = useState<UpdateDiff | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, h, i] = await Promise.all([libraryApi.riskProfiles(companyId), libraryApi.companyHazards(companyId), libraryApi.industries()]);
      setProfiles(p);
      setHazards(h);
      setIndustries(i);
    } catch (e) {
      setError((e as Error).message);
      setProfiles([]);
    }
  }, [companyId]);
  useEffect(() => {
    // Fetching on mount: the state is set after the request, not during the effect.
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

  const check = (industry: string) => guard(async () => setPreview({ industry, result: await libraryApi.applyPack(companyId, industry, true) }));
  const apply = () =>
    guard(async () => {
      if (!preview) return;
      const r = await libraryApi.applyPack(companyId, preview.industry, false);
      setNotice(t('applied', { profiles: r.risk_profiles, hazards: r.hazards }));
      setPreview(null);
      await load();
    });
  const showDiff = (id: string) => guard(async () => setDiff(await libraryApi.diff(companyId, id)));
  const accept = (id: string) =>
    guard(async () => {
      await libraryApi.accept(companyId, id);
      setDiff(null);
      setNotice(t('accepted'));
      await load();
    });

  if (!profiles) return <Loading />;
  const pending = hazards.filter((h) => h.update_pending);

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
      {manage && industries.length > 0 && (
        <Card.Root mb="6">
          <Card.Body gap="3">
            <Heading size="md">{t('packsTitle')}</Heading>
            <Text color="fg.muted">{profiles.length === 0 ? t('packsEmpty') : t('packsAgain')}</Text>
            {industries.map((i) => (
              <div key={i.code}>
                <Text fontWeight="medium">
                  {i.name_es} {i.draft && <Badge colorPalette="orange">{t('draft')}</Badge>}
                </Text>
                {preview?.industry === i.code ? (
                  <>
                    <Text my="2">{t('willCreate', { profiles: preview.result.risk_profiles, hazards: preview.result.hazards, controls: preview.result.controls })}</Text>
                    <Button size="sm" loading={busy} onClick={() => void apply()}>
                      {t('apply')}
                    </Button>
                    <Button size="sm" variant="outline" ms="2" onClick={() => setPreview(null)}>
                      {t('cancel')}
                    </Button>
                  </>
                ) : (
                  <Button size="sm" mt="2" loading={busy} onClick={() => void check(i.code)}>
                    {t('review')}
                  </Button>
                )}
              </div>
            ))}
          </Card.Body>
        </Card.Root>
      )}

      {pending.length > 0 && (
        <Card.Root mb="6" borderColor="orange.solid">
          <Card.Body gap="2">
            <Heading size="md">{t('updatesTitle')}</Heading>
            {pending.map((h) => (
              <div key={h.id}>
                <Text>
                  {h.name_es}{' '}
                  <Button size="xs" variant="outline" ms="2" loading={busy} onClick={() => void showDiff(h.id)}>
                    {t('seeChanges')}
                  </Button>
                </Text>
                {diff?.hazard_id === h.id && (
                  <div>
                    {diff.changes.map((c) => (
                      <Text key={c.field} textStyle="sm">
                        {`${t(`fields.${c.field}`)}: ${c.current} → ${c.library}`}
                      </Text>
                    ))}
                    {diff.new_controls.map((c) => (
                      <Text key={c.id} textStyle="sm">
                        {`${t('newControl')}: ${c.description_es}`}
                      </Text>
                    ))}
                    {manage && (
                      <Button size="xs" mt="2" loading={busy} onClick={() => void accept(h.id)}>
                        {t('accept')}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </Card.Body>
        </Card.Root>
      )}

      <Heading size="md" mb="2">
        {t('profilesTitle')}
      </Heading>
      {profiles.length === 0 ? (
        <Text color="fg.muted" mb="6">
          {t('noProfiles')}
        </Text>
      ) : (
        <Table.Root size="sm" mb="6">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('profile')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('hazardsCount')}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {profiles.map((p) => (
              <Table.Row key={p.id}>
                <Table.Cell>{p.name_es}</Table.Cell>
                <Table.Cell>{p.hazards}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      )}

      <Heading size="md" mb="2">
        {t('hazardsTitle')}
      </Heading>
      {hazards.length === 0 ? (
        <Text color="fg.muted">{t('noHazards')}</Text>
      ) : (
        <Table.Root size="sm">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t('hazard')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('category')}</Table.ColumnHeader>
              <Table.ColumnHeader>{t('controls')}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {hazards.map((h) => (
              <Table.Row key={h.id}>
                <Table.Cell>{h.name_es}</Table.Cell>
                <Table.Cell>{h.category_name}</Table.Cell>
                <Table.Cell>{h.controls}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      )}
    </>
  );
}
