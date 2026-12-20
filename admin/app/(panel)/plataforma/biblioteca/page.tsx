'use client';

import { Button, Grid, Input, Table, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import Select from '@/components/Select';
import { type Category, type LibraryHazard, libraryApi } from '@/lib/library';

const LEVELS = ['elimination', 'substitution', 'engineering', 'administrative', 'ppe'] as const;

export default function LibraryPage() {
  const t = useTranslations('library');
  const [items, setItems] = useState<LibraryHazard[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<LibraryHazard | null>(null);
  const [draft, setDraft] = useState<{ code: string; category_code: string; name_es: string } | null>(null);
  const [control, setControl] = useState({ hierarchy: 'engineering', description_es: '' });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [h, c] = await Promise.all([libraryApi.hazards(q), libraryApi.categories()]);
      setItems(h);
      setCategories(c);
    } catch (e) {
      setError((e as Error).message);
      setItems([]);
    }
  }, [q]);
  useEffect(() => {
    // Fetching on mount and when the search changes: the state is set after the request.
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
      if (!draft) return;
      await libraryApi.createHazard(draft);
      setDraft(null);
      setNotice(t('created'));
      await load();
    });
  const addControl = () =>
    guard(async () => {
      if (!open) return;
      setOpen(await libraryApi.addControl(open.id, control));
      setControl({ ...control, description_es: '' });
      setNotice(t('controlAdded'));
    });

  if (!items) return <Loading />;

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <Button size="sm" onClick={() => setDraft({ code: '', category_code: categories[0]?.code ?? 'physical', name_es: '' })}>
            {t('new')}
          </Button>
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
      {draft && (
        <Grid templateColumns={{ base: '1fr', md: '1fr 1fr 2fr auto auto' }} gap="3" mb="4" p="4" borderWidth="1px" borderRadius="md" alignItems="end">
          <Field label={t('code')} helper={t('codeHelp')} required>
            <Input value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} />
          </Field>
          <Field label={t('category')}>
            <Select label={t('category')} width="100%" value={draft.category_code} onChange={(v) => setDraft({ ...draft, category_code: v })}>
              {categories.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name_es}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('name')} required>
            <Input value={draft.name_es} onChange={(e) => setDraft({ ...draft, name_es: e.target.value })} />
          </Field>
          <Button loading={busy} disabled={!draft.code.trim() || !draft.name_es.trim()} onClick={() => void create()}>
            {t('save')}
          </Button>
          <Button variant="outline" onClick={() => setDraft(null)}>
            {t('cancel')}
          </Button>
        </Grid>
      )}
      <Input mb="4" aria-label={t('search')} placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      <Table.Root size="sm">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t('name')}</Table.ColumnHeader>
            <Table.ColumnHeader>{t('category')}</Table.ColumnHeader>
            <Table.ColumnHeader>{t('controls')}</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {items.map((h) => (
            <Table.Row key={h.id}>
              <Table.Cell>{h.name_es}</Table.Cell>
              <Table.Cell>{h.category_name}</Table.Cell>
              <Table.Cell>
                <Button size="xs" variant="outline" onClick={() => void libraryApi.hazard(h.id).then(setOpen)}>
                  {t('seeControls')}
                </Button>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
      {open && (
        <div>
          <Text fontWeight="medium" mt="6" mb="2">
            {open.name_es}
          </Text>
          {(open.controls ?? []).map((c) => (
            <Text key={c.id} textStyle="sm">
              {`${t(`levels.${c.hierarchy}`)}: ${c.description_es}`}
            </Text>
          ))}
          <Grid templateColumns={{ base: '1fr', md: '1fr 3fr auto' }} gap="3" mt="3" alignItems="end">
            <Field label={t('level')}>
              <Select label={t('level')} width="100%" value={control.hierarchy} onChange={(v) => setControl({ ...control, hierarchy: v })}>
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {t(`levels.${l}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('controlText')}>
              <Input value={control.description_es} onChange={(e) => setControl({ ...control, description_es: e.target.value })} />
            </Field>
            <Button loading={busy} disabled={!control.description_es.trim()} onClick={() => void addControl()}>
              {t('addControl')}
            </Button>
          </Grid>
        </div>
      )}
    </>
  );
}
