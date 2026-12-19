/**
 * Driver Provider - Context for driver app state
 */

"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
  useCallback,
} from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  accessToken as currentAccessToken,
  identityRequest,
  applyIdentity,
  clearIdentity,
} from "@/lib/api";
import {
  useDriverAutoSync,
  useOfflineStatus,
  usePendingActions,
} from "@/hooks/driver/useOfflineStatus";
import { useDriverTrips } from "@/hooks/driver/useTrip";

interface DriverContextType {
  // Auth
  isAuthenticated: boolean;
  accessToken: string | null;
  login: (credentials: { email: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;

  // Trip
  activeTrip: import("@/lib/driver/api").DriverTrip | null;
  refreshTrip: () => Promise<void>;

  // Offline
  offlineStatus: ReturnType<typeof useOfflineStatus>;
  pendingActions: ReturnType<typeof usePendingActions>;

  // Navigation
  navigate: (path: string) => void;
  currentPath: string;
}

const DriverContext = createContext<DriverContextType | null>(null);

export function DriverProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [currentPath, setCurrentPath] = useState("/");
  const router = useRouter();
  const pathname = usePathname() || "/driver/trips";

  const offlineStatus = useOfflineStatus();
  const pendingActions = usePendingActions();
  const { activeTrip, refresh: refreshTrip } = useDriverTrips();
  useDriverAutoSync();

  // Check auth on mount
  useEffect(() => {
    const checkAuth = async () => {
      const token = currentAccessToken();
      if (token) {
        setAccessToken(token);
        setIsAuthenticated(true);
      }
    };
    checkAuth();
  }, []);

  // Sync pathname
  useEffect(() => {
    setCurrentPath(pathname);
  }, [pathname]);

  const login = useCallback(
    async (credentials: { email: string; password: string }) => {
      const response = await identityRequest("/auth/login", credentials);
      if (!response.ok) {
        throw new Error("Login failed");
      }
      const data = await response.json();
      if (data.access) {
        localStorage.setItem("kriyopay_access", data.access);
        if (data.refresh)
          localStorage.setItem("kriyopay_refresh", data.refresh);
        setAccessToken(data.access);
        setIsAuthenticated(true);
        applyIdentity(data.access, data.workspace_key || "");
        router.push("/driver/trips");
      }
    },
    [router],
  );

  const logout = useCallback(async () => {
    localStorage.removeItem("kriyopay_access");
    localStorage.removeItem("kriyopay_refresh");
    localStorage.removeItem("kriyopay_workspace");
    localStorage.removeItem("kriyopay_branch");
    setAccessToken(null);
    setIsAuthenticated(false);
    clearIdentity();
    router.push("/login");
  }, [router]);

  const navigate = useCallback(
    (path: string) => {
      router.push(path);
    },
    [router],
  );

  return (
    <DriverContext.Provider
      value={{
        isAuthenticated,
        accessToken,
        login,
        logout,
        activeTrip,
        refreshTrip,
        offlineStatus,
        pendingActions,
        navigate,
        currentPath,
      }}
    >
      {children}
    </DriverContext.Provider>
  );
}

export function useDriver() {
  const context = useContext(DriverContext);
  if (!context) {
    throw new Error("useDriver must be used within a DriverProvider");
  }
  return context;
}
