import { createSignal } from "solid-js";
import { authClient } from "../src/lib/auth-client";

const [isLoading, setIsLoading] = createSignal(true);
const [isAuthenticated, setIsAuthenticated] = createSignal(false);
const [user, setUser] = createSignal<any>(null);

export { isLoading, isAuthenticated, user };

export async function initAuth() {
  const { data } = await authClient.getSession();
  setUser(data?.user ?? null);
  setIsAuthenticated(!!data?.user);
  setIsLoading(false);
}
export async function signInWithGithub() {
  console.log("GitHub login starting...");

  try {
    const result = await authClient.signIn.social({
      provider: "github",
      callbackURL: "http://localhost:3001/",
    });

    console.log("GitHub login result:", result);
  } catch (error) {
    console.error("GitHub login error:", error);
    throw error;
  }
}

export async function signInWithGoogle() {
  await authClient.signIn.social({
    provider: "google",
    callbackURL: "http://localhost:3001/",
  });
}

export async function signOut() {
  await authClient.signOut();
  setUser(null);
  setIsAuthenticated(false);
}