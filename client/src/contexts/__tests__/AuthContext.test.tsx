import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { AuthProvider, useAuth } from '../AuthContext';

function createJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = btoa(JSON.stringify(payload))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${header}.${body}.signature`;
}

function TestConsumer() {
  const { isAuthenticated, user, logout } = useAuth();
  return (
    <div>
      <span data-testid="auth">{isAuthenticated ? 'yes' : 'no'}</span>
      <span data-testid="user">{user?.name ?? 'none'}</span>
      <button onClick={() => void logout()}>logout</button>
    </div>
  );
}

describe('AuthContext', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('clears expired token from localStorage on mount', () => {
    const expiredToken = createJwt({
      sub: 'user-1',
      name: 'Expired User',
      email: 'expired@example.com',
      picture: '',
      isAdmin: false,
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    localStorage.setItem('auth_token', expiredToken);

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    expect(screen.getByTestId('auth')).toHaveTextContent('no');
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(localStorage.getItem('auth_token')).toBeNull();
  });

  it('keeps valid non-expired token on mount', () => {
    const validToken = createJwt({
      sub: 'user-2',
      name: 'Valid User',
      email: 'valid@example.com',
      picture: '',
      isAdmin: false,
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    localStorage.setItem('auth_token', validToken);

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    expect(screen.getByTestId('auth')).toHaveTextContent('yes');
    expect(screen.getByTestId('user')).toHaveTextContent('Valid User');
  });

  it('logs out immediately without hanging when serviceWorker.ready never resolves', async () => {
    const validToken = createJwt({
      sub: 'user-3',
      name: 'Active User',
      email: 'active@example.com',
      picture: '',
      isAdmin: false,
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    localStorage.setItem('auth_token', validToken);

    const getRegistration = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        ready: new Promise(() => {}), // never resolves
        getRegistration,
      },
    });
    Object.defineProperty(window, 'PushManager', {
      configurable: true,
      value: class {},
    });

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    expect(screen.getByTestId('auth')).toHaveTextContent('yes');

    await act(async () => {
      screen.getByRole('button', { name: 'logout' }).click();
    });

    expect(screen.getByTestId('auth')).toHaveTextContent('no');
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(localStorage.getItem('auth_token')).toBeNull();
    expect(getRegistration).toHaveBeenCalledTimes(1);
  });
});
