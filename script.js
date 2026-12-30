// ===== 1. 게임 설정 (숫자를 바꾸면 난이도가 달라져요) =====
const GOAL = 100;          // 목표 거리(m)
const STEP = 1.2;          // 한 걸음에 가는 거리(m)
const DANGER_SPEED = 80;   // 1초에 위험이 차오르는 정도
const STEP_RECOVER = 18;   // 번갈아 누를 때마다 줄어드는 위험
const SAME_PENALTY = 25;   // 같은 발을 또 누를 때 늘어나는 위험
const WOBBLE_CHANCE = 0.2; // 누를 때 몸이 휘청일 확률 (0.3 = 30%)
const WOBBLE_START = 60;   // 휘청이기 시작할 때의 기울기
const WOBBLE_SPEED = 50;   // 휘청이는 동안 1초에 더 기우는 정도
const WOBBLE_PENALTY = 30; // 휘청일 때 반대 키를 누르면 더 기우는 정도
const METER = 60;          // 화면에서 1m의 길이(픽셀)

// ===== 2. 화면 요소 가져오기 =====
const $ = (id) => document.getElementById(id);
const world = $("world");

// ===== 3. 캐릭터 자세 (x, y 좌표. 발 아래가 0, 0이에요) =====
// 달리는 자세: 몸통, 머리, 앞/뒤 다리(엉덩이-무릎-발), 앞/뒤 팔(어깨-팔꿈치-손)
const RUN = {
  body:     [[0, -129], [45, -218]],
  head:     [[63, -251]],
  legFront: [[0, -129], [67, -129], [44, -73]],
  legBack:  [[0, -129], [-30, -64], [-60, 0]],
  armFront: [[45, -218], [72, -156], [113, -195]],
  armBack:  [[45, -218], [-4, -238], [-21, -187]],
};
// 출발 전에 서 있는 자세
const STAND = {
  body: [[0, -110], [0, -200]],
  head: [[0, -230]],
  legL: [[0, -110], [-12, -55], [-22, 0]],
  legR: [[0, -110], [12, -55], [22, 0]],
  armL: [[0, -200], [-24, -155], [-28, -112]],
  armR: [[0, -200], [24, -155], [28, -112]],
};

// ===== 4. 게임 상태 =====
let state, distance, shown, danger, time, lastKey, steps, phase, run, fallAngle, lastFrame;
let wobble, side, fallSide; // side: 1은 앞으로, -1은 뒤로, 0은 안정
let best = null;

// 저장해 둔 최고 기록 불러오기 (저장이 막힌 환경이면 그냥 넘어가요)
try { best = Number(localStorage.getItem("best100step")) || null; } catch (e) {}

// ===== 5. 거리 표지판과 결승선 그리기 =====
function drawWorld() {
  let shapes = "";
  for (let m = 0; m <= GOAL; m += 10) {
    const x = 300 + m * METER;
    shapes += `<line x1="${x}" y1="302" x2="${x}" y2="400" stroke="#fff" stroke-width="4"/>
      <text x="${x}" y="394" fill="#fff" font-size="28" font-weight="bold" text-anchor="middle">${m}m</text>`;
  }
  // 결승선: 기둥과 깃발
  const end = 300 + GOAL * METER;
  shapes += `<rect x="${end}" y="110" width="10" height="220" fill="#fff"/>
    <rect x="${end + 10}" y="110" width="100" height="50" fill="#e53935"/>
    <text x="${end + 60}" y="145" fill="#fff" font-size="28" font-weight="bold" text-anchor="middle">결승</text>`;
  world.innerHTML = shapes;
}

// ===== 6. 처음 상태로 되돌리기 =====
function reset() {
  state = "ready";   // ready(대기), play(달리기), fall(넘어짐), win(성공)
  distance = shown = danger = time = steps = phase = run = fallAngle = 0;
  wobble = side = fallSide = 0;
  lastKey = null;
  $("messageText").textContent = "A와 D를 번갈아 눌러 출발!";
  $("restart").hidden = true;
  draw();
}

// ===== 7. A(왼발) 또는 D(오른발)를 눌렀을 때 =====
function step(key) {
  if (state === "fall" || state === "win") return;
  state = "play";

  if (side !== 0) {
    // 휘청이는 중: 앞으로 쏠리면 A, 뒤로 쏠리면 D를 눌러야 해요
    const needed = side === 1 ? "A" : "D";
    if (key === needed) {
      side = wobble = 0;
      moveForward(key);
    } else {
      wobble += WOBBLE_PENALTY;
      if (wobble >= 100) fall(side);
    }
  } else if (key === lastKey) {
    // 같은 발을 또 내밀면 비틀거려요
    danger += SAME_PENALTY;
    $("messageText").textContent = "번갈아 눌러요!";
    if (danger >= 100) fall(1);
  } else {
    moveForward(key);
    // 30% 확률로 앞이나 뒤(반반)로 휘청여요
    if (state === "play" && Math.random() < WOBBLE_CHANCE) {
      side = Math.random() < 0.5 ? 1 : -1;
      wobble = WOBBLE_START;
      $("messageText").textContent = side === 1
        ? "앞으로 쏠려요! A를 누르세요"
        : "뒤로 쏠려요! D를 누르세요";
    }
  }
  draw();
}

// 한 걸음 앞으로 가기
function moveForward(key) {
  lastKey = key;
  distance += STEP;
  danger = Math.max(0, danger - STEP_RECOVER);
  // phase가 0, 2π...이면 왼발이 앞, π, 3π...이면 오른발이 앞이에요
  const parity = key === "A" ? 0 : 1;
  if (steps === 0) steps = parity === 0 ? 2 : 1;
  else steps += steps % 2 === parity ? 2 : 1;
  if (steps <= 2) phase = steps * Math.PI;
  $("messageText").textContent = "";
  if (distance >= GOAL) win();
}

// ===== 8. 실패와 성공 =====
function fall(direction) {
  state = "fall";
  fallSide = direction;
  side = 0;
  const where = direction === 1 ? "앞으로" : "뒤로";
  $("messageText").textContent = `${where} 넘어졌어요! (${distance.toFixed(1)}m)`;
  $("restart").hidden = false;
}

function win() {
  state = "win";
  side = wobble = 0;
  distance = GOAL;
  let text = `성공! 100m 완주 🎉 ${time.toFixed(1)}초`;
  if (best === null || time < best) {
    best = time;
    text += " (최고 기록!)";
    try { localStorage.setItem("best100step", best); } catch (e) {}
  }
  $("messageText").textContent = text;
  $("restart").hidden = false;
}

// ===== 9. 화면 다시 그리기 =====
// 두 점 목록을 t(0~1)만큼 섞어요. 팔다리가 부드럽게 교차하는 비결이에요
const mix = (a, b, t) => a.map((p, i) => [p[0] + (b[i][0] - p[0]) * t, p[1] + (b[i][1] - p[1]) * t]);

function draw() {
  $("distance").textContent = distance.toFixed(1);
  $("time").textContent = time.toFixed(1);
  $("best").textContent = best === null ? "-" : best.toFixed(1) + "초";
  $("needle").style.left = Math.min(100, danger) + "%";

  // 균형 바늘: 가운데가 안정, 왼쪽이 뒤, 오른쪽이 앞
  const lean = state === "fall" ? fallSide : side;
  const amount = state === "fall" ? 100 : Math.min(100, wobble);
  $("balanceNeedle").style.left = 50 + lean * amount / 2 + "%";

  // 눌러야 하는 버튼을 노랗게 알려줘요
  $("btnA").classList.toggle("hint", side === 1);
  $("btnD").classList.toggle("hint", side === -1);

  // 캐릭터는 제자리에 두고 배경을 왼쪽으로 밀어요
  world.setAttribute("transform", `translate(${-shown * METER} 0)`);

  const left = (1 + Math.cos(phase)) / 2; // 1이면 왼발이 앞, 0이면 오른발이 앞
  const pose = {
    body: RUN.body,
    head: RUN.head,
    legL: mix(RUN.legBack, RUN.legFront, left),
    legR: mix(RUN.legFront, RUN.legBack, left),
    armL: mix(RUN.armFront, RUN.armBack, left), // 팔은 다리와 반대로 움직여요
    armR: mix(RUN.armBack, RUN.armFront, left),
  };
  for (const name in pose) {
    const points = mix(STAND[name], pose[name], run); // 서기 → 달리기
    if (name === "head") {
      $("head").setAttribute("cx", points[0][0]);
      $("head").setAttribute("cy", points[0][1]);
    } else {
      $(name).setAttribute("points", points.join(" "));
    }
  }

  // 위험할수록 몸이 앞으로 쏠리고, 넘어지면 바닥까지 돌아가요
  const angle = state === "fall" ? fallAngle : danger * 0.1 + side * wobble * 0.3;
  $("runner").setAttribute("transform", `translate(300 330) rotate(${angle})`);
}

// ===== 10. 계속 반복되는 부분 =====
function loop(now) {
  // 지난 화면과의 시간 차이(초)
  const dt = Math.min((now - (lastFrame || now)) / 1000, 0.1);
  lastFrame = now;

  if (state === "play") {
    time += dt;
    if (side !== 0) {
      // 휘청이는 동안에는 균형만 신경 쓰면 돼요 (위험 게이지는 잠시 멈춤)
      wobble += WOBBLE_SPEED * dt;
      if (wobble >= 100) fall(side);
    } else {
      danger += DANGER_SPEED * dt; // 가만히 있으면 위험이 차올라요
      if (danger >= 100) fall(1);
    }
  }
  if (state === "fall") {
    // 앞으로는 75도, 뒤로는 100도까지 돌아가면 바닥에 눕게 돼요
    const target = fallSide === 1 ? 75 : -100;
    const move = 260 * dt;
    fallAngle += Math.max(-move, Math.min(move, target - fallAngle));
  }

  // 목표 위치까지 조금씩 따라가서 끊김 없이 보여요
  const ease = Math.min(1, dt * 18);
  shown += (distance - shown) * ease;
  phase += (steps * Math.PI - phase) * ease;
  run += ((state === "ready" ? 0 : 1) - run) * ease;

  draw();
  requestAnimationFrame(loop);
}

// ===== 11. 키보드와 버튼 연결 =====
// e.code를 쓰면 한글 입력 상태에서도 키가 작동해요
document.addEventListener("keydown", (e) => {
  if (e.repeat) return; // 꾹 누르는 것은 한 번으로 쳐요
  if (e.code === "KeyA") step("A");
  if (e.code === "KeyD") step("D");
  if (e.code === "KeyR") reset();
});
for (const key of ["A", "D"]) {
  const button = $("btn" + key);
  button.addEventListener("pointerdown", () => step(key));
  // 휴대폰에서 길게 누를 때 메뉴가 뜨지 않게 해요
  button.addEventListener("contextmenu", (e) => e.preventDefault());
}
$("restart").addEventListener("click", reset);

// ===== 12. 게임 시작 =====
drawWorld();
reset();
requestAnimationFrame(loop);
