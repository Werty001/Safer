'use client';

import { Badge, Button, Checkbox, Grid, Heading, Input, Stack, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import { useSession } from '@/components/SessionProvider';
import { type PermissionInfo, type Role, usersApi } from '@/lib/auth';

type Draft = { id?: string; name: string; permissions: string[]; readOnly: boolean };

/** Roles and what each one may do: system roles are read-only, custom roles are a checklist of permissions grouped by module. */
export default function RolesPage() {
  const t = useTranslations('roles');
  const { can } = useSession();
  const manage = can('roles.manage');
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [catalogue, setCatalogue] = useState<PermissionInfo[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, perms] = await Promise.all([usersApi.roles(), usersApi.permissions()]);
      setRoles(list);
      setCatalogue(perms);
    } catch (e) {
      setError((e as Error).message);
      setRoles([]);
    }
  }, []);
  useEffect(() => {
    // Fetching on mount: the state is set after the request, not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const byModule = useMemo(() => {
    const groups = new Map<string, PermissionInfo[]>();
    for (const p of catalogue) groups.set(p.module, [...(groups.get(p.module) ?? []), p]);
    return [...groups.entries()];
  }, [catalogue]);

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError('');
    try {
      const body = { name: draft.name, permissions: draft.permissions };
      if (draft.id) await usersApi.updateRole(draft.id, body);
      else await usersApi.createRole(body);
      setDraft(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(role: Role) {
    if (!window.confirm(t('confirmDelete', { name: role.name }))) return;
    setError('');
    try {
      await usersApi.deleteRole(role.id);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!roles) return <Loading />;
  const toggle = (key: string, on: boolean) => draft && setDraft({ ...draft, permissions: on ? [...draft.permissions, key] : draft.permissions.filter((k) => k !== key) });

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          manage && (
            <Button size="sm" onClick={() => setDraft({ name: '', permissions: [], readOnly: false })}>
              {t('new')}
            </Button>
          )
        }
      />
      {error && (
        <Text role="alert" color="fg.error" mb="3">
          {error}
        </Text>
      )}
      <Grid templateColumns={{ base: '1fr', xl: '2fr 3fr' }} gap="6">
        <Stack gap="2">
          {roles.map((r) => (
            <Stack key={r.id} direction="row" align="center" gap="3" p="3" borderWidth="1px" borderRadius="md">
              <div style={{ flex: 1 }}>
                <Text fontWeight="medium">
                  {r.name} {r.is_system && <Badge>{t('system')}</Badge>}
                </Text>
                <Text textStyle="sm" color="fg.muted">
                  {t('permissionCount', { count: r.permissions.length })}
                </Text>
              </div>
              <Button size="xs" variant="outline" onClick={() => setDraft({ id: r.id, name: r.name, permissions: r.permissions, readOnly: r.is_system || !manage })}>
                {r.is_system || !manage ? t('view') : t('edit')}
              </Button>
              {manage && !r.is_system && (
                <Button size="xs" variant="outline" colorPalette="red" onClick={() => void remove(r)}>
                  {t('delete')}
                </Button>
              )}
            </Stack>
          ))}
        </Stack>
        {draft && (
          <Stack gap="4" p="4" borderWidth="1px" borderRadius="md">
            <Field label={t('name')} required>
              <Input value={draft.name} disabled={draft.readOnly} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </Field>
            {draft.readOnly && (
              <Text textStyle="sm" color="fg.muted">
                {t('readOnly')}
              </Text>
            )}
            {byModule.map(([module, perms]) => (
              <div key={module}>
                <Heading size="sm" mb="1">
                  {module}
                </Heading>
                <Stack gap="1">
                  {perms.map((p) => (
                    <Checkbox.Root key={p.key} size="sm" checked={draft.permissions.includes(p.key)} disabled={draft.readOnly} onCheckedChange={(e) => toggle(p.key, e.checked === true)}>
                      <Checkbox.HiddenInput />
                      <Checkbox.Control />
                      <Checkbox.Label>
                        {p.label}
                        <Text as="span" color="fg.muted" textStyle="xs" ms="2">
                          {p.description}
                        </Text>
                      </Checkbox.Label>
                    </Checkbox.Root>
                  ))}
                </Stack>
              </div>
            ))}
            <Stack direction="row" gap="2">
              {!draft.readOnly && (
                <Button loading={busy} disabled={draft.name.trim().length < 2 || draft.permissions.length === 0} onClick={() => void save()}>
                  {t('save')}
                </Button>
              )}
              <Button variant="outline" onClick={() => setDraft(null)}>
                {t('close')}
              </Button>
            </Stack>
          </Stack>
        )}
      </Grid>
    </>
  );
}
