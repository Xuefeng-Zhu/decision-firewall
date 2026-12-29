// Vite resolves this provider only in tests/collaboration.browser.ts, in memory.
// The local fixture issuer replaces the sign-in ceremony. Convex still validates
// each signed identity before the workspace gets an authenticated session.
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  ConvexProviderWithAuth,
  ConvexReactClient,
  useConvexAuth,
} from "convex/react";
import type { Session } from "../src/cloud-auth";

type Profile = { url: string; name: "Avery" | "Riley"; token: string };
const context = createContext<Session | null>(null);
export function useSession() {
  const value = useContext(context);
  if (!value) throw new Error("Missing test session");
  return value;
}
const disabled = async () => {
  throw new Error("Interactive sign-in is outside this test.");
};
function Verified({
  profile,
  children,
}: {
  profile: Profile;
  children: ReactNode;
}) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const session: Session = {
    enabled: true,
    loading: isLoading,
    user: isAuthenticated
      ? {
          id:
            profile.name === "Avery"
              ? "team_fixture_00000001"
              : "team_fixture_00000002",
          firstName: profile.name,
          lastName: null,
          email: profile.name.toLowerCase() + "@example.invalid",
        }
      : null,
    canSignOut: false,
    signIn: disabled,
    signUp: disabled,
    signOut: disabled,
    error:
      isLoading || isAuthenticated
        ? ""
        : "Test identity was rejected by Convex.",
  };
  return (
    <context.Provider value={session}>
      <div
        role="note"
        style={{
          background: "#fff1cf",
          color: "#50350a",
          padding: 6,
          textAlign: "center",
          fontSize: "12px",
        }}
      >
        Synthetic identity · loopback Convex
      </div>
      {children}
    </context.Provider>
  );
}

function Connected({
  profile,
  children,
}: {
  profile: Profile;
  children: ReactNode;
}) {
  const [session] = useState(() => {
    const client = new ConvexReactClient(profile.url, { logger: false });
    const fetchAccessToken = async () => profile.token;
    const useAuth = () => ({
      isAuthenticated: true,
      isLoading: false,
      fetchAccessToken,
    });
    return { client, useAuth };
  });
  useEffect(
    () => () => {
      void session.client.close();
    },
    [session],
  );
  return (
    <ConvexProviderWithAuth client={session.client} useAuth={session.useAuth}>
      <Verified profile={profile}>{children}</Verified>
    </ConvexProviderWithAuth>
  );
}
export function CloudProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile>();
  useEffect(() => {
    if (location.hostname !== "127.0.0.1")
      throw new Error("Loopback test only.");
    fetch(import.meta.env.BASE_URL + "fixture-identity", {
      cache: "no-store",
      redirect: "error",
    })
      .then((response) => response.json())
      .then((value: Profile) => {
        if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(value.url))
          throw new Error("Invalid local test server.");
        setProfile(value);
      });
  }, []);
  return profile ? <Connected profile={profile}>{children}</Connected> : null;
}
