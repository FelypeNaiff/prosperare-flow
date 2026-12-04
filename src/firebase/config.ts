const defaultFirebaseConfig = {
  projectId: "studio-4435305402-8a684",
  appId: "1:74851282547:web:488b527dea80cd7f968406",
  apiKey: "AIzaSyDqm7fU0neoA_Q7ENQRwZ-xUlWTfJgGTM8",
  authDomain: "studio-4435305402-8a684.firebaseapp.com",
  measurementId: "",
  messagingSenderId: "74851282547",
};

export const firebaseConfig = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
  ? {
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "demo-prosperare-flow",
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "demo-api-key",
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "demo-prosperare-flow.localhost",
      measurementId: "",
      messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "000000000000",
    }
  : defaultFirebaseConfig;
