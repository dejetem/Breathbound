// Renderer controller for Breathbound: Stillwater.
// Coordinates consent & privacy controls, webcam RGB frame streaming to SmartSpectra SDK,
// live signal smoothing & sparklines, and interaction with BreathboundGame + SanctuaryAudio.

const CAPTURE_WIDTH = 640;
const CAPTURE_HEIGHT = 360;
const TARGET_FPS = 30;

const VALIDATION_HINTS: Record<number, string> = {
  0: 'Signal Locked',
  1: 'Center your face in view',
  2: 'One face in frame please',
  3: 'Center face gently',
  5: 'A bit more light helps',
  6: 'Soften bright backlight',
  7: 'Include upper chest in frame',
  10: 'Camera tuning...',
  11: 'Stabilizing frame rate...',
  12: 'Hold gently steady',
  13: 'Move slightly back',
  14: 'Move slightly closer',
  15: 'Tilt camera slightly up',
  16: 'Tilt camera slightly down',
  17: 'Face forward gently',
};

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element #${id}`);
  }
  return el as T;
}

void (async function bootstrap(): Promise<void> {
  const api = window.breathbound;

  const canvas = requireElement<HTMLCanvasElement>('sanctuary-canvas');
  const captureCanvas = requireElement<HTMLCanvasElement>('capture-canvas');
  const captureCtxRaw = captureCanvas.getContext('2d', { willReadFrequently: true });
  if (!captureCtxRaw) {
    throw new Error('Could not initialize offscreen capture canvas context.');
  }
  const captureCtx: CanvasRenderingContext2D = captureCtxRaw;

  const videoEl = requireElement<HTMLVideoElement>('camera-preview');
  const cameraOffCover = requireElement<HTMLDivElement>('camera-off-cover');
  const cameraOffText = requireElement<HTMLSpanElement>('camera-off-text');
  const validationPill = requireElement<HTMLDivElement>('validation-pill');

  const vistaPill = requireElement<HTMLButtonElement>('vista-pill');
  const vistaNameEl = requireElement<HTMLSpanElement>('vista-name');
  const statBlossoms = requireElement<HTMLSpanElement>('stat-blossoms');
  const statGates = requireElement<HTMLSpanElement>('stat-gates');
  const statStars = requireElement<HTMLSpanElement>('stat-stars');
  const statHarmony = requireElement<HTMLSpanElement>('stat-harmony');

  const attunementBar = requireElement<HTMLDivElement>('attunement-bar');
  const attunementTitle = requireElement<HTMLSpanElement>('attunement-title');
  const attuneFace = requireElement<HTMLSpanElement>('attune-face');
  const attuneBreath = requireElement<HTMLSpanElement>('attune-breath');
  const attunePulse = requireElement<HTMLSpanElement>('attune-pulse');
  const attuneHrv = requireElement<HTMLSpanElement>('attune-hrv');

  const postcardModal = requireElement<HTMLDivElement>('postcard-modal');
  const postcardSubtitle = requireElement<HTMLParagraphElement>('postcard-subtitle');
  const pcBlossoms = requireElement<HTMLSpanElement>('pc-blossoms');
  const pcGates = requireElement<HTMLSpanElement>('pc-gates');
  const pcStars = requireElement<HTMLSpanElement>('pc-stars');
  const pcHarmony = requireElement<HTMLSpanElement>('pc-harmony');
  const btnPostcardContinue = requireElement<HTMLButtonElement>('btn-postcard-continue');
  const btnPostcardReset = requireElement<HTMLButtonElement>('btn-postcard-reset');

  const btnCameraToggle = requireElement<HTMLButtonElement>('btn-camera-toggle');
  const cameraDot = requireElement<HTMLSpanElement>('camera-dot');
  const cameraBtnLabel = requireElement<HTMLSpanElement>('camera-btn-label');
  const btnPacerToggle = requireElement<HTMLButtonElement>('btn-pacer-toggle');
  const btnAudioToggle = requireElement<HTMLButtonElement>('btn-audio-toggle');
  const btnHudToggle = requireElement<HTMLButtonElement>('btn-hud-toggle');
  const btnDrawerToggle = requireElement<HTMLButtonElement>('btn-drawer-toggle');

  const bioHud = requireElement<HTMLElement>('bio-hud');
  const valBreathRate = requireElement<HTMLSpanElement>('val-breath-rate');
  const breathPhaseBadge = requireElement<HTMLSpanElement>('breath-phase-badge');
  const sparkBreath = requireElement<HTMLCanvasElement>('spark-breath');
  const valPulseRate = requireElement<HTMLSpanElement>('val-pulse-rate');
  const pulseStableBadge = requireElement<HTMLSpanElement>('pulse-stable-badge');
  const sparkPleth = requireElement<HTMLCanvasElement>('spark-pleth');
  const valHrvRmssd = requireElement<HTMLSpanElement>('val-hrv-rmssd');
  const hrvStableBadge = requireElement<HTMLSpanElement>('hrv-stable-badge');
  const coherenceFill = requireElement<HTMLDivElement>('coherence-fill');
  const sdkModeBadge = requireElement<HTMLSpanElement>('sdk-mode-badge');
  const pillBlink = requireElement<HTMLSpanElement>('pill-blink');
  const pillSmile = requireElement<HTMLSpanElement>('pill-smile');
  const pillTalk = requireElement<HTMLSpanElement>('pill-talk');

  const toastBanner = requireElement<HTMLDivElement>('toast-banner');

  const consentModal = requireElement<HTMLDivElement>('consent-modal');
  const inputApiKey = requireElement<HTMLInputElement>('input-api-key');
  const apiKeyStatus = requireElement<HTMLSpanElement>('api-key-status');
  const chkTelemetry = requireElement<HTMLInputElement>('chk-telemetry');
  const chkReflections = requireElement<HTMLInputElement>('chk-reflections');
  const runtimeNote = requireElement<HTMLDivElement>('runtime-note');
  const btnConsentStart = requireElement<HTMLButtonElement>('btn-consent-start');
  const btnPreviewMode = requireElement<HTMLButtonElement>('btn-preview-mode');

  const drawer = requireElement<HTMLElement>('settings-drawer');
  const btnDrawerClose = requireElement<HTMLButtonElement>('btn-drawer-close');
  const drawerConsentStatus = requireElement<HTMLParagraphElement>('drawer-consent-status');
  const btnRevokeConsent = requireElement<HTMLButtonElement>('btn-revoke-consent');
  const btnReopenSetup = requireElement<HTMLButtonElement>('btn-reopen-setup');
  const drawerChkTelemetry = requireElement<HTMLInputElement>('drawer-chk-telemetry');
  const drawerChkPreview = requireElement<HTMLInputElement>('drawer-chk-preview');
  const drawerChkReduced = requireElement<HTMLInputElement>('drawer-chk-reduced');
  const drawerChkContrast = requireElement<HTMLInputElement>('drawer-chk-contrast');
  const drawerChkKeyboard = requireElement<HTMLInputElement>('drawer-chk-keyboard');
  const drawerChkReflections = requireElement<HTMLInputElement>('drawer-chk-reflections');
  const reflectionsList = requireElement<HTMLDivElement>('reflections-list');
  const btnDeleteData = requireElement<HTMLButtonElement>('btn-delete-data');

  const audio = new SanctuaryAudio();
  const game = new BreathboundGame(canvas, audio, (stats) => {
    statBlossoms.textContent = String(stats.blossomsAwakened);
    statGates.textContent = String(stats.gatesAttuned);
    statStars.textContent = `${stats.constellationStars}/6`;
    statHarmony.textContent = `${Math.round(stats.harmony)}%`;
    vistaNameEl.textContent = stats.vistaName;
  });
  game.start();
  window.addEventListener('resize', () => game.resize());

  let appState = await api.state.get();
  const runtimeInfo = await api.sdk.info();

  let mediaStream: MediaStream | null = null;
  let frameTimer: number | null = null;
  let isLive = false;
  let lastBlinkState = false;
  let lastBlinkTriggerMs = 0;
  let lastSmileTriggerMs = 0;
  let lastPhaseCalloutMs = 0;
  let lastBreathPhase: BreathPhase = 'steady';
  let toastTimeout: number | null = null;
  let attuneHideTimer: number | null = null;
  const attunement = { face: false, breath: false, pulse: false, hrv: false };

  function resetAttunement(): void {
    attunement.face = false;
    attunement.breath = false;
    attunement.pulse = false;
    attunement.hrv = false;
    if (attuneHideTimer !== null) {
      window.clearTimeout(attuneHideTimer);
      attuneHideTimer = null;
    }
    attunementTitle.textContent = 'Attuning to your rhythm...';
    [attuneFace, attuneBreath, attunePulse, attuneHrv].forEach((el) =>
      el.classList.remove('locked')
    );
  }

  function updateAttunementUI(): void {
    attuneFace.classList.toggle('locked', attunement.face);
    attuneBreath.classList.toggle('locked', attunement.breath);
    attunePulse.classList.toggle('locked', attunement.pulse);
    attuneHrv.classList.toggle('locked', attunement.hrv);
    if (attunement.face && attunement.breath && attunement.pulse && attunement.hrv) {
      attunementTitle.textContent = 'Sanctuary Attuned ✦';
      if (attuneHideTimer === null) {
        attuneHideTimer = window.setTimeout(() => {
          attunementBar.hidden = true;
        }, 2800);
      }
    }
  }

  function showSessionPostcard(): void {
    const mins = Math.max(1, Math.round((Date.now() - game.stats.sessionStartMs) / 60000));
    postcardSubtitle.textContent = `You drifted through ${game.stats.vistaName} for ~${mins} min.`;
    pcBlossoms.textContent = String(game.stats.blossomsAwakened);
    pcGates.textContent = String(game.stats.gatesAttuned);
    pcStars.textContent = `${game.stats.constellationStars}/6`;
    pcHarmony.textContent = `${Math.round(game.stats.harmony)}%`;
    postcardModal.hidden = false;
  }

  const breathHistory: number[] = [];
  const plethHistory: number[] = [];
  const rgbBuffer = new Uint8Array(CAPTURE_WIDTH * CAPTURE_HEIGHT * 3);

  function showToast(message: string, durationMs = 5200): void {
    toastBanner.textContent = message;
    toastBanner.hidden = false;
    if (toastTimeout !== null) window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => {
      toastBanner.hidden = true;
    }, durationMs);
  }

  function renderReflections(): void {
    const items = appState.reflections || [];
    if (!items.length) {
      reflectionsList.innerHTML = '<div class="reflection-item">No local reflections saved yet.</div>';
      return;
    }
    reflectionsList.innerHTML = items
      .slice(0, 6)
      .map(
        (r) =>
          `<div class="reflection-item"><strong>${r.vista}</strong> &bull; ${r.blossoms} blossoms, ${r.harmony}% harmony <br/><small>${new Date(r.endedAt).toLocaleString()}</small></div>`
      )
      .join('');
  }

  function applyStateToUI(): void {
    chkTelemetry.checked = Boolean(appState.enableTelemetry);
    chkReflections.checked = Boolean(appState.saveSessionReflections);
    drawerChkTelemetry.checked = Boolean(appState.enableTelemetry);
    drawerChkReflections.checked = Boolean(appState.saveSessionReflections);
    drawerChkReduced.checked = Boolean(appState.accessibility?.reducedMotion);
    drawerChkContrast.checked = Boolean(appState.accessibility?.highContrastHud);
    drawerChkKeyboard.checked = appState.accessibility?.keyboardAssist !== false;

    document.body.classList.toggle('high-contrast', Boolean(appState.accessibility?.highContrastHud));
    game.setAccessibility({
      reducedMotion: Boolean(appState.accessibility?.reducedMotion),
      keyboardAssist: appState.accessibility?.keyboardAssist !== false,
    });

    if (appState.hasEffectiveApiKey) {
      apiKeyStatus.textContent = appState.hasEnvApiKey
        ? `(Loaded from .env: ${appState.apiKeyMasked})`
        : `(Saved locally: ${appState.apiKeyMasked})`;
    } else {
      apiKeyStatus.textContent = '(Required for live sensing)';
    }

    drawerConsentStatus.textContent = appState.consentGranted
      ? `Camera consent granted (${new Date(appState.consentTimestamp || Date.now()).toLocaleDateString()}). Telemetry is ${appState.enableTelemetry ? 'enabled' : 'disabled'}.`
      : 'Camera consent not granted. App is in camera-off preview mode.';

    if (!runtimeInfo.supportsNative) {
      runtimeNote.hidden = false;
      runtimeNote.innerHTML =
        `<strong>Intel macOS (${runtimeInfo.platformArch}) detected:</strong> ` +
        `<code>@smartspectra/node-sdk</code> ships native binaries for Apple Silicon, Linux, and Windows. ` +
        `Start the included local Docker sidecar (<code>docker compose up -d</code>) so Breathbound can stream live frames to SmartSpectra on <code>127.0.0.1:${runtimeInfo.sidecarPort}</code>.`;
    }

    renderReflections();
  }

  function drawSparkline(canvasEl: HTMLCanvasElement, data: number[], strokeColor: string): void {
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;
    const w = canvasEl.width;
    const h = canvasEl.height;
    ctx.clearRect(0, 0, w, h);
    if (data.length < 2) return;

    let min = Infinity;
    let max = -Infinity;
    for (const v of data) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const span = Math.max(0.0001, max - min);

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    data.forEach((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - 4 - ((v - min) / span) * (h - 8);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  function setCameraUiLive(live: boolean, modeLabel = 'Preview'): void {
    isLive = live;
    btnCameraToggle.classList.toggle('live', live);
    cameraDot.className = live ? 'dot dot-live' : 'dot dot-idle';
    cameraBtnLabel.textContent = live ? 'Pause Camera' : 'Start Live Sensing';
    sdkModeBadge.textContent = live ? `SmartSpectra (${modeLabel})` : 'Preview';
    sdkModeBadge.className = live ? 'mini-badge badge-teal' : 'mini-badge';
    cameraOffCover.classList.toggle('hidden', live && drawerChkPreview.checked);
    cameraOffText.textContent = live ? 'Preview Hidden' : 'Camera Off';
    if (!live) {
      validationPill.textContent = 'Camera Off';
      attunementBar.hidden = true;
      game.updateBioSignals({ hasLiveSignal: false });
    }
  }

  async function stopLiveSession(recordReflection = true): Promise<void> {
    if (frameTimer !== null) {
      window.clearInterval(frameTimer);
      frameTimer = null;
    }
    if (mediaStream) {
      for (const track of mediaStream.getTracks()) {
        track.stop();
      }
      mediaStream = null;
      videoEl.srcObject = null;
    }
    const wasLive = isLive;
    await api.sdk.stop();

    if (
      recordReflection &&
      wasLive &&
      appState.saveSessionReflections &&
      game.stats.blossomsAwakened > 0
    ) {
      const res = await api.state.appendReflection({
        vista: game.stats.vistaName,
        blossoms: game.stats.blossomsAwakened,
        fireflies: game.stats.firefliesGathered,
        harmony: Math.round(game.stats.harmony),
        endedAt: Date.now(),
      });
      appState.reflections = res.reflections;
      renderReflections();
    }

    setCameraUiLive(false);
    if (recordReflection && wasLive) {
      showSessionPostcard();
    }
  }

  async function startLiveSession(overrideApiKey = ''): Promise<void> {
    audio.init();

    if (!appState.consentGranted) {
      consentModal.hidden = false;
      return;
    }

    const access = await api.camera.requestAccess();
    if (!access.granted) {
      showToast(
        'Camera permission was not granted. You can enable it in System Settings > Privacy & Security > Camera.'
      );
      return;
    }

    try {
      const startResult = await api.sdk.start({
        apiKey: overrideApiKey,
        enableTelemetry: appState.enableTelemetry,
      });

      mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: CAPTURE_WIDTH },
          height: { ideal: CAPTURE_HEIGHT },
          frameRate: { ideal: TARGET_FPS, min: 24 },
          facingMode: 'user',
        },
        audio: false,
      });

      videoEl.srcObject = mediaStream;
      await videoEl.play();

      const modeLabel = startResult.mode === 'native' ? 'Native' : 'Sidecar';
      resetAttunement();
      attunementBar.hidden = false;
      setCameraUiLive(true, modeLabel);
      validationPill.textContent = 'Acquiring face...';

      const intervalMs = Math.round(1000 / TARGET_FPS);
      frameTimer = window.setInterval(() => {
        if (!isLive || videoEl.readyState < 2) return;
        captureCtx.drawImage(videoEl, 0, 0, CAPTURE_WIDTH, CAPTURE_HEIGHT);
        const rgba = captureCtx.getImageData(0, 0, CAPTURE_WIDTH, CAPTURE_HEIGHT).data;
        let dst = 0;
        for (let src = 0; src < rgba.length; src += 4) {
          rgbBuffer[dst++] = rgba[src];
          rgbBuffer[dst++] = rgba[src + 1];
          rgbBuffer[dst++] = rgba[src + 2];
        }
        const timestampUs = Math.round(performance.now() * 1000);
        api.sdk.sendFrame(rgbBuffer, CAPTURE_WIDTH, CAPTURE_HEIGHT, timestampUs);
      }, intervalMs);
    } catch (err) {
      await stopLiveSession(false);
      const message = err instanceof Error ? err.message : 'Unable to start SmartSpectra live session.';
      showToast(message, 8000);
    }
  }

  api.sdk.onValidation(({ code, hint }) => {
    const label = VALIDATION_HINTS[code] || hint || 'Sensing...';
    validationPill.textContent = label;
    if (code === 0 && !attunement.face) {
      attunement.face = true;
      updateAttunementUI();
    }
  });

  api.sdk.onError(({ message }) => {
    showToast(`SmartSpectra: ${message}`, 6500);
  });

  api.sdk.onMetrics((m) => {
    if (!isLive) return;

    if (m.breathing?.upperTrace?.length) {
      for (const v of m.breathing.upperTrace) {
        breathHistory.push(v);
      }
      while (breathHistory.length > 90) breathHistory.shift();
      drawSparkline(sparkBreath, breathHistory, '#6ef0dc');

      const latest = breathHistory.at(-1) ?? 0;
      const prev = breathHistory.at(-5) ?? latest;
      let min = Infinity;
      let max = -Infinity;
      for (const v of breathHistory) {
        if (v < min) min = v;
        if (v > max) max = v;
      }
      const span = Math.max(0.05, max - min);
      const normalized = Math.max(0, Math.min(1, (latest - min) / span));
      const delta = latest - prev;
      const phase: BreathPhase = delta > 0.01 ? 'inhale' : delta < -0.01 ? 'exhale' : 'steady';

      breathPhaseBadge.textContent =
        phase === 'inhale' ? 'Inhale ↑' : phase === 'exhale' ? 'Exhale ↓' : 'Steady';
      breathPhaseBadge.className =
        phase === 'inhale'
          ? 'mini-badge badge-teal'
          : phase === 'exhale'
          ? 'mini-badge badge-amber'
          : 'mini-badge';

      game.updateBioSignals({
        hasLiveSignal: true,
        targetBreathLevel: normalized,
        breathPhase: phase,
      });

      if (!attunement.breath) {
        attunement.breath = true;
        updateAttunementUI();
      }
      const nowMs = Date.now();
      if (phase !== 'steady' && phase !== lastBreathPhase && nowMs - lastPhaseCalloutMs > 3500) {
        lastPhaseCalloutMs = nowMs;
        game.emitCallout(
          phase === 'inhale' ? 'Inhale Lift ↑' : 'Exhale Glide ↓',
          phase === 'inhale' ? '#8ef0dc' : '#ffcf7d'
        );
      }
      lastBreathPhase = phase;
    }

    if (typeof m.breathing?.rate === 'number' && m.breathing.rate > 0) {
      valBreathRate.textContent = m.breathing.rate.toFixed(1);
    }

    if (m.cardio?.plethTrace?.length) {
      for (const v of m.cardio.plethTrace) {
        plethHistory.push(v);
      }
      while (plethHistory.length > 90) plethHistory.shift();
      drawSparkline(sparkPleth, plethHistory, '#ffcf7d');

      const latest = plethHistory.at(-1) ?? 0;
      let min = Infinity;
      let max = -Infinity;
      for (const v of plethHistory) {
        if (v < min) min = v;
        if (v > max) max = v;
      }
      const normPleth = (latest - min) / Math.max(0.001, max - min);
      game.updateBioSignals({ pulseWave: normPleth });
    }

    if (typeof m.cardio?.pulseRate === 'number' && m.cardio.pulseRate > 0) {
      valPulseRate.textContent = Math.round(m.cardio.pulseRate).toString();
      pulseStableBadge.textContent = m.cardio.pulseStable ? 'Stable' : 'Locking';
      pulseStableBadge.className = m.cardio.pulseStable ? 'mini-badge badge-teal' : 'mini-badge';
      game.updateBioSignals({ pulseRate: m.cardio.pulseRate });
      if (!attunement.pulse) {
        attunement.pulse = true;
        updateAttunementUI();
      }
    }

    if (m.cardio?.hrv && m.cardio.hrv.rmssd > 0) {
      const rmssd = m.cardio.hrv.rmssd;
      valHrvRmssd.textContent = Math.round(rmssd).toString();
      hrvStableBadge.textContent = m.cardio.hrv.stable ? 'Coherent' : 'Calibrating';
      hrvStableBadge.className = m.cardio.hrv.stable ? 'mini-badge badge-teal' : 'mini-badge';

      const calmCoherence = Math.max(0.25, Math.min(1, (rmssd - 15) / 65));
      coherenceFill.style.width = `${Math.round(calmCoherence * 100)}%`;
      game.updateBioSignals({ calmCoherence });
      if (!attunement.hrv) {
        attunement.hrv = true;
        updateAttunementUI();
        game.emitCallout('HRV Aurora Unlocked', '#8ef0dc');
      }
    }

    const now = Date.now();
    const blinking = Boolean(m.face?.blinking);
    if (blinking && !lastBlinkState && now - lastBlinkTriggerMs > 1800) {
      lastBlinkTriggerMs = now;
      game.triggerRipple('blink');
      pillBlink.classList.add('active');
      window.setTimeout(() => pillBlink.classList.remove('active'), 650);
    }
    lastBlinkState = blinking;

    const happyConf = Number(m.face?.happyConfidence || 0);
    const smileGlow = Math.max(0, Math.min(1, (happyConf - 25) / 55));
    game.updateBioSignals({ smileGlow });
    pillSmile.classList.toggle('active', happyConf >= 40);
    if (happyConf >= 45 && now - lastSmileTriggerMs > 4500) {
      lastSmileTriggerMs = now;
      game.triggerSmileAura();
    }

    const talking = Boolean(m.face?.talking);
    pillTalk.textContent = talking ? 'Voice: Active' : 'Voice: Quiet';
    pillTalk.classList.toggle('active', talking);
  });

  btnConsentStart.addEventListener('click', () => {
    void (async () => {
      const enteredKey = inputApiKey.value.trim();
      appState = await api.state.update({
        consentGranted: true,
        consentTimestamp: Date.now(),
        enableTelemetry: chkTelemetry.checked,
        saveSessionReflections: chkReflections.checked,
        ...(enteredKey ? { apiKey: enteredKey } : {}),
      });
      inputApiKey.value = '';
      applyStateToUI();
      consentModal.hidden = true;
      await startLiveSession(enteredKey);
    })();
  });

  btnPreviewMode.addEventListener('click', () => {
    audio.init();
    consentModal.hidden = true;
    setCameraUiLive(false);
    showToast(
      'Preview mode active — use ↑/↓ to glide, Space for ripples, and B for golden bloom aura.',
      4500
    );
  });

  btnPostcardContinue.addEventListener('click', () => {
    postcardModal.hidden = true;
  });

  btnPostcardReset.addEventListener('click', () => {
    postcardModal.hidden = true;
    game.resetSession();
  });

  btnCameraToggle.addEventListener('click', () => {
    void (async () => {
      if (isLive) {
        await stopLiveSession(true);
      } else if (!appState.consentGranted || !appState.hasEffectiveApiKey) {
        consentModal.hidden = false;
      } else {
        await startLiveSession();
      }
    })();
  });

  vistaPill.addEventListener('click', () => {
    audio.init();
    game.cycleVista();
  });

  btnPacerToggle.addEventListener('click', () => {
    const next = !btnPacerToggle.classList.contains('active');
    btnPacerToggle.classList.toggle('active', next);
    btnPacerToggle.setAttribute('aria-pressed', String(next));
    game.setAccessibility({ showPacer: next });
  });

  btnAudioToggle.addEventListener('click', () => {
    const next = !btnAudioToggle.classList.contains('active');
    btnAudioToggle.classList.toggle('active', next);
    btnAudioToggle.setAttribute('aria-pressed', String(next));
    audio.init();
    audio.setEnabled(next);
  });

  btnHudToggle.addEventListener('click', () => {
    const next = !btnHudToggle.classList.contains('active');
    btnHudToggle.classList.toggle('active', next);
    btnHudToggle.setAttribute('aria-pressed', String(next));
    bioHud.classList.toggle('hidden', !next);
  });

  btnDrawerToggle.addEventListener('click', () => {
    drawer.hidden = !drawer.hidden;
  });
  btnDrawerClose.addEventListener('click', () => {
    drawer.hidden = true;
  });

  btnRevokeConsent.addEventListener('click', () => {
    void (async () => {
      await stopLiveSession(false);
      appState = await api.state.update({ consentGranted: false, consentTimestamp: null });
      applyStateToUI();
      showToast('Camera consent revoked and live sensing stopped.');
    })();
  });

  btnReopenSetup.addEventListener('click', () => {
    drawer.hidden = true;
    consentModal.hidden = false;
  });

  drawerChkTelemetry.addEventListener('change', () => {
    void (async () => {
      appState = await api.state.update({ enableTelemetry: drawerChkTelemetry.checked });
      applyStateToUI();
      if (isLive) {
        showToast('Telemetry preference saved and will apply on next session start.');
      }
    })();
  });

  drawerChkPreview.addEventListener('change', () => {
    cameraOffCover.classList.toggle('hidden', isLive && drawerChkPreview.checked);
    cameraOffText.textContent = isLive ? 'Preview Hidden' : 'Camera Off';
  });

  drawerChkReduced.addEventListener('change', () => {
    void (async () => {
      appState = await api.state.update({
        accessibility: { reducedMotion: drawerChkReduced.checked },
      });
      applyStateToUI();
    })();
  });

  drawerChkContrast.addEventListener('change', () => {
    void (async () => {
      appState = await api.state.update({
        accessibility: { highContrastHud: drawerChkContrast.checked },
      });
      applyStateToUI();
    })();
  });

  drawerChkKeyboard.addEventListener('change', () => {
    void (async () => {
      appState = await api.state.update({
        accessibility: { keyboardAssist: drawerChkKeyboard.checked },
      });
      applyStateToUI();
    })();
  });

  drawerChkReflections.addEventListener('change', () => {
    void (async () => {
      appState = await api.state.update({
        saveSessionReflections: drawerChkReflections.checked,
      });
      applyStateToUI();
    })();
  });

  btnDeleteData.addEventListener('click', () => {
    void (async () => {
      await stopLiveSession(false);
      appState = await api.state.deleteAll();
      applyStateToUI();
      drawer.hidden = true;
      consentModal.hidden = false;
      showToast('All local preferences, saved API key, and session reflections have been deleted.');
    })();
  });

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (!consentModal.hidden || target?.tagName === 'INPUT') return;
    if (e.code === 'ArrowUp' || e.code === 'KeyW') {
      game.keys.up = true;
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      game.keys.down = true;
    } else if (e.code === 'Space') {
      e.preventDefault();
      audio.init();
      game.triggerRipple('keyboard');
    } else if (e.code === 'KeyB') {
      audio.init();
      game.triggerSmileAura();
    }
  });

  window.addEventListener('keyup', (e: KeyboardEvent) => {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') game.keys.up = false;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') game.keys.down = false;
  });

  canvas.addEventListener('click', () => {
    if (!consentModal.hidden) return;
    audio.init();
    game.triggerRipple('click');
  });

  applyStateToUI();
  consentModal.hidden = false;
})();
