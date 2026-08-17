import { render } from "solid-js/web";
import { Router, Route, Navigate } from "@solidjs/router";
import { Show, type Component } from "solid-js";
import { createSignal, onMount } from "solid-js";
import "./index.css";
import LoginPage from "./pages/LoginPage";
import { App } from "./App";
import { authClient } from "./lib/auth-client";

const [isLoading, setIsLoading] = createSignal(true);
const [isAuthenticated, setIsAuthenticated] = createSignal(false);

async function initAuth() {
  const { data } = await authClient.getSession();
  setIsAuthenticated(!!data?.user);
  setIsLoading(false);
}
initAuth();

const AuthGuard: Component<{ children: any }> = (props) => {
  return (
    <Show when={!isLoading()} fallback={<div class="auth-loading">Loading...</div>}>
      <Show when={isAuthenticated()} fallback={<Navigate href="/login" />}>
        {props.children}
      </Show>
    </Show>
  );
};

const ProtectedApp: Component = () => (
  <AuthGuard>
    <App />
  </AuthGuard>
);

render(
  () => (
    <Router>
      <Route path="/login" component={LoginPage} />
      <Route path="/" component={ProtectedApp} />
    </Router>
  ),
  document.getElementById("root")!
);