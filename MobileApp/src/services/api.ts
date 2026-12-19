import { MMKV } from "react-native-mmkv";
import { store } from "../store";
import { Platform } from "react-native";

const storage = new MMKV();

const localHost = Platform.OS === "android" ? "10.0.2.2" : "127.0.0.1";
const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || `http://${localHost}:8000/api/v1`;

let isRefreshing = false;
let refreshPromise: Promise<string | null> | null = null;

async function getAccessToken(): Promise<string | null> {
  const stored = storage.getString("auth_tokens");
  if (stored) {
    try {
      const tokens = JSON.parse(stored);
      return tokens.access;
    } catch (err) {
      return null;
    }
  }
  return null;
}

async function getRefreshToken(): Promise<string | null> {
  const stored = storage.getString("auth_tokens");
  if (stored) {
    try {
      const tokens = JSON.parse(stored);
      return tokens.refresh;
    } catch (err) {
      return null;
    }
  }
  return null;
}

async function setAuthTokens(access: string, refresh: string) {
  storage.set("auth_tokens", JSON.stringify({ access, refresh }));
}

async function clearAuthTokens() {
  storage.delete("auth_tokens");
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  isRefreshing = true;
  refreshPromise = (async () => {
    try {
      const refresh = await getRefreshToken();
      if (!refresh) {
        throw new Error("No refresh token");
      }

      const response = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh }),
      });

      if (!response.ok) {
        throw new Error("Token refresh failed");
      }

      const data = await response.json();
      if (data.access) {
        await setAuthTokens(data.access, data.refresh || refresh);
        return data.access;
      }
      throw new Error("No access token in response");
    } catch (err) {
      console.error("Token refresh failed:", err);
      // Trigger logout
      store.dispatch({ type: "auth/logout" });
      await clearAuthTokens();
      return null;
    } finally {
      isRefreshing = false;
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

function getApiBaseUrl(): string {
  // In a real app, this would come from settings
  return API_BASE_URL;
}

async function apiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const accessToken = await getAccessToken();

  const makeRequest = async (token: string | null): Promise<Response> => {
    const headers = new Headers(init.headers);
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    const workspace = store.getState().auth.user?.workspaceId;
    if (workspace && !headers.has("X-Workspace"))
      headers.set("X-Workspace", workspace);
    if (!(init.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }

    const response = await fetch(`${getApiBaseUrl()}${path}`, {
      ...init,
      headers,
    });

    // Handle 401 - token expired
    if (response.status === 401 && token) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        // Retry with new token
        headers.set("Authorization", `Bearer ${newToken}`);
        return fetch(`${getApiBaseUrl()}${path}`, { ...init, headers });
      }
      // Refresh failed - logout
      store.dispatch({ type: "auth/logout" });
      return response;
    }

    return response;
  };

  return makeRequest(accessToken);
}

// Helper for multipart form data
export async function apiFetchFormData(
  path: string,
  formData: FormData,
  init: RequestInit = {},
): Promise<Response> {
  const accessToken = await getAccessToken();
  const headers = new Headers(init.headers);
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }
  // Don't set Content-Type for FormData - let browser set it with boundary

  return fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    method: "POST",
    headers,
    body: formData,
  });
}

export {
  apiFetch,
  getAccessToken,
  setAuthTokens,
  clearAuthTokens,
  refreshAccessToken,
};
