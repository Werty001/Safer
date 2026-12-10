import { Field as F } from '@chakra-ui/react';

/** A labelled form field with optional help and error text. */
export default function Field({
  label,
  helper,
  error,
  required,
  children,
}: {
  label: React.ReactNode;
  helper?: React.ReactNode;
  error?: React.ReactNode;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <F.Root required={required} invalid={!!error}>
      <F.Label>
        {label}
        {required && <F.RequiredIndicator />}
      </F.Label>
      {children}
      {helper && !error && <F.HelperText>{helper}</F.HelperText>}
      {error && <F.ErrorText>{error}</F.ErrorText>}
    </F.Root>
  );
}
