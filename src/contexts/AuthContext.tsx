import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  User,
  onAuthStateChanged,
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
  logout: async () => {},
  signInWithEmail: async () => {},
  signUpWithEmail: async () => {},
  signInWithGoogle: async () => {},
  refreshUser: async () => false,
});

export const useAuth = () => useContext(AuthContext);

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

  useEffect(() => {
    purgeLegacyGuestAndBypassKeys();

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      purgeLegacyGuestAndBypassKeys();
      if (firebaseUser) {
        setUser(firebaseUser);
        setEmailVerifiedState(Boolean(firebaseUser.emailVerified));
      } else {
        setUser(null);
        setEmailVerifiedState(false);
      }
      setLoading(false);
    });

    return () => unsubscribe();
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
    try {
      await firebaseSignOut(auth);
    } catch (e) {}
  };

  const signInWithEmail = async (email: string, pass: string) => {
    clearUnscopedProfileCache();
    purgeLegacyGuestAndBypassKeys();
    setEmailVerifiedState(false);
    return signInWithEmailAndPassword(auth, email, pass);
  };

  const signUpWithEmail = async (email: string, pass: string) => {
    clearUnscopedProfileCache();
    purgeLegacyGuestAndBypassKeys();
    setEmailVerifiedState(false);
    return createUserWithEmailAndPassword(auth, email, pass);
  };

  const signInWithGoogle = async () => {
    clearUnscopedProfileCache();
    purgeLegacyGuestAndBypassKeys();
    setEmailVerifiedState(false);
    return firebaseSignInWithGoogle();
  };

  const emailVerified = Boolean(user && (user.emailVerified || emailVerifiedState));

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        emailVerified,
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
