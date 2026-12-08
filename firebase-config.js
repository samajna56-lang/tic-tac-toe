// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyCpsQT_S48rWAI4k6yiYsSAvXO42BBRRuk",
  authDomain: "neon-grid-ce76a.firebaseapp.com",
  projectId: "neon-grid-ce76a",
  storageBucket: "neon-grid-ce76a.firebasestorage.app",
  messagingSenderId: "153945369865",
  appId: "1:153945369865:web:7d1258b07234c23d3237d8",
  measurementId: "G-LPH1R9JQXM"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
