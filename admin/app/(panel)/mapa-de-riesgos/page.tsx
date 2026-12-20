'use client';

import { Badge, Box, Button, Card, Flex, Grid, Heading, Input, Table, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import Select from '@/components/Select';
import { useSession } from '@/components/SessionProvider';
import { formatDate } from '@/lib/format';
import { type CompanyHazard, type RiskProfile, libraryApi } from '@/lib/library';
import { orgApi } from '@/lib/org';
import { type Assessment, type Hierarchy, type LevelChip, type Places, type RiskMap, type ScopeType, HIERARCHY, riskMapApi } from '@/lib/risk-map';
import { type RiskMethod, levelOf, riskMethodsApi } from '@/lib/risk-methods';
import { useOrg } from '../PanelShell';

type ScopeOption = { key: string; type: ScopeType; id: string; label: string };
type Values = Record<string, number | ''>;
type Preview = { score: number; level: LevelChip } | null;

const chip = (l: { label_es: string; color: string } | null) => (l ? <Badge style={{ backgroundColor: l.color, color: 'white' }}>{l.label_es}</Badge> : null);

/** Counts per cell of the method's two factors, coloured by the level of that cell. */
function HeatMap({ map, method, residual }: { map: RiskMap; method: RiskMethod; residual: boolean }) {
  const heat = map.heatmap;
  if (!heat) return null;
  const cells = residual ? heat.residual : heat.inherent;
  const count = (x: number, y: number) => cells.find((c) => c.x === x && c.y === y)?.count ?? 0;
  return (
    <Box overflowX="auto">
      <Table.Root size="sm" width="auto">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{`${heat.y.label_es} / ${heat.x.label_es}`}</Table.ColumnHeader>
            {heat.x.values.map((x) => (
              <Table.ColumnHeader key={x.value} textAlign="center">
                {x.value}
              </Table.ColumnHeader>
            ))}
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {[...heat.y.values].reverse().map((y) => (
            <Table.Row key={y.value}>
              <Table.Cell fontWeight="medium">{`${y.value} ${y.label_es}`}</Table.Cell>
              {heat.x.values.map((x) => {
                const level = levelOf(method.definition, x.value * y.value);
                const n = count(x.value, y.value);
                return (
                  <Table.Cell key={x.value} textAlign="center" title={level?.label_es} style={{ backgroundColor: level?.color, color: 'white', opacity: n ? 1 : 0.3 }}>
                    {n || ''}
                  </Table.Cell>
                );
              })}
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Box>
  );
}

/** One assessment: factors with a live score, and its controls. A draft is edited here; an approved one is read and its controls followed up. */
function Editor({
  assessment,
  scope,
  companyId,
  method,
  hazards,
  manage,
  onChanged,
  onClose,
}: {
  assessment: Assessment | null;
  scope: ScopeOption;
  companyId: string;
  method: RiskMethod;
  hazards: CompanyHazard[];
  manage: boolean;
  onChanged: (id?: string) => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations('riskMap');
  const factors = method.definition.factors;
  const [hazardId, setHazardId] = useState(assessment?.hazard_id ?? '');
  const [activity, setActivity] = useState(assessment?.activity_es ?? '');
  const [inherent, setInherent] = useState<Values>(() => Object.fromEntries(factors.map((f) => [f.key, assessment?.factors[f.key] ?? ''])));
  const [residual, setResidual] = useState<Values>(() => Object.fromEntries(factors.map((f) => [f.key, assessment?.residual_factors?.[f.key] ?? ''])));
  const [preview, setPreview] = useState<{ inherent: Preview; residual: Preview }>({ inherent: null, residual: null });
  const [control, setControl] = useState<{ hierarchy: Hierarchy; description_es: string; verification_es: string }>({ hierarchy: 'engineering', description_es: '', verification_es: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const draft = !assessment || assessment.status === 'draft';
  const editable = manage && draft;
  const complete = (v: Values) => factors.every((f) => v[f.key] !== '');
  const anyResidual = factors.some((f) => residual[f.key] !== '');

  // The score shown here is only a preview: the server computes the real one when the assessment is saved.
  useEffect(() => {
    let cancelled = false;
    const score = (v: Values) => (factors.every((f) => v[f.key] !== '') ? riskMapApi.score(method.id, v as Record<string, number>).catch(() => null) : Promise.resolve(null));
    void Promise.all([score(inherent), score(residual)]).then(([i, r]) => {
      if (!cancelled) setPreview({ inherent: i, residual: r });
    });
    return () => {
      cancelled = true;
    };
  }, [inherent, residual, method.id, factors]);

  async function guard(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const body = () => ({ activity_es: activity, factors: inherent as Record<string, number>, residual_factors: anyResidual ? (residual as Record<string, number>) : null });
  const saveDraft = () =>
    guard(async () => {
      const saved = assessment ? await riskMapApi.update(assessment.id, body()) : await riskMapApi.create(companyId, { scope_type: scope.type, scope_id: scope.id, hazard_id: hazardId, ...body() });
      await onChanged(saved.id);
    });
  const factorSelects = (values: Values, set: (v: Values) => void, disabled: boolean) => (
    <Grid templateColumns={{ base: '1fr', md: `repeat(${factors.length}, 1fr)` }} gap="3">
      {factors.map((f) => (
        <Field key={f.key} label={f.label_es}>
          <Select width="100%" label={f.label_es} disabled={disabled} value={String(values[f.key])} onChange={(v) => set({ ...values, [f.key]: v === '' ? '' : Number(v) })}>
            <option value="">{t('choose')}</option>
            {f.values.map((v) => (
              <option key={v.value} value={v.value}>{`${v.value} · ${v.label_es}`}</option>
            ))}
          </Select>
        </Field>
      ))}
    </Grid>
  );
  const shown = (p: Preview, saved: LevelChip | null, score: number | null) => {
    const level = p?.level ?? saved;
    const value = p?.score ?? score;
    return level ? (
      <Flex gap="2" align="center">
        {chip(level)}
        <Text textStyle="sm">{`${t('score')}: ${value}`}</Text>
        <Text textStyle="sm" color="fg.muted">
          {level.action_es}
        </Text>
      </Flex>
    ) : null;
  };

  return (
    <Card.Root mb="6">
      <Card.Body gap="4">
        <Heading size="md">{assessment ? `${assessment.hazard_name} · ${t(`status.${assessment.status}`)} · ${t('version', { n: assessment.version })}` : t('newAssessment')}</Heading>
        {error && (
          <Text role="alert" color="fg.error">
            {error}
          </Text>
        )}
        <Grid templateColumns={{ base: '1fr', md: '1fr 1fr' }} gap="3">
          <Field label={t('hazard')} required>
            <Select width="100%" label={t('hazard')} disabled={!!assessment} value={hazardId} onChange={setHazardId}>
              <option value="">{t('choose')}</option>
              {hazards.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name_es}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('activity')} helper={t('activityHelp')}>
            <Input value={activity} disabled={!editable} onChange={(e) => setActivity(e.target.value)} />
          </Field>
        </Grid>
        <div>
          <Text fontWeight="medium" mb="2">
            {t('inherent')}
          </Text>
          {factorSelects(inherent, setInherent, !editable)}
          <Box mt="2">{shown(preview.inherent, assessment?.level ?? null, assessment?.score ?? null)}</Box>
        </div>
        <div>
          <Text fontWeight="medium" mb="1">
            {t('residual')}
          </Text>
          <Text textStyle="sm" color="fg.muted" mb="2">
            {t('residualHelp')}
          </Text>
          {factorSelects(residual, setResidual, !editable)}
          <Box mt="2">{shown(preview.residual, assessment?.residual_level ?? null, assessment?.residual_score ?? null)}</Box>
        </div>
        {assessment && (
          <div>
            <Text fontWeight="medium" mb="2">
              {t('controls')}
            </Text>
            {assessment.controls && assessment.controls.length > 0 ? (
              <Table.Root size="sm">
                <Table.Body>
                  {assessment.controls.map((c) => (
                    <Table.Row key={c.id}>
                      <Table.Cell>
                        <Badge>{t(`hierarchy.${c.hierarchy}`)}</Badge>
                      </Table.Cell>
                      <Table.Cell>
                        {c.description_es}
                        {c.verification_es && (
                          <Text textStyle="sm" color="fg.muted">
                            {`${t('verification')}: ${c.verification_es}`}
                          </Text>
                        )}
                      </Table.Cell>
                      <Table.Cell>
                        {manage && assessment.status !== 'superseded' ? (
                          <Button size="xs" variant={c.status === 'in_place' ? 'solid' : 'outline'} colorPalette={c.status === 'in_place' ? 'green' : 'gray'} loading={busy} onClick={() => void guard(async () => { await riskMapApi.updateControl(c.id, { status: c.status === 'in_place' ? 'planned' : 'in_place' }); await onChanged(assessment.id); })}>
                            {c.status === 'in_place' ? t('inPlace') : t('planned')}
                          </Button>
                        ) : (
                          <Badge>{c.status === 'in_place' ? t('inPlace') : t('planned')}</Badge>
                        )}
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Root>
            ) : (
              <Text textStyle="sm" color="fg.muted">
                {t('noControls')}
              </Text>
            )}
            {editable && (
              <Grid templateColumns={{ base: '1fr', md: '200px 2fr 2fr auto' }} gap="3" mt="3" alignItems="end">
                <Field label={t('hierarchyLabel')}>
                  <Select width="100%" label={t('hierarchyLabel')} value={control.hierarchy} onChange={(v) => setControl({ ...control, hierarchy: v as Hierarchy })}>
                    {HIERARCHY.map((h) => (
                      <option key={h} value={h}>
                        {t(`hierarchy.${h}`)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('controlDescription')}>
                  <Input value={control.description_es} onChange={(e) => setControl({ ...control, description_es: e.target.value })} />
                </Field>
                <Field label={t('verification')} helper={t('verificationHelp')}>
                  <Input value={control.verification_es} onChange={(e) => setControl({ ...control, verification_es: e.target.value })} />
                </Field>
                <Button
                  loading={busy}
                  disabled={!control.description_es.trim()}
                  onClick={() => void guard(async () => { await riskMapApi.addControl(assessment.id, control); setControl({ ...control, description_es: '', verification_es: '' }); await onChanged(assessment.id); })}
                >
                  {t('addControl')}
                </Button>
              </Grid>
            )}
          </div>
        )}
        <Flex gap="2" wrap="wrap">
          {editable && (
            <Button loading={busy} disabled={!hazardId || !complete(inherent)} onClick={() => void saveDraft()}>
              {assessment ? t('saveDraft') : t('createDraft')}
            </Button>
          )}
          {editable && assessment && (
            <Button colorPalette="green" loading={busy} onClick={() => void guard(async () => { await riskMapApi.approve(assessment.id); await onChanged(assessment.id); })}>
              {t('approve')}
            </Button>
          )}
          {manage && assessment?.status === 'approved' && (
            <Button variant="outline" loading={busy} onClick={() => void guard(async () => { const v = await riskMapApi.update(assessment.id, {}); await onChanged(v.id); })}>
              {t('newVersion')}
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            {t('close')}
          </Button>
        </Flex>
        {assessment?.status === 'approved' && (
          <Text textStyle="sm" color="fg.muted">
            {t('approvedHelp')}
          </Text>
        )}
      </Card.Body>
    </Card.Root>
  );
}

export default function RiskMapPage() {
  const t = useTranslations('riskMap');
  const { companyId } = useOrg();
  const { can } = useSession();
  const manage = can('risks.manage');
  const [places, setPlaces] = useState<Places | null>(null);
  const [options, setOptions] = useState<ScopeOption[]>([]);
  const [method, setMethod] = useState<RiskMethod | null>(null);
  const [hazards, setHazards] = useState<CompanyHazard[]>([]);
  const [scopeKey, setScopeKey] = useState('');
  const [map, setMap] = useState<RiskMap | null>(null);
  const [editor, setEditor] = useState<{ assessment: Assessment | null } | null>(null);
  const [residual, setResidual] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    // Fetching on mount: the state is set after the requests, not during the effect.
    void (async () => {
      try {
        const [pl, sites, works, profiles, methods, hz] = await Promise.all([
          riskMapApi.places(companyId),
          orgApi.sites(companyId),
          orgApi.fieldWorks(companyId),
          libraryApi.riskProfiles(companyId),
          riskMethodsApi.list(),
          libraryApi.companyHazards(companyId),
        ]);
        const areas = await Promise.all(sites.map((s) => orgApi.areas(s.id).then((list) => ({ site: s, list }))));
        const flat = (list: { id: string; name: string; children?: unknown[] }[]): { id: string; name: string }[] => list.flatMap((a) => [a, ...flat((a.children ?? []) as never)]);
        const opts: ScopeOption[] = [
          ...sites.map((s) => ({ key: `site:${s.id}`, type: 'site' as const, id: s.id, label: `${t('scopeSite')}: ${s.name}` })),
          ...areas.flatMap(({ site, list }) => flat(list).map((a) => ({ key: `area:${a.id}`, type: 'area' as const, id: a.id, label: `${t('scopeArea')}: ${site.name} › ${a.name}` }))),
          ...works.map((w) => ({ key: `field_work:${w.id}`, type: 'field_work' as const, id: w.id, label: `${t('scopeFieldWork')}: ${w.name}` })),
          ...(profiles as RiskProfile[]).map((p) => ({ key: `risk_profile:${p.id}`, type: 'risk_profile' as const, id: p.id, label: `${t('scopeProfile')}: ${p.name_es}` })),
        ];
        setPlaces(pl);
        setOptions(opts);
        setScopeKey((k) => k || opts[0]?.key || '');
        setMethod(methods.find((m) => m.current) ?? methods[0] ?? null);
        setHazards(hz);
      } catch (e) {
        setError((e as Error).message);
        setPlaces({ sites: [], field_works: [] });
      }
    })();
  }, [companyId, t]);

  const scope = useMemo(() => options.find((o) => o.key === scopeKey) ?? null, [options, scopeKey]);

  const loadMap = useCallback(async () => {
    if (!scope) {
      setMap(null);
      return;
    }
    try {
      setMap(await riskMapApi.map(companyId, scope.type, scope.id));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [companyId, scope]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMap();
  }, [loadMap]);

  async function changed(id?: string) {
    await loadMap();
    setPlaces(await riskMapApi.places(companyId));
    setEditor(id ? { assessment: await riskMapApi.get(id) } : null);
  }

  if (!places || !method) return error ? <Text color="fg.error">{error}</Text> : <Loading />;

  const placeCard = (key: string, p: Places['sites'][number]) => (
    <Card.Root key={key} borderColor={key === scopeKey ? 'blue.solid' : undefined} cursor="pointer" onClick={() => setScopeKey(key)}>
      <Card.Body gap="1" p="3">
        <Text fontWeight="medium">{p.name}</Text>
        <Flex gap="2" align="center" wrap="wrap">
          {p.worst_level ? chip(p.worst_level) : <Badge variant="outline">{t('notAssessed')}</Badge>}
          <Text textStyle="xs" color="fg.muted">
            {t('assessmentsCount', { n: p.assessments })}
          </Text>
          {p.overdue > 0 && <Badge colorPalette="red">{t('overdue')}</Badge>}
        </Flex>
      </Card.Body>
    </Card.Root>
  );

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          manage && scope && !editor ? (
            <Button onClick={() => setEditor({ assessment: null })}>{t('newAssessment')}</Button>
          ) : undefined
        }
      />
      {error && (
        <Text role="alert" color="fg.error" mb="3">
          {error}
        </Text>
      )}
      {(places.sites.length > 0 || places.field_works.length > 0) && (
        <>
          <Heading size="sm" mb="2">
            {t('byPlace')}
          </Heading>
          <Grid templateColumns={{ base: '1fr', md: 'repeat(3, 1fr)' }} gap="3" mb="6">
            {places.sites.map((s) => placeCard(`site:${s.id}`, s))}
            {places.field_works.map((w) => placeCard(`field_work:${w.id}`, w))}
          </Grid>
        </>
      )}
      <Flex gap="3" align="center" mb="4" wrap="wrap">
        <Text fontWeight="medium">{t('see')}</Text>
        <Select width="360px" label={t('see')} value={scopeKey} onChange={(v) => { setScopeKey(v); setEditor(null); }}>
          {options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </Select>
      </Flex>
      {!scope && (
        <Text color="fg.muted">{t('nothingToSee')}</Text>
      )}
      {scope && editor && (
        <Editor key={editor.assessment?.id ?? 'new'} assessment={editor.assessment} scope={scope} companyId={companyId} method={method} hazards={hazards} manage={manage} onChanged={changed} onClose={() => setEditor(null)} />
      )}
      {scope && map && (
        <>
          <Flex gap="3" align="center" wrap="wrap" mb="3">
            {(residual ? map.residual : map.inherent).map((l) => (
              <Badge key={l.key} size="lg" style={{ backgroundColor: l.color, color: 'white' }}>{`${l.label_es}: ${l.count}`}</Badge>
            ))}
            {map.overdue > 0 && <Badge size="lg" colorPalette="red">{t('overdueCount', { n: map.overdue })}</Badge>}
            <Button size="xs" variant="outline" onClick={() => setResidual(!residual)}>
              {residual ? t('showInherent') : t('showResidual')}
            </Button>
          </Flex>
          {map.heatmap && (
            <Box mb="6">
              <Heading size="sm" mb="2">
                {residual ? t('heatResidual') : t('heatInherent')}
              </Heading>
              <HeatMap map={map} method={method} residual={residual} />
            </Box>
          )}
          {map.assessments.length === 0 ? (
            <Text color="fg.muted">{t('empty')}</Text>
          ) : (
            <Box overflowX="auto">
              <Table.Root size="sm">
                <Table.Header>
                  <Table.Row>
                    <Table.ColumnHeader>{t('hazard')}</Table.ColumnHeader>
                    <Table.ColumnHeader>{t('inherent')}</Table.ColumnHeader>
                    <Table.ColumnHeader>{t('residual')}</Table.ColumnHeader>
                    <Table.ColumnHeader>{t('controls')}</Table.ColumnHeader>
                    <Table.ColumnHeader>{t('statusLabel')}</Table.ColumnHeader>
                    <Table.ColumnHeader>{t('review')}</Table.ColumnHeader>
                    <Table.ColumnHeader />
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {map.assessments.map((a) => (
                    <Table.Row key={a.id}>
                      <Table.Cell>
                        {a.hazard_name}
                        {a.activity_es && (
                          <Text textStyle="xs" color="fg.muted">
                            {a.activity_es}
                          </Text>
                        )}
                      </Table.Cell>
                      <Table.Cell>{chip(a.level)}</Table.Cell>
                      <Table.Cell>{a.residual_level ? chip(a.residual_level) : t('dash')}</Table.Cell>
                      <Table.Cell>{`${a.controls_in_place}/${a.controls_count}`}</Table.Cell>
                      <Table.Cell>
                        <Badge colorPalette={a.status === 'approved' ? 'green' : 'gray'}>{t(`status.${a.status}`)}</Badge>
                      </Table.Cell>
                      <Table.Cell>
                        {a.review_overdue ? <Badge colorPalette="red">{t('overdue')}</Badge> : a.review_due ? formatDate(a.review_due) : t('dash')}
                      </Table.Cell>
                      <Table.Cell>
                        <Button size="xs" variant="outline" onClick={() => void riskMapApi.get(a.id).then((full) => setEditor({ assessment: full })).catch((e: Error) => setError(e.message))}>
                          {t('open')}
                        </Button>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Root>
            </Box>
          )}
        </>
      )}
    </>
  );
}
