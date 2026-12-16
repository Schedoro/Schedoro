import { Redirect } from 'expo-router';

// on android, google sends the browser back to schedoro://sso-callback, which opens this route.
// the sign-in finishes on the auth screen, so just head to the start and let the guards pick the screen
export default function SsoCallback() {
  return <Redirect href="/" />;
}
