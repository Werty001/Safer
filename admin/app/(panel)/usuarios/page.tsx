'use client';

import { Badge, Button, Grid, Input, Table, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import PageHeader from '@/components/PageHeader';
import Select from '@/components/Select';
import { useSession } from '@/components/SessionProvider';
import { type CompanyUser, type Role, usersApi } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { useOrg } from '../PanelShell';

const STATUS_COLOR = { active: 'green', invited: 'orange', disabled: 'gray' } as const;

export default function UsersPage() {
  const t = useTranslations('users');
  const { companyId } = useOrg();
  const { can, me } = useSession();
  const manage = can('users.manage');
  const [users, setUsers] = useState<CompanyUser[] | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [draft, setDraft] = useState<{ email: string; display_name: string; role_id: string } | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, roleList] = await Promise.all([usersApi.list(companyId), usersApi.roles()]);
      setUsers(list);
      setRoles(roleList);
    } catch (e) {
      setError((e as Error).message);
      setUsers([]);
    }
  }, [companyId]);
  useEffect(() => {
    // Fetching on mount: the state is set after the request, not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function invite() {
    if (!draft) return;
    setBusy(true);
    setError('');
    try {
      const res = await usersApi.invite(companyId, draft);
      setNotice(res.invited ? t('invited', { email: draft.email }) : t('added', { email: draft.email }));
      setDraft(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(userId: string, roleId: string) {
    setError('');
    setNotice('');
    try {
      await usersApi.changeRole(userId, companyId, roleId);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!users) return <Loading />;
  const assignable = roles.filter((r) => r.id !== 'contractor_admin' && (r.id !== 'platform_admin' || me?.user.platform_admin));

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          manage && (
            <Button size="sm" onClick={() => setDraft({ email: '', display_name: '', role_id: assignable.find((r) => r.id === 'viewer')?.id ?? assignable[0]?.id ?? '' })}>
              {t('invite')}
            </Button>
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
      {draft && (
        <Grid templateColumns={{ base: '1fr', md: '1fr 1fr 1fr auto' }} gap="3" mb="4" p="4" borderWidth="1px" borderRadius="md" alignItems="end">
          <Field label={t('email')} required>
            <Input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
          </Field>
          <Field label={t('name')} required>
            <Input value={draft.display_name} onChange={(e) => setDraft({ ...draft, display_name: e.target.value })} />
          </Field>
          <Field label={t('role')} required>
            <Select label={t('role')} width="100%" value={draft.role_id} onChange={(v) => setDraft({ ...draft, role_id: v })}>
              {assignable.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button loading={busy} disabled={!draft.email || !draft.display_name || !draft.role_id} onClick={() => void invite()}>
            {t('send')}
          </Button>
        </Grid>
      )}
      <Table.Root size="sm">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t('name')}</Table.ColumnHeader>
            <Table.ColumnHeader>{t('email')}</Table.ColumnHeader>
            <Table.ColumnHeader>{t('role')}</Table.ColumnHeader>
            <Table.ColumnHeader>{t('status')}</Table.ColumnHeader>
            <Table.ColumnHeader>{t('twoFactor')}</Table.ColumnHeader>
            <Table.ColumnHeader>{t('lastLogin')}</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {users.map((u) => (
            <Table.Row key={u.user_id}>
              <Table.Cell>{u.display_name}</Table.Cell>
              <Table.Cell>{u.email}</Table.Cell>
              <Table.Cell>
                {manage && u.user_id !== me?.user.id ? (
                  <Select label={t('role')} width="220px" value={u.role_id} onChange={(v) => void changeRole(u.user_id, v)}>
                    {assignable.some((r) => r.id === u.role_id) ? null : <option value={u.role_id}>{u.role_name}</option>}
                    {assignable.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </Select>
                ) : (
                  u.role_name
                )}
              </Table.Cell>
              <Table.Cell>
                <Badge colorPalette={STATUS_COLOR[u.status]}>{t(`statuses.${u.status}`)}</Badge>
              </Table.Cell>
              <Table.Cell>{u.two_factor ? t('yes') : t('no')}</Table.Cell>
              <Table.Cell>{u.last_login_at ? formatDateTime(u.last_login_at) : t('never')}</Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </>
  );
}
