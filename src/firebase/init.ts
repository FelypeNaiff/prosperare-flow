'use client';

import { initializeApp, getApps } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { firebaseConfig } from './config';

const appName = `prosperare-${firebaseConfig.projectId}`;
const app = getApps().find(candidate => candidate.name === appName) ?? initializeApp(firebaseConfig, appName);
const auth = getAuth(app);
const firestore = getFirestore(app);

const emulatorEnabled = process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === 'true';
const globalForEmulators = globalThis as unknown as { firebaseEmulatorsConnected?: boolean };

if (emulatorEnabled && !globalForEmulators.firebaseEmulatorsConnected) {
  const expectedProject = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!expectedProject?.startsWith('demo-') || app.options.projectId !== expectedProject) {
    throw new Error('Ambiente local inseguro: os emuladores exigem um projeto Firebase demo-* explícito.');
  }
  connectAuthEmulator(auth, process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(firestore, process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST || '127.0.0.1', Number(process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_PORT || 8080));
  globalForEmulators.firebaseEmulatorsConnected = true;
}

export { app as firebaseApp, auth, firestore };

export function initializeFirebase() {
  return { firebaseApp: app, auth, firestore };
}
