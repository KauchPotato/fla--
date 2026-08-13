import { createSignal, onMount, Show } from "solid-js";
import type { Component } from "solid-js";
import { signInWithGithub, signInWithGoogle } from "../authStore";
import { authClient } from "../lib/auth-client";
import "./AuthPage.css";

const LoginPage: Component = () => {
  const [error, setError] = createSignal("");
  const [processing, setProcessing] = createSignal(false);

  onMount(async () => {
    const { data } = await authClient.getSession();
    if (data?.user) {
      window.location.href = "/";
    }
  });

  async function handleGitHub() {
    setProcessing(true);
    setError("");
    try {
      await signInWithGithub();
    } catch (err: any) {
      setError(err.message || "Failed to authenticate with GitHub");
      setProcessing(false);
    }
  }

  async function handleGoogle() {
    setProcessing(true);
    setError("");
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setError(err.message || "Failed to authenticate with Google");
      setProcessing(false);
    }
  }

  return (
    <div class="auth">
      <div class="auth__card retro-panel">
        <div class="auth__brand">
          <span class="auth__mark">TM</span>
          <h1 class="auth__title">Automata</h1>
        </div>

        <h2 class="auth__heading">Sign in to continue</h2>

        <Show when={error()}>
          <div class="auth__error">{error()}</div>
        </Show>

        <Show when={processing()} fallback={
          <div class="auth__oauth-buttons">
            <button class="auth__oauth-btn auth__oauth-btn--github retro-btn" onClick={handleGitHub}>
              Continue with GitHub
            </button>
            <button class="auth__oauth-btn auth__oauth-btn--google retro-btn" onClick={handleGoogle}>
              Continue with Google
            </button>
          </div>
        }>
          <div class="auth__processing">Authenticating...</div>
        </Show>
      </div>
    </div>
  );
};

export default LoginPage;