'use client';

import { Button, Card, Flex, Input, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { forgetStepUp, needsEnrolment, requestStepUp, stepUpHeaders } from '@/lib/stepup';

/** Asks for the code from the authenticator app (or a recovery code) and gets the step-up token. */
function StepUpPrompt({ onDone }: { onDone: (ok: boolean) => void }) {
  const t = useTranslations('stepUp');
  const tc = useTranslations('common');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!code.trim()) return;
    setBusy(true);
    setError('');
    try {
      await requestStepUp(code);
      onDone(true);
    } catch (e) {
      const api = e instanceof ApiError ? e : null;
      setError(
        api?.code === 'WRONG_CODE'
          ? t('wrongCode')
          : api?.code === 'TOO_MANY_ATTEMPTS'
            ? t('tooManyAttempts')
            : (api?.message ?? tc('somethingWentWrong')),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card.Root mb="3" borderColor="orange.muted" role="group" aria-label={t('groupLabel')}>
      <Card.Body>
        <Text fontWeight="medium">{t('title')}</Text>
        <Text textStyle="sm" color="fg.muted" mb="2">
          {t('help')}
        </Text>
        <Flex gap="2" wrap="wrap" align="center">
          <Input
            autoFocus
            size="sm"
            width="260px"
            autoComplete="one-time-code"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder={t('placeholder')}
            aria-label={t('codeLabel')}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
          <Button size="sm" onClick={submit} loading={busy} disabled={!code.trim()}>
            {tc('confirm')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onDone(false)} disabled={busy}>
            {tc('cancel')}
          </Button>
        </Flex>
        {error && (
          <Text role="alert" color="fg.error" textStyle="sm" mt="2">
            {error}
          </Text>
        )}
      </Card.Body>
    </Card.Root>
  );
}

/**
 * `run(call)` makes a call that needs the second factor. It sends the step-up token it holds; if the API answers
 * STEP_UP_REQUIRED it asks for a code, then tries once more. Render `prompt` on the page. If the user has not
 * enrolled, or cancels, the original error is thrown for the page to show.
 */
export function useStepUp() {
  const [asking, setAsking] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  async function run<T>(call: (headers: Record<string, string>) => Promise<T>): Promise<T> {
    try {
      return await call(stepUpHeaders());
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'STEP_UP_REQUIRED' || needsEnrolment(e)) throw e;
      forgetStepUp();
      const ok = await new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setAsking(true);
      });
      if (!ok) throw e;
      return call(stepUpHeaders());
    }
  }

  const prompt = asking ? (
    <StepUpPrompt
      onDone={(ok) => {
        setAsking(false);
        resolver.current?.(ok);
        resolver.current = null;
      }}
    />
  ) : null;

  return { run, prompt };
}
