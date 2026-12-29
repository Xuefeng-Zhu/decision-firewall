import { Component, lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./style.css";
import { CloudProvider } from "./cloud-auth";
import "./workspace.css";
import { Landing } from "./landing/Landing";

const Repository =
  import.meta.env.MODE !== "pages"
    ? lazy(() => import("./firewall/App"))
    : null;

const Workbench = lazy(() =>
  import("./Workbench").then((m) => ({ default: m.Workbench })),
);

// An older tab can request a retired module after a deployment.
class Workspace extends Component<{ route: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(previous: { route: string }, prior: { failed: boolean }) {
    if (prior.failed && previous.route !== this.props.route)
      this.setState({ failed: false });
  }
  render() {
    if (this.state.failed)
      return (
        <main className="loading load-error">
          <img src={import.meta.env.BASE_URL + "mark.svg"} alt="" />
          <h1>This view couldn’t load</h1>
          <p role="alert">
            Check your connection and reload to get the latest version.
          </p>
          <button className="primary" onClick={() => location.reload()}>
            Reload page
          </button>
          <a href="#home">Back to home</a>
        </main>
      );
    return (
      <Suspense
        fallback={
          <main className="loading" role="status">
            Opening workspace…
          </main>
        }
      >
        <Workbench route={this.props.route} />
      </Suspense>
    );
  }
}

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
  if (
    Repository &&
    (!route || route === "#github" || route.startsWith("#github/"))
  )
    return (
      <Suspense
        fallback={
          <main className="loading" role="status">
            Opening workspace…
          </main>
        }
      >
        <Repository route={route} />
      </Suspense>
    );
  if (!route || route === "#home") return <Landing />;
  return <Workspace route={route.slice(1)} />;
}
createRoot(document.getElementById("root")!).render(
  <CloudProvider>
    <Root />
  </CloudProvider>,
);
