'use client';

import { Badge, Button, Card, Flex, Grid, Heading, Input, Table, Text } from '@chakra-ui/react';
import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import Select from '@/components/Select';
import { useSession } from '@/components/SessionProvider';
import { type CompanyHazard, type RiskProfile, libraryApi } from '@/lib/library';
import { type ProfileDetail, riskMapApi } from '@/lib/risk-map';
import { useOrg } from '../PanelShell';

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);

export default function RiskProfilesPage() {
  const t = useTranslations('riskProfiles');
  const { companyId } = useOrg();
  const { can } = useSession();
  const manage = can('risks.manage');
  const [profiles, setProfiles] = useState<RiskProfile[] | null>(null);
  const [hazards, setHazards] = useState<CompanyHazard[]>([]);
  const [detail, setDetail] = useState<ProfileDetail | null>(null);
  const [name, setName] = useState('');
  const [hazardId, setHazardId] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, h] = await Promise.all([libraryApi.riskProfiles(companyId), libraryApi.companyHazards(companyId)]);
      setProfiles(p);
      setHazards(h);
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

  if (!profiles) return <Loading />;
  const open = (id: string) => void riskMapApi.profile(id).then(setDetail).catch((e: Error) => setError(e.message));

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
      {manage && (
        <Grid templateColumns={{ base: '1fr', md: '3fr auto' }} gap="3" mb="6" alignItems="end">
          <Field label={t('newName')} helper={t('newHelp')}>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Button
            loading={busy}
            disabled={!slug(name)}
            onClick={() =>
              void guard(async () => {
                const created = await riskMapApi.createProfile(companyId, { code: slug(name), name_es: name.trim() });
                setName('');
                setNotice(t('created'));
                await load();
                open(created.id);
              })
            }
          >
            {t('create')}
          </Button>
        </Grid>
      )}
      <Grid templateColumns={{ base: '1fr', lg: '1fr 2fr' }} gap="6">
        <div>
          {profiles.length === 0 ? (
            <Text color="fg.muted">{t('empty')}</Text>
          ) : (
            <Table.Root size="sm">
              <Table.Body>
                {profiles.map((p) => (
                  <Table.Row key={p.id} onClick={() => open(p.id)} style={{ cursor: 'pointer' }} bg={detail?.id === p.id ? 'bg.muted' : undefined}>
                    <Table.Cell>{p.name_es}</Table.Cell>
                    <Table.Cell textAlign="end">
                      <Badge>{t('hazardsCount', { n: p.hazards })}</Badge>
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Root>
          )}
        </div>
        {detail && (
          <Card.Root>
            <Card.Body gap="4">
              <Flex align="center" gap="3" wrap="wrap">
                <Heading size="md">{detail.name_es}</Heading>
                <Button asChild size="xs" variant="outline">
                  <NextLink href="/mapa-de-riesgos">{t('openMap')}</NextLink>
                </Button>
              </Flex>
              {detail.description_es && <Text color="fg.muted">{detail.description_es}</Text>}
              <div>
                <Text fontWeight="medium" mb="1">
                  {t('hazards')}
                </Text>
                {detail.hazards.length === 0 ? (
                  <Text textStyle="sm" color="fg.muted">
                    {t('noHazards')}
                  </Text>
                ) : (
                  <Flex gap="2" wrap="wrap">
                    {detail.hazards.map((h) => (
                      <Badge key={h.hazard_id}>{h.name_es}</Badge>
                    ))}
                  </Flex>
                )}
                {manage && (
                  <Flex gap="2" mt="3" align="center">
                    <Select width="320px" label={t('addHazard')} value={hazardId} onChange={setHazardId}>
                      <option value="">{t('addHazard')}</option>
                      {hazards
                        .filter((h) => !detail.hazards.some((x) => x.hazard_id === h.id))
                        .map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name_es}
                          </option>
                        ))}
                    </Select>
                    <Button size="sm" loading={busy} disabled={!hazardId} onClick={() => void guard(async () => { await riskMapApi.addProfileHazard(detail.id, hazardId); setHazardId(''); open(detail.id); await load(); })}>
                      {t('add')}
                    </Button>
                  </Flex>
                )}
              </div>
              <div>
                <Text fontWeight="medium" mb="1">
                  {t('holders', { n: detail.employees.length })}
                </Text>
                {detail.employees.length === 0 ? (
                  <Text textStyle="sm" color="fg.muted">
                    {t('noHolders')}
                  </Text>
                ) : (
                  detail.employees.map((e) => (
                    <Text key={e.id} textStyle="sm">{`${e.last_name}, ${e.first_name}${e.job_title ? ` · ${e.job_title}` : ''}`}</Text>
                  ))
                )}
              </div>
              <Text textStyle="sm" color="fg.muted">
                {t('derived', { ppe: detail.ppe_item_type_ids.length, courses: detail.course_ids.length })}
              </Text>
            </Card.Body>
          </Card.Root>
        )}
      </Grid>
    </>
  );
}
