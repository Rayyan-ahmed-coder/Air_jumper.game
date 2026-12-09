import './style.css';

const WIDTH = 420;
const HEIGHT = 680;
const GROUND_HEIGHT = 78;
const BIRD_X = 112;
const BIRD_RADIUS = 15;
const GRAVITY = 1550;
const FLAP_VELOCITY = -460;
const PIPE_WIDTH = 66;
const PIPE_GAP = 174;
const PIPE_SPEED = 190;
const SPAWN_INTERVAL = 1.52;

type GameState = 'ready' | 'playing' | 'over';
type Pipe = { x: number; gapY: number; scored: boolean };
type Particle = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; size: number; color: string };

const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas')!;
const stage = document.querySelector<HTMLElement>('#game-stage')!;
const ctx = canvas.getContext('2d', { alpha: false })!;
const scoreNode = document.querySelector<HTMLElement>('#score')!;
const bestNode = document.querySelector<HTMLElement>('#best')!;
const startCard = document.querySelector<HTMLElement>('#start-card')!;
const resultCard = document.querySelector<HTMLElement>('#result-card')!;
const flightHint = document.querySelector<HTMLElement>('#flight-hint')!;
const finalScore = document.querySelector<HTMLElement>('#final-score')!;
const resultTitle = document.querySelector<HTMLElement>('#result-title')!;
const resultCopy = document.querySelector<HTMLElement>('#result-copy')!;
const medal = document.querySelector<HTMLElement>('#result-medal')!;
const soundToggle = document.querySelector<HTMLButtonElement>('#sound-toggle')!;
const soundLabel = document.querySelector<HTMLElement>('#sound-label')!;
const soundIcon = document.querySelector<HTMLElement>('#sound-icon')!;

class Soundscape {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicTimer = 0;
  private note = 0;
  enabled = false;

  async toggle(): Promise<void> {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.ensureContext();
      await this.context?.resume();
      this.playMusicNote();
      this.musicTimer = window.setInterval(() => this.playMusicNote(), 430);
    } else {
      window.clearInterval(this.musicTimer);
      this.master?.gain.setTargetAtTime(0, this.context!.currentTime, 0.04);
    }
  }

  private ensureContext(): void {
    if (this.context) return;
    const AudioContextClass = window.AudioContext;
    this.context = new AudioContextClass();
    this.master = this.context.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.context.destination);
    this.master.gain.setTargetAtTime(0.24, this.context.currentTime, 0.08);
  }

  private tone(frequency: number, duration: number, type: OscillatorType, volume: number, slide = 0): void {
    if (!this.enabled || !this.context || !this.master) return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    if (slide) oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, frequency + slide), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  flap(): void { this.tone(540, 0.11, 'sine', 0.19, 210); }
  score(): void { this.tone(880, 0.17, 'sine', 0.2, 260); this.tone(1180, 0.2, 'sine', 0.1, 180); }
  crash(): void { this.tone(190, 0.28, 'triangle', 0.22, -125); }

  private playMusicNote(): void {
    if (!this.enabled || !this.context) return;
    const melody = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880, 698.46, 523.25, 659.25, 783.99, 987.77, 880, 698.46, 659.25, 587.33];
    const root = [130.81, 130.81, 196, 196, 146.83, 146.83, 220, 220][Math.floor(this.note / 2) % 8];
    const now = this.context.currentTime;
    const isBeat = this.note % 2 === 0;
    this.tone(melody[this.note % melody.length], 0.32, 'sine', 0.045);
    if (isBeat) this.tone(root, 0.48, 'triangle', 0.035);
    this.note++;
    // Keep the background gentle under the effects and gameplay.
    this.master?.gain.setTargetAtTime(0.24, now, 0.12);
  }
}

const sound = new Soundscape();
let state: GameState = 'ready';
let score = 0;
let best = loadBest();
let birdY = HEIGHT * 0.43;
let birdVelocity = 0;
let birdRotation = 0;
let elapsed = 0;
let spawnClock = 0;
let worldTime = 0;
let lastFrame = 0;
let pipes: Pipe[] = [];
let particles: Particle[] = [];
let newBest = false;
let scaleX = 1;
let scaleY = 1;
let pixelRatio = 1;

bestNode.textContent = String(best);

function loadBest(): number {
  try { return Number(localStorage.getItem('air-jumper-best') || 0); }
  catch { return 0; }
}

function resizeCanvas(): void {
  const bounds = stage.getBoundingClientRect();
  pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(bounds.width * pixelRatio);
  canvas.height = Math.round(bounds.height * pixelRatio);
  scaleX = bounds.width / WIDTH;
  scaleY = bounds.height / HEIGHT;
}
new ResizeObserver(resizeCanvas).observe(stage);
resizeCanvas();

function showState(next: GameState): void {
  state = next;
  startCard.classList.toggle('is-hidden', next !== 'ready');
  resultCard.classList.toggle('is-hidden', next !== 'over');
  flightHint.classList.toggle('is-hidden', next !== 'playing');
}

function beginGame(): void {
  score = 0;
  scoreNode.textContent = '0';
  pipes = [];
  particles = [];
  birdY = HEIGHT * 0.43;
  birdVelocity = 0;
  birdRotation = 0;
  elapsed = 0;
  spawnClock = 0.72;
  newBest = false;
  showState('playing');
  flap();
}

function flap(): void {
  if (state === 'ready') beginGame();
  if (state !== 'playing') return;
  birdVelocity = FLAP_VELOCITY;
  addBurst(BIRD_X - 12, birdY + 5, 5, ['#fff0c2', '#f9c86b', '#ffffff']);
  sound.flap();
}

function endGame(): void {
  if (state !== 'playing') return;
  state = 'over';
  sound.crash();
  addBurst(BIRD_X, birdY, 18, ['#ffcc6d', '#ff9770', '#ffffff', '#9de6d7']);
  newBest = score > best;
  if (newBest) {
    best = score;
    bestNode.textContent = String(best);
    try { localStorage.setItem('air-jumper-best', String(best)); } catch { /* Storage can be unavailable in private browsing. */ }
  }
  finalScore.textContent = String(score);
  resultTitle.textContent = newBest ? 'New personal best!' : score >= 10 ? 'Soaring star!' : score >= 4 ? 'Lovely flying!' : 'Nice try!';
  resultCopy.textContent = newBest ? 'A new high score. Look at you go!' : score >= 4 ? 'You found your wings up there.' : 'Every flight makes the next one better.';
  medal.textContent = newBest ? '★' : score >= 4 ? '✦' : '♡';
  resultCard.classList.remove('is-hidden');
  flightHint.classList.add('is-hidden');
}

function addBurst(x: number, y: number, count: number, colors: string[]): void {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 35 + Math.random() * 150;
    const life = 0.35 + Math.random() * 0.5;
    particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life, maxLife: life, size: 2 + Math.random() * 4, color: colors[i % colors.length] });
  }
}

function makePipe(): void {
  const min = 150;
  const max = HEIGHT - GROUND_HEIGHT - 150;
  pipes.push({ x: WIDTH + 24, gapY: min + Math.random() * (max - min), scored: false });
}

function circleHitsRect(cx: number, cy: number, radius: number, x: number, y: number, width: number, height: number): boolean {
  const nearestX = Math.max(x, Math.min(cx, x + width));
  const nearestY = Math.max(y, Math.min(cy, y + height));
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy < radius * radius;
}

function update(dt: number): void {
  worldTime += dt;
  if (state === 'ready') birdY = HEIGHT * 0.43 + Math.sin(worldTime * 2.8) * 9;

  if (state === 'playing') {
    elapsed += dt;
    birdVelocity += GRAVITY * dt;
    birdY += birdVelocity * dt;
    birdRotation = Math.max(-0.48, Math.min(1.25, birdVelocity / 600));

    spawnClock += dt;
    if (spawnClock >= SPAWN_INTERVAL) {
      spawnClock -= SPAWN_INTERVAL;
      makePipe();
    }

    for (let i = pipes.length - 1; i >= 0; i--) {
      const pipe = pipes[i];
      pipe.x -= PIPE_SPEED * dt;
      const topHeight = pipe.gapY - PIPE_GAP / 2;
      const bottomY = pipe.gapY + PIPE_GAP / 2;
      const groundY = HEIGHT - GROUND_HEIGHT;
      if (
        circleHitsRect(BIRD_X, birdY, BIRD_RADIUS - 2, pipe.x - 3, 0, PIPE_WIDTH + 6, topHeight) ||
        circleHitsRect(BIRD_X, birdY, BIRD_RADIUS - 2, pipe.x - 3, bottomY, PIPE_WIDTH + 6, groundY - bottomY) ||
        birdY - BIRD_RADIUS < 0 || birdY + BIRD_RADIUS > groundY
      ) {
        endGame();
        break;
      }
      if (!pipe.scored && pipe.x + PIPE_WIDTH < BIRD_X) {
        pipe.scored = true;
        score++;
        scoreNode.textContent = String(score);
        sound.score();
        addBurst(BIRD_X + 18, birdY, 8, ['#fff0c2', '#9de6d7', '#ffffff']);
      }
      if (pipe.x + PIPE_WIDTH < -12) pipes.splice(i, 1);
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 220 * dt;
    p.vx *= 0.985;
  }
}

function draw(): void {
  ctx.setTransform(pixelRatio * scaleX, 0, 0, pixelRatio * scaleY, 0, 0);
  drawSky();
  drawScenery();
  for (const pipe of pipes) drawPipe(pipe);
  drawParticles();
  drawBird();
  drawGround();
}

function drawSky(): void {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, '#9de5e2');
  sky.addColorStop(0.58, '#d1f2e9');
  sky.addColorStop(1, '#fff0d4');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const sunX = 325;
  const sunY = 135;
  const glow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 100);
  glow.addColorStop(0, 'rgba(255,255,255,0.68)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 100, sunY - 100, 200, 200);
  ctx.beginPath();
  ctx.arc(sunX, sunY, 30, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.84)';
  ctx.fill();
}

function drawCloud(x: number, y: number, size: number, alpha: number): void {
  const drift = (worldTime * 10) % (WIDTH + 120);
  const cx = ((x - drift + WIDTH + 120) % (WIDTH + 120)) - 40;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(cx, y, size * 0.58, size * 0.2, 0, 0, Math.PI * 2);
  ctx.ellipse(cx - size * 0.23, y - size * 0.08, size * 0.28, size * 0.22, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + size * 0.04, y - size * 0.19, size * 0.32, size * 0.3, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + size * 0.32, y - size * 0.05, size * 0.25, size * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawScenery(): void {
  drawCloud(45, 205, 90, 0.55);
  drawCloud(250, 300, 75, 0.36);
  drawCloud(375, 420, 105, 0.45);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  for (let i = 0; i < 7; i++) {
    const x = (i * 83 + 32 - worldTime * 6 + WIDTH * 2) % WIDTH;
    const y = 85 + (i * 113) % 430;
    ctx.beginPath();
    ctx.arc(x, y, 2 + i % 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPipe(pipe: Pipe): void {
  const top = pipe.gapY - PIPE_GAP / 2;
  const bottom = pipe.gapY + PIPE_GAP / 2;
  const groundY = HEIGHT - GROUND_HEIGHT;
  drawPipeBody(pipe.x, 0, PIPE_WIDTH, top, true);
  drawPipeBody(pipe.x, bottom, PIPE_WIDTH, groundY - bottom, false);
}

function drawPipeBody(x: number, y: number, width: number, height: number, capAtBottom: boolean): void {
  const capH = 20;
  const bodyEnd = capAtBottom ? height - capH : height;
  const gradient = ctx.createLinearGradient(x, 0, x + width, 0);
  gradient.addColorStop(0, '#58b99d');
  gradient.addColorStop(0.24, '#8ed9b7');
  gradient.addColorStop(0.72, '#77cbaa');
  gradient.addColorStop(1, '#48a88f');
  ctx.fillStyle = gradient;
  if (bodyEnd > 0) ctx.fillRect(x, y + (capAtBottom ? 0 : capH), width, bodyEnd);
  ctx.fillStyle = '#78cfab';
  ctx.fillRect(x - 5, capAtBottom ? y + height - capH : y, width + 10, capH);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(x + 10, y + (capAtBottom ? 0 : capH), 7, Math.max(0, bodyEnd));
  ctx.fillStyle = 'rgba(20,105,91,0.13)';
  ctx.fillRect(x + width - 8, y + (capAtBottom ? 0 : capH), 8, Math.max(0, bodyEnd));
  ctx.strokeStyle = 'rgba(36,129,109,0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + (capAtBottom ? 0 : capH) + 0.5, width - 1, Math.max(0, bodyEnd - 1));
}

function drawBird(): void {
  const rotation = state === 'ready' ? Math.sin(worldTime * 2.8) * 0.045 : birdRotation;
  ctx.save();
  ctx.translate(BIRD_X, birdY);
  ctx.rotate(rotation);
  // soft shadow
  ctx.beginPath();
  ctx.ellipse(1, 18, 19, 6, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(53,112,112,0.12)';
  ctx.fill();
  // tail feathers
  ctx.fillStyle = '#ef9d52';
  ctx.beginPath();
  ctx.moveTo(-14, 2); ctx.lineTo(-25, -5); ctx.lineTo(-23, 5); ctx.lineTo(-27, 11); ctx.lineTo(-12, 9); ctx.fill();
  // body
  const body = ctx.createLinearGradient(-13, -16, 15, 17);
  body.addColorStop(0, '#ffe69a'); body.addColorStop(1, '#f7b85f');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, 0, 18, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(198,126,56,0.35)'; ctx.lineWidth = 1.2; ctx.stroke();
  // wing
  const wingLift = state === 'playing' ? Math.sin(worldTime * 21) * 3 : Math.sin(worldTime * 5) * 2;
  ctx.fillStyle = '#f6a957';
  ctx.beginPath(); ctx.ellipse(-5, 4 + wingLift, 9, 6, -0.25, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(188,119,51,0.28)'; ctx.stroke();
  // eye
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(9, -6, 6, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#263856'; ctx.beginPath(); ctx.arc(11, -6, 2.7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(12, -7, 0.9, 0, Math.PI * 2); ctx.fill();
  // beak
  ctx.fillStyle = '#ee8d65'; ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(26, 4); ctx.lineTo(15, 8); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawParticles(): void {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawGround(): void {
  const y = HEIGHT - GROUND_HEIGHT;
  ctx.fillStyle = '#f8dfb2'; ctx.fillRect(0, y, WIDTH, GROUND_HEIGHT);
  ctx.fillStyle = '#a8d88f'; ctx.fillRect(0, y, WIDTH, 11);
  ctx.fillStyle = '#83c985'; ctx.fillRect(0, y, WIDTH, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  const offset = (worldTime * 32) % 42;
  for (let x = -offset; x < WIDTH; x += 42) {
    ctx.beginPath(); ctx.ellipse(x + 10, y + 28, 12, 2, -0.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(209,171,122,0.27)';
  for (let x = (offset * 0.5) % 55; x < WIDTH; x += 55) {
    ctx.beginPath(); ctx.arc(x, y + 55 + (x % 3) * 2, 2, 0, Math.PI * 2); ctx.fill();
  }
}

function frame(timestamp: number): void {
  const dt = lastFrame ? Math.min((timestamp - lastFrame) / 1000, 0.032) : 0;
  lastFrame = timestamp;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function handleInput(event?: Event): void {
  if (event instanceof KeyboardEvent && (event.code === 'Space' || event.code === 'ArrowUp')) event.preventDefault();
  if (state === 'over') return;
  flap();
}

canvas.addEventListener('pointerdown', (event) => { event.preventDefault(); handleInput(); });
document.addEventListener('keydown', (event) => {
  if (event.repeat || (event.code !== 'Space' && event.code !== 'ArrowUp')) return;
  if (event.target instanceof HTMLElement && ['BUTTON', 'A'].includes(event.target.tagName)) return;
  handleInput(event);
});
document.querySelector<HTMLButtonElement>('#start-button')!.addEventListener('click', () => handleInput());
document.querySelector<HTMLButtonElement>('#restart-button')!.addEventListener('click', () => beginGame());
soundToggle.addEventListener('click', async () => {
  await sound.toggle();
  soundToggle.setAttribute('aria-pressed', String(sound.enabled));
  soundToggle.setAttribute('aria-label', sound.enabled ? 'Turn sound off' : 'Turn sound on');
  soundLabel.textContent = sound.enabled ? 'Sound on' : 'Sound off';
  soundIcon.textContent = sound.enabled ? '♫' : '♪';
  soundToggle.classList.toggle('sound-on', sound.enabled);
});
