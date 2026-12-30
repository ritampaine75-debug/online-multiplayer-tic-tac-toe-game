import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

const firebaseConfig = {
  apiKey: 'AIzaSyAzfWVhvFzse3k3JLtFW3m_UqHYH_gcVvo',
  authDomain: 'tic-tac-toe-multiplayer-e1a0a.firebaseapp.com',
  databaseURL: 'https://tic-tac-toe-multiplayer-e1a0a-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'tic-tac-toe-multiplayer-e1a0a',
  storageBucket: 'tic-tac-toe-multiplayer-e1a0a.firebasestorage.app',
  messagingSenderId: '586116418952',
  appId: '1:586116418952:web:9a28fac490fd7694a2be3d',
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getDatabase(app);
