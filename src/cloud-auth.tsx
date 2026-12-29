import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AuthKitProvider, useAuth, type User } from "@workos-inc/authkit-react";
import {
  ConvexProviderWithAuth,
  ConvexReactClient,
  useConvexAuth,
} from "convex/react";
import {
  cloudSettings,
  loginResponse,
  pendingKey,
  pendingLogin,
  teamRoute,
  type CloudSettings,
} from "./cloud-config";

export type Session = {
  enabled: boolean;
  loading: boolean;
  user: Pick<User, "id" | "email" | "firstName" | "lastName"> | null;
  canSignOut: boolean;
  signIn: () => Promise<void>;
  signUp: () => Promise<void>;
  signOut: () => Promise<void>;
  error: string;
};
const inactive: Session = {
  enabled: false,
  loading: false,
  user: null,
  canSignOut: false,
  error: "",
  signIn: async () => {},
  signUp: async () => {},
  signOut: async () => {},
};
const SessionContext = createContext<Session>(inactive);
export const useSession = () => useContext(SessionContext);

function useWorkOSForConvex() {
  const { user, isLoading, getAccessToken } = useAuth();
  // AuthKit can replace the profile object when a token is rotated. Depending
  // on that object makes Convex clear its session and request another refresh.
  const subject = user?.id;
  const fetchAccessToken = useCallback(
    async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
      if (!subject) return null;
      try {
        return await getAccessToken({ forceRefresh: forceRefreshToken });
      } catch {
        return null;
      }
    },
    [subject, getAccessToken],
  );
  return { isLoading, isAuthenticated: !!user, fetchAccessToken };
}

function moveTo(route: string) {
  // route is always an application hash from returnRoute, never an OAuth URL.
  history.replaceState(null, "", location.pathname + route);
  window.dispatchEvent(new Event("hashchange"));
}
type Response = {
  kind: ReturnType<typeof loginResponse>["kind"] | "signup";
  route: string;
};
function SessionBridge({
  children,
  config,
  response,
  expired,
}: {
  children: ReactNode;
  config: CloudSettings;
  response: Response;
  expired: boolean;
}) {
  const auth = useAuth();
  const convex = useConvexAuth();
  const [error, setError] = useState("");
  const [timeout, setTimeoutState] = useState(false);
  const [leaving, leave] = useState(false);
  const handled = useRef(false);
  const waiting = auth.isLoading || convex.isLoading;
  useEffect(() => {
    if (!waiting) {
      setTimeoutState(false);
      return;
    }
    const timer = setTimeout(() => setTimeoutState(true), 20000);
    return () => clearTimeout(timer);
  }, [waiting]);
  async function begin(signUp: boolean) {
    if (auth.isLoading || leaving) return;
    setError("");
    leave(true);
    try {
      const nonce = crypto.randomUUID();
      const route = location.hash;
      sessionStorage.setItem(
        pendingKey(config.clientId),
        pendingLogin(route, nonce, Date.now()),
      );
      const url = await (signUp ? auth.getSignUpUrl : auth.getSignInUrl)({
        state: nonce,
      });
      if (new URL(url).origin !== "https://" + config.apiHostname)
        throw new Error();
      location.assign(url);
    } catch {
      leave(false);
      setError(
        "Could not start sign-in. Enable browser storage and try again.",
      );
    }
  }
  useEffect(() => {
    if (auth.isLoading || handled.current) return;
    handled.current = true;
    if (response.kind === "exchange" && !auth.user)
      setError("Sign-in could not be completed. Start again in this tab.");
    if (response.kind === "failure")
      setError("Sign-in was cancelled or expired. Start again in this tab.");
    if ((response.kind === "login" || response.kind === "signup") && !auth.user)
      void begin(response.kind === "signup");
  }, [auth.isLoading, auth.user, response]);
  const permitted = convex.isAuthenticated && !expired && !leaving;
  const unavailable = timeout && waiting;
  const reason = expired
    ? "Your sign-in expired. Sign in again."
    : unavailable
      ? "The team service is taking too long. Check your connection and reload."
      : auth.user && !waiting && !convex.isAuthenticated
        ? "Team access could not be verified. Sign out and try again."
        : "";
  const session: Session = {
    enabled: true,
    loading: (waiting && !unavailable) || leaving,
    user:
      permitted && auth.user
        ? {
            id: auth.user.id,
            email: auth.user.email,
            firstName: auth.user.firstName,
            lastName: auth.user.lastName,
          }
        : null,
    canSignOut: !!auth.user && !expired,
    signIn: () => begin(false),
    signUp: () => begin(true),
    signOut: async () => {
      leave(true);
      try {
        auth.signOut({ returnTo: config.redirectUri });
      } catch {
        leave(false);
        setError("Could not finish sign-out. Reload and try again.");
      }
    },
    error: error || reason,
  };
  return (
    <SessionContext.Provider value={session}>
      {children}
    </SessionContext.Provider>
  );
}

function Configured({
  config,
  response,
  children,
}: {
  config: CloudSettings;
  response: Response;
  children: ReactNode;
}) {
  const [client] = useState(
    () => new ConvexReactClient(config.convexUrl, { logger: false }),
  );
  const [expired, expire] = useState(false);
  return (
    <AuthKitProvider
      clientId={config.clientId}
      redirectUri={config.redirectUri}
      apiHostname={config.apiHostname}
      devMode={config.devMode}
      onRefreshFailure={() => expire(true)}
    >
      <ConvexProviderWithAuth client={client} useAuth={useWorkOSForConvex}>
        <SessionBridge response={response} expired={expired} config={config}>
          {children}
        </SessionBridge>
      </ConvexProviderWithAuth>
    </AuthKitProvider>
  );
}

function OptIn({
  config,
  children,
}: {
  config: CloudSettings;
  children: ReactNode;
}) {
  const [response] = useState(() => {
    const query = new URLSearchParams(location.search);
    let raw = null;
    if (query.has("code") || query.has("error")) {
      try {
        raw = sessionStorage.getItem(pendingKey(config.clientId));
      } catch {
        /* No pending login. */
      }
    }
    return loginResponse(query, raw, Date.now());
  });
  const [active, activate] = useState<Response | null>(() =>
    response.kind === "login" ||
    response.kind === "exchange" ||
    (response.kind === "ordinary" && teamRoute(location.hash))
      ? response
      : null,
  );
  useEffect(() => {
    if (response.kind === "ordinary") return;
    try {
      sessionStorage.removeItem(pendingKey(config.clientId));
    } catch {
      /* storage disabled */
    }
    if (response.kind === "exchange") {
      // Preserve the validated callback until the SDK consumes it. The local
      // invitation is a fragment and never part of the redirect URI.
      history.replaceState(
        null,
        "",
        location.pathname + location.search + response.route,
      );
      window.dispatchEvent(new Event("hashchange"));
    } else moveTo(response.route);
  }, [response, config]);
  useEffect(() => {
    if (active) return;
    const check = () => {
      if (teamRoute(location.hash))
        activate({ kind: "ordinary", route: "#teams" });
    };
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, [active]);
  if (active)
    return (
      <Configured config={config} response={active}>
        {children}
      </Configured>
    );
  const enter = async (kind: "login" | "signup") => {
    if (!teamRoute(location.hash)) location.hash = "teams";
    activate({ kind, route: location.hash });
  };
  return (
    <SessionContext.Provider
      value={{
        ...inactive,
        enabled: true,
        error:
          response.kind === "failure"
            ? "Sign-in was cancelled or expired. Start again in this tab."
            : "",
        signIn: () => enter("login"),
        signUp: () => enter("signup"),
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function CloudProvider({ children }: { children: ReactNode }) {
  const [setup] = useState(() => {
    try {
      const config = cloudSettings(
        {
          VITE_WORKOS_CLIENT_ID: import.meta.env.VITE_WORKOS_CLIENT_ID,
          VITE_WORKOS_API_HOSTNAME: import.meta.env.VITE_WORKOS_API_HOSTNAME,
          VITE_CONVEX_URL: import.meta.env.VITE_CONVEX_URL,
        },
        new URL(import.meta.env.BASE_URL, location.origin).href,
      );
      return { config, error: "" };
    } catch {
      return {
        config: null,
        error:
          "Team sign-in is not configured correctly. Local reviews are still available.",
      };
    }
  });
  if (!setup.config)
    return (
      <SessionContext.Provider value={{ ...inactive, error: setup.error }}>
        {children}
      </SessionContext.Provider>
    );
  return <OptIn config={setup.config}>{children}</OptIn>;
}
