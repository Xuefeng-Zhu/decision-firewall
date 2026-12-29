import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./style.css";
import type { Seed } from "./work-data";
import { CloudProvider } from "./cloud-auth";
import "./workspace.css";
import { Landing } from "./landing/Landing";

const Workbench = lazy(() =>
  import("./Workbench").then((m) => ({ default: m.Workbench })),
);
const IncidentApp = lazy(() => import("./IncidentApp"));

function Root() {
  const [incoming, transfer] = useState<Seed>();
  const [route, setRoute] = useState(location.hash);
  useEffect(() => {
    const update = () => {
      if (location.hash !== "#new") transfer(undefined);
      setRoute(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const example = ["#incident", "#study", "#guided"].includes(route);
  useEffect(() => {
    if (example)
      document.title =
        "Decision Firewall · " +
        (route === "#study" ? "Memory study" : "Incident review");
  }, [example, route]);
  if (!route || route === "#home") return <Landing />;
  return example ? (
    <Suspense
      fallback={
        <main className="loading" role="status">
          Loading incident evidence…
        </main>
      }
    >
      <IncidentApp
        start={(seed) => {
          transfer(seed);
          location.hash = "new";
        }}
      />
    </Suspense>
  ) : (
    <Suspense
      fallback={
        <main className="loading" role="status">
          Opening reviews…
        </main>
      }
    >
      <Workbench incoming={incoming} route={route.slice(1)} />
    </Suspense>
  );
}
createRoot(document.getElementById("root")!).render(
  <CloudProvider>
    <Root />
  </CloudProvider>,
);
