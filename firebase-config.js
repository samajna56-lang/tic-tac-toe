import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCpsQT_S48rWAI4k6yiYsSAvXO42BBRRuk",
  authDomain: "neon-grid-ce76a.firebaseapp.com",
  projectId: "neon-grid-ce76a",
  storageBucket: "neon-grid-ce76a.firebasestorage.app",
  messagingSenderId: "153945369865",
  appId: "1:153945369865:web:7d1258b07234c23d3237d8",
  measurementId: "G-LPH1R9JQXM"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
window.db = db;
