import React, { createContext, useContext, useEffect, useState } from 'react';
import { 
  type User, onAuthStateChanged, signInWithPopup, signOut, 
  signInWithEmailAndPassword 
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, googleProvider, db } from '../lib/firebase';

export interface AppUser extends User {
  appRole: 'admin' | 'user';
}

interface AuthContextType {
  user: AppUser | null;
  loading: boolean;
  error: string | null;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
  setError: (err: string | null) => void;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setError(null);
      if (firebaseUser) {
        try {
          // Check if Google user is an authorized admin
          const isGoogle = firebaseUser.providerData.some(p => p.providerId === 'google.com');
          
          const profileRef = doc(db, 'users', firebaseUser.uid);
          const appRole = isGoogle ? 'admin' : 'user';
          let authorized = false;

          if (isGoogle && firebaseUser.emailVerified && firebaseUser.email) {
            const entry = await getDoc(doc(db, 'authorized_admins', firebaseUser.email.toLowerCase()));
            authorized = entry.exists();
            if (authorized) {
              const profile = await getDoc(profileRef);
              if (!profile.exists()) {
                await setDoc(profileRef, {
                  name: firebaseUser.displayName || firebaseUser.email,
                  email: firebaseUser.email,
                  role: 'admin',
                });
              }
            }
          } else if (!isGoogle) {
            const profile = await getDoc(profileRef);
            authorized = profile.data()?.role === 'user';
          }

          if (!authorized) {
            await signOut(auth);
            setUser(null);
            setError("Accesso non autorizzato. Contatta l'amministratore.");
            setLoading(false);
            return;
          }

          setUser({ ...firebaseUser, appRole } as AppUser);
        } catch (err) {
          console.error('Auth error:', err);
          setError('Errore durante l\'autenticazione.');
        }
      } else {
        setUser(null);
      }
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  const loginWithGoogle = async () => {
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      if (err.code !== 'auth/popup-closed-by-user') {
        setError('Impossibile accedere con Google.');
      }
    }
  };

  const loginWithEmail = async (email: string, pass: string) => {
    setError(null);
    try {
      await signInWithEmailAndPassword(auth, email, pass);
    } catch (err: any) {
      setError('Credenziali non valide.');
      throw err;
    }
  };

  const logout = () => signOut(auth);

  return (
    <AuthContext.Provider value={{ user, loading, error, loginWithGoogle, loginWithEmail, logout, setError }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
