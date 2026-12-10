import { Button, Field, Input, Text } from '@chakra-ui/react';
import CenteredCard from '@/components/CenteredCard';

/** Placeholder sign-in. The real form arrives with SF-003 (auth, users, roles and permissions). */
export default function SignInPage() {
  return (
    <CenteredCard title="Iniciar sesión">
      <Text color="fg.muted" textStyle="sm">
        El acceso se habilita con el ticket de autenticación. Esta pantalla es un marcador de posición.
      </Text>
      <Field.Root disabled>
        <Field.Label>Correo electrónico</Field.Label>
        <Input type="email" placeholder="nombre@empresa.com" />
      </Field.Root>
      <Field.Root disabled>
        <Field.Label>Contraseña</Field.Label>
        <Input type="password" />
      </Field.Root>
      <Button disabled>Ingresar</Button>
    </CenteredCard>
  );
}
