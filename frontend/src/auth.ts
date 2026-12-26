export const API_BASE_URL =
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000' : '');

// Register function for AuthSplitScreen
export async function register(name: string, email: string, password: string): Promise<{ success: boolean; message?: string }> {
  const response = await fetch(`${API_BASE_URL}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || data.message || 'Registration failed');
  }
  return data;
}
// Login function for AuthSplitScreen
export async function login(email: string, password: string): Promise<AuthTokens> {
  const response = await fetch(`${API_BASE_URL}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || data.message || 'Login failed');
  }
  if (!data.access_token || !data.refresh_token) {
    throw new Error('Authentication tokens missing in server response');
  }
  storeTokens({ access_token: data.access_token, refresh_token: data.refresh_token });
  return data;
}

// Login and Register functions are handled via /login and /register endpoints.
// src/auth.ts

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
}

export interface UserInfo {
  email: string;
  exp: number;
}

const AUTH_STORAGE_KEY = 'shortloom_auth';

// 1. Store tokens after login
export const storeTokens = (tokens: AuthTokens): void => {
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(tokens));
};

// 2. Retrieve stored tokens
export const getTokens = (): AuthTokens | null => {
  try {
    const stored = localStorage.getItem(AUTH_STORAGE_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch (error) {
    console.error('Error parsing stored tokens:', error);
    return null;
  }
};

// 3. Check if user is logged in with valid token
export const isLoggedIn = (): boolean => {
  const tokens = getTokens();
  if (!tokens?.access_token) return false;
  try {
    const payload = JSON.parse(atob(tokens.access_token.split('.')[1]));
    return Boolean(payload.exp && payload.exp > Date.now() / 1000);
  } catch (error) {
    console.error('Invalid token format:', error);
    return false;
  }
};

// 4. Get current user info from token
export const getCurrentUser = (): UserInfo | null => {
  const tokens = getTokens();
  if (!tokens?.access_token) return null;
  try {
    const payload = JSON.parse(atob(tokens.access_token.split('.')[1]));
    return {
      email: payload.email,
      exp: payload.exp
    };
  } catch (error) {
    console.error('Error decoding token:', error);
    return null;
  }
};

// 5. Logout and revoke tokens on the backend
export const logout = (): void => {
  const tokens = getTokens();
  if (tokens?.access_token || tokens?.refresh_token) {
    try {
      fetch(`${API_BASE_URL}/logout`, {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          ...(tokens.access_token ? { 'Authorization': `Bearer ${tokens.access_token}` } : {}),
        },
        body: JSON.stringify({ refresh_token: tokens.refresh_token || '' }),
      }).catch(() => {});
    } catch {
      // Best-effort server revocation
    }
  }
  localStorage.removeItem(AUTH_STORAGE_KEY);
  sessionStorage.removeItem('editorshall_private_token');
  window.location.href = '/';
};

// 6. Refresh token when needed
export const refreshTokenIfNeeded = async (): Promise<string | null> => {
  const tokens = getTokens();
  if (!tokens?.refresh_token) return null;
  try {
    const response = await fetch(`${API_BASE_URL}/refresh-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        refresh_token: tokens.refresh_token
      })
    });
    if (!response.ok) {
      logout();
      return null;
    }
    const newTokens = await response.json();
    storeTokens({
      access_token: newTokens.access_token,
      refresh_token: newTokens.refresh_token
    });
    return newTokens.access_token;
  } catch (error) {
    console.error('Token refresh failed:', error);
    logout();
    return null;
  }
};

// 7. Make authenticated API requests
export const makeAuthenticatedRequest = async (
  url: string,
  options: RequestInit = {}
): Promise<Response> => {
  let tokens = getTokens();
  if (!tokens?.access_token) {
    throw new Error('No authentication token available');
  }
  // Check if token is expired and try to refresh
  if (!isLoggedIn()) {
    const newToken = await refreshTokenIfNeeded();
    if (!newToken) {
      throw new Error('Unable to refresh authentication token');
    }
    tokens = getTokens();
    if (!tokens?.access_token) {
      throw new Error('No authentication token available after refresh');
    }
  }
  const privToken = sessionStorage.getItem('editorshall_private_token');
  const authHeaders: Record<string, string> = {
    'Authorization': `Bearer ${tokens.access_token}`,
    ...(privToken ? { 'X-Private-Token': privToken } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };
  return fetch(url, {
    ...options,
    credentials: 'include',
    headers: authHeaders
  });
};

// 8. Handle unauthorized responses
export const handleUnauthorized = (): void => {
  console.log('Unauthorized access detected, logging out...');
  logout();
};

export async function requestPasswordReset(email: string): Promise<{ message: string; dev_code?: string }> {
  const response = await fetch(`${API_BASE_URL}/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Could not request password reset');
  }
  return data;
}

export async function confirmPasswordReset(email: string, code: string, newPassword: string): Promise<{ message: string }> {
  const response = await fetch(`${API_BASE_URL}/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code, new_password: newPassword })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Could not reset password');
  }
  return data;
}

export interface AccountProfile {
  user_id?: string;
  email: string;
  full_name?: string;
  account_status?: string;
  email_verified?: boolean;
  email_verified_at?: string | null;
  created_at?: string;
  last_login_at?: string | null;
  last_activity_at?: string | null;
  plan: string;
  daily_limit: number;
  daily_used: number;
  daily_consumed: number;
  daily_reserved: number;
  daily_remaining: number;
  day_number: number;
  quota_date_ist: string;
  next_reset_ist: string;
  clips_generated: number;
  lifetime_generations?: number;
  quota_limit: number;
}

export async function fetchAccountProfile(): Promise<AccountProfile> {
  const res = await makeAuthenticatedRequest(`${API_BASE_URL}/auth/me`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load profile');
  return data;
}

// Pro plan interest is handled via /waitlist/pro endpoints.

const PRIVATE_TOKEN_KEY = 'editorshall_private_token';

export function getPrivateWorkspaceToken(): string | null {
  try {
    const tok = sessionStorage.getItem(PRIVATE_TOKEN_KEY);
    if (!tok) return null;
    const payload = JSON.parse(atob(tok.split('.')[1]));
    if (payload?.exp && payload.exp > Date.now() / 1000 && payload?.private_workspace === true) {
      return tok;
    }
    sessionStorage.removeItem(PRIVATE_TOKEN_KEY);
    return null;
  } catch {
    sessionStorage.removeItem(PRIVATE_TOKEN_KEY);
    return null;
  }
}

export async function loginPrivateWorkspace(password: string): Promise<boolean> {
  const res = await makeAuthenticatedRequest(`${API_BASE_URL}/private-workspace/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.authorized) {
    throw new Error(data.error || 'Private workspace authentication failed');
  }
  if (data.private_token) {
    sessionStorage.setItem(PRIVATE_TOKEN_KEY, data.private_token);
  }
  return true;
}

export async function verifyPrivateWorkspaceSession(): Promise<boolean> {
  try {
    const res = await makeAuthenticatedRequest(`${API_BASE_URL}/private-workspace/status`);
    if (!res.ok) return false;
    const data = await res.json().catch(() => ({}));
    if (!data.authorized) {
      sessionStorage.removeItem(PRIVATE_TOKEN_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function logoutPrivateWorkspace(): Promise<void> {
  sessionStorage.removeItem(PRIVATE_TOKEN_KEY);
  try {
    await fetch(`${API_BASE_URL}/private-workspace/logout`, {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // ignore network errors during logout
  }
}