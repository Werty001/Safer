'use client';

import { Alert, Box, Button, Flex, Link, Text } from '@chakra-ui/react';
import NextLink from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import Loading from '@/components/Loading';
import Logo from '@/components/Logo';
import Select from '@/components/Select';
import { useSession } from '@/components/SessionProvider';

/** The acting company chosen in the header. Pages read it with `useOrg()`. */
export const useOrg = () => {
  const { me, companyId } = useSession();
  return { companyId, companies: me?.memberships ?? [] };
};

/** Header with the navigation, the company switcher and sign-out. Sends people who are not signed in to the sign-in page. */
export default function PanelShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations('shell');
  const { status, me, companyId, setCompanyId, signOut, can } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === 'out') router.replace('/');
  }, [status, router]);

  if (status !== 'in' || !me) return <Loading />;
  const mustSetUp2fa = me.two_factor.required && !me.two_factor.enabled;

  return (
    <>
      <Flex align="center" gap="4" wrap="wrap" px="6" py="3" borderBottomWidth="1px" bg="bg.subtle">
        <NextLink href="/" aria-label={t('appName')}>
          <Logo height={28} />
        </NextLink>
        {(me.memberships.length > 0 || me.tenants.length > 0) && (
          <Link asChild>
            <NextLink href="/organizacion/empresas">{t('navCompanies')}</NextLink>
          </Link>
        )}
        {me.user.platform_admin && (
          <Link asChild>
            <NextLink href="/plataforma/cuentas">{t('navAccounts')}</NextLink>
          </Link>
        )}
        <Link asChild>
          <NextLink href="/organizacion/establecimientos">{t('navSites')}</NextLink>
        </Link>
        <Link asChild>
          <NextLink href="/organizacion/obras">{t('navFieldWorks')}</NextLink>
        </Link>
        {can('risks.view') && (
          <Link asChild>
            <NextLink href="/peligros">{t('navHazards')}</NextLink>
          </Link>
        )}
        {me.user.platform_admin && (
          <Link asChild>
            <NextLink href="/plataforma/biblioteca">{t('navLibrary')}</NextLink>
          </Link>
        )}
        {can('employees.view') && (
          <Link asChild>
            <NextLink href="/trabajadores">{can('contractors.manage') || !can('contractors.view') ? t('navEmployees') : t('navOwnEmployees')}</NextLink>
          </Link>
        )}
        {can('documents.view') && (
          <Link asChild>
            <NextLink href="/documentos">{t('navDocuments')}</NextLink>
          </Link>
        )}
        {can('risks.view') && (
          <Link asChild>
            <NextLink href="/mapa-de-riesgos">{t('navRiskMap')}</NextLink>
          </Link>
        )}
        {can('risks.view') && (
          <Link asChild>
            <NextLink href="/perfiles-de-riesgo">{t('navRiskProfiles')}</NextLink>
          </Link>
        )}
        {can('risks.view') && (
          <Link asChild>
            <NextLink href="/metodo-de-riesgo">{t('navRiskMethod')}</NextLink>
          </Link>
        )}
        {can('contractors.view') && (
          <Link asChild>
            <NextLink href="/contratistas">{can('contractors.manage') ? t('navContractors') : t('navOwnContractor')}</NextLink>
          </Link>
        )}
        {can('users.view') && (
          <Link asChild>
            <NextLink href="/usuarios">{t('navUsers')}</NextLink>
          </Link>
        )}
        {can('users.view') && (
          <Link asChild>
            <NextLink href="/roles">{t('navRoles')}</NextLink>
          </Link>
        )}
        <Link asChild>
          <NextLink href="/seguridad">{t('navSecurity')}</NextLink>
        </Link>
        <Flex ms="auto" align="center" gap="3">
          {me.memberships.length > 0 && (
            <Select label={t('company')} width="260px" value={companyId} onChange={setCompanyId}>
              {me.memberships.map((m) => (
                <option key={m.company_id} value={m.company_id}>
                  {m.company_name}
                </option>
              ))}
            </Select>
          )}
          <Text textStyle="sm" color="fg.muted">
            {me.user.display_name}
          </Text>
          <Button size="sm" variant="outline" onClick={() => void signOut()}>
            {t('signOut')}
          </Button>
        </Flex>
      </Flex>
      <Box p="6">
        {mustSetUp2fa && (
          <Alert.Root status="warning" mb="4">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t('twoFactorRequiredTitle')}</Alert.Title>
              <Alert.Description>
                {t('twoFactorRequiredText')}{' '}
                <Link asChild>
                  <NextLink href="/seguridad">{t('twoFactorRequiredAction')}</NextLink>
                </Link>
              </Alert.Description>
            </Alert.Content>
          </Alert.Root>
        )}
        {companyId || pathname.startsWith('/organizacion/empresas') || pathname.startsWith('/plataforma') || pathname.startsWith('/seguridad') ? (
          <div key={companyId}>{children}</div>
        ) : (
          <Text>{me.user.platform_admin ? t('noCompaniesPlatform') : me.tenants.length > 0 ? t('noCompaniesAdmin') : t('noCompanies')}</Text>
        )}
      </Box>
    </>
  );
}
