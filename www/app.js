//@ts-nocheck
if (typeof document === "undefined") {
  throw new Error("Open index.html to run Chor Sipahi — app.js cannot run standalone.");
}

const firebaseConfig = {
  apiKey: "AIzaSyDCTQc2-tnShRTTZYiyWCOUhX49qNWljpY",
  authDomain: "chor-sipahi-41afd.firebaseapp.com",
  databaseURL: "https://chor-sipahi-41afd-default-rtdb.firebaseio.com",
  projectId: "chor-sipahi-41afd",
  storageBucket: "chor-sipahi-41afd.firebasestorage.app",
  messagingSenderId: "653851432526",
  appId: "1:653851432526:web:8b0c3084dbe4bc7871951f"
};

const ROLES = [
  { id: "badshah", label: "Badshah", pts: 1000 },
  { id: "wazir", label: "Wazir", pts: 500 },
  { id: "sipahi", label: "Sipahi", pts: 200 },
  { id: "chor", label: "Chor", pts: 0 }
];

const el = {
  headerSub: document.getElementById("header-sub"),
  playerNameInput: document.getElementById("player-name-input"),
  hostRoomBtn: document.getElementById("host-room-btn"),
  joinRoomBtn: document.getElementById("join-room-btn"),
  hostSetupBox: document.getElementById("host-setup-box"),
  generatedCode: document.getElementById("generated-code"),
  regenCodeBtn: document.getElementById("regen-code-btn"),
  hostTurnsInput: document.getElementById("host-turns-input"),
  createRoomBtn: document.getElementById("create-room-btn"),
  joinDrawer: document.getElementById("join-drawer"),
  joinCodeInput: document.getElementById("join-code-input"),
  confirmJoinBtn: document.getElementById("confirm-join-btn"),
  lobbyStatus: document.getElementById("lobby-status"),
  leaveBtn: document.getElementById("leave-btn"),
  lobbyScreen: document.getElementById("lobby-screen"),
  roomScreen: document.getElementById("room-screen"),
  activeRoomCode: document.getElementById("active-room-code"),
  seatCountLabel: document.getElementById("seat-count-label"),
  roomTurns: document.getElementById("room-turns"),
  turnPill: document.getElementById("turn-pill"),
  scoreboard: document.getElementById("scoreboard"),
  stageTitle: document.getElementById("stage-title"),
  stageBadge: document.getElementById("stage-badge"),
  stageDesc: document.getElementById("stage-desc"),
  chitGrid: document.getElementById("chit-grid"),
  guessPanel: document.getElementById("guess-panel"),
  chorSelect: document.getElementById("chor-select"),
  sipahiSelect: document.getElementById("sipahi-select"),
  submitGuessBtn: document.getElementById("submit-guess-btn"),
  roundBanner: document.getElementById("round-banner"),
  primaryActionBtn: document.getElementById("primary-action-btn"),
  turnLog: document.getElementById("turn-log")
};

let auth = null;
let db = null;
let onlineReady = false;
let hasJoinedOnce = false;

const local = {
  uid: "local-host",
  roomCode: "",
  roomRef: null,
  roomData: null,
  peekSelf: false
};

function randomCode(len = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getPlayerName(fallback = "Player 1") {
  const typed = (el.playerNameInput.value || "").trim();
  return typed || fallback;
}

function setLobbyStatus(msg) {
  el.lobbyStatus.textContent = msg || "";
}

function orderedPlayers(room) {
  return Object.entries(room?.players || {})
    .map(([uid, p]) => ({ uid, ...p }))
    .sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99));
}

function isHost(room) {
  return Boolean(room && room.hostUid === local.uid);
}

function makeLocalRoom(code, totalTurns) {
  return {
    hostUid: local.uid,
    totalTurns,
    turn: 0,
    phase: "lobby",
    assignments: {},
    peeked: {},
    pendingGuess: null,
    lastResult: null,
    history: [],
    players: {
      [local.uid]: { name: getPlayerName("Host"), seat: 0, score: 0 },
      p2: { name: "Player 2", seat: 1, score: 0 },
      p3: { name: "Player 3", seat: 2, score: 0 },
      p4: { name: "Player 4", seat: 3, score: 0 }
    }
  };
}

async function saveRoom(nextRoom) {
  local.roomData = nextRoom;
  renderRoom(nextRoom);
  if (onlineReady && local.roomRef) {
    await local.roomRef.set(nextRoom).catch((err) => setLobbyStatus(err.message));
  }
}

function openHostSetup() {
  if (!getPlayerName("")) {
    setLobbyStatus("Please enter your name first.");
    el.playerNameInput.focus();
    return;
  }
  setLobbyStatus("");
  el.joinDrawer.classList.add("hidden");
  el.generatedCode.textContent = randomCode();
  el.hostSetupBox.classList.remove("hidden");
}

function openJoinDrawer() {
  if (!getPlayerName("")) {
    setLobbyStatus("Please enter your name first.");
    el.playerNameInput.focus();
    return;
  }
  setLobbyStatus("");
  el.hostSetupBox.classList.add("hidden");
  el.joinDrawer.classList.remove("hidden");
  el.joinCodeInput.focus();
}

async function createAndHostRoom() {
  const name = getPlayerName("Host");
  const code = el.generatedCode.textContent.trim();
  const totalTurns = Math.max(1, Math.min(30, Number(el.hostTurnsInput.value) || 5));
  const initialRoom = makeLocalRoom(code, totalTurns);

  if (onlineReady && db) {
    try {
      const ref = db.ref(`rooms/${code}`);
      const snap = await ref.get();
      if (snap.exists()) {
        setLobbyStatus("Code already in use. Tap New Code.");
        return;
      }
      const onlineRoom = {
        ...initialRoom,
        players: { [local.uid]: { name, seat: 0, score: 0 } }
      };
      await ref.set(onlineRoom);
      attachRoom(code, ref, onlineRoom);
      return;
    } catch (err) {
      setLobbyStatus(`Offline preview: ${err.message}`);
    }
  }
  attachRoom(code, null, initialRoom);
}

async function joinRoom(rawCode) {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    setLobbyStatus("Enter a 6-character room code.");
    return;
  }
  const name = getPlayerName("Guest");

  if (onlineReady && db) {
    try {
      const ref = db.ref(`rooms/${code}`);
      const snap = await ref.get();
      if (!snap.exists()) {
        setLobbyStatus("Room not found.");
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
      return;
    } catch (err) {
      setLobbyStatus(`Join error: ${err.message}`);
      return;
    }
  }
  const localRoom = makeLocalRoom(code, 5);
  localRoom.players[local.uid] = { name, seat: 0, score: 0 };
  attachRoom(code, null, localRoom);
}

function attachRoom(code, ref, initialData) {
  detachRoom();
  local.roomCode = code;
  local.roomRef = ref;
  local.roomData = initialData;
  local.peekSelf = false;
  hasJoinedOnce = true;

  el.activeRoomCode.textContent = code;
  el.lobbyScreen.classList.add("hidden");
  el.roomScreen.classList.remove("hidden");
  el.leaveBtn.classList.remove("hidden");
  renderRoom(initialData);

  if (ref) {
    ref.child(`players/${local.uid}`).onDisconnect().remove();
    ref.on("value", (snap) => {
      const val = snap.val();
      if (!val) {
        if (hasJoinedOnce) leaveRoom();
        return;
      }
      local.roomData = val;
      renderRoom(val);
    });
  }
}

function detachRoom() {
  if (local.roomRef) {
    local.roomRef.off();
    local.roomRef.child(`players/${local.uid}`).onDisconnect().cancel().catch(() => {});
    local.roomRef = null;
  }
  local.roomCode = "";
  local.roomData = null;
  local.peekSelf = false;
}

async function leaveRoom() {
  const ref = local.roomRef;
  detachRoom();
  if (ref) await ref.child(`players/${local.uid}`).remove().catch(() => {});
  el.roomScreen.classList.add("hidden");
  el.leaveBtn.classList.add("hidden");
  el.hostSetupBox.classList.add("hidden");
  el.joinDrawer.classList.add("hidden");
  el.lobbyScreen.classList.remove("hidden");
  setLobbyStatus("");
}

async function dealChits() {
  const room = local.roomData;
  if (!room || !isHost(room)) return;
  const players = orderedPlayers(room);
  if (players.length < 4) return;

  const totalTurns = Math.max(1, Math.min(30, Number(el.roomTurns.value) || room.totalTurns || 5));
  const shuffled = shuffle(ROLES);
  const assignments = {};
  players.forEach((p, i) => {
    assignments[p.uid] = shuffled[i];
  });

  local.peekSelf = false;
  await saveRoom({
    ...room,
    totalTurns,
    turn: (room.turn || 0) + 1,
    phase: "peek",
    assignments,
    peeked: {},
    pendingGuess: null,
    lastResult: null
  });
}

async function markPeeked() {
  const room = local.roomData;
  if (!room) return;
  local.peekSelf = !local.peekSelf;
  const nextRoom = { ...room, peeked: { ...(room.peeked || {}), [local.uid]: true } };
  await saveRoom(nextRoom);
}

function populateGuessSelects(players, assignments) {
  const pool = players.filter((p) => !["badshah", "wazir"].includes(assignments?.[p.uid]?.id));
  const html = pool.map((p) => `<option value="${p.uid}">${p.name}</option>`).join("");
  el.chorSelect.innerHTML = html;
  el.sipahiSelect.innerHTML = html;
  if (pool.length === 2) {
    el.chorSelect.value = pool[0].uid;
    el.sipahiSelect.value = pool[1].uid;
  }
}

async function submitGuess() {
  const room = local.roomData;
  if (!room || room.phase !== "guess") return;

  const players = orderedPlayers(room);
  const assignments = room.assignments || {};
  const wazirUid = players.find((p) => assignments[p.uid]?.id === "wazir")?.uid;
  if (local.uid !== wazirUid) return;

  const guessedChor = el.chorSelect.value;
  const guessedSipahi = el.sipahiSelect.value;
  if (!guessedChor || !guessedSipahi || guessedChor === guessedSipahi) {
    alert("Choose one player as Chor and the other as Sipahi.");
    return;
  }

  await saveRoom({
    ...room,
    phase: "pending_reveal",
    pendingGuess: { chorUid: guessedChor, sipahiUid: guessedSipahi, byUid: local.uid }
  });
}

async function revealFinalValues() {
  const room = local.roomData;
  if (!room || !isHost(room) || !room.pendingGuess) return;

  const players = orderedPlayers(room);
  const assignments = room.assignments || {};
  const byRole = (id) => players.find((p) => assignments[p.uid]?.id === id)?.uid;
  const bUid = byRole("badshah");
  const wUid = byRole("wazir");
  const cUid = byRole("chor");
  const sUid = byRole("sipahi");

  const { chorUid: guessedChor, sipahiUid: guessedSipahi } = room.pendingGuess;
  const correct = guessedChor === cUid && guessedSipahi === sUid;

  const nextPlayers = { ...(room.players || {}) };
  players.forEach((p) => {
    let delta = assignments[p.uid]?.pts ?? 0;
    if (!correct) {
      if (p.uid === wUid) delta = 0;
      if (p.uid === cUid) delta += 500;
    }
    nextPlayers[p.uid] = { ...nextPlayers[p.uid], score: (nextPlayers[p.uid]?.score || 0) + delta };
  });

  const turnNum = room.turn || 1;
  const totalTurns = room.totalTurns || 5;
  const summary = correct
    ? `${nextPlayers[wUid]?.name || "Wazir"} identified Chor & Sipahi correctly. Base points kept.`
    : `Wrong guess! ${nextPlayers[wUid]?.name || "Wazir"} forfeits 500 pts to ${nextPlayers[cUid]?.name || "Chor"}.`;

  await saveRoom({
    ...room,
    phase: turnNum >= totalTurns ? "done" : "reveal",
    players: nextPlayers,
    pendingGuess: null,
    lastResult: { correct, summary },
    history: [
      {
        turn: turnNum,
        correct,
        badshah: nextPlayers[bUid]?.name || "-",
        wazir: nextPlayers[wUid]?.name || "-",
        chor: nextPlayers[cUid]?.name || "-",
        sipahi: nextPlayers[sUid]?.name || "-"
      },
      ...(room.history || [])
    ]
  });
}

function renderRoom(room) {
  const players = orderedPlayers(room);
  const assignments = room.assignments || {};
  const revealAll = room.phase === "reveal" || room.phase === "done";
  const host = isHost(room);

  el.seatCountLabel.textContent = `${players.length} / 4`;
  el.turnPill.textContent = `Turn ${room.turn || 0} / ${room.totalTurns || 5}`;
  el.roomTurns.value = room.totalTurns || 5;
  el.roomTurns.disabled = !host || room.phase !== "lobby";

  const maxScore = Math.max(...players.map((p) => p.score || 0), 0);
  el.scoreboard.innerHTML = players
    .map((p) => {
      const role = assignments[p.uid];
      const tag = revealAll && role ? role.label : p.uid === room.hostUid ? "Host" : "Seated";
      return `<div class="score-cell ${p.score === maxScore && maxScore > 0 ? "top" : ""}">
        <div><div class="score-name">${p.name}</div><div class="score-tag">${tag}</div></div>
        <div class="score-pts">${p.score || 0}</div></div>`;
    })
    .join("");

  el.chitGrid.innerHTML = players
    .map((p) => {
      const role = assignments[p.uid];
      const open = revealAll || (room.phase === "peek" && p.uid === local.uid && local.peekSelf);
      let val = "Folded chit";
      if (role) {
        if (open) val = `${role.label} · ${role.pts} pts`;
        else if (p.uid === local.uid && room.phase === "peek") val = "Tap to unfold";
        else val = room.peeked?.[p.uid] ? "Unfolded" : "Folded chit";
      }
      return `<button type="button" class="paper-chit ${open ? "open" : ""}" data-uid="${p.uid}">
        <span class="chit-who">${p.name}</span><span class="chit-val">${val}</span></button>`;
    })
    .join("");

  el.chitGrid.querySelectorAll(".paper-chit").forEach((btn) => {
    btn.onclick = () => {
      if (room.phase === "peek" && btn.dataset.uid === local.uid) markPeeked();
    };
  });

  if (room.lastResult) {
    el.roundBanner.classList.remove("hidden");
    el.roundBanner.innerHTML = `<strong>${room.lastResult.correct ? "CORRECT" : "FORFEITED"}</strong><span>${room.lastResult.summary}</span>`;
  } else {
    el.roundBanner.classList.add("hidden");
  }

  const badshah = players.find((p) => assignments[p.uid]?.id === "badshah");
  const wazir = players.find((p) => assignments[p.uid]?.id === "wazir");
  const isBadshah = badshah?.uid === local.uid;
  const isWazir = wazir?.uid === local.uid;

  el.guessPanel.classList.add("hidden");
  el.primaryActionBtn.onclick = null;

  if (room.phase === "lobby") {
    el.stageBadge.textContent = "LOBBY";
    el.stageTitle.textContent = players.length < 4 ? "Waiting for 4 Players" : "Ready to Deal";
    el.stageDesc.textContent = host ? "Set turns if needed, then deal chits." : "Waiting for host.";
    el.primaryActionBtn.textContent = "Deal Chits";
    el.primaryActionBtn.disabled = !host || players.length < 4;
    el.primaryActionBtn.onclick = dealChits;
  } else if (room.phase === "peek") {
    const count = Object.keys(room.peeked || {}).length;
    el.stageBadge.textContent = "PEEK";
    el.stageTitle.textContent = "Unfold Your Chit";
    el.stageDesc.textContent = `Tap your paper chit to peek (${count}/4 ready).`;
    el.primaryActionBtn.textContent = host ? "Move to Badshah Call" : "Waiting for Host";
    el.primaryActionBtn.disabled = !host || count < 4;
    el.primaryActionBtn.onclick = () => saveRoom({ ...room, phase: "call" });
  } else if (room.phase === "call") {
    el.stageBadge.textContent = "CALL";
    el.stageTitle.textContent = `${badshah?.name || "Badshah"}: Call Your Wazir`;
    el.stageDesc.textContent = isBadshah
      ? "You are Badshah. Call your Wazir to begin identification."
      : `Only ${badshah?.name || "Badshah"} can call Wazir.`;
    el.primaryActionBtn.textContent = isBadshah ? "Call Wazir" : `Waiting for ${badshah?.name || "Badshah"}`;
    el.primaryActionBtn.disabled = !isBadshah;
    el.primaryActionBtn.onclick = () => saveRoom({ ...room, phase: "guess" });
  } else if (room.phase === "guess") {
    el.stageBadge.textContent = "GUESS";
    el.stageTitle.textContent = `Ask ${wazir?.name || "Wazir"} to Select Chor`;
    el.stageDesc.textContent = isWazir
      ? "You are Wazir. Select who is Chor and who is Sipahi."
      : `Only ${wazir?.name || "Wazir"} can select Chor and Sipahi.`;
    if (isWazir) {
      populateGuessSelects(players, assignments);
      el.guessPanel.classList.remove("hidden");
    }
    el.primaryActionBtn.textContent = `Waiting for ${wazir?.name || "Wazir"}...`;
    el.primaryActionBtn.disabled = true;
  } else if (room.phase === "pending_reveal") {
    el.stageBadge.textContent = "REVEAL";
    el.stageTitle.textContent = "Wazir Choice Locked";
    el.stageDesc.textContent = host
      ? "All choices are in. Reveal the final values and update scores."
      : "Waiting for Host to reveal final values.";
    el.primaryActionBtn.textContent = host ? "Reveal Final Values" : "Waiting for Host";
    el.primaryActionBtn.disabled = !host;
    el.primaryActionBtn.onclick = revealFinalValues;
  } else if (room.phase === "reveal") {
    el.stageBadge.textContent = "RESULT";
    el.stageTitle.textContent = `Turn ${room.turn} Complete`;
    el.stageDesc.textContent = "Final values revealed and scores updated.";
    el.primaryActionBtn.textContent = host ? `Deal Turn ${room.turn + 1}` : "Waiting for Host";
    el.primaryActionBtn.disabled = !host;
    el.primaryActionBtn.onclick = dealChits;
  } else if (room.phase === "done") {
    const winner = [...players].sort((a, b) => (b.score || 0) - (a.score || 0))[0];
    el.stageBadge.textContent = "FINAL";
    el.stageTitle.textContent = `Winner: ${winner?.name || "-"} (${winner?.score || 0})`;
    el.stageDesc.textContent = `Completed ${room.totalTurns} turns.`;
    el.primaryActionBtn.textContent = host ? "Reset Room" : "Waiting for Host";
    el.primaryActionBtn.disabled = !host;
    el.primaryActionBtn.onclick = () => {
      const resetPlayers = {};
      players.forEach((p) => {
        resetPlayers[p.uid] = { ...p, score: 0 };
      });
      saveRoom({
        ...room,
        phase: "lobby",
        turn: 0,
        assignments: {},
        peeked: {},
        pendingGuess: null,
        lastResult: null,
        players: resetPlayers
      });
    };
  }

  const history = room.history || [];
  el.turnLog.innerHTML = history.length
    ? history
        .map(
          (h) =>
            `<li><strong>T${h.turn}</strong> · ${h.correct ? "Right" : "Wrong"} · B: ${h.badshah}, W: ${h.wazir}, C: ${h.chor}, S: ${h.sipahi}</li>`
        )
        .join("")
    : `<li class="muted-item">No turns completed yet.</li>`;
}

el.hostRoomBtn.addEventListener("click", openHostSetup);
el.joinRoomBtn.addEventListener("click", openJoinDrawer);
el.regenCodeBtn.addEventListener("click", () => {
  el.generatedCode.textContent = randomCode();
});
el.createRoomBtn.addEventListener("click", createAndHostRoom);
el.confirmJoinBtn.addEventListener("click", () => joinRoom(el.joinCodeInput.value));
el.leaveBtn.addEventListener("click", leaveRoom);
el.submitGuessBtn.addEventListener("click", submitGuess);

if (window.firebase?.apps !== undefined) {
  try {
    firebase.initializeApp(firebaseConfig);
    auth = firebase.auth();
    db = firebase.database();
    auth.onAuthStateChanged((user) => {
      if (user) {
        local.uid = user.uid;
        onlineReady = true;
        el.headerSub.textContent = "4-Player Room Lobby";
      }
    });
    auth.signInAnonymously().catch((err) => {
      el.headerSub.textContent = "Offline Preview Mode";
      setLobbyStatus(`Auth fallback: ${err.message}`);
    });
  } catch (err) {
    el.headerSub.textContent = "Offline Preview Mode";
    setLobbyStatus(err.message);
  }
} else {
  el.headerSub.textContent = "Offline Preview Mode";
}
