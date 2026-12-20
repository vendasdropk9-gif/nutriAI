import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  User,
  onAuthStateChanged,
  getRedirectResult,
  signOut as firebaseSignOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword
} from 'firebase/auth';
import { auth, signInWithGoogle as firebaseSignInWithGoogle } from '../lib/firebase';
import { clearUnscopedProfileCache } from '../lib/profileStorageIDB';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  emailVerified: boolean;
  redirectError: string | null;
  clearRedirectError: () => void;
  logout: () => Promise<void>;
  signInWithEmail: (email: string, pass: string) => Promise<any>;
  signUpWithEmail: (email: string, pass: string) => Promise<any>;
  signInWithGoogle: () => Promise<any>;
  refreshUser: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  emailVerified: false,
  redirectError: null,
  clearRedirectError: () => {},
  logout: async () => {},
  signInWithEmail: async () => {},
  signUpWithEmail: async () => {},
  signInWithGoogle: async () => {},
  refreshUser: async () => false,
});

export const useAuth = () => useContext(AuthContext);

export function formatRedirectAuthError(err: any): string {
  const code = String(err?.code || '');
  const message = String(err?.message || '');
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : 'seu domínio';

  if (
    code === 'auth/unauthorized-domain' ||
    message.includes('unauthorized-domain') ||
    message.includes('authorized for OAuth operations')
  ) {
    return `Domínio "${currentHost}" não autorizado no Firebase. Adicione "${currentHost}" em Firebase Console > Authentication > Settings > Authorized domains.`;
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'Já existe uma conta cadastrada com este e-mail por outro provedor. Entre usando o método original ou e-mail e senha.';
  }
  if (code === 'auth/popup-blocked') {
    return 'O pop-up de login foi bloqueado pelo navegador. Tente novamente ou permita pop-ups para este site.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Login cancelado antes da conclusão. Tente novamente para entrar.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Sem conexão com o servidor de autenticação. Verifique sua internet e tente novamente.';
  }
  if (code === 'auth/web-storage-unsupported') {
    return 'Seu navegador bloqueou o armazenamento necessário para concluir o login. Permita cookies para este site ou entre com e-mail e senha.';
  }
  if (code === 'auth/missing-initial-state') {
    return 'Não foi possível concluir o retorno do login porque a sessão do navegador foi interrompida. Tente novamente ou entre com e-mail e senha.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Este método de login não está ativado no Firebase Console.';
  }
  return 'Não foi possível concluir o login após o redirecionamento. Tente novamente ou entre com e-mail e senha.';
}

function purgeLegacyGuestAndBypassKeys() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem('nutri-guest-mode');
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('nutri-email-bypass-')) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {}
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [emailVerifiedState, setEmailVerifiedState] = useState(false);
  const [redirectError, setRedirectError] = useState<string | null>(null);

  const clearRedirectError = useCallback(() => {
    setRedirectError(null);
  }, []);

  useEffect(() => {
    let active = true;
    purgeLegacyGuestAndBypassKeys();

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!active) return;
      purgeLegacyGuestAndBypassKeys();
      if (firebaseUser) {
        setUser(firebaseUser);
        setEmailVerifiedState(Boolean(firebaseUser.emailVerified));
        setRedirectError(null);
      } else {
        setUser(null);
        setEmailVerifiedState(false);
      }
      setLoading(false);
    });

    // Consume redirect result once on auth init so mobile Google/Facebook redirect errors surface visibly
    getRedirectResult(auth)
      .then((result) => {
        if (!active) return;
        if (result?.user) {
          setUser(result.user);
          setEmailVerifiedState(Boolean(result.user.emailVerified));
          setRedirectError(null);
        }
      })
      .catch((err) => {
        if (!active) return;
        console.warn('Redirect authentication failed:', err?.code || err);
        setRedirectError(formatRedirectAuthError(err));
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const refreshUser = useCallback(async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) {
      setUser(null);
      setEmailVerifiedState(false);
      return false;
    }
    try {
      await current.reload();
    } catch (err) {
      console.warn('Error reloading Firebase user:', err);
    }
    const refreshed = auth.currentUser;
    const isVerified = Boolean(refreshed?.emailVerified);
    setUser(refreshed);
    setEmailVerifiedState(isVerified);
    return isVerified;
  }, []);

  const logout = async () => {
    clearUnscopedProfileCache();
    purgeLegacyGuestAndBypassKeys();
    setUser(null);
    setEmailVerifiedState(false);
    setRedirectError(null);
    try {
      await firebaseSignOut(auth);
    } catch (e) {}
  };

  const signInWithEmail = async (email: string, pass: string) => {
    clearUnscopedProfileCache();
    purgeLegacyGuestAndBypassKeys();
    setEmailVerifiedState(false);
    setRedirectError(null);
    return signInWithEmailAndPassword(auth, email, pass);
  };

  const signUpWithEmail = async (email: string, pass: string) => {
    clearUnscopedProfileCache();
    purgeLegacyGuestAndBypassKeys();
    setEmailVerifiedState(false);
    setRedirectError(null);
    return createUserWithEmailAndPassword(auth, email, pass);
  };

  const signInWithGoogle = async () => {
    clearUnscopedProfileCache();
    purgeLegacyGuestAndBypassKeys();
    setEmailVerifiedState(false);
    setRedirectError(null);
    return firebaseSignInWithGoogle();
  };

  const emailVerified = Boolean(user && (user.emailVerified || emailVerifiedState));

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        emailVerified,
        redirectError,
        clearRedirectError,
        logout,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
