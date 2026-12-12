// ==========================================
// 管理者設定（ここを変えれば管理者パスワードを変更できます）
// ==========================================
const ADMIN_USERNAME = 'admin';
const ADMIN_PASSWORD = 'saku1234';

// ==========================================
// アカウント認証・データ個別保存管理
// ==========================================
let authMode = 'login';
let currentUser = null;
let isAdmin = false;
let sakuCoins = 10000;
let stats = { plays: 0, wins: 0, maxWin: 0 };
let soundEnabled = true;

function getAccounts() {
  return JSON.parse(localStorage.getItem('sakuCasinoAccounts')) || {};
}

function saveAccounts(accounts) {
  localStorage.setItem('sakuCasinoAccounts', JSON.stringify(accounts));
}

function isFeverActive() {
  return localStorage.getItem('sakuCasinoFever') === 'true';
}

function applyFeverBannerUI() {
  const active = isFeverActive();
  document.getElementById('fever-banner').classList.toggle('hidden', !active);
  const toggleEl = document.getElementById('admin-fever-toggle');
  if (toggleEl) toggleEl.checked = active;
}

function switchAuthMode(mode) {
  authMode = mode;
  document.getElementById('auth-error').textContent = '';
  document.getElementById('tab-login').classList.toggle('active', mode === 'login');
  document.getElementById('tab-register').classList.toggle('active', mode === 'register');
  document.getElementById('auth-submit-btn').textContent =
    mode === 'login' ? 'ログインする' : 'アカウントを作成して開始';
}

function togglePasswordVisibility() {
  const pwInput = document.getElementById('auth-password');
  const btn = document.querySelector('.toggle-pw-btn');
  if (pwInput.type === 'password') {
    pwInput.type = 'text';
    btn.textContent = '🙈';
  } else {
    pwInput.type = 'password';
    btn.textContent = '👁️';
  }
}

function handleAuthSubmit(e) {
  e.preventDefault();
  const username = document.getElementById('auth-username').value.trim();
  const password = document.getElementById('auth-password').value;
  const errorEl = document.getElementById('auth-error');

  if (!username || !password) {
    errorEl.textContent = 'プレイヤー名とパスワードを入力してください。';
    return;
  }

  // 管理者ログイン判定
  if (username === ADMIN_USERNAME) {
    if (authMode === 'register') {
      errorEl.textContent = '「admin」は管理者専用IDのため新規登録できません。';
      return;
    }
    if (password === ADMIN_PASSWORD) {
      enterCasino(ADMIN_USERNAME, true);
    } else {
      errorEl.textContent = '管理者パスワードが違います。';
    }
    return;
  }

  const accounts = getAccounts();

  if (authMode === 'register') {
    if (accounts[username]) {
      errorEl.textContent = 'このプレイヤー名はすでに使われています。';
      return;
    }
    accounts[username] = {
      password: password,
      coins: 10000,
      banned: false,
      stats: { plays: 0, wins: 0, maxWin: 0 }
    };
    saveAccounts(accounts);
    enterCasino(username, false);
  } else {
    if (!accounts[username]) {
      errorEl.textContent = 'アカウントが見つかりません。「新規アカウント作成」から登録してください。';
      return;
    }
    if (accounts[username].banned) {
      errorEl.textContent = '⛔ このアカウントは管理者により凍結（BAN）されています。';
      return;
    }
    if (accounts[username].password !== password) {
      errorEl.textContent = 'パスワードが間違っています。👁️ボタンで確認してください。';
      return;
    }
    enterCasino(username, false);
  }
}

function loginAsGuest() {
  enterCasino('GUEST', false);
}

function enterCasino(username, adminFlag) {
  currentUser = username;
  isAdmin = adminFlag;
  localStorage.setItem('sakuCasinoLastUser', username);

  // 管理者ボタンの表示切り替え
  document.getElementById('admin-open-btn').classList.toggle('hidden', !isAdmin);

  if (isAdmin) {
    sakuCoins = Number(localStorage.getItem('sakuAdminCoins')) || 99999999;
    stats = JSON.parse(localStorage.getItem('sakuAdminStats')) || { plays: 0, wins: 0, maxWin: 0 };
    document.getElementById('current-user-name').textContent = '管理者 (admin)';
  } else if (username === 'GUEST') {
    sakuCoins = Number(localStorage.getItem('sakuGuestCoins')) || 10000;
    stats = JSON.parse(localStorage.getItem('sakuGuestStats')) || { plays: 0, wins: 0, maxWin: 0 };
    document.getElementById('current-user-name').textContent = 'ゲスト';
  } else {
    const accounts = getAccounts();
    sakuCoins = accounts[username].coins;
    stats = accounts[username].stats || { plays: 0, wins: 0, maxWin: 0 };
    document.getElementById('current-user-name').textContent = username;
  }

  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('auth-error').textContent = '';
  applyFeverBannerUI();
  playWinSound();
  updateWalletUI();
}

function logoutUser() {
  document.getElementById('auto-spin-check').checked = false;
  clearInterval(autoSpinTimer);

  currentUser = null;
  isAdmin = false;
  localStorage.removeItem('sakuCasinoLastUser');
  document.getElementById('admin-open-btn').classList.add('hidden');
  document.getElementById('auth-password').value = '';
  document.getElementById('auth-screen').classList.remove('hidden');
}

function persistCurrentUserData() {
  if (!currentUser) return;
  if (isAdmin) {
    localStorage.setItem('sakuAdminCoins', sakuCoins);
    localStorage.setItem('sakuAdminStats', JSON.stringify(stats));
  } else if (currentUser === 'GUEST') {
    localStorage.setItem('sakuGuestCoins', sakuCoins);
    localStorage.setItem('sakuGuestStats', JSON.stringify(stats));
  } else {
    const accounts = getAccounts();
    if (accounts[currentUser]) {
      accounts[currentUser].coins = sakuCoins;
      accounts[currentUser].stats = stats;
      saveAccounts(accounts);
    }
  }
}

// ==========================================
// 🛡️ 管理者パネル機能
// ==========================================
function addAdminLog(text) {
  const logs = JSON.parse(localStorage.getItem('sakuAdminLogs')) || [];
  const time = new Date().toLocaleTimeString('ja-JP');
  logs.unshift(`[${time}] ${text}`);
  if (logs.length > 30) logs.pop();
  localStorage.setItem('sakuAdminLogs', JSON.stringify(logs));
  renderAdminLogs();
}

function renderAdminLogs() {
  const logs = JSON.parse(localStorage.getItem('sakuAdminLogs')) || [];
  document.getElementById('admin-log-box').innerHTML =
    logs.length ? logs.map(l => `<div>${l}</div>`).join('') : '<div>まだ操作履歴はありません</div>';
}

function openAdminModal() {
  if (!isAdmin) return;
  applyFeverBannerUI();
  refreshAdminUserList();
  renderAdminLogs();
  document.getElementById('admin-modal').style.display = 'flex';
}

function refreshAdminUserList() {
  const accounts = getAccounts();
  const names = Object.keys(accounts);
  const selectEl = document.getElementById('admin-target-user');
  const tbody = document.getElementById('admin-user-tbody');

  if (names.length === 0) {
    selectEl.innerHTML = '<option value="">登録ユーザーなし</option>';
    tbody.innerHTML = '<tr><td colspan="5">まだ一般アカウントが作成されていません</td></tr>';
    return;
  }

  selectEl.innerHTML = names.map(u => `<option value="${u}">${u} (${accounts[u].coins.toLocaleString()} SC)</option>`).join('');

  tbody.innerHTML = names.map(u => {
    const acc = accounts[u];
    const statusText = acc.banned ? '⛔ 凍結中' : '✅ 正常';
    const banBtnText = acc.banned ? '解除' : '凍結';
    return `
      <tr>
        <td><strong>${u}</strong></td>
        <td><code>${acc.password}</code></td>
        <td>🪙 ${acc.coins.toLocaleString()}</td>
        <td>${statusText}</td>
        <td>
          <button class="mini-btn ban" onclick="adminToggleBan('${u}')">${banBtnText}</button>
          <button class="mini-btn del" onclick="adminDeleteUser('${u}')">削除</button>
        </td>
      </tr>
    `;
  }).join('');
}

function adminModifyCoins(sign) {
  if (!isAdmin) return;
  const target = document.getElementById('admin-target-user').value;
  const amount = Math.floor(Number(document.getElementById('admin-send-amount').value));
  if (!target || isNaN(amount) || amount <= 0) {
    alert('対象ユーザーと正しい枚数を指定してください');
    return;
  }
  const accounts = getAccounts();
  if (!accounts[target]) return;

  const delta = amount * sign;
  accounts[target].coins = Math.max(0, accounts[target].coins + delta);
  saveAccounts(accounts);

  playWinSound();
  addAdminLog(`${target} に ${delta >= 0 ? '+' : ''}${delta.toLocaleString()} sakuコインを送付しました（現在: ${accounts[target].coins.toLocaleString()}）`);
  refreshAdminUserList();
}

function adminDistributeAll() {
  if (!isAdmin) return;
  const amount = Math.floor(Number(document.getElementById('admin-rain-amount').value));
  if (isNaN(amount) || amount <= 0) return;

  const accounts = getAccounts();
  const names = Object.keys(accounts);
  if (names.length === 0) {
    alert('配布対象のアカウントがありません');
    return;
  }

  names.forEach(u => {
    accounts[u].coins += amount;
  });
  saveAccounts(accounts);

  playWinSound();
  addAdminLog(`🎁 全員（${names.length}人）に +${amount.toLocaleString()} sakuコインを一斉配布しました！`);
  refreshAdminUserList();
}

function adminToggleBan(username) {
  if (!isAdmin) return;
  const accounts = getAccounts();
  if (!accounts[username]) return;
  accounts[username].banned = !accounts[username].banned;
  saveAccounts(accounts);
  addAdminLog(`${username} のアカウントを ${accounts[username].banned ? '凍結(BAN)' : '凍結解除'} にしました`);
  refreshAdminUserList();
}

function adminDeleteUser(username) {
  if (!isAdmin) return;
  if (!confirm(`本当に「${username}」のアカウントを削除しますか？`)) return;
  const accounts = getAccounts();
  delete accounts[username];
  saveAccounts(accounts);
  addAdminLog(`🗑️ アカウント「${username}」を削除しました`);
  refreshAdminUserList();
}

function toggleFeverEvent() {
  if (!isAdmin) return;
  const checked = document.getElementById('admin-fever-toggle').checked;
  localStorage.setItem('sakuCasinoFever', checked ? 'true' : 'false');
  applyFeverBannerUI();
  addAdminLog(`🔥 配当2倍フィーバーイベントを ${checked ? '開始' : '終了'} しました`);
}

// ==========================================
// 通貨（sakuコイン）・統計・サウンド管理
// ==========================================
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playTone(freq, type = 'sine', duration = 0.12) {
  if (!soundEnabled) return;
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

function playWinSound() {
  playTone(523.25, 'triangle', 0.1);
  setTimeout(() => playTone(659.25, 'triangle', 0.1), 100);
  setTimeout(() => playTone(783.99, 'triangle', 0.25), 200);
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  document.getElementById('sound-toggle').textContent = soundEnabled ? '🔊' : '🔇';
}

function updateWalletUI() {
  document.getElementById('balance').textContent = sakuCoins.toLocaleString();
  persistCurrentUserData();

  let rank = 'ビギナー';
  if (isAdmin) rank = '🛡️ 運営オーナー';
  else if (sakuCoins >= 1000000) rank = '👑 SAKUロイヤルVIP';
  else if (sakuCoins >= 200000) rank = '🥇 ゴールド';
  else if (sakuCoins >= 50000) rank = '🥈 シルバー';

  document.getElementById('vip-rank').textContent = rank;
  document.getElementById('stat-rank').textContent = rank;
}

function addCoins(amount) {
  sakuCoins = Math.max(0, sakuCoins + amount);
  playTone(600, 'sine', 0.1);
  updateWalletUI();
}

function openCustomCoinModal() {
  document.getElementById('coin-modal').style.display = 'flex';
}

function applyCustomCoins() {
  const val = Number(document.getElementById('custom-coin-input').value);
  if (!isNaN(val)) {
    addCoins(val);
    closeModal('coin-modal');
  }
}

function resetCoins() {
  sakuCoins = 10000;
  updateWalletUI();
  closeModal('coin-modal');
}

// フィーバー倍率適用ヘルパー
function applyEventMultiplier(baseWin) {
  return isFeverActive() ? baseWin * 2 : baseWin;
}

function recordGame(isWin, payout = 0) {
  stats.plays++;
  if (isWin) {
    stats.wins++;
    if (payout > stats.maxWin) stats.maxWin = payout;
  }
  persistCurrentUserData();
}

function openStatsModal() {
  document.getElementById('stat-username').textContent =
    currentUser === 'GUEST' ? 'ゲスト' : currentUser;
  document.getElementById('stat-plays').textContent = stats.plays;
  document.getElementById('stat-wins').textContent = stats.wins;
  const rate = stats.plays > 0 ? Math.round((stats.wins / stats.plays) * 100) : 0;
  document.getElementById('stat-winrate').textContent = rate + '%';
  document.getElementById('stat-maxwin').textContent = stats.maxWin.toLocaleString();
  document.getElementById('stats-modal').style.display = 'flex';
}

function getBet() {
  const bet = Math.floor(Number(document.getElementById('bet-amount').value));
  if (isNaN(bet) || bet <= 0) {
    alert('正しいベット額を入力してください');
    return null;
  }
  if (bet > sakuCoins) {
    alert('sakuコインが足りません！上のボタンから補充してください。');
    return null;
  }
  return bet;
}

function setBet(val) { document.getElementById('bet-amount').value = val; }
function setBetHalf() { document.getElementById('bet-amount').value = Math.max(10, Math.floor(sakuCoins / 2)); }
function setBetMax() { document.getElementById('bet-amount').value = Math.max(10, sakuCoins); }

function switchGame(gameId) {
  document.querySelectorAll('.game-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('game-' + gameId).classList.add('active');
  document.querySelector(`.nav-btn[data-game="${gameId}"]`).classList.add('active');
}

// ==========================================
// トランプデッキ共通処理
// ==========================================
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function createDeck() {
  const deck = [];
  for (let s of SUITS) {
    for (let r of RANKS) {
      deck.push({ suit: s, rank: r });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function renderCardHTML(card, hidden = false, extraClass = '') {
  if (hidden) return `<div class="playing-card back">?</div>`;
  const isRed = card.suit === '♥' || card.suit === '♦';
  return `<div class="playing-card ${isRed ? 'red' : ''} ${extraClass}">${card.suit}<br>${card.rank}</div>`;
}

// ==========================================
// 1. スロットマシン
// ==========================================
const SLOT_SYMBOLS = ['🍒', '🍋', '🍇', '🔔', '💎', '7️⃣'];
let autoSpinTimer = null;

function playSlot() {
  const bet = getBet();
  if (!bet) {
    document.getElementById('auto-spin-check').checked = false;
    clearInterval(autoSpinTimer);
    return;
  }

  sakuCoins -= bet;
  updateWalletUI();
  playTone(300, 'square', 0.08);

  const r1 = SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)];
  const r2 = SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)];
  const r3 = SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)];

  document.getElementById('reel1').textContent = r1;
  document.getElementById('reel2').textContent = r2;
  document.getElementById('reel3').textContent = r3;

  let mult = 0;
  if (r1 === r2 && r2 === r3) {
    if (r1 === '7️⃣') mult = 50;
    else if (r1 === '💎') mult = 25;
    else if (r1 === '🔔') mult = 15;
    else mult = 8;
  } else if (r1 === r2 || r2 === r3 || r1 === r3) {
    mult = 1.5;
  }

  const msgEl = document.getElementById('slot-msg');
  if (mult > 0) {
    const win = applyEventMultiplier(Math.floor(bet * mult));
    sakuCoins += win;
    updateWalletUI();
    recordGame(true, win);
    playWinSound();
    msgEl.textContent = `🎉 当たり！ +${win.toLocaleString()} sakuコイン獲得！${isFeverActive() ? ' (🔥2倍フィーバー適用)' : ''}`;
  } else {
    recordGame(false);
    msgEl.textContent = `ハズレ… もう一度回そう！`;
  }
}

function toggleAutoSpin() {
  const checked = document.getElementById('auto-spin-check').checked;
  if (checked) {
    playSlot();
    autoSpinTimer = setInterval(playSlot, 900);
  } else {
    clearInterval(autoSpinTimer);
  }
}

// ==========================================
// 2. ブラックジャック
// ==========================================
let bjDeck = [], bjPlayer = [], bjDealer = [], bjBet = 0, bjActive = false;

function calcBJScore(hand) {
  let score = 0, aces = 0;
  for (let c of hand) {
    if (c.rank === 'A') { score += 11; aces++; }
    else if (['K', 'Q', 'J'].includes(c.rank)) score += 10;
    else score += Number(c.rank);
  }
  while (score > 21 && aces > 0) {
    score -= 10;
    aces--;
  }
  return score;
}

function updateBJUI(revealDealer = false) {
  document.getElementById('bj-player-cards').innerHTML = bjPlayer.map(c => renderCardHTML(c)).join('');
  document.getElementById('bj-player-score').textContent = calcBJScore(bjPlayer);

  if (revealDealer) {
    document.getElementById('bj-dealer-cards').innerHTML = bjDealer.map(c => renderCardHTML(c)).join('');
    document.getElementById('bj-dealer-score').textContent = calcBJScore(bjDealer);
  } else {
    document.getElementById('bj-dealer-cards').innerHTML =
      renderCardHTML(bjDealer[0]) + renderCardHTML(null, true);
    document.getElementById('bj-dealer-score').textContent = '?';
  }
}

function setBJButtons(playing) {
  document.getElementById('bj-deal-btn').disabled = playing;
  document.getElementById('bj-hit-btn').disabled = !playing;
  document.getElementById('bj-stand-btn').disabled = !playing;
  document.getElementById('bj-double-btn').disabled = !playing || sakuCoins < bjBet;
}

function startBlackjack() {
  const bet = getBet();
  if (!bet) return;
  bjBet = bet;
  sakuCoins -= bjBet;
  updateWalletUI();

  bjDeck = createDeck();
  bjPlayer = [bjDeck.pop(), bjDeck.pop()];
  bjDealer = [bjDeck.pop(), bjDeck.pop()];
  bjActive = true;
  playTone(400, 'sine', 0.1);

  updateBJUI(false);
  setBJButtons(true);
  document.getElementById('bj-msg').textContent = 'ヒットかスタンドを選んでください。';

  if (calcBJScore(bjPlayer) === 21) {
    endBlackjack(true);
  }
}

function bjHit() {
  if (!bjActive) return;
  bjPlayer.push(bjDeck.pop());
  playTone(450, 'sine', 0.08);
  document.getElementById('bj-double-btn').disabled = true;
  updateBJUI(false);

  if (calcBJScore(bjPlayer) > 21) {
    endBlackjack(false);
  }
}

function bjDouble() {
  if (!bjActive || sakuCoins < bjBet) return;
  sakuCoins -= bjBet;
  bjBet *= 2;
  updateWalletUI();
  bjPlayer.push(bjDeck.pop());
  updateBJUI(false);
  if (calcBJScore(bjPlayer) > 21) endBlackjack(false);
  else bjStand();
}

function bjStand() {
  if (!bjActive) return;
  while (calcBJScore(bjDealer) < 17) {
    bjDealer.push(bjDeck.pop());
  }
  endBlackjack(false);
}

function endBlackjack(naturalBJ) {
  bjActive = false;
  setBJButtons(false);
  updateBJUI(true);

  const pScore = calcBJScore(bjPlayer);
  const dScore = calcBJScore(bjDealer);
  const msgEl = document.getElementById('bj-msg');

  if (pScore > 21) {
    recordGame(false);
    msgEl.textContent = `💥 バースト（${pScore}）！あなたの負けです。`;
  } else if (naturalBJ && dScore !== 21) {
    const win = applyEventMultiplier(Math.floor(bjBet * 2.5));
    sakuCoins += win;
    recordGame(true, win);
    playWinSound();
    msgEl.textContent = `👑 ブラックジャック！ +${win.toLocaleString()} sakuコイン獲得！`;
  } else if (dScore > 21 || pScore > dScore) {
    const win = applyEventMultiplier(bjBet * 2);
    sakuCoins += win;
    recordGame(true, win);
    playWinSound();
    msgEl.textContent = `🎉 勝利！ +${win.toLocaleString()} sakuコイン獲得！`;
  } else if (pScore === dScore) {
    sakuCoins += bjBet;
    msgEl.textContent = `🤝 引き分け（プッシュ）。ベット額が返還されました。`;
  } else {
    recordGame(false);
    msgEl.textContent = `😢 ディーラーの勝利（${dScore} vs ${pScore}）。`;
  }
  updateWalletUI();
}

// ==========================================
// 3. バカラ
// ==========================================
function baccCardVal(card) {
  if (card.rank === 'A') return 1;
  if (['10', 'J', 'Q', 'K'].includes(card.rank)) return 0;
  return Number(card.rank);
}

function calcBaccScore(hand) {
  return hand.reduce((sum, c) => sum + baccCardVal(c), 0) % 10;
}

function playBaccarat() {
  const bet = getBet();
  if (!bet) return;
  const choice = document.querySelector('input[name="bacc-bet"]:checked').value;

  sakuCoins -= bet;
  updateWalletUI();

  const deck = createDeck();
  const pHand = [deck.pop(), deck.pop()];
  const bHand = [deck.pop(), deck.pop()];

  let pScore = calcBaccScore(pHand);
  let bScore = calcBaccScore(bHand);

  if (pScore < 8 && bScore < 8) {
    if (pScore <= 5) {
      pHand.push(deck.pop());
      pScore = calcBaccScore(pHand);
    }
    if (bScore <= 5) {
      bHand.push(deck.pop());
      bScore = calcBaccScore(bHand);
    }
  }

  document.getElementById('bacc-player-cards').innerHTML = pHand.map(c => renderCardHTML(c)).join('');
  document.getElementById('bacc-banker-cards').innerHTML = bHand.map(c => renderCardHTML(c)).join('');
  document.getElementById('bacc-player-score').textContent = pScore;
  document.getElementById('bacc-banker-score').textContent = bScore;

  let winner = 'TIE';
  if (pScore > bScore) winner = 'PLAYER';
  else if (bScore > pScore) winner = 'BANKER';

  const histEl = document.getElementById('bacc-history');
  const dot = document.createElement('span');
  dot.className = 'dot ' + winner[0];
  dot.textContent = winner[0];
  histEl.appendChild(dot);

  const msgEl = document.getElementById('bacc-msg');
  if (choice === winner) {
    const mult = winner === 'TIE' ? 9 : (winner === 'BANKER' ? 1.95 : 2);
    const win = applyEventMultiplier(Math.floor(bet * mult));
    sakuCoins += win;
    recordGame(true, win);
    playWinSound();
    msgEl.textContent = `🎉 ${winner} の勝利！予想的中 +${win.toLocaleString()} sakuコイン！`;
  } else {
    recordGame(false);
    msgEl.textContent = `結果は ${winner}（${pScore} vs ${bScore}）。残念！`;
  }
  updateWalletUI();
}

// ==========================================
// 4. ルーレット
// ==========================================
const RED_NUMS = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];

function playRoulette() {
  const bet = getBet();
  if (!bet) return;
  const type = document.querySelector('input[name="roul-type"]:checked').value;
  const targetNum = Number(document.getElementById('roul-number').value);

  sakuCoins -= bet;
  updateWalletUI();

  const btn = document.getElementById('roul-spin-btn');
  const wheel = document.getElementById('roulette-wheel');
  btn.disabled = true;

  let ticks = 0;
  const anim = setInterval(() => {
    const tmp = Math.floor(Math.random() * 37);
    wheel.textContent = tmp;
    wheel.style.background = tmp === 0 ? '#059669' : (RED_NUMS.includes(tmp) ? '#dc2626' : '#111');
    playTone(250 + ticks * 20, 'sine', 0.04);
    ticks++;
    if (ticks > 15) {
      clearInterval(anim);
      btn.disabled = false;
      finishRoulette(bet, type, targetNum);
    }
  }, 60);
}

function finishRoulette(bet, type, targetNum) {
  const result = Math.floor(Math.random() * 37);
  const wheel = document.getElementById('roulette-wheel');
  const isRed = RED_NUMS.includes(result);
  wheel.textContent = result;
  wheel.style.background = result === 0 ? '#059669' : (isRed ? '#dc2626' : '#111');

  let won = false;
  let mult = 2;

  if (type === 'NUMBER' && result === targetNum) { won = true; mult = 36; }
  else if (type === 'RED' && isRed) won = true;
  else if (type === 'BLACK' && result !== 0 && !isRed) won = true;
  else if (type === 'EVEN' && result !== 0 && result % 2 === 0) won = true;
  else if (type === 'ODD' && result % 2 === 1) won = true;
  else if (type === 'LOW' && result >= 1 && result <= 18) won = true;
  else if (type === 'HIGH' && result >= 19 && result <= 36) won = true;

  const msgEl = document.getElementById('roul-msg');
  if (won) {
    const win = applyEventMultiplier(bet * mult);
    sakuCoins += win;
    recordGame(true, win);
    playWinSound();
    msgEl.textContent = `🎯 出目は「${result}」！見事的中 +${win.toLocaleString()} sakuコイン！`;
  } else {
    recordGame(false);
    msgEl.textContent = `出目は「${result}」。ハズレ！`;
  }
  updateWalletUI();
}

// ==========================================
// 5. ビデオポーカー (Jacks or Better)
// ==========================================
let pokerDeck = [], pokerHand = [], pokerHeld = [false, false, false, false, false], pokerBet = 0, pokerPhase = 'IDLE';

function startPoker() {
  const bet = getBet();
  if (!bet) return;
  pokerBet = bet;
  sakuCoins -= pokerBet;
  updateWalletUI();

  pokerDeck = createDeck();
  pokerHand = [pokerDeck.pop(), pokerDeck.pop(), pokerDeck.pop(), pokerDeck.pop(), pokerDeck.pop()];
  pokerHeld = [false, false, false, false, false];
  pokerPhase = 'DRAW';

  document.getElementById('poker-deal-btn').disabled = true;
  document.getElementById('poker-draw-btn').disabled = false;
  document.getElementById('poker-msg').textContent = '残したいカードをタップして「ドロー」を押してください。';
  renderPokerHand();
}

function toggleHold(idx) {
  if (pokerPhase !== 'DRAW') return;
  pokerHeld[idx] = !pokerHeld[idx];
  playTone(500, 'sine', 0.05);
  renderPokerHand();
}

function renderPokerHand() {
  const container = document.getElementById('poker-cards');
  container.innerHTML = pokerHand.map((card, i) => {
    const isRed = card.suit === '♥' || card.suit === '♦';
    return `<div class="playing-card ${isRed ? 'red' : ''} ${pokerHeld[i] ? 'held' : ''}" onclick="toggleHold(${i})">${card.suit}<br>${card.rank}</div>`;
  }).join('');
}

function drawPoker() {
  if (pokerPhase !== 'DRAW') return;
  for (let i = 0; i < 5; i++) {
    if (!pokerHeld[i]) {
      pokerHand[i] = pokerDeck.pop();
    }
  }
  pokerPhase = 'IDLE';
  pokerHeld = [false, false, false, false, false];
  renderPokerHand();

  document.getElementById('poker-deal-btn').disabled = false;
  document.getElementById('poker-draw-btn').disabled = true;

  const result = evaluatePoker(pokerHand);
  const msgEl = document.getElementById('poker-msg');
  if (result.mult > 0) {
    const win = applyEventMultiplier(pokerBet * result.mult);
    sakuCoins += win;
    recordGame(true, win);
    playWinSound();
    msgEl.textContent = `🃏 【${result.name}】成立！ +${win.toLocaleString()} sakuコイン獲得！`;
  } else {
    recordGame(false);
    msgEl.textContent = `役なし… もう一度挑戦しよう！`;
  }
  updateWalletUI();
}

function evaluatePoker(hand) {
  const valMap = { '2':2,'3':3,'4':4,'5':5,'6':6,'7':7,'8':8,'9':9,'10':10,'J':11,'Q':12,'K':13,'A':14 };
  const vals = hand.map(c => valMap[c.rank]).sort((a, b) => a - b);
  const suits = hand.map(c => c.suit);

  const isFlush = suits.every(s => s === suits[0]);
  let isStraight = vals.every((v, i) => i === 0 || v === vals[i - 1] + 1);
  if (JSON.stringify(vals) === JSON.stringify([2, 3, 4, 5, 14])) isStraight = true;

  const counts = {};
  vals.forEach(v => counts[v] = (counts[v] || 0) + 1);
  const freq = Object.values(counts).sort((a, b) => b - a);

  if (isFlush && isStraight && vals[0] === 10) return { name: 'ロイヤルフラッシュ', mult: 250 };
  if (isFlush && isStraight) return { name: 'ストレートフラッシュ', mult: 50 };
  if (freq[0] === 4) return { name: 'フォーカード', mult: 25 };
  if (freq[0] === 3 && freq[1] === 2) return { name: 'フルハウス', mult: 9 };
  if (isFlush) return { name: 'フラッシュ', mult: 6 };
  if (isStraight) return { name: 'ストレート', mult: 4 };
  if (freq[0] === 3) return { name: 'スリーカード', mult: 3 };
  if (freq[0] === 2 && freq[1] === 2) return { name: 'ツーペア', mult: 2 };

  for (let k in counts) {
    if (counts[k] === 2 && Number(k) >= 11) {
      return { name: 'ワンペア (J以上)', mult: 1 };
    }
  }
  return { name: 'ノーペア', mult: 0 };
}

// ==========================================
// ルール解説データ＆モーダル操作
// ==========================================
const RULES_DATA = {
  slot: {
    title: '🎰 スロットマシンのルールと配当',
    body: `
      <h4>基本ルール</h4>
      <p>ベット額を決めて「SPIN!」を押すだけのシンプルで爽快なゲームです。オートスピン機能で自動連続プレイも可能です。</p>
      <h4>配当表（3つ揃い）</h4>
      <ul>
        <li><strong>7️⃣ 7️⃣ 7️⃣ (ジャックポット)</strong>：ベット額 × 50倍</li>
        <li><strong>💎 💎 💎</strong>：ベット額 × 25倍</li>
        <li><strong>🔔 🔔 🔔</strong>：ベット額 × 15倍</li>
        <li><strong>🍒 / 🍋 / 🍇 揃い</strong>：ベット額 × 8倍</li>
        <li><strong>いずれか2つ同じ絵柄</strong>：ベット額 × 1.5倍</li>
      </ul>`
  },
  blackjack: {
    title: '🃏 ブラックジャックのルール',
    body: `
      <h4>基本ルール</h4>
      <p>カードの合計点数を<strong>「21」</strong>に近づけ、ディーラーより高い点数を目指すゲームです。21を超えると「バースト」となり即負けになります。</p>
      <h4>カードの数え方</h4>
      <ul>
        <li><strong>2〜10</strong>：数字通り</li>
        <li><strong>J・Q・K</strong>：すべて「10」</li>
        <li><strong>A（エース）</strong>：「1」または「11」の有利な方</li>
      </ul>
      <h4>アクション</h4>
      <ul>
        <li><strong>ヒット</strong>：カードをもう1枚引く</li>
        <li><strong>スタンド</strong>：現在の手札で勝負する</li>
        <li><strong>ダブルダウン</strong>：賭け金を2倍にし、カードを1枚だけ引いて勝負する</li>
      </ul>`
  },
  baccarat: {
    title: '🎴 バカラのルール',
    body: `
      <h4>基本ルール</h4>
      <p>仮想の2人「PLAYER」と「BANKER」のどちらが勝つかを予想するカジノの王様ゲームです。カードの合計の<strong>「下一桁」が9に近い方</strong>が勝利します。</p>
      <h4>カードの数え方</h4>
      <ul>
        <li><strong>A</strong>：1点 / <strong>2〜9</strong>：数字通り / <strong>10・J・Q・K</strong>：0点</li>
        <li>例：7と8が配られた場合、合計15 → 下一桁の「5」がスコアになります。</li>
      </ul>
      <h4>配当倍率</h4>
      <ul>
        <li><strong>PLAYER勝利</strong>：2.0倍</li>
        <li><strong>BANKER勝利</strong>：1.95倍（5%コミッション）</li>
        <li><strong>TIE（引き分け）</strong>：9.0倍</li>
      </ul>`
  },
  roulette: {
    title: '🎡 ルーレットのルールと賭け方',
    body: `
      <h4>基本ルール</h4>
      <p>0〜36の合計37個の数字のどこに玉が落ちるかを予想するゲームです。</p>
      <h4>賭け方と倍率</h4>
      <ul>
        <li><strong>赤 / 黒 (RED / BLACK)</strong>：2倍（0はハズレ）</li>
        <li><strong>偶数 / 奇数 (EVEN / ODD)</strong>：2倍（0はハズレ）</li>
        <li><strong>前半(1〜18) / 後半(19〜36)</strong>：2倍</li>
        <li><strong>数字1点賭け (0〜36)</strong>：36倍の超高配当！</li>
      </ul>`
  },
  poker: {
    title: '♠️ ビデオポーカー (Jacks or Better)',
    body: `
      <h4>基本ルール</h4>
      <p>5枚のカードが配られた後、残したいカードを選んで<strong>1回だけ交換（ドロー）</strong>し、最終的な5枚の役に応じて配当が支払われます。</p>
      <h4>役と配当倍率</h4>
      <ul>
        <li><strong>ロイヤルフラッシュ</strong>（10〜Aの同じマーク）：250倍</li>
        <li><strong>ストレートフラッシュ</strong>（同じマークで連番）：50倍</li>
        <li><strong>フォーカード</strong>（同じ数字4枚）：25倍</li>
        <li><strong>フルハウス</strong>（3枚組＋2枚組）：9倍</li>
        <li><strong>フラッシュ</strong>（同じマーク5枚）：6倍</li>
        <li><strong>ストレート</strong>（数字が5枚連続）：4倍</li>
        <li><strong>スリーカード</strong>（同じ数字3枚）：3倍</li>
        <li><strong>ツーペア</strong>（ペアが2組）：2倍</li>
        <li><strong>ワンペア（J, Q, K, Aのみ）</strong>：1倍（元返し）</li>
      </ul>`
  }
};

function openRuleModal(gameKey) {
  document.getElementById('rule-title').textContent = RULES_DATA[gameKey].title;
  document.getElementById('rule-body').innerHTML = RULES_DATA[gameKey].body;
  document.getElementById('rule-modal').style.display = 'flex';
}

function closeModal(modalId) {
  document.getElementById(modalId).style.display = 'none';
}

window.onclick = function(e) {
  if (e.target.classList.contains('modal')) {
    e.target.style.display = 'none';
  }
};

// 前回ログインしていたアカウントがあれば自動ログイン
window.addEventListener('DOMContentLoaded', () => {
  const lastUser = localStorage.getItem('sakuCasinoLastUser');
  const accounts = getAccounts();
  if (lastUser === ADMIN_USERNAME) {
    enterCasino(ADMIN_USERNAME, true);
  } else if (lastUser === 'GUEST') {
    enterCasino('GUEST', false);
  } else if (lastUser && accounts[lastUser] && !accounts[lastUser].banned) {
    enterCasino(lastUser, false);
  }
});
