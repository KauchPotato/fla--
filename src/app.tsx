import { Router } from "@solidjs/router";
import { FileRoutes } from "@solidjs/start/router";
import { MetaProvider, Title } from "@solidjs/meta";
import { Suspense } from "solid-js";
import GBAFilter from "./components/GBAFilter";
import "./styles/global.css";

export default function App() {
  return (
    <Router
      root={(props) => (
        <MetaProvider>
          <Title>Automata</Title>
          <Suspense>{props.children}</Suspense>

          <GBAFilter />
        </MetaProvider>
      )}
    >
      <FileRoutes />
    </Router>
  );
}
