import { Redirect } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';

export default function Index() {
  const { user, needsConsent } = useAuth();
  if (!user) return <Redirect href="/login" />;
  if (needsConsent) return <Redirect href="/consent" />;
  return <Redirect href="/(tabs)" />;
}
