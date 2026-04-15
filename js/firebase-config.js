// Import the functions you need from the SDKs you need
//import { initializeApp } from "firebase/app";
// Import Firebase SDK v9

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyBpSOIvlTsLGAIgfS-DjDgj-_LXnBTrIVk",
  authDomain: "ege-orthoepy-trainer.firebaseapp.com",
  projectId: "ege-orthoepy-trainer",
  storageBucket: "ege-orthoepy-trainer.firebasestorage.app",
  messagingSenderId: "802637366037",
  appId: "1:802637366037:web:ff3bcefae25c3415271f1c"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);