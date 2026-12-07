/* Personal OS — Ask Live (browser-native voice).
   Free push-to-talk: SpeechRecognition for one utterance, the on-device assistant
   (or DeepSeek when the user turns it on) for the reply, speechSynthesis to speak it.
   No OpenAI, no server session, no API key. Workspace changes still need an Apply tap. */
(function () {
  "use strict";
  const POS = window.POS;
  if (!POS) return;
  const U = POS.util;
  const esc = U.escapeHTML;
  const icon = U.icon;
  const core = POS.liveCore;
  const HIDDEN_GRACE = 30000;
  const LABELS = {
    ready: "Ready when you are.",
    listening: "Listening…",
    hearing: "I hear you.",
    thinking: "Thinking…",
    speaking: "Speaking…",
    ended: "Conversation ended.",
    error: "Live voice isn't available.",
  };
  let active = null;

  function open() {
    if (active) { active.focus(); return; }
    if (!core) {
      POS.ui.toast("Live voice isn't available in this build. Use the text assistant.", { kind: "danger" });
      return;
    }

    const root = document.getElementById("overlay-root");
    if (!root) return;
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const canSpeak = !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
    const previous = document.activeElement;
    const wrap = document.createElement("div");
    wrap.className = "live-wrap";
    wrap.innerHTML = `
      <div class="live-backdrop" data-live-close></div>
      <section class="live-panel" role="dialog" aria-modal="true" aria-labelledby="live-title" data-phase="intro">
        <header class="live-head">
          <span class="live-badge"><i aria-hidden="true"></i> Live</span>
          <span class="live-timer" data-live-timer>00:00</span>
          <button type="button" class="icon-btn" data-live-close aria-label="Close live voice">${icon("close")}</button>
        </header>
        <div class="live-stage">
          <div class="live-orb" data-live-orb aria-hidden="true"><canvas class="live-orb-canvas" data-live-canvas></canvas><span class="live-pixels"><i></i><i></i><i></i><i></i></span></div>
          <h2 class="live-title" id="live-title">Ask</h2>
          <p class="live-state" data-live-state role="status" aria-live="polite">${LABELS.ready}</p>
          <div class="live-intro" data-live-intro>
            <p>Talk for a moment and Ask answers out loud. Nothing changes in your workspace without your tap.</p>
            <p class="live-fine" data-live-engine>Checking which voice engine this server provides…</p>
            <div class="live-intro-actions">
              <button type="button" class="btn btn-primary" data-live-start>Start talking</button>
              <button type="button" class="btn btn-ghost" data-live-type>Type instead</button>
            </div>
            <p class="live-fine" data-live-cloud-note hidden>DeepSeek replies are on for this session. Messages you send go to DeepSeek.</p>
          </div>
          <div class="live-log" data-live-log role="log" aria-label="Live transcript" hidden></div>
          <div class="live-pending" data-live-pending hidden></div>
        </div>
        <footer class="live-controls" data-live-controls hidden>
          <button type="button" class="btn btn-primary" data-live-talk>Talk</button>
          <button type="button" class="btn btn-ghost" data-live-stop>Stop</button>
          <button type="button" class="btn btn-ghost" data-live-mute aria-pressed="false">Mute</button>
          <button type="button" class="btn btn-ghost" data-live-cloud aria-pressed="false">DeepSeek</button>
          <button type="button" class="btn" data-live-end>End</button>
        </footer>
      </section>`;
    root.appendChild(wrap);
    POS.ui.lockScroll(true);

    const panel = wrap.querySelector(".live-panel");
    const orb = wrap.querySelector("[data-live-orb]");
    const stateEl = wrap.querySelector("[data-live-state]");
    const timerEl = wrap.querySelector("[data-live-timer]");
    const intro = wrap.querySelector("[data-live-intro]");
    const logEl = wrap.querySelector("[data-live-log]");
    const pendingEl = wrap.querySelector("[data-live-pending]");
    const controls = wrap.querySelector("[data-live-controls]");
    const startBtn = wrap.querySelector("[data-live-start]");
    const talkBtn = wrap.querySelector("[data-live-talk]");
    const stopBtn = wrap.querySelector("[data-live-stop]");
    const muteBtn = wrap.querySelector("[data-live-mute]");
    const cloudBtn = wrap.querySelector("[data-live-cloud]");
    const endBtn = wrap.querySelector("[data-live-end]");
    const cloudNote = wrap.querySelector("[data-live-cloud-note]");
    const engineEl = wrap.querySelector("[data-live-engine]");
    let orbViz = null;
    try {
      orbViz = POS.liveOrb?.create(wrap.querySelector("[data-live-canvas]"), { phase: "intro" }) || null;
    } catch { orbViz = null; }
    if (orbViz) orb.classList.add("has-orb");

    let phase = "intro";
    let started = false;
    let recognition = null;
    let listening = false;
    let busy = false;
    let muted = false;
    let cloudOn = false;
    let topic = null;
    let turns = [];
    let actions = core.createActions();
    let sarvamOn = false;
    let sarvamTurns = [];
    let sarvamLang = "en-IN";
    let sarvamAbort = null;
    let sarvamAudio = null;
    let sarvamUrl = "";
    let recorder = null;
    let recorderAbort = null;
    let loopOn = false;
    let segVoicedMs = 0;
    let segVoiceAt = 0;
    let segTickAt = 0;
    const VOICE_LEVEL = 0.02;
    const VOICE_MIN_MS = 250;
    const QUIET_MS = 900;
    let utterance = null;
    let assistantLine = null;
    let assistantText = "";
    let turn = 0;
    let cloudAbort = null;
    let safetyTimer = 0;
    let timerId = 0;
    let startedAt = 0;
    let hiddenAt = 0;
    let closing = false;
    let unsubCloud = null;

    /* ---------- transcript ---------- */

    const scrollLog = () => { logEl.scrollTop = logEl.scrollHeight; };
    const addLine = (role, text) => {
      const line = document.createElement("div");
      line.className = "live-line is-" + role;
      line.innerHTML = `<span class="live-who">${role === "user" ? "You" : "Ask"}</span><p></p>`;
      line.querySelector("p").textContent = text || "";
      logEl.appendChild(line);
      while (logEl.children.length > 14) logEl.firstElementChild.remove();
      scrollLog();
      return line;
    };
    const assistantDelta = (text) => {
      if (!assistantLine) { assistantLine = addLine("assistant", ""); assistantText = ""; }
      assistantText = text;
      assistantLine.querySelector("p").textContent = assistantText;
      scrollLog();
    };
    const assistantDone = (full) => {
      if (!assistantLine) return;
      assistantLine.querySelector("p").textContent = String(full || assistantText || "").trim();
      assistantLine = null;
      assistantText = "";
    };

    /* ---------- state ---------- */

    const setPhase = (next, text) => {
      phase = next;
      panel.dataset.phase = next;
      panel.classList.toggle("is-error", next === "error" && !started);
      orb.className = "live-orb" + (orbViz ? " has-orb" : "") + (next === "intro" ? "" : " is-" + next);
      orbViz?.setPhase(next);
      stateEl.textContent = text || LABELS[next] || "";
      updateControls();
    };
    const updateControls = () => {
      if (!controls) return;
      if (talkBtn) {
        talkBtn.disabled = busy;
        talkBtn.textContent = listening ? "Listening…" : loopOn ? "Stop listening" : "Talk";
        talkBtn.setAttribute("aria-pressed", String(listening || loopOn));
      }
      stopBtn.disabled = !listening && !busy && !utterance && !recorder && !sarvamAudio;
      muteBtn.setAttribute("aria-pressed", String(muted));
      muteBtn.textContent = muted ? "Unmuted" : "Mute";
      muteBtn.disabled = !canSpeak;
      cloudBtn.setAttribute("aria-pressed", String(cloudOn));
      cloudBtn.textContent = cloudOn ? "DeepSeek on" : "DeepSeek";
      cloudBtn.disabled = !POS.deepseek || busy;
    };

    /* ---------- speech out ---------- */

    const stopSpeaking = () => {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      utterance = null;
      if (phase === "speaking") setPhase("ready");
    };
    const speak = (text) => {
      const value = String(text || "").trim();
      if (!value || muted || !canSpeak || !started || closing) { if (started && !busy) setPhase("ready"); return; }
      const voice = U.pickVoice ? U.pickVoice() : null;
      if (!voice) { setPhase("ready", "No voice is available here, so the reply stays in text."); return; }
      window.speechSynthesis.cancel();
      const spoken = new SpeechSynthesisUtterance(value.slice(0, 4000));
      utterance = spoken;
      spoken.voice = voice;
      spoken.lang = voice.lang || navigator.language || "en-US";
      spoken.rate = 1;
      spoken.pitch = 1;
      spoken.onend = () => {
        if (utterance === spoken) utterance = null;
        if (started && !closing) setPhase("ready");
      };
      spoken.onerror = () => {
        if (utterance === spoken) utterance = null;
        if (started && !closing) setPhase("ready", "The reply couldn't be spoken. It's in the transcript.");
      };
      setPhase("speaking");
      window.speechSynthesis.speak(spoken);
    };

    /* ---------- Sarvam voice (recording, transcription, spoken reply) ---------- */

    const sarvamStatus = async () => {
      try {
        const response = await fetch("/api/sarvam/status", { cache: "no-store" });
        return response.ok && (await response.json()).configured === true;
      } catch { return false; }
    };

    const releaseAudio = () => {
      if (sarvamAudio) {
        try { sarvamAudio.pause(); } catch { /* Already stopped. */ }
        sarvamAudio.onended = sarvamAudio.onerror = null;
        sarvamAudio = null;
      }
      if (sarvamUrl) { URL.revokeObjectURL(sarvamUrl); sarvamUrl = ""; }
    };

    const detectEngine = async () => {
      const available = await sarvamStatus();
      sarvamOn = available && Boolean(POS.deepseek?.record);
      if (sarvamOn) {
        engineEl.textContent = "Voice runs on Sarvam: your recording is transcribed by Sarvam, Sarvam writes the reply, and Sarvam speaks it back.";
        cloudBtn.hidden = true;
        return;
      }
      if (Recognition) {
        engineEl.textContent = "Voice runs in this browser: Chrome and Edge send audio to Google’s speech service to transcribe, and your system voice reads the reply.";
        return;
      }
      engineEl.textContent = "This browser can’t listen on its own. Add SARVAM_API_KEY to the server for Sarvam voice, or type instead.";
      talkBtn.hidden = true;
      if (startBtn) startBtn.hidden = true;
    };

    /* Hands-free: one tap starts the loop. Each turn ends by itself when you pause. */
    const endSegment = async () => {
      if (!recorder) return;
      const blob = recorder.finish();
      recorder = null;
      recorderAbort = null;
      segVoicedMs = 0;
      updateControls();
      if (blob.size < 6000) { if (loopOn && started) beginSegment(); return; }
      setPhase("thinking", "Transcribing…");
      try { sarvamAbort?.abort(); } catch { /* Already stopped. */ }
      sarvamAbort = new AbortController();
      const signal = sarvamAbort.signal;
      try {
        const response = await fetch("/api/sarvam/stt", { method: "POST", headers: { "Content-Type": "audio/wav" }, body: blob, signal });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Sarvam couldn’t transcribe that clip. Try again.");
        if (!started || closing) return;
        const transcript = String(data.transcript || "").trim();
        if (!transcript) {
          if (loopOn) { beginSegment(); return; }
          setPhase("ready", "No speech was detected. Tap Talk and try again.");
          return;
        }
        sarvamLang = typeof data.languageCode === "string" && data.languageCode ? data.languageCode : "en-IN";
        addLine("user", transcript);
        actions.noteUser(transcript);
        respond(transcript, signal);
      } catch (error) {
        if (error?.name === "AbortError" || !started) return;
        if (loopOn) { beginSegment(); return; }
        setPhase("ready", error.message || "Sarvam couldn’t transcribe that clip. Try again.");
      }
    };

    const beginSegment = async () => {
      if (!loopOn || !started || closing || busy || recorder) return;
      setPhase("listening", "Listening… speak whenever you’re ready.");
      updateControls();
      segVoicedMs = 0;
      segVoiceAt = 0;
      segTickAt = 0;
      try {
        recorderAbort = new AbortController();
        recorder = await POS.deepseek.record(recorderAbort.signal, {
          onLevel: (level) => {
            if (!loopOn || !recorder) return;
            const now = performance.now();
            const delta = segTickAt ? Math.min(120, now - segTickAt) : 0;
            segTickAt = now;
            if (level > VOICE_LEVEL) {
              segVoicedMs += delta;
              segVoiceAt = now;
              if (phase !== "hearing") setPhase("hearing", "I hear you…");
            } else if (segVoicedMs > VOICE_MIN_MS && now - segVoiceAt > QUIET_MS) {
              endSegment();
            }
          },
        });
      } catch (error) {
        recorder = null;
        recorderAbort = null;
        loopOn = false;
        setPhase(started ? "ready" : "intro", error?.name === "NotAllowedError"
          ? "Microphone access was denied. Allow it in the browser’s site settings, or type instead."
          : (error?.message || "Couldn’t open the microphone. Type instead."));
        updateControls();
        return;
      }
      updateControls();
    };

    const startLoop = () => {
      if (!started) startSession();
      stopSpeaking();
      releaseAudio();
      loopOn = true;
      beginSegment();
    };

    const stopLoop = () => {
      loopOn = false;
      if (recorder) {
        try { recorder.close(); } catch { /* Already stopped. */ }
        recorder = null;
      }
      recorderAbort = null;
      updateControls();
      setPhase(started ? "ready" : "intro", "Stopped. Nothing is listening.");
    };

    const speakSarvam = async (message, languageCode, signal) => {
      if (muted) {
        setPhase("ready", "Muted. The reply stays in text.");
        if (loopOn && started && !busy) beginSegment();
        return;
      }
      setPhase("speaking");
      try {
        const response = await fetch("/api/sarvam/tts", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: message.slice(0, 1200), languageCode }), signal,
        });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || "Sarvam couldn’t speak that reply. It’s in the transcript.");
        }
        const audioBytes = await response.arrayBuffer();
        if (!started || closing) return;
        releaseAudio();
        sarvamUrl = URL.createObjectURL(new Blob([audioBytes], { type: "audio/wav" }));
        const audio = new Audio(sarvamUrl);
        sarvamAudio = audio;
        audio.onended = () => {
          releaseAudio();
          if (!started || closing) return;
          setPhase("ready");
          if (loopOn && !busy) beginSegment();
        };
        audio.onerror = () => {
          releaseAudio();
          if (!started || closing) return;
          setPhase("ready", "The spoken reply couldn’t play. It’s in the transcript.");
          if (loopOn && !busy) beginSegment();
        };
        updateControls();
        await audio.play();
      } catch (error) {
        if (error?.name === "AbortError" || !started) return;
        releaseAudio();
        setPhase("ready", error.message || "Sarvam couldn’t speak that reply. It’s in the transcript.");
        if (loopOn && !busy) beginSegment();
      }
    };

    /* ---------- microphone ---------- */

    const stopListening = () => {
      clearTimeout(safetyTimer);
      safetyTimer = 0;
      if (recognition) {
        const current = recognition;
        recognition = null;
        current.onresult = current.onend = current.onerror = current.onstart = current.onspeechend = null;
        try { current.abort(); } catch { /* Already stopped. */ }
      }
      listening = false;
      updateControls();
    };

    const micError = (code) => {
      if (code === "not-allowed" || code === "service-not-allowed") {
        return "Microphone access was denied. Allow the microphone in this browser's site settings, or type instead.";
      }
      if (code === "audio-capture") return "No microphone was found. Connect one, or type instead.";
      if (code === "no-speech") return "I didn't hear anything. Tap Talk and try again, or type instead.";
      if (code === "network") return "The browser's speech service didn't answer. Check your connection, or type instead.";
      if (code === "language-not-supported") return "This browser can't transcribe your language. Type instead.";
      return "Live listening stopped. Tap Talk to try again, or type instead.";
    };

    const listen = () => {
      if (!Recognition) return;
      if (!started) startSession();
      stopSpeaking();
      stopListening();
      let current;
      try {
        current = new Recognition();
        current.lang = navigator.language || "en-US";
        current.continuous = false;
        current.interimResults = true;
        current.maxAlternatives = 1;
      } catch {
        setPhase("ready", "This browser couldn't start listening. Type instead.");
        return;
      }
      recognition = current;
      listening = true;
      setPhase("listening", "Listening… tap Stop when you're done.");
      updateControls();

      current.onresult = (event) => {
        let final = "", interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) final += result[0].transcript;
          else interim += result[0].transcript;
        }
        if (interim.trim()) setPhase("hearing", "“" + interim.trim().slice(-48) + "”");
        if (final.trim()) {
          const text = final.trim();
          stopListening();
          handleUtterance(text);
        }
      };
      current.onerror = (event) => {
        const code = event?.error || "";
        stopListening();
        if (code === "aborted") return;
        if (started) setPhase("ready", micError(code));
        else fail(micError(code));
      };
      current.onend = () => {
        if (!listening) return;
        listening = false;
        updateControls();
        if (phase === "listening" || phase === "hearing") setPhase("ready", "I didn't catch that. Tap Talk and try again.");
      };
      try {
        current.start();
      } catch {
        stopListening();
        setPhase("ready", "The microphone is already in use. Close other voice apps, then tap Talk.");
        return;
      }
      clearTimeout(safetyTimer);
      safetyTimer = setTimeout(() => {
        if (listening) { stopListening(); setPhase("ready", "Stopped after 20 seconds of quiet."); }
      }, 20000);
    };

    /* ---------- confirmation gate ---------- */

    const KIND_LABEL = { plan: "New plan", task: "New task", complete: "Complete task", move: "Move task", note: "New note" };
    const dateLabel = (iso) => {
      if (!iso) return "today";
      const today = U.todayISO();
      if (iso === today) return "today";
      if (iso === U.addDays(today, 1)) return "tomorrow";
      return U.fmtDate(iso, "short");
    };
    const describe = (item) => {
      const p = item.payload;
      if (item.kind === "plan") return `Add “${p.title}” — ${p.steps.length} steps over ${p.days} day${p.days === 1 ? "" : "s"} starting ${dateLabel(p.steps[0]?.date)}.`;
      if (item.kind === "task") return `Add “${p.title}” for ${dateLabel(p.date)} (${p.duration} min)${p.projectName ? ` in ${p.projectName}` : ""}.`;
      if (item.kind === "complete") return `Mark “${p.title}” complete.`;
      if (item.kind === "move") return `Move “${p.title}” to ${dateLabel(p.date)}.`;
      if (item.kind === "note") return `Save note “${p.title}”.`;
      return "Make a change.";
    };
    const renderPending = (item) => {
      if (!item) {
        pendingEl.hidden = true;
        pendingEl.innerHTML = "";
        return;
      }
      const planList = (payload) => {
        const groups = [];
        payload.steps.forEach((step) => {
          const last = groups[groups.length - 1];
          if (last && last.date === step.date) last.items.push(step);
          else groups.push({ date: step.date, items: [step] });
        });
        return `<div class="live-plan">
          <p class="live-plan-meta">${esc(payload.title)} · ${payload.steps.length} steps · ~${payload.minutes} min a day</p>
          <ol class="live-plan-days">${groups.map((group) => `<li>
            <span class="live-plan-date">${esc(dateLabel(group.date))}<em>${group.items.reduce((sum, step) => sum + (Number(step.duration) || 0), 0)} min</em></span>
            <ul>${group.items.map((step) => `<li><span>${esc(step.title)}</span><em>${Number(step.duration) || 0} min</em></li>`).join("")}</ul>
          </li>`).join("")}</ol>
        </div>`;
      };
      pendingEl.hidden = false;
      pendingEl.innerHTML = `
        <div class="live-pending-card">
          <p class="live-pending-kind">${esc(KIND_LABEL[item.kind] || "Change")} · waiting for you</p>
          <strong>${esc(describe(item))}</strong>
          ${item.kind === "plan" ? planList(item.payload) : ""}
          <div class="live-pending-actions">
            <button type="button" class="btn btn-primary" data-apply>Apply</button>
            <button type="button" class="btn btn-ghost" data-cancel>Not now</button>
          </div>
        </div>`;
      pendingEl.querySelector("[data-apply]").addEventListener("click", () => {
        const check = actions.canCommit(item.id, { tapped: true });
        if (!check.ok) { POS.ui.toast(check.reason, { kind: "danger" }); return; }
        applyPending(check.item);
      });
      pendingEl.querySelector("[data-cancel]").addEventListener("click", () => {
        actions.cancel(item.id);
        renderPending(null);
        POS.ui.toast("Discarded. Nothing was saved.");
      });
    };
    const applyPending = (item) => {
      const store = POS.store;
      if (item.kind === "plan") {
        const projectId = U.uid("p");
        const steps = item.payload.steps;
        store.set((s) => {
          s.projects.push({ id: projectId, name: item.payload.title, description: "", deadline: steps[steps.length - 1]?.date || U.todayISO(), color: "teal", status: "active", milestones: [], createdAt: U.todayISO() });
          steps.forEach((step, i) => s.tasks.push({
            ...step, id: U.uid("t"), projectId, milestoneId: null, order: i, priority: 2,
            done: false, deps: [], notes: "", start: null, rescheduled: 0, createdAt: U.todayISO(), completedAt: null,
          }));
        }, "live:plan");
        store.flush();
      } else if (item.kind === "task") {
        store.actions.addTask({
          title: item.payload.title,
          date: item.payload.date || U.todayISO(),
          duration: item.payload.duration || 30,
          projectId: item.payload.projectId || null,
        });
      } else if (item.kind === "complete") {
        store.actions.toggleTask(item.payload.taskId);
      } else if (item.kind === "move") {
        store.actions.moveTask(item.payload.taskId, item.payload.date);
      } else if (item.kind === "note") {
        store.actions.addNote({ title: item.payload.title, body: item.payload.body || "", tags: ["live"] });
      }
      actions.cancel(item.id);
      renderPending(null);
      POS.ui.toast(describe(item).replace(/\.$/, "") + " — saved.");
    };
    /* Only imperative asks become proposals, and a proposal is saved by the Apply tap alone. */
    const ASK_VERB = /^(?:add|remind me(?: to)?|schedule|put|create|new task|i need to|i have to)\b/i;
    const maybePropose = async (text) => {
      if (!ASK_VERB.test(text) || !POS.ai?.parseCapture) return null;
      let items = [];
      try { items = (await POS.ai.parseCapture(text, { instant: true }))?.items || []; } catch { return null; }
      if (!started || closing) return null;
      const task = items.find((item) => item.type === "task" && String(item.title || "").trim());
      if (!task) return null;
      const project = POS.store.get().projects.find((p) => p.id === task.projectId);
      const title = String(task.title)
        .replace(/\s+/g, " ")
        .replace(ASK_VERB, "")
        .replace(/^(?:to|that|for|me)\s+/i, "")
        .trim()
        .slice(0, 200) || String(task.title).trim().slice(0, 200);
      const item = actions.propose("task", {
        title,
        date: task.date || U.todayISO(),
        duration: Math.max(5, Math.min(480, Number(task.duration) || 30)),
        projectId: task.projectId || null,
        projectName: project?.name || "",
      });
      renderPending(item);
      return `I can ${describe(item).replace(/\.$/, "").replace(/^Add/, "add")}. Tap Apply to save it, or Not now to skip.`;
    };

    /* ---------- planning agent: ask, plan, approve ---------- */

    let planAsk = null;
    const PLAN_START = /\b(make|making|build|building|create|creating|design|code|develop|learn|start|finish|write|prototype|plan out)\b/i;
    const NOT_PLAN = /^(what|what's|how|why|when|who|where|do i|did i|can i|could i|should i|is |are |show|list|tell)\b/i;
    const cleanGoal = (value) => String(value)
      .replace(/^(?:hey|hi|ok|okay|so|please)[ ,]+/i, "")
      .replace(/^(?:i (?:want|need|would like) to|i'd like to|help me to|help me|can you|could you)\s+/i, "")
      .replace(/\b(?:in|over|within)\s+\d+\s*(?:days?|weeks?|months?)\b/gi, "")
      .replace(/\b(?:for|about|around)\s+\d+(?:\.\d+)?\s*(?:hours?|hrs?|minutes?|mins?)\s*(?:a|per|each)\s*day\b/gi, "")
      .replace(/\s+/g, " ").replace(/[,.]+$/, "").trim();
    const NUM_WORDS = {
      one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
      eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
    };
    // Spoken numbers ("thirty minutes") become digits before anything is measured.
    const wordsToDigits = (text) => String(text).toLowerCase()
      .replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-](one|two|three|four|five|six|seven|eight|nine)\b/g,
        (match, tens, ones) => String(NUM_WORDS[tens] + NUM_WORDS[ones]))
      .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/g,
        (match) => String(NUM_WORDS[match]));
    const CLAUSE_SPLIT = /\s*(?:,|;|\band\b|\bthen\b|\bwith\b)\s*/;
    // "30 minutes a day" describes time per day, so that clause is never read as a day count.
    const PER_DAY_RATE = /(?:minutes?|mins?|hours?|hrs?)\s*(?:a|an|per|each|every|\/)\s*day\b/;
    const clampDays = (n) => Math.max(1, Math.min(90, n));
    const parseDays = (value) => {
      const t = wordsToDigits(value);
      for (const clause of t.split(CLAUSE_SPLIT)) {
        if (!clause.trim() || PER_DAY_RATE.test(clause)) continue;
        // "3D model" must never read as three days, so the unit needs its own word.
        const days = clause.match(/(\d{1,2})\s*(?:days?)\b/);
        if (days) return clampDays(Number(days[1]));
        const weeks = clause.match(/(\d{1,2})\s*(?:weeks?)\b/);
        if (weeks) return clampDays(Number(weeks[1]) * 7);
        if (/\b(?:a|1|single|just 1)\s+day\b/.test(clause)) return 1;
        if (/\b(?:a|1)\s+week\b/.test(clause)) return 7;
        if (/\b(?:a|1)\s+month\b/.test(clause)) return 30;
      }
      return null;
    };
    const parseMinutes = (value) => {
      const t = wordsToDigits(value);
      const hours = t.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/);
      if (hours) return Math.max(15, Math.min(720, Math.round(Number(hours[1]) * 60)));
      const minutes = t.match(/(\d{2,3})\s*(?:minutes?|mins?|m)\b/);
      if (minutes) return Math.max(15, Math.min(720, Number(minutes[1])));
      if (/\bhalf an hour\b/.test(t)) return 30;
      if (/\ban hour\b/.test(t)) return 60;
      if (/\b(?:a couple of|couple)\s+hours\b/.test(t)) return 120;
      return null;
    };

    const buildPlan = async (ask, signal) => {
      setPhase("thinking", "Building your plan…");
      try {
        const response = await fetch("/api/sarvam/plan", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ goal: ask.goal, days: ask.days, minutesPerDay: ask.minutes, notes: ask.detail || "" }), signal,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Sarvam couldn’t build that plan. Try again.");
        if (!started || closing) return;
        const settings = POS.store.get().settings || {};
        const today = U.todayISO();
        const opts = {
          start: today,
          deadline: U.addDays(today, Math.max(0, ask.days - 1)),
          capacity: ask.minutes,
          days: Array.isArray(settings.workDays) && settings.workDays.length ? settings.workDays : [1, 2, 3, 4, 5],
        };
        // Keep the plan inside the time they actually have.
        const budget = Math.max(30, ask.days * ask.minutes);
        let spent = 0;
        const fitted = [];
        data.steps.forEach((step) => {
          if (fitted.length >= 3 && spent + step.duration > budget) return;
          spent += step.duration;
          fitted.push(step);
        });
        const steps = POS.planning.fillDates(fitted, opts, POS.store.get().tasks);
        const item = actions.propose("plan", { title: data.title, steps, days: ask.days, minutes: ask.minutes });
        renderPending(item);
        const line = `Here’s “${data.title}” — ${steps.length} steps, ${ask.days} day${ask.days === 1 ? "" : "s"}, about ${ask.minutes} minutes each. It’s all on screen; tap Apply if it looks right.`;
        addLine("assistant", line);
        busy = false;
        updateControls();
        speakSarvam(line, sarvamLang, signal);
      } catch (error) {
        if (error?.name === "AbortError" || !started) return;
        busy = false;
        updateControls();
        setPhase("ready", error.message || "I couldn’t build that plan. Try again.");
      }
    };

    const handlePlanTurn = (text, signal) => {
      let ask = planAsk;
      if (!ask) {
        const value = String(text).trim();
        if (!PLAN_START.test(value) || NOT_PLAN.test(value) || value.split(/\s+/).length < 3) return false;
        ask = { goal: cleanGoal(value) || value };
      }
      // A new answer always wins, so "actually, 5 days" corrects an earlier value.
      const days = parseDays(text), minutes = parseMinutes(text);
      if (days) ask.days = days;
      if (minutes) ask.minutes = minutes;
      // One question about the goal itself, so the plan reflects what they actually want.
      const shortAnswer = String(text).trim().split(/\s+/).length <= 6;
      const justNumbers = shortAnswer && (days || minutes) && !/[a-z]{4,}/i.test(String(text).replace(/\b(?:days?|weeks?|hours?|minutes?|mins?|in|for|about|the|and|please)\b/gi, ""));
      // Only the answer after we ask counts as the goal's detail, not the goal itself.
      if (!ask.detail && ask.asked && !justNumbers) ask.detail = String(text).trim().slice(0, 300);
      planAsk = ask;
      busy = false;
      updateControls();
      if (!ask.detail) {
        ask.asked = true;
        const line = `Got it — “${ask.goal}”. What’s it for, and anything specific you want in it?`;
        addLine("assistant", line);
        speakSarvam(line, sarvamLang, signal);
        return true;
      }
      if (!ask.days) {
        const hint = ask.detail ? `Nice — ${ask.detail.split(/[.,;]/)[0].trim().slice(0, 60)}. ` : "Good. ";
        const line = `${hint}How many days do you have for it?`;
        addLine("assistant", line);
        speakSarvam(line, sarvamLang, signal);
        return true;
      }
      if (!ask.minutes) {
        const line = `Makes sense — ${ask.days} day${ask.days === 1 ? "" : "s"}. How much time can you give each day?`;
        addLine("assistant", line);
        speakSarvam(line, sarvamLang, signal);
        return true;
      }
      planAsk = null;
      buildPlan(ask, signal);
      return true;
    };

    /* ---------- replies ---------- */

    const contextString = () => {
      const hash = location.hash || "#/today";
      const key = (hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean)[0]) || "today";
      const names = { today: "Today", tasks: "Tasks", calendar: "Calendar", focus: "Focus", mosaic: "My Mosaic", settings: "Profile" };
      try { return core.buildContext({ state: POS.store.get(), screen: names[key] || key }); }
      catch { return ""; }
    };

    const respond = async (text, signal) => {
      if (busy) return;
      const mine = ++turn;
      const stale = () => mine !== turn || !started || closing;
      busy = true;
      updateControls();
      setPhase("thinking");
      try {
        if (sarvamOn && handlePlanTurn(text, signal)) return;
        if (cloudOn && POS.deepseek) {
          turns.push({ role: "user", content: text });
          assistantLine = addLine("assistant", "");
          assistantText = "";
          cloudAbort?.abort();
          cloudAbort = new AbortController();
          let reply;
          try {
            reply = await POS.deepseek.chat(turns, {
              signal: cloudAbort.signal,
              context: contextString(),
              onText: (delta, full) => {
                if (stale()) return;
                assistantDelta(String(full || assistantText + delta));
              },
            });
          } finally { cloudAbort = null; }
          if (stale()) return;
          assistantDone(reply);
          turns.push({ role: "assistant", content: reply });
          busy = false;
          updateControls();
          speak(reply);
          return;
        }
        if (sarvamOn) {
          sarvamTurns.push({ role: "user", content: text });
          const response = await fetch("/api/sarvam/chat", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: sarvamTurns.slice(-12), context: contextString() }), signal,
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || "Sarvam couldn’t reply. Try again.");
          if (stale()) return;
          const reply = String(data.reply || "").trim();
          if (!reply) throw new Error("Sarvam returned an empty reply. Try again.");
          sarvamTurns.push({ role: "assistant", content: reply });
          addLine("assistant", reply);
          busy = false;
          updateControls();
          maybePropose(text);
          speakSarvam(reply, sarvamLang, signal);
          return;
        }
        const proposal = await maybePropose(text);
        if (stale()) return;
        if (proposal) {
          addLine("assistant", proposal);
          busy = false;
          updateControls();
          speak(proposal);
          return;
        }
        const reply = await POS.ai.assistantReply(text, { topic });
        if (stale()) return;
        topic = reply.topic || topic;
        const spoken = [reply.title, reply.text, ...(reply.bullets || [])].filter(Boolean).join(". ");
        addLine("assistant", spoken);
        busy = false;
        updateControls();
        speak(spoken);
      } catch (err) {
        if (stale()) return;
        busy = false;
        updateControls();
        setPhase("ready", err?.message || "That reply didn't arrive. Tap Talk and try again.");
      }
    };

    const handleUtterance = (text) => {
      const value = String(text || "").trim();
      if (!value) { setPhase("ready", "I didn't catch that. Tap Talk and try again."); return; }
      addLine("user", value);
      actions.noteUser(value);
      respond(value);
    };

    /* ---------- session ---------- */

    const startSession = () => {
      started = true;
      intro.hidden = true;
      logEl.hidden = false;
      controls.hidden = false;
      logEl.innerHTML = "";
      renderPending(null);
      sarvamTurns = [];
      turns = [];
      panel.classList.remove("is-error");
      startedAt = Date.now();
      timerEl.textContent = "00:00";
      clearInterval(timerId);
      timerId = setInterval(() => {
        if (!started) return;
        const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
        timerEl.textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
      }, 1000);
      setPhase("ready", "Tap Talk, speak, and Ask answers out loud.");
    };

    const stopAll = () => {
      turn++;
      try { cloudAbort?.abort(); } catch { /* Already stopped. */ }
      cloudAbort = null;
      try { sarvamAbort?.abort(); } catch { /* Already stopped. */ }
      sarvamAbort = null;
      loopOn = false;
      if (recorder) { try { recorder.close(); } catch { /* Already stopped. */ } recorder = null; }
      recorderAbort = null;
      releaseAudio();
      stopListening();
      stopSpeaking();
      busy = false;
      updateControls();
    };

    const fail = (message) => {
      stopAll();
      started = false;
      clearInterval(timerId);
      timerId = 0;
      panel.classList.add("is-error");
      intro.hidden = false;
      logEl.hidden = true;
      controls.hidden = true;
      if (startBtn) { startBtn.textContent = "Try again"; startBtn.dataset.mode = "retry"; startBtn.focus(); }
      setPhase("error", message);
    };

    const end = () => {
      stopAll();
      clearInterval(timerId);
      timerId = 0;
      started = false;
      panel.classList.remove("is-error");
      setPhase("ended", "Conversation ended. Nothing is listening now.");
      intro.hidden = false;
      logEl.hidden = true;
      controls.hidden = true;
      if (startBtn) { startBtn.textContent = "Start again"; startBtn.dataset.mode = "retry"; startBtn.focus(); }
      timerEl.textContent = "00:00";
      renderPending(null);
    };

    const close = () => {
      if (closing) return;
      closing = true;
      stopAll();
      clearInterval(timerId);
      timerId = 0;
      unsubCloud?.();
      unsubCloud = null;
      orbViz?.destroy();
      orbViz = null;
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("hashchange", close);
      window.removeEventListener("pagehide", close);
      wrap.remove();
      POS.ui.lockScroll(false);
      active = null;
      if (previous?.isConnected) previous.focus();
    };

    const typeInstead = () => {
      close();
      POS.ui.openAssistant();
    };

    const onVisibility = () => {
      if (document.hidden) { hiddenAt = Date.now(); stopAll(); return; }
      if (hiddenAt && Date.now() - hiddenAt > HIDDEN_GRACE && started) end();
      hiddenAt = 0;
    };

    const toggleCloud = async () => {
      if (cloudOn) {
        cloudOn = false;
        turns = [];
        cloudNote.hidden = true;
        setPhase(started ? "ready" : "intro", "Back to the on-device assistant.");
        return;
      }
      if (!POS.deepseek) { setPhase(started ? "ready" : "intro", "DeepSeek isn't available in this build. Staying on-device."); return; }
      cloudBtn.disabled = true;
      stateEl.textContent = "Checking DeepSeek…";
      const available = await POS.deepseek.status();
      cloudBtn.disabled = false;
      if (!available) { setPhase(started ? "ready" : "intro", "DeepSeek isn't configured on this server. Staying on-device."); return; }
      cloudOn = true;
      turns = [];
      cloudNote.hidden = false;
      setPhase(started ? "ready" : "intro", "DeepSeek is on. Your messages go to it for this session.");
    };

    /* ---------- wiring ---------- */

    wrap.querySelectorAll("[data-live-close]").forEach((node) => node.addEventListener("click", close));
    wrap.querySelectorAll("[data-live-type]").forEach((node) => node.addEventListener("click", typeInstead));
    const talk = () => {
      if (sarvamOn) {
        if (loopOn || recorder) { stopLoop(); return; }
        startLoop();
        return;
      }
      if (listening) { stopListening(); stopSpeaking(); setPhase("ready", "Stopped listening."); return; }
      listen();
    };
    if (startBtn) startBtn.addEventListener("click", talk);
    talkBtn.addEventListener("click", talk);
    stopBtn.addEventListener("click", () => {
      stopAll();
      setPhase(started ? "ready" : "intro", "Stopped. Nothing is listening.");
    });
    muteBtn.addEventListener("click", () => {
      muted = !muted;
      if (muted) { releaseAudio(); stopSpeaking(); }
      updateControls();
      stateEl.textContent = muted ? "Muted. Replies stay in text." : "Unmuted. Replies will be spoken.";
    });
    cloudBtn.addEventListener("click", () => { toggleCloud(); });
    endBtn.addEventListener("click", end);
    panel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (started) end();
        else close();
        return;
      }
      if (event.key !== "Tab") return;
      const nodes = [...panel.querySelectorAll("button:not(:disabled), a[href], input, textarea, [tabindex='0']")]
        .filter((node) => node.getClientRects().length && !node.closest("[hidden]"));
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });

    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("hashchange", close);
    window.addEventListener("pagehide", close);

    unsubCloud = POS.cloud?.subscribe?.((status) => {
      if (!status.user && (started || listening)) {
        POS.ui.toast("Signed out. Live closed.");
        close();
      }
    });

        active = { focus: () => (startBtn || talkBtn)?.focus(), close, debug: () => ({ loopOn, busy, phase, started, recorder: Boolean(recorder), segVoicedMs, quietFor: segVoiceAt ? Math.round(performance.now() - segVoiceAt) : null }) };
    (startBtn || talkBtn)?.focus();
    updateControls();
    detectEngine();
  }

  POS.live = { open, close: () => active?.close(), isOpen: () => Boolean(active), debug: () => active?.debug?.() };
})();
