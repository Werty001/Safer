'use client';

import { Button, HStack, Input, Stack, Text } from '@chakra-ui/react';
import NextLink from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import Select from '@/components/Select';
import { type Area, type Site, orgApi } from '@/lib/org';

const flatten = (tree: Area[], depth = 0): { area: Area; depth: number }[] => tree.flatMap((a) => [{ area: a, depth }, ...flatten(a.children, depth + 1)]);

function Tree({ nodes }: { nodes: Area[] }) {
  return (
    <Stack as="ul" gap="1" ps="4" listStyleType="disc">
      {nodes.map((a) => (
        <li key={a.id}>
          <Text as="span">{a.name}</Text>
          {a.code && (
            <Text as="span" color="fg.muted" ms="2" textStyle="sm">
              {a.code}
            </Text>
          )}
          {a.children.length > 0 && <Tree nodes={a.children} />}
        </li>
      ))}
    </Stack>
  );
}

/** A site and its editable tree of areas (sectores). */
export default function SiteDetailPage() {
  const t = useTranslations('sites');
  const { id } = useParams<{ id: string }>();
  const [site, setSite] = useState<Site | null>(null);
  const [areas, setAreas] = useState<Area[] | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [parent, setParent] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, a] = await Promise.all([orgApi.site(id), orgApi.areas(id)]);
      setSite(s);
      setAreas(a);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  useEffect(() => {
    // Fetching on mount: the state is set after the request, not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function add() {
    try {
      await orgApi.createArea(id, { name, code: code || undefined, parent_area_id: parent || undefined });
      setName('');
      setCode('');
      setParent('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (error && !site) return <Text color="fg.error">{error}</Text>;
  if (!site || !areas) return <Loading />;

  return (
    <>
      <PageHeader
        title={site.name}
        description={site.address}
        actions={
          <Button size="sm" variant="outline" asChild>
            <NextLink href="/organizacion/establecimientos">{t('back')}</NextLink>
          </Button>
        }
      />
      <Text fontWeight="semibold" mb="2">
        {t('areasTitle')}
      </Text>
      {areas.length === 0 ? <Text color="fg.muted">{t('areasEmpty')}</Text> : <Tree nodes={areas} />}
      {error && (
        <Text role="alert" color="fg.error" mt="3">
          {error}
        </Text>
      )}
      <HStack mt="6" align="flex-end" wrap="wrap">
        <Field label={t('areaName')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t('code')}>
          <Input value={code} onChange={(e) => setCode(e.target.value)} />
        </Field>
        <Field label={t('areaParent')}>
          <Select label={t('areaParent')} value={parent} onChange={setParent} width="220px">
            <option value="">{t('areaNoParent')}</option>
            {flatten(areas).map(({ area, depth }) => (
              <option key={area.id} value={area.id}>
                {`${'— '.repeat(depth)}${area.name}`}
              </option>
            ))}
          </Select>
        </Field>
        <Button size="sm" onClick={add} disabled={!name.trim()}>
          {t('addArea')}
        </Button>
      </HStack>
    </>
  );
}
