//@ts-nocheck
if (typeof document === "undefined") {
  throw new Error("Open index.html to run Chor Sipahi — app.js cannot run standalone.");
}

 firebaseConfig = {
  apiKey: "AIzaSyDCTQc2-tnShRTTZYiyWCOUhX49qNWljpY",
  authDomain: "chor-sipahi-41afd.firebaseapp.com",
  databaseURLconst: "https://chor-sipahi-41afd-default-rtdb.firebaseio.com",
  projectId: "chor-sipahi-41afd",
  storageBucket: "chor-sipahi-41afd.firebasestorage.app",
  messagingSenderId: "653851432526",
  appId: "1:653851432526:web:8b0c3084dbe4bc7871951f"
};

const ROLES = ["Badshah", "Wazir", "Sipahi", "Chor"];
const ROLE_POINTS = {
  Badshah: 1000,
  Wazir: 800,
  Sipahi: 500,
  Chor: 0
};

const el = {
  firebaseDot: document.getElementById("firebase-dot"),
  headerSub: document.getElementById("header-sub"),
  leaveBtn: document.getElementById("leave-btn"),
  lobbyView: document.getElementById("lobby-view"),
  roomView: document.getElementById("room-view"),
  playerName: document.getElementById("player-name"),
  tabHost: document.getElementById("tab-host"),
  tabJoin: document.getElementById("tab-join"),
  hostPanel: document.getElementById("host-panel"),
  joinPanel: document.getElementById("join-panel"),
  generatedCode: document.getElementById("generated-code"),
  newCodeBtn: document.getElementById("new-code-btn"),
  hostTurns: document.getElementById("host-turns"),
  hostBtn: document.getElementById("host-btn"),
  joinCode: document.getElementById("join-code"),
  joinBtn: document.getElementById("join-btn"),
  lobbyStatus: document.getElementById("lobby-status"),
  roomCodeDisplay: document.getElementById("room-code-display"),
  seatCount: document.getElementById("seat-count"),
  turnCounter: document.getElementById("turn-counter"),
  playersList: document.getElementById("players-list"),
  stageLabel: document.getElementById("stage-label"),
  stageStatus: document.getElementById("stage-status"),
  chitTray: document.getElementById("chit-tray"),
  roleName: document.getElementById("role-name"),
  roleHint: document.getElementById("role-hint"),
  peekBtn: document.getElementById("peek-btn"),
  callWazirBtn: document.getElementById("call-wazir-btn"),
  raiseHandBtn: document.getElementById("raise-hand-btn"),
  guessPanel: document.getElementById("guess-panel"),
  guessTitle: document.getElementById("guess-title"),
  guessButtons: document.getElementById("guess-buttons"),
  roundBanner: document.getElementById("round-banner"),
  startRoundBtn: document.getElementById("start-round-btn"),
  nextRoundBtn: document.getElementById("next-round-btn"),
  historyList: document.getElementById("history-list")
};

let auth = null;
let db = null;
let authReady = false;
let dbConnected = false;
let onlineReady = false;
let connectedRef = null;
let connectedListener = null;

let activeRoomCode = null;
let activeRoomRef = null;
let activeRoomData = null;
let roleRevealed = false;
let lastAnimatedDrawId = null;

const local = { uid: null };

function setLobbyStatus(msg) {
  el.lobbyStatus.textContent = msg || "";
}

function syncFirebaseIndicator(labelOverride) {
  onlineReady = Boolean(authReady && dbConnected && auth && db && local.uid);

  if (el.firebaseDot) {
    el.firebaseDot.classList.toggle("status-dot--green", onlineReady);
    el.firebaseDot.classList.toggle("status-dot--red", !onlineReady);
    el.firebaseDot.setAttribute(
      "aria-label",
      onlineReady ? "Firebase connected" : "Firebase disconnected"
    );
    el.firebaseDot.title = onlineReady ? "Firebase connected" : "Firebase disconnected";
  }

  if (el.headerSub) {
    if (labelOverride) {
      el.headerSub.textContent = labelOverride;
    } else if (onlineReady) {
      el.headerSub.textContent = "4-Player Room Lobby";
    } else if (authReady && !dbConnected) {
      el.headerSub.textContent = "Reconnecting...";
    } else {
      el.headerSub.textContent = "Connecting...";
    }
  }
}

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function getPlayerName(fallback) {
  return (el.playerName.value || "").trim() || fallback;
}

function clearLobbySelection() {
  el.tabHost.classList.remove("active");
  el.tabJoin.classList.remove("active");
  el.tabHost.setAttribute("aria-selected", "false");
  el.tabJoin.setAttribute("aria-selected", "false");
  el.hostPanel.classList.add("hidden");
  el.joinPanel.classList.add("hidden");
}

function setTab(mode) {
  const enteredName = (el.playerName.value || "").trim();
  if (!enteredName) {
    clearLobbySelection();
    setLobbyStatus("Please enter your name first.");
    el.playerName.focus();
    return;
  }

  const isHost = mode === "host";
  el.tabHost.classList.toggle("active", isHost);
  el.tabJoin.classList.toggle("active", !isHost);
  el.tabHost.setAttribute("aria-selected", String(isHost));
  el.tabJoin.setAttribute("aria-selected", String(!isHost));
  el.hostPanel.classList.toggle("hidden", !isHost);
  el.joinPanel.classList.toggle("hidden", isHost);
  setLobbyStatus("");
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function showView(view) {
  const inRoom = view === "room";
  el.lobbyView.classList.toggle("hidden", inRoom);
  el.roomView.classList.toggle("hidden", !inRoom);
  el.leaveBtn.classList.toggle("hidden", !inRoom);
}

function attachConnectedWatcher() {
  if (!db) return;
  if (connectedRef && connectedListener) {
    connectedRef.off("value", connectedListener);
  }
  connectedRef = db.ref(".info/connected");
  connectedListener = (snap) => {
    dbConnected = Boolean(snap.val());
    syncFirebaseIndicator();
  };
  connectedRef.on("value", connectedListener);
}

function initFirebaseLobby() {
  authReady = false;
  dbConnected = false;
  syncFirebaseIndicator("Connecting...");

  if (!window.firebase || !firebase.apps) {
    syncFirebaseIndicator("Offline Preview Mode");
    setLobbyStatus("Firebase SDK failed to load. Check internet/WebView.");
    return;
  }

  try {
    const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(firebaseConfig);
    auth = firebase.auth(app);
    db = firebase.database(app);
    attachConnectedWatcher();

    const connectTimer = setTimeout(() => {
      if (!onlineReady) {
        syncFirebaseIndicator("Connection timed out");
        setLobbyStatus("Still connecting... verify Anonymous Auth is enabled in Firebase.");
      }
    }, 8000);

    auth.onAuthStateChanged((user) => {
      if (user) {
        clearTimeout(connectTimer);
        local.uid = user.uid;
        authReady = true;
        syncFirebaseIndicator();
        setLobbyStatus("");
      } else {
        authReady = false;
        local.uid = null;
        syncFirebaseIndicator("Disconnected");
      }
    });

    auth.signInAnonymously().catch((err) => {
      clearTimeout(connectTimer);
      authReady = false;
      syncFirebaseIndicator("Auth Failed");
      setLobbyStatus(`Auth error (${err.code || "unknown"}): ${err.message}`);
    });
  } catch (err) {
    authReady = false;
    dbConnected = false;
    syncFirebaseIndicator("Init Failed");
    setLobbyStatus(`Firebase init error: ${err.message}`);
  }
}

async function createAndHostRoom() {
  const enteredName = (el.playerName.value || "").trim();
  if (!enteredName) {
    clearLobbySelection();
    setLobbyStatus("Please enter your name first.");
    el.playerName.focus();
    return;
  }

  const name = getPlayerName("Host");
  const code = el.generatedCode.textContent.trim();
  const totalTurns = Math.max(1, Math.min(30, Number(el.hostTurns.value) || 10));

  if (!onlineReady || !db || !local.uid) {
    setLobbyStatus("Not connected to Firebase. Check Anonymous Auth & connection.");
    return;
  }

  try {
    const ref = db.ref(`rooms/${code}`);
    const snap = await ref.get();
    if (snap.exists()) {
      setLobbyStatus("Code already in use. Tap New Code.");
      return;
    }

    const onlineRoom = {
      hostUid: local.uid,
      totalTurns,
      turn: 0,
      drawId: null,
      phase: "lobby", // lobby -> peeking -> wazir_called -> guessing -> resolved -> finished
      assignments: {},
      peeked: {},
      wazirHandRaised: false,
      lastResult: null,
      history: [],
      players: {
        [local.uid]: { name, seat: 0, score: 0 }
      }
    };

    await ref.set(onlineRoom);
    attachRoom(code, ref, onlineRoom);
  } catch (err) {
    setLobbyStatus(`Could not create room: ${err.message}`);
  }
}

async function joinRoom(rawCode) {
  const enteredName = (el.playerName.value || "").trim();
  if (!enteredName) {
    clearLobbySelection();
    setLobbyStatus("Please enter your name first.");
    el.playerName.focus();
    return;
  }

  const code = (rawCode || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    setLobbyStatus("Enter a valid 6-character room code.");
    return;
  }

  if (!onlineReady || !db || !local.uid) {
    setLobbyStatus("Not connected to Firebase. Cannot verify room code.");
    return;
  }

  const name = getPlayerName("Guest");

  try {
    const ref = db.ref(`rooms/${code}`);
    const snap = await ref.get();
    if (!snap.exists()) {
      setLobbyStatus("Room not found. Check the code with the host.");
      return;
    }

    const room = snap.val();
    const players = room.players || {};
    const existing = players[local.uid];
    const count = Object.keys(players).length;

    if (!existing && count >= 4) {
      setLobbyStatus("Room already has 4 players.");
      return;
    }

    const seat = existing ? existing.seat : count;
    const seatData = { name, seat, score: existing?.score ?? 0 };
    await ref.child(`players/${local.uid}`).set(seatData);
    attachRoom(code, ref, { ...room, players: { ...players, [local.uid]: seatData } });
  } catch (err) {
    setLobbyStatus(`Join failed: ${err.message}`);
  }
}

function attachRoom(code, ref, initialData) {
  detachRoom();
  activeRoomCode = code;
  activeRoomRef = ref;
  activeRoomData = initialData;
  roleRevealed = false;
  lastAnimatedDrawId = null;
  showView("room");
  renderRoom();

  ref.on("value", (snap) => {
    const val = snap.val();
    if (!val) {
      leaveRoom();
      return;
    }
    activeRoomData = val;
    renderRoom();
  });
}

function detachRoom() {
  if (activeRoomRef) {
    activeRoomRef.off("value");
  }
  activeRoomCode = null;
  activeRoomRef = null;
  activeRoomData = null;
  roleRevealed = false;
  lastAnimatedDrawId = null;
}

async function leaveRoom() {
  const ref = activeRoomRef;
  const uid = local.uid;
  detachRoom();
  showView("lobby");
  clearLobbySelection();
  el.generatedCode.textContent = generateRoomCode();
  if (ref && uid && onlineReady) {
    try {
      await ref.child(`players/${uid}`).remove();
    } catch (_) {
      // Ignore cleanup errors on disconnect
    }
  }
}

async function dropAndDrawChits() {
  if (!activeRoomRef || !activeRoomData || activeRoomData.hostUid !== local.uid) return;
  const entries = Object.entries(activeRoomData.players || {}).sort(
    (a, b) => (a[1].seat ?? 0) - (b[1].seat ?? 0)
  );
  if (entries.length !== 4) return;

  const shuffledRoles = shuffle(ROLES);
  const assignments = {};
  entries.forEach(([uid], idx) => {
    assignments[uid] = shuffledRoles[idx];
  });

  const nextTurn = (activeRoomData.turn || 0) + 1;
  const drawId = `${nextTurn}-${Date.now()}`;
  roleRevealed = false;

  await activeRoomRef.update({
    turn: nextTurn,
    drawId,
    phase: "peeking",
    assignments,
    peeked: {},
    wazirHandRaised: false,
    lastResult: null
  });
}

async function peekMyChit() {
  if (!activeRoomRef || !activeRoomData) return;
  roleRevealed = true;
  await activeRoomRef.child(`peeked/${local.uid}`).set(true);
  renderRoom();
}

async function badshahCallWazir() {
  if (!activeRoomRef || !activeRoomData) return;
  if (activeRoomData.assignments?.[local.uid] !== "Badshah") return;
  await activeRoomRef.update({
    phase: "wazir_called",
    wazirHandRaised: false
  });
}

async function wazirRaiseHand() {
  if (!activeRoomRef || !activeRoomData) return;
  if (activeRoomData.assignments?.[local.uid] !== "Wazir") return;
  await activeRoomRef.update({
    phase: "guessing",
    wazirHandRaised: true
  });
}

async function submitWazirGuess(targetUid) {
  if (!activeRoomRef || !activeRoomData || activeRoomData.phase !== "guessing") return;
  const assignments = activeRoomData.assignments || {};
  if (assignments[local.uid] !== "Wazir") return;

  const players = activeRoomData.players || {};
  const chorUid = Object.keys(assignments).find((uid) => assignments[uid] === "Chor");
  const sipahiUid = Object.keys(assignments).find((uid) => assignments[uid] === "Sipahi");
  const correct = targetUid === chorUid;

  const updatedPlayers = { ...players };
  Object.entries(assignments).forEach(([uid, role]) => {
    const currentScore = updatedPlayers[uid]?.score ?? 0;
    let delta = ROLE_POINTS[role] ?? 0;
    if (role === "Wazir" && !correct) delta = 0;
    if (role === "Chor" && !correct) delta = 800;
    updatedPlayers[uid] = {
      ...updatedPlayers[uid],
      score: currentScore + delta
    };
  });

  const pickedName = players[targetUid]?.name || "Player";
  const chorName = players[chorUid]?.name || "Player";
  const sipahiName = players[sipahiUid]?.name || "Player";
  const summary = correct
    ? `Wazir caught ${pickedName} as Chor! (${sipahiName} was Sipahi)`
    : `Wazir picked ${pickedName}, but ${chorName} was the Chor! (${sipahiName} was Sipahi)`;

  const history = Array.isArray(activeRoomData.history) ? [...activeRoomData.history] : [];
  history.unshift({ turn: activeRoomData.turn, summary });

  await activeRoomRef.update({
    phase: "resolved",
    players: updatedPlayers,
    lastResult: summary,
    history: history.slice(0, 20)
  });
}

async function nextTurn() {
  if (!activeRoomRef || !activeRoomData || activeRoomData.hostUid !== local.uid) return;
  if ((activeRoomData.turn || 0) >= (activeRoomData.totalTurns || 10)) {
    await activeRoomRef.update({ phase: "finished" });
    return;
  }
  await dropAndDrawChits();
}

function animateChitDrop(drawId, peekedMap) {
  const chits = Array.from(el.chitTray.querySelectorAll(".chit"));
  const shouldAnimate = drawId && drawId !== lastAnimatedDrawId;
  if (shouldAnimate) {
    lastAnimatedDrawId = drawId;
  }

  const peekedUids = Object.keys(peekedMap || {});
  chits.forEach((chit, idx) => {
    chit.classList.remove("dropping");
    if (drawId) {
      chit.classList.add("dropped");
    } else {
      chit.classList.remove("dropped");
    }
    chit.classList.toggle("picked", idx < peekedUids.length);

    if (shouldAnimate) {
      void chit.offsetWidth;
      chit.style.animationDelay = `${idx * 110}ms`;
      chit.classList.add("dropping");
    }
  });
}

function renderRoom() {
  const room = activeRoomData;
  if (!room) return;

  const players = room.players || {};
  const entries = Object.entries(players).sort((a, b) => (a[1].seat ?? 0) - (b[1].seat ?? 0));
  const isHost = room.hostUid === local.uid;
  const assignments = room.assignments || {};
  const peeked = room.peeked || {};
  const myRole = assignments[local.uid];
  const isBadshah = myRole === "Badshah";
  const isWazir = myRole === "Wazir";
  const isResolved = room.phase === "resolved" || room.phase === "finished";

  el.roomCodeDisplay.textContent = activeRoomCode || "------";
  el.seatCount.textContent = `SEATS: ${entries.length} / 4`;
  el.turnCounter.textContent = `TURN ${room.turn || 0} / ${room.totalTurns || 10}`;

  el.playersList.innerHTML = entries
    .map(([uid, p]) => {
      const tag = uid === room.hostUid ? "Host" : `Seat ${(p.seat ?? 0) + 1}`;
      const handBadge =
        assignments[uid] === "Wazir" && room.wazirHandRaised
          ? `<div class="hand-badge">Hand Raised ✋</div>`
          : "";
      const revealedRole = isResolved ? assignments[uid] : null;
      return `
        <div class="player-slot">
          <div class="player-name">${escapeHtml(p.name || "Player")}</div>
          <div class="player-meta">${tag} · ${p.score ?? 0} pts${revealedRole ? ` · ${revealedRole}` : ""}</div>
          ${handBadge}
        </div>
      `;
    })
    .join("");

  animateChitDrop(room.drawId, peeked);

  if (room.phase === "lobby") {
    el.stageLabel.textContent = "Chit Tray";
    el.stageStatus.textContent =
      entries.length === 4 ? "Host can drop & draw chits" : "Waiting for 4 players";
  } else if (room.phase === "peeking") {
    el.stageLabel.textContent = "Chits Drawn";
    el.stageStatus.textContent = `${Object.keys(peeked).length} / 4 peeked`;
  } else if (room.phase === "wazir_called") {
    el.stageLabel.textContent = "Badshah Called Wazir";
    el.stageStatus.textContent = "Wazir, raise your hand";
  } else if (room.phase === "guessing") {
    el.stageLabel.textContent = "Wazir's Choice";
    el.stageStatus.textContent = "Pick the Chor from the remaining two";
  } else if (room.phase === "resolved") {
    el.stageLabel.textContent = "Turn Complete";
    el.stageStatus.textContent = "Roles revealed";
  } else {
    el.stageLabel.textContent = "Match Complete";
    el.stageStatus.textContent = "Final scores";
  }

  // Private role card: Chor and Sipahi values are only shown to their respective owners until resolved
  if (!room.drawId || !myRole) {
    el.roleName.textContent = "Not Drawn";
    el.roleHint.textContent = isHost
      ? "Tap Drop & Draw Chits below to start the turn."
      : "Waiting for the host to drop and draw chits.";
    el.peekBtn.classList.add("hidden");
    el.callWazirBtn.classList.add("hidden");
    el.raiseHandBtn.classList.add("hidden");
  } else if (!roleRevealed && !isResolved) {
    el.roleName.textContent = "Folded Chit";
    el.roleHint.textContent = "Tap Peek My Chit to see your role privately.";
    el.peekBtn.classList.remove("hidden");
    el.callWazirBtn.classList.add("hidden");
    el.raiseHandBtn.classList.add("hidden");
  } else {
    el.roleName.textContent = myRole;
    if (myRole === "Badshah") {
      el.roleHint.textContent = "Ask for the Wazir when everyone has peeked.";
    } else if (myRole === "Wazir") {
      el.roleHint.textContent =
        room.phase === "wazir_called"
          ? "Badshah called for you—raise your hand!"
          : "Wait for the Badshah to ask for the Wazir.";
    } else if (myRole === "Chor") {
      el.roleHint.textContent = "Only you know you are the Chor. Stay hidden from the Wazir.";
    } else {
      el.roleHint.textContent = "Only you know you are the Sipahi. Wait for the Wazir's guess.";
    }
    el.peekBtn.classList.add("hidden");
    el.callWazirBtn.classList.toggle("hidden", !(isBadshah && room.phase === "peeking"));
    el.raiseHandBtn.classList.toggle("hidden", !(isWazir && room.phase === "wazir_called"));
  }

  // Wazir guesses between the remaining two players (Badshah is excluded; Chor/Sipahi identities stay hidden)
  const showGuess = room.phase === "guessing" && isWazir;
  el.guessPanel.classList.toggle("hidden", !showGuess);
  if (showGuess) {
    const candidates = entries.filter(
      ([uid]) => uid !== local.uid && assignments[uid] !== "Badshah"
    );
    el.guessTitle.textContent =
      "Badshah says: Pick the Chor from the remaining two players";
    el.guessButtons.innerHTML = candidates
      .map(
        ([uid, p]) =>
          `<button class="btn btn-outline" type="button" data-guess-uid="${uid}">${escapeHtml(p.name || "Player")}</button>`
      )
      .join("");
    el.guessButtons.querySelectorAll("button[data-guess-uid]").forEach((btn) => {
      btn.addEventListener("click", () => submitWazirGuess(btn.dataset.guessUid));
    });
  }

  if (room.phase === "finished") {
    const leader = [...entries].sort((a, b) => (b[1].score ?? 0) - (a[1].score ?? 0))[0];
    el.roundBanner.textContent = `Match over! Winner: ${leader?.[1]?.name || "Player"} (${leader?.[1]?.score ?? 0} pts).`;
    el.roundBanner.classList.remove("hidden");
  } else if (room.lastResult) {
    el.roundBanner.textContent = room.lastResult;
    el.roundBanner.classList.remove("hidden");
  } else {
    el.roundBanner.classList.add("hidden");
  }

  const canDrop =
    isHost && entries.length === 4 && (room.phase === "lobby" || room.phase === "finished");
  const canNext = isHost && room.phase === "resolved";
  el.startRoundBtn.classList.toggle("hidden", !canDrop);
  el.nextRoundBtn.classList.toggle("hidden", !canNext);

  const history = Array.isArray(room.history) ? room.history : [];
  el.historyList.innerHTML = history
    .map((item) => `<li>Turn ${item.turn}: ${escapeHtml(item.summary)}</li>`)
    .join("");
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

el.playerName.addEventListener("input", () => {
  if (!(el.playerName.value || "").trim()) {
    clearLobbySelection();
  } else if (el.lobbyStatus.textContent === "Please enter your name first.") {
    setLobbyStatus("");
  }
});
el.tabHost.addEventListener("click", () => setTab("host"));
el.tabJoin.addEventListener("click", () => setTab("join"));
el.newCodeBtn.addEventListener("click", () => {
  el.generatedCode.textContent = generateRoomCode();
  setLobbyStatus("");
});
el.hostBtn.addEventListener("click", createAndHostRoom);
el.joinBtn.addEventListener("click", () => joinRoom(el.joinCode.value));
el.leaveBtn.addEventListener("click", leaveRoom);
el.peekBtn.addEventListener("click", peekMyChit);
el.callWazirBtn.addEventListener("click", badshahCallWazir);
el.raiseHandBtn.addEventListener("click", wazirRaiseHand);
el.startRoundBtn.addEventListener("click", dropAndDrawChits);
el.nextRoundBtn.addEventListener("click", nextTurn);

el.generatedCode.textContent = generateRoomCode();
clearLobbySelection();
initFirebaseLobby();
