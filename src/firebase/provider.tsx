'use client';

import React, { createContext, useContext, ReactNode, useMemo, useState, useEffect } from 'react';
import { FirebaseApp } from 'firebase/app';
import { Firestore } from 'firebase/firestore';
import { Auth, User, onAuthStateChanged } from 'firebase/auth';
import { auth as authInstance, firestore as firestoreInstance, firebaseApp as appInstance } from './init';
import { clearOperationalSession, fetchOperationalIdentity, requestIndividualAccess } from '@/lib/auth/client-identity';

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
    localStorage.removeItem('prosperare_selected_user');

    const authStartupTimeout = window.setTimeout(() => {
      setState(prev => prev.isAuthChecking ? {
        ...prev, isUserLoading: false, isAuthChecking: false, userLoaded: true,
      } : prev);
    }, 5000);

    const unsubscribeAuth = onAuthStateChanged(authInstance, async (firebaseUser) => {
      window.clearTimeout(authStartupTimeout);
      if (firebaseUser) {
        try {
          const identity = await fetchOperationalIdentity(firebaseUser);
          setState(prev => ({
            ...prev,
            user: firebaseUser,
            userData: identity,
            selectedUser: identity,
            isUserLoading: false,
            isAuthChecking: false,
            userLoaded: true,
          }));
        } catch {
          await clearOperationalSession();
          await requestIndividualAccess(firebaseUser).catch(() => undefined);
          setState(prev => ({
            ...prev,
            user: firebaseUser,
            userData: null,
            selectedUser: null,
            isUserLoading: false,
            isAuthChecking: false,
            userLoaded: true,
          }));
        }
      } else {
        await clearOperationalSession();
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

  const contextValue = useMemo((): FirebaseContextState => {
    return {
      areServicesAvailable: true,
      firebaseApp: appInstance,
      firestore: firestoreInstance,
      auth: authInstance,
      ...state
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
  const { user, userData, selectedUser, isUserLoading, isAuthChecking, userLoaded } = useFirebase();
  return { user, userData, selectedUser, isUserLoading, isAuthChecking, userLoaded };
};

export function useMemoFirebase<T>(factory: () => T, deps: React.DependencyList): T {
  return useMemo(factory, deps);
}
