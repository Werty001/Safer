import { Button, Field, Input, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import CenteredCard from '@/components/CenteredCard';

/** Placeholder sign-in. The real form arrives with SF-003 (auth, users, roles and permissions). */
export default function SignInPage() {
  const t = useTranslations('signIn');
  return (
    <CenteredCard title={t('title')}>
      <Text color="fg.muted" textStyle="sm">
        {t('placeholderNotice')}
      </Text>
      <Field.Root disabled>
        <Field.Label>{t('email')}</Field.Label>
        <Input type="email" placeholder={t('emailPlaceholder')} />
      </Field.Root>
      <Field.Root disabled>
        <Field.Label>{t('password')}</Field.Label>
        <Input type="password" />
      </Field.Root>
      <Button disabled>{t('submit')}</Button>
    </CenteredCard>
  );
}
