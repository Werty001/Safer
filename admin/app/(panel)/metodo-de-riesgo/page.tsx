'use client';

import { Badge, Box, Button, Card, Grid, Heading, Input, Table, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import { useSession } from '@/components/SessionProvider';
import { type Level, type MethodDefinition, type RiskMethod, levelOf, riskMethodsApi } from '@/lib/risk-methods';
import { useOrg } from '../PanelShell';

/** Keeps levels contiguous: each level ends where the next one starts. */
const withThresholds = (levels: Level[]): Level[] => levels.map((l, i) => ({ ...l, max: i < levels.length - 1 ? levels[i + 1].min : null }));

function Preview({ def, t }: { def: MethodDefinition; t: (k: string) => string }) {
  if (def.factors.length === 2 && def.factors.every((f) => f.values.length <= 5)) {
    const [rows, cols] = def.factors;
    const tall = [...rows.values].reverse();
    return (
      <Box overflowX="auto">
        <Table.Root size="sm" width="auto">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{`${rows.label_es} / ${cols.label_es}`}</Table.ColumnHeader>
              {cols.values.map((c) => (
                <Table.ColumnHeader key={c.value}>{`${c.value} ${c.label_es}`}</Table.ColumnHeader>
              ))}
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {tall.map((r) => (
              <Table.Row key={r.value}>
                <Table.Cell fontWeight="medium">{`${r.value} ${r.label_es}`}</Table.Cell>
                {cols.values.map((c) => {
                  const score = r.value * c.value;
                  const level = levelOf(def, score);
                  return (
                    <Table.Cell key={c.value} bg={level?.color} color="white" textAlign="center" title={level?.label_es}>
                      {score}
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
  return (
    <Grid templateColumns={{ base: '1fr', md: 'repeat(3, 1fr)' }} gap="4">
      {def.factors.map((f) => (
        <div key={f.key}>
          <Text fontWeight="medium">{f.label_es}</Text>
          {f.values.map((v) => (
            <Text key={v.value} textStyle="sm">{`${v.value}: ${v.label_es}`}</Text>
          ))}
        </div>
      ))}
      <Text textStyle="sm" color="fg.muted">
        {t('formula')}
      </Text>
    </Grid>
  );
}

export default function RiskMethodPage() {
  const t = useTranslations('riskMethods');
  const { companyId } = useOrg();
  const { can } = useSession();
  const manage = can('risks.manage');
  const [methods, setMethods] = useState<RiskMethod[] | null>(null);
  const [openId, setOpenId] = useState('');
  const [levels, setLevels] = useState<Level[] | null>(null);
  const [copyName, setCopyName] = useState<{ from: string; name: string } | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await riskMethodsApi.list();
      setMethods(list);
      setOpenId((id) => id || list.find((m) => m.current)?.id || list[0]?.id || '');
    } catch (e) {
      setError((e as Error).message);
      setMethods([]);
    }
  }, []);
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

  if (!methods) return <Loading />;
  const open = methods.find((m) => m.id === openId);
  const shown = open ? (levels && !open.built_in ? withThresholds(levels) : open.definition.levels) : [];
  const select = (id: string) => {
    setOpenId(id);
    setLevels(null);
  };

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
      <Grid templateColumns={{ base: '1fr', md: 'repeat(3, 1fr)' }} gap="4" mb="6">
        {methods.map((m) => (
          <Card.Root key={m.id} borderColor={m.id === openId ? 'blue.solid' : undefined}>
            <Card.Body gap="2">
              <Heading size="sm">
                {m.name_es} {m.current && <Badge colorPalette="green">{t('inUse')}</Badge>}
              </Heading>
              <Text textStyle="sm" color="fg.muted">
                {m.built_in ? t('builtIn') : t('custom')}
              </Text>
              <div>
                <Button size="xs" variant="outline" onClick={() => select(m.id)}>
                  {t('see')}
                </Button>
                {manage && !m.current && (
                  <Button size="xs" ms="2" loading={busy} onClick={() => void guard(async () => { await riskMethodsApi.choose(companyId, m.id); setNotice(t('chosen')); await load(); })}>
                    {t('use')}
                  </Button>
                )}
                {manage && (
                  <Button size="xs" variant="outline" ms="2" onClick={() => setCopyName({ from: m.id, name: `${m.name_es} ${t('copySuffix')}` })}>
                    {t('customise')}
                  </Button>
                )}
              </div>
            </Card.Body>
          </Card.Root>
        ))}
      </Grid>
      {copyName && (
        <Grid templateColumns={{ base: '1fr', md: '3fr auto auto' }} gap="3" mb="6" alignItems="end">
          <Field label={t('copyName')}>
            <Input value={copyName.name} onChange={(e) => setCopyName({ ...copyName, name: e.target.value })} />
          </Field>
          <Button
            loading={busy}
            disabled={!copyName.name.trim()}
            onClick={() =>
              void guard(async () => {
                const created = await riskMethodsApi.copy(companyId, copyName.from, copyName.name);
                setCopyName(null);
                setOpenId(created.id);
                setNotice(t('copied'));
                await load();
              })
            }
          >
            {t('createCopy')}
          </Button>
          <Button variant="outline" onClick={() => setCopyName(null)}>
            {t('cancel')}
          </Button>
        </Grid>
      )}
      {open && (
        <>
          <Heading size="md" mb="3">
            {open.name_es}
          </Heading>
          <Preview def={open.definition} t={t} />
          <Heading size="md" mt="6" mb="2">
            {t('levels')}
          </Heading>
          <Table.Root size="sm">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>{t('level')}</Table.ColumnHeader>
                <Table.ColumnHeader>{t('from')}</Table.ColumnHeader>
                <Table.ColumnHeader>{t('until')}</Table.ColumnHeader>
                <Table.ColumnHeader>{t('action')}</Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {shown.map((l, i) => (
                <Table.Row key={l.key}>
                  <Table.Cell>
                    {manage && !open.built_in ? (
                      <Input size="sm" aria-label={t('level')} value={(levels ?? open.definition.levels)[i].label_es} onChange={(e) => setLevels((levels ?? open.definition.levels).map((x, j) => (j === i ? { ...x, label_es: e.target.value } : x)))} />
                    ) : (
                      <Badge style={{ backgroundColor: l.color, color: 'white' }}>{l.label_es}</Badge>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    {manage && !open.built_in && i > 0 ? (
                      <Input size="sm" type="number" aria-label={t('from')} value={(levels ?? open.definition.levels)[i].min} onChange={(e) => setLevels((levels ?? open.definition.levels).map((x, j) => (j === i ? { ...x, min: Number(e.target.value) } : x)))} />
                    ) : (
                      l.min
                    )}
                  </Table.Cell>
                  <Table.Cell>{l.max ?? t('noLimit')}</Table.Cell>
                  <Table.Cell>{l.action_es}</Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
          {manage && !open.built_in && levels && (
            <Button mt="3" loading={busy} onClick={() => void guard(async () => { await riskMethodsApi.save(open.id, { ...open.definition, levels: withThresholds(levels) }); setLevels(null); setNotice(t('saved')); await load(); })}>
              {t('save')}
            </Button>
          )}
          {open.built_in && (
            <Text textStyle="sm" color="fg.muted" mt="3">
              {t('builtInHelp')}
            </Text>
          )}
        </>
      )}
    </>
  );
}
