'use client';

import React, { createContext, useContext, ReactNode, useMemo, useState, useEffect } from 'react';
import { FirebaseApp } from 'firebase/app';
import { Firestore, doc, getDoc, setDoc } from 'firebase/firestore';
import { Auth, User, onAuthStateChanged } from 'firebase/auth';
import { auth as authInstance, firestore as firestoreInstance, firebaseApp as appInstance } from './init';

interface UserAuthState {
  user: User | null;
  userData: any | null; 
  selectedUser: any | null; 
  isUserLoading: boolean;
  isAuthChecking: boolean;
  userLoaded: boolean;
}

export interface FirebaseContextState extends UserAuthState {
  areServicesAvailable: boolean;
  firebaseApp: FirebaseApp | null;
  firestore: Firestore | null;
  auth: Auth | null;
  setSelectedUser: (user: any) => void;
  logoutSelectedUser: () => void;
}

export const FirebaseContext = createContext<FirebaseContextState | undefined>(undefined);

export const FirebaseProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [state, setState] = useState<UserAuthState>({
    user: null,
    userData: null,
    selectedUser: null,
    isUserLoading: true,
    isAuthChecking: true,
    userLoaded: false,
  });

  useEffect(() => {
    // 1. Carregar colaborador persistido do localStorage (Identidade Operacional)
    const saved = localStorage.getItem('prosperare_selected_user');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setState(prev => ({ ...prev, selectedUser: parsed }));
      } catch (e) {
        localStorage.removeItem('prosperare_selected_user');
      }
    }

    // 2. Ouvinte de Autenticação (Acesso Mestre)
    const authStartupTimeout = window.setTimeout(() => {
      setState(prev => prev.isAuthChecking ? {
        ...prev, isUserLoading: false, isAuthChecking: false, userLoaded: true,
      } : prev);
    }, 5000);

    const unsubscribeAuth = onAuthStateChanged(authInstance, async (firebaseUser) => {
      window.clearTimeout(authStartupTimeout);
      if (firebaseUser) {
        try {
          const seedAdmins = [
            'pscsucesso@gmail.com',
            'felypenaiff01@gmail.com',
            'thalyssonluiz@gmail.com',
            'cpgama79@gmail.com',
            'marrypassosmarques@gmail.com',
            'thalyssonluiz20@gmail.com'
          ];
          if (seedAdmins.includes(firebaseUser.email || "")) {
            const name = firebaseUser.email?.includes('felype') ? 'FELYPE NAIFF' :
                         firebaseUser.email?.includes('thalysson') ? 'THALYSSON LUIZ' :
                         firebaseUser.email?.includes('cpgama79') ? 'CP GAMA' :
                         firebaseUser.email?.includes('marrypassosmarques') ? 'MARRY PASSOS' : 'ADMINISTRADOR GERAL';

            const userRef = doc(firestoreInstance, "users", firebaseUser.uid);
            await setDoc(userRef, {
              id: firebaseUser.uid,
              fullName: name,
              email: firebaseUser.email,
              profile: 'ADMINISTRADOR',
              status: 'ATIVO',
              createdAt: new Date().toISOString()
            }, { merge: true });
          }

          const profileSnapshot = await getDoc(doc(firestoreInstance, "users", firebaseUser.uid));
          const profileData = profileSnapshot.exists() ? profileSnapshot.data() : {};
          setState(prev => ({
            ...prev,
            user: firebaseUser,
            userData: { ...profileData, id: firebaseUser.uid, uid: firebaseUser.uid, email: firebaseUser.email },
            isUserLoading: false,
            isAuthChecking: false,
            userLoaded: true,
          }));
        } catch {
          setState(prev => ({
            ...prev,
            user: firebaseUser,
            userData: { id: firebaseUser.uid, uid: firebaseUser.uid, email: firebaseUser.email },
            isUserLoading: false,
            isAuthChecking: false,
            userLoaded: true,
          }));
        }
      } else {
        setState(prev => ({
          ...prev,
          user: null,
          userData: null,
          selectedUser: null,
          isUserLoading: false,
          isAuthChecking: false,
          userLoaded: true,
        }));
        localStorage.removeItem('prosperare_selected_user');
      }
    }, () => {
      window.clearTimeout(authStartupTimeout);
      setState(prev => ({ ...prev, user: null, userData: null, selectedUser: null, isUserLoading: false, isAuthChecking: false, userLoaded: true }));
    });

    return () => { window.clearTimeout(authStartupTimeout); unsubscribeAuth(); };
  }, []);

  const setSelectedUser = (collab: any) => {
    setState(prev => ({ ...prev, selectedUser: collab }));
    if (collab) {
      localStorage.setItem('prosperare_selected_user', JSON.stringify(collab));
    } else {
      localStorage.removeItem('prosperare_selected_user');
    }
  };

  const logoutSelectedUser = () => {
    setSelectedUser(null);
  };

  const contextValue = useMemo((): FirebaseContextState => {
    return {
      areServicesAvailable: true,
      firebaseApp: appInstance,
      firestore: firestoreInstance,
      auth: authInstance,
      ...state,
      setSelectedUser,
      logoutSelectedUser
    };
  }, [state]);

  return (
    <FirebaseContext.Provider value={contextValue}>
      {children}
    </FirebaseContext.Provider>
  );
};

export const useFirebase = () => {
  const context = useContext(FirebaseContext);
  if (context === undefined) throw new Error('useFirebase must be used within a FirebaseProvider.');
  return context;
};

export const useAuth = () => authInstance;
export const useFirestore = () => firestoreInstance;
export const useFirebaseApp = () => appInstance;

export const useUser = () => {
  const { user, userData, selectedUser, isUserLoading, isAuthChecking, userLoaded, setSelectedUser, logoutSelectedUser } = useFirebase();
  return { user, userData, selectedUser, isUserLoading, isAuthChecking, userLoaded, setSelectedUser, logoutSelectedUser };
};

export function useMemoFirebase<T>(factory: () => T, deps: React.DependencyList): T {
  return useMemo(factory, deps);
}
