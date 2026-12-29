import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./style.css";
import { CloudProvider } from "./cloud-auth";
import "./workspace.css";
import { Landing } from "./landing/Landing";

const Workbench = lazy(() =>
  import("./Workbench").then((m) => ({ default: m.Workbench })),
);

function Root() {
  const [route, setRoute] = useState(location.hash);
  useEffect(() => {
    const update = () => {
      setRoute(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  if (!route || route === "#home") return <Landing />;
  return (
    <Suspense
      fallback={
        <main className="loading" role="status">
          Opening workspace…
        </main>
      }
    >
      <Workbench route={route.slice(1)} />
    </Suspense>
  );
}
createRoot(document.getElementById("root")!).render(
  <CloudProvider>
    <Root />
  </CloudProvider>,
);
