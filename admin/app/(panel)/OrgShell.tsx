'use client';

import { Box, Button, Flex, Heading, Input, Link, Stack, Text } from '@chakra-ui/react';
import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import Field from '@/components/Field';
import Loading from '@/components/Loading';
import Select from '@/components/Select';
import { type Company, orgApi, stubStore } from '@/lib/org';

type OrgState = { companies: Company[]; companyId: string; reload: () => void };
const OrgContext = createContext<OrgState>({ companies: [], companyId: '', reload: () => undefined });

/** The acting company chosen in the header. Pages read it with `useOrg()`. */
export const useOrg = () => useContext(OrgContext);

/**
 * Header with the company switcher (SF-002) around every organisation page. Until sign-in exists (SF-003) it also asks
 * for the account id once, in development only.
 */
export default function OrgShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations('org');
  const [tenant, setTenant] = useState<string | null>(null);
  const [draftTenant, setDraftTenant] = useState('');
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [companyId, setCompanyId] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const list = await orgApi.companies();
      setCompanies(list);
      const saved = stubStore.getCompany();
      const pick = list.find((c) => c.id === saved)?.id ?? list[0]?.id ?? '';
      stubStore.setCompany(pick);
      setCompanyId(pick);
      setError('');
    } catch (e) {
      setError((e as Error).message);
      setCompanies([]);
    }
  }, []);

  useEffect(() => {
    // The stub tenant lives in browser storage, which only exists on the client.
    const current = stubStore.getTenant();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTenant(current);
    if (current) void load();
  }, [load]);

  if (tenant === null) return <Loading />;

  if (!tenant) {
    return (
      <Flex minHeight="100vh" align="center" justify="center" p="4">
        <Stack gap="3" width="full" maxWidth="420px">
          <Heading size="lg">{t('devAccessTitle')}</Heading>
          <Text color="fg.muted" textStyle="sm">
            {t('devAccessHelp')}
          </Text>
          <Field label={t('tenantId')}>
            <Input value={draftTenant} onChange={(e) => setDraftTenant(e.target.value.trim())} />
          </Field>
          <Button
            disabled={!draftTenant}
            onClick={() => {
              stubStore.setTenant(draftTenant);
              setTenant(draftTenant);
              void load();
            }}
          >
            {t('continue')}
          </Button>
        </Stack>
      </Flex>
    );
  }

  return (
    <OrgContext.Provider value={{ companies: companies ?? [], companyId, reload: () => void load() }}>
      <Flex align="center" gap="4" wrap="wrap" px="6" py="3" borderBottomWidth="1px" bg="bg.subtle">
        <Heading size="md">{t('section')}</Heading>
        <Link asChild>
          <NextLink href="/organizacion/establecimientos">{t('navSites')}</NextLink>
        </Link>
        <Link asChild>
          <NextLink href="/organizacion/obras">{t('navFieldWorks')}</NextLink>
        </Link>
        <Box ms="auto">
          <Select
            label={t('company')}
            width="260px"
            value={companyId}
            onChange={(v) => {
              stubStore.setCompany(v);
              setCompanyId(v);
            }}
          >
            {(companies ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.legal_name}
              </option>
            ))}
          </Select>
        </Box>
      </Flex>
      <Box p="6">
        {error && (
          <Text role="alert" color="fg.error" mb="3">
            {error}
          </Text>
        )}
        {companies === null ? <Loading /> : companyId ? <div key={companyId}>{children}</div> : <Text>{t('noCompanies')}</Text>}
      </Box>
    </OrgContext.Provider>
  );
}
