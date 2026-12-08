const WIN_COMBOS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6]
];

let state = {
  roomId: null,
  playerSymbol: null,
  playerName: "Player",
  isAI: false,
  board: Array(9).fill(""),
  turn: "X",
  starter: "X",
  scores: { X: 0, O: 0, draw: 0 },
  status: "waiting",
  soundEnabled: true,
  unsubscribe: null
};

let db = null;
let fs = null;

const lobbyView = document.getElementById("lobby-view");
const gameView = document.getElementById("game-view");
const lobbyStatus = document.getElementById("lobby-status");
const turnIndicator = document.getElementById("turn-indicator");
const cells = document.querySelectorAll(".cell");
const playAgainBtn = document.getElementById("btn-play-again");

// Load Firebase safely without blocking offline AI mode
async function initFirebase() {
  try {
    const configMod = await import("./firebase-config.js");
    const firestoreMod = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
    db = configMod.db;
    fs = firestoreMod;
  } catch (err) {
    console.error("Firebase load error:", err);
    lobbyStatus.textContent = "Online mode unavailable: " + err.message;
  }
}
initFirebase();

function playTone(freq, duration = 0.12) {
  if (!state.soundEnabled) return;
  try {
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
  } catch (e) {}
}

function generateRoomCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function getNickname() {
  const val = document.getElementById("player-name").value.trim();
  return val || `Guest_${Math.floor(100 + Math.random() * 900)}`;
}

async function createRoom(isPublic = false) {
  if (!db || !fs) {
    lobbyStatus.textContent = "Firebase not connected. Check firebase-config.js.";
    return;
  }
  try {
    lobbyStatus.textContent = "Creating room...";
    state.playerName = getNickname();
    state.isAI = false;
    const roomId = generateRoomCode();
    const roomRef = fs.doc(db, "rooms", roomId);

    await fs.setDoc(roomRef, {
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
    });
    enterGame(roomId, "X");
  } catch (err) {
    lobbyStatus.textContent = "Error creating room: " + err.message;
  }
}

async function joinRoom(roomId) {
  if (!db || !fs) {
    lobbyStatus.textContent = "Firebase not connected. Check firebase-config.js.";
    return;
  }
  roomId = roomId.toUpperCase().trim();
  if (!roomId) {
    lobbyStatus.textContent = "Enter a 6-character room code first.";
    return;
  }

  try {
    lobbyStatus.textContent = "Joining room...";
    state.playerName = getNickname();
    state.isAI = false;
    const roomRef = fs.doc(db, "rooms", roomId);
    const snap = await fs.getDoc(roomRef);

    if (!snap.exists()) {
      lobbyStatus.textContent = "Room not found.";
      return;
    }

    const data = snap.data();
    if (data.playerO) {
      lobbyStatus.textContent = "Room is already full.";
      return;
    }

    await fs.updateDoc(roomRef, {
      playerO: state.playerName,
      status: "playing"
    });

    enterGame(roomId, "O");
  } catch (err) {
    lobbyStatus.textContent = "Error joining room: " + err.message;
  }
}

async function quickMatch() {
  if (!db || !fs) {
    lobbyStatus.textContent = "Firebase not connected. Check firebase-config.js.";
    return;
  }
  try {
    lobbyStatus.textContent = "Searching for open match...";
    const q = fs.query(
      fs.collection(db, "rooms"),
      fs.where("isPublic", "==", true),
      fs.where("status", "==", "waiting"),
      fs.limit(1)
    );
    const snap = await fs.getDocs(q);
    if (!snap.empty) {
      await joinRoom(snap.docs[0].id);
    } else {
      await createRoom(true);
    }
  } catch (err) {
    lobbyStatus.textContent = "Matchmaking error: " + err.message;
  }
}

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

function enterGame(roomId, symbol) {
  state.roomId = roomId;
  state.playerSymbol = symbol;
  document.getElementById("room-badge").textContent = `ROOM: ${roomId}`;
  lobbyView.classList.add("hidden");
  gameView.classList.remove("hidden");
  lobbyStatus.textContent = "";

  const roomRef = fs.doc(db, "rooms", roomId);
  state.unsubscribe = fs.onSnapshot(roomRef, (docSnap) => {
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
    const roomRef = fs.doc(db, "rooms", state.roomId);
    await fs.updateDoc(roomRef, {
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
    const roomRef = fs.doc(db, "rooms", state.roomId);
    await fs.updateDoc(roomRef, {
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

// Attach button events immediately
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
    if (!state.isAI && state.roomId && db && fs) {
      await fs.updateDoc(fs.doc(db, "rooms", state.roomId), {
        reaction: { emoji, ts: Date.now() }
      });
    }
  });
});

cells.forEach((cell) => {
  cell.addEventListener("click", () => handleCellClick(Number(cell.dataset.index)));
});
