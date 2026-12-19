import { useSelector, useDispatch } from "react-redux";
import { RootState, AppDispatch } from "../store";
import {
  loginStart,
  loginSuccess,
  loginFailure,
  logout,
  updateUser,
  setToken,
} from "../store/slices/authSlice";
import { apiFetch, setAuthTokens, clearAuthTokens } from "../services/api";

export type MobileMfaChallenge = {
  pending: string;
  workspace_mfa_setup: boolean;
  authenticator: boolean;
};
type WorkspaceCredentials = {
  access: string;
  refresh: string;
  account_type: "WORKSPACE";
  recovery_codes?: string[];
};

export function useAuth() {
  const dispatch = useDispatch<AppDispatch>();
  const { user, isAuthenticated, isLoading, error } = useSelector(
    (state: RootState) => state.auth,
  );

  const finishLogin = async (data: WorkspaceCredentials) => {
    if (!data.access || !data.refresh || data.account_type !== "WORKSPACE") {
      throw new Error("Sign in with a workspace account.");
    }
    try {
      await setAuthTokens(data.access, data.refresh);
      const profileResponse = await apiFetch("/auth/me");
      if (!profileResponse.ok)
        throw new Error("No active workspace is available for this account.");
      const profile = await profileResponse.json();
      dispatch(
        loginSuccess({
          id: profile.id,
          email: profile.email,
          name: profile.name,
          role: profile.role,
          phone: "",
          workspaceId: profile.workspace_key,
          token: data.access,
          refreshToken: data.refresh,
        }),
      );
    } catch (error) {
      await clearAuthTokens();
      throw error;
    }
  };

  const login = async (email: string, password: string) => {
    dispatch(loginStart());
    try {
      const response = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.workspace_mfa_required && data.pending) {
          dispatch(loginFailure(""));
          return { success: true, challenge: data as MobileMfaChallenge };
        }
        await finishLogin(data);
        return { success: true };
      } else {
        const errorData = await response.json();
        dispatch(loginFailure(errorData.detail || "Login failed"));
        return { success: false, error: errorData.detail };
      }
    } catch (err) {
      await clearAuthTokens();
      const message = err instanceof Error ? err.message : "Could not sign in.";
      dispatch(loginFailure(message));
      return { success: false, error: message };
    }
  };

  const mfaRequest = async (operation: string, data: object) => {
    const response = await apiFetch(`/auth/mfa/${operation}`, {
      method: "POST",
      body: JSON.stringify(data),
    });
    const payload = await response.json();
    if (!response.ok)
      throw new Error(payload.detail || "Could not verify your sign-in.");
    return payload;
  };

  const verifyMfa = (
    pending: string,
    code: string,
    method: "totp" | "recovery",
    setup: boolean,
  ): Promise<WorkspaceCredentials> =>
    mfaRequest(setup ? "totp/finish" : "verify", { pending, code, method });

  const startMfaSetup = (
    pending: string,
  ): Promise<{ pending: string; secret: string }> =>
    mfaRequest("totp/start", { pending });

  const logoutUser = async () => {
    await clearAuthTokens();
    dispatch(logout());
  };

  const refreshUser = async () => {
    try {
      const response = await apiFetch("/auth/me");
      if (response.ok) {
        const data = await response.json();
        dispatch(updateUser(data));
      }
    } catch (err) {
      console.error("Failed to refresh user:", err);
    }
  };

  const refreshTokens = async (accessToken: string, refreshToken: string) => {
    dispatch(setToken({ token: accessToken, refreshToken }));
  };

  return {
    user,
    isAuthenticated,
    isLoading,
    error,
    login,
    finishLogin,
    verifyMfa,
    startMfaSetup,
    logout: logoutUser,
    refreshUser,
    refreshTokens,
  };
}
