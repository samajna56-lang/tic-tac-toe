import { db } from "./firebase-config.js";
import {
  doc, setDoc, getDoc, updateDoc, onSnapshot,
  collection, query, where, limit, getDocs
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const WIN_COMBOS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6]
];

let state = {
  roomId: null,
  playerSymbol: null, // 'X' or 'O'
  playerName: "Player",
  isAI: false,
  board: Array(9).fill(""),
  turn: "X",
  starter: "X",
  scores: { X: 0, O: 0, draw: 0 },
  status: "waiting", // waiting, playing, finished
  soundEnabled: true,
  unsubscribe: null
};

// DOM Elements
const lobbyView = document.getElementById("lobby-view");
const gameView = document.getElementById("game-view");
const lobbyStatus = document.getElementById("lobby-status");
const turnIndicator = document.getElementById("turn-indicator");
const cells = document.querySelectorAll(".cell");
const playAgainBtn = document.getElementById("btn-play-again");

// Synthesized Web Audio FX
function playTone(freq, duration = 0.12) {
  if (!state.soundEnabled) return;
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.08, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + duration);
}

function generateRoomCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function getNickname() {
  const val = document.getElementById("player-name").value.trim();
  return val || `Guest_${Math.floor(100 + Math.random() * 900)}`;
}

// Create Private or Public Room
async function createRoom(isPublic = false) {
  state.playerName = getNickname();
  state.isAI = false;
  const roomId = generateRoomCode();
  const roomRef = doc(db, "rooms", roomId);

  const initialData = {
    roomId,
    isPublic,
    playerX: state.playerName,
    playerO: null,
    board: Array(9).fill(""),
    turn: "X",
    starter: "X",
    scores: { X: 0, O: 0, draw: 0 },
    status: "waiting",
    reaction: null
  };

  await setDoc(roomRef, initialData);
  enterGame(roomId, "X");
}

// Join Existing Room
async function joinRoom(roomId) {
  roomId = roomId.toUpperCase().trim();
  if (!roomId) return;

  state.playerName = getNickname();
  state.isAI = false;
  const roomRef = doc(db, "rooms", roomId);
  const snap = await getDoc(roomRef);

  if (!snap.exists()) {
    lobbyStatus.textContent = "Room not found.";
    return;
  }

  const data = snap.data();
  if (data.playerO) {
    lobbyStatus.textContent = "Room is already full.";
    return;
  }

  await updateDoc(roomRef, {
    playerO: state.playerName,
    status: "playing"
  });

  enterGame(roomId, "O");
}

// Quick Matchmaking
async function quickMatch() {
  lobbyStatus.textContent = "Searching for open match...";
  const q = query(
    collection(db, "rooms"),
    where("isPublic", "==", true),
    where("status", "==", "waiting"),
    limit(1)
  );
  const snap = await getDocs(q);
  if (!snap.empty) {
    await joinRoom(snap.docs[0].id);
  } else {
    await createRoom(true);
  }
}

// Start AI Solo Mode
function startAIMode() {
  state.playerName = getNickname();
  state.isAI = true;
  state.roomId = "LOCAL-AI";
  state.playerSymbol = "X";
  state.board = Array(9).fill("");
  state.turn = "X";
  state.starter = "X";
  state.scores = { X: 0, O: 0, draw: 0 };
  state.status = "playing";

  document.getElementById("room-badge").textContent = "MODE: VS AI";
  document.getElementById("p1-name").textContent = `${state.playerName} (X)`;
  document.getElementById("p2-name").textContent = "Neon AI (O)";

  lobbyView.classList.add("hidden");
  gameView.classList.remove("hidden");
  renderBoard();
}

// Enter Online Room & Listen for Updates
function enterGame(roomId, symbol) {
  state.roomId = roomId;
  state.playerSymbol = symbol;
  document.getElementById("room-badge").textContent = `ROOM: ${roomId}`;
  lobbyView.classList.add("hidden");
  gameView.classList.remove("hidden");
  lobbyStatus.textContent = "";

  const roomRef = doc(db, "rooms", roomId);
  state.unsubscribe = onSnapshot(roomRef, (docSnap) => {
    if (!docSnap.exists()) return;
    const data = docSnap.data();

    state.board = data.board;
    state.turn = data.turn;
    state.starter = data.starter;
    state.scores = data.scores;
    state.status = data.status;

    document.getElementById("p1-name").textContent = `${data.playerX || "Waiting..."} (X)`;
    document.getElementById("p2-name").textContent = `${data.playerO || "Waiting..."} (O)`;

    if (data.reaction && Date.now() - data.reaction.ts < 2000) {
      showReaction(data.reaction.emoji);
    }

    renderBoard();
  });
}

function checkWinner(board) {
  for (const combo of WIN_COMBOS) {
    const [a, b, c] = combo;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], combo };
    }
  }
  if (!board.includes("")) return { winner: "draw", combo: [] };
  return null;
}

async function handleCellClick(index) {
  if (state.status !== "playing") return;
  if (state.turn !== state.playerSymbol) return;
  if (state.board[index] !== "") return;

  await makeMove(index, state.playerSymbol);

  if (state.isAI && state.status === "playing") {
    setTimeout(makeAIMove, 400);
  }
}

async function makeMove(index, symbol) {
  const newBoard = [...state.board];
  newBoard[index] = symbol;
  playTone(symbol === "X" ? 520 : 380);

  const result = checkWinner(newBoard);
  const nextTurn = symbol === "X" ? "O" : "X";
  const newScores = { ...state.scores };
  let newStatus = "playing";

  if (result) {
    newStatus = "finished";
    if (result.winner === "draw") newScores.draw += 1;
    else newScores[result.winner] += 1;
    playTone(680, 0.25);
  }

  if (state.isAI) {
    state.board = newBoard;
    state.turn = nextTurn;
    state.scores = newScores;
    state.status = newStatus;
    renderBoard();
  } else {
    const roomRef = doc(db, "rooms", state.roomId);
    await updateDoc(roomRef, {
      board: newBoard,
      turn: nextTurn,
      scores: newScores,
      status: newStatus
    });
  }
}

function makeAIMove() {
  const empty = state.board
    .map((v, i) => (v === "" ? i : null))
    .filter((v) => v !== null);
  if (!empty.length) return;

  // Try to win or block player
  for (const sym of ["O", "X"]) {
    for (const idx of empty) {
      const testBoard = [...state.board];
      testBoard[idx] = sym;
      if (checkWinner(testBoard)?.winner === sym) {
        makeMove(idx, "O");
        return;
      }
    }
  }

  // Center or random fallback
  const move = empty.includes(4)
    ? 4
    : empty[Math.floor(Math.random() * empty.length)];
  makeMove(move, "O");
}

function renderBoard() {
  const result = checkWinner(state.board);
  const winCombo = result?.combo || [];

  cells.forEach((cell, i) => {
    const val = state.board[i];
    cell.textContent = val;
    cell.className = "cell";
    if (val) cell.classList.add("taken", val.toLowerCase());
    if (winCombo.includes(i)) cell.classList.add("win");
  });

  document.getElementById("score-x").textContent = state.scores.X;
  document.getElementById("score-o").textContent = state.scores.O;
  document.getElementById("score-draw").textContent = state.scores.draw;

  if (state.status === "waiting") {
    turnIndicator.textContent = "Share room code to invite opponent...";
    playAgainBtn.classList.add("hidden");
  } else if (state.status === "playing") {
    turnIndicator.textContent =
      state.turn === state.playerSymbol ? "Your Turn" : "Opponent's Turn...";
    playAgainBtn.classList.add("hidden");
  } else if (state.status === "finished") {
    if (result?.winner === "draw") {
      turnIndicator.textContent = "Match Drawn!";
    } else {
      turnIndicator.textContent =
        result?.winner === state.playerSymbol ? "🎉 You Won!" : "Opponent Won!";
    }
    playAgainBtn.classList.remove("hidden");
  }
}

async function resetRound() {
  const nextStarter = state.starter === "X" ? "O" : "X";
  if (state.isAI) {
    state.board = Array(9).fill("");
    state.starter = nextStarter;
    state.turn = nextStarter;
    state.status = "playing";
    renderBoard();
    if (nextStarter === "O") setTimeout(makeAIMove, 400);
  } else {
    const roomRef = doc(db, "rooms", state.roomId);
    await updateDoc(roomRef, {
      board: Array(9).fill(""),
      starter: nextStarter,
      turn: nextStarter,
      status: "playing"
    });
  }
}

function showReaction(emoji) {
  const overlay = document.getElementById("reaction-overlay");
  overlay.textContent = emoji;
  overlay.classList.add("show");
  setTimeout(() => overlay.classList.remove("show"), 1200);
}

// Event Listeners
document.getElementById("btn-quick-match").addEventListener("click", quickMatch);
document.getElementById("btn-create-room").addEventListener("click", () => createRoom(false));
document.getElementById("btn-vs-ai").addEventListener("click", startAIMode);
document.getElementById("btn-join-room").addEventListener("click", () => {
  joinRoom(document.getElementById("room-code-input").value);
});
document.getElementById("btn-play-again").addEventListener("click", resetRound);

document.getElementById("btn-copy-code").addEventListener("click", () => {
  navigator.clipboard.writeText(state.roomId);
});

document.getElementById("btn-leave").addEventListener("click", () => {
  if (state.unsubscribe) state.unsubscribe();
  gameView.classList.add("hidden");
  lobbyView.classList.remove("hidden");
});

document.getElementById("sound-toggle").addEventListener("click", (e) => {
  state.soundEnabled = !state.soundEnabled;
  e.target.textContent = state.soundEnabled ? "🔊" : "🔇";
});

document.querySelectorAll(".react-btn").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const emoji = btn.dataset.emoji;
    showReaction(emoji);
    if (!state.isAI && state.roomId) {
      await updateDoc(doc(db, "rooms", state.roomId), {
        reaction: { emoji, ts: Date.now() }
      });
    }
  });
});

cells.forEach((cell) => {
  cell.addEventListener("click", () => handleCellClick(Number(cell.dataset.index)));
});
