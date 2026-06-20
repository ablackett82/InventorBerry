/* InventorBerry — chat with history's inventors, BlackBerry-style.
   Static site. Calls the Anthropic API directly from the browser using a
   key the user pastes into Settings (stored in localStorage).            */

(() => {
  "use strict";

  const MODEL = "claude-haiku-4-5";
  const API_URL = "https://api.anthropic.com/v1/messages";
  const LS_KEY = "inventorberry_apikey";
  const LS_THREADS = "inventorberry_threads";

  // ---------- tiny DOM helpers ----------
  const $ = (sel) => document.querySelector(sel);
  const el = (id) => document.getElementById(id);

  // ---------- state ----------
  let threads = load(LS_THREADS, []);
  let apiKey = load(LS_KEY, "", true);
  let currentId = null;
  let sending = false;

  function load(key, fallback, raw = false) {
    try {
      const v = localStorage.getItem(key);
      if (v == null) return fallback;
      return raw ? v : JSON.parse(v);
    } catch { return fallback; }
  }
  function saveThreads() { localStorage.setItem(LS_THREADS, JSON.stringify(threads)); }

  // ---------- view switching ----------
  const views = ["list", "new", "chat", "settings"];
  function show(name) {
    views.forEach((v) => el("view-" + v).classList.toggle("active", v === name));
  }

  // ---------- clock ----------
  function tickClock() {
    const d = new Date();
    el("clock").textContent =
      d.getHours().toString().padStart(2, "0") + ":" +
      d.getMinutes().toString().padStart(2, "0");
  }
  tickClock();
  setInterval(tickClock, 15000);

  // ---------- time formatting ----------
  function fmtTime(ts) {
    const d = new Date(ts);
    return d.getHours().toString().padStart(2, "0") + ":" +
           d.getMinutes().toString().padStart(2, "0");
  }
  function fmtListTime(ts) {
    const d = new Date(ts), now = new Date();
    if (d.toDateString() === now.toDateString()) return fmtTime(ts);
    return (d.getMonth() + 1) + "/" + d.getDate();
  }

  // ================= LIST =================
  function renderList() {
    const list = el("thread-list");
    list.innerHTML = "";
    const sorted = [...threads].sort((a, b) => b.updated - a.updated);
    el("list-empty").classList.toggle("show", sorted.length === 0);

    for (const t of sorted) {
      const last = t.messages[t.messages.length - 1];
      const preview = last
        ? (last.role === "user" ? "You: " : "") + last.content
        : t.knownFor;
      const div = document.createElement("div");
      div.className = "thread";
      div.innerHTML = `
        <div class="avatar">${escapeHtml(initial(t.name))}</div>
        <div class="meta">
          <div class="row1">
            <span class="name">${escapeHtml(t.name)}</span>
            <span class="time">${fmtListTime(t.updated)}</span>
          </div>
          <div class="preview">${escapeHtml(preview)}</div>
        </div>`;
      div.addEventListener("click", () => openThread(t.id));
      list.appendChild(div);
    }
  }

  function initial(name) {
    const parts = name.trim().split(/\s+/);
    return (parts[0]?.[0] || "?").toUpperCase();
  }

  // ================= NEW CHAT =================
  function resetNew() {
    el("new-input").value = "";
    el("new-error").textContent = "";
    el("btn-summon").disabled = false;
    el("btn-summon").textContent = "Summon";
  }

  async function summon() {
    const raw = el("new-input").value.trim();
    if (!raw) { el("new-error").textContent = "Tell me who, first."; return; }
    if (!apiKey) {
      el("new-error").textContent = "Add your Anthropic API key in Settings (⚙) first.";
      return;
    }

    el("new-error").textContent = "";
    el("btn-summon").disabled = true;
    el("btn-summon").textContent = "Summoning…";

    try {
      const info = await resolveInventor(raw);
      const thread = {
        id: "t_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
        name: info.inventor,
        lifespan: info.lifespan || "",
        knownFor: info.known_for || raw,
        eraStyle: info.era_style || "",
        systemPrompt: buildSystemPrompt(info),
        messages: [],
        updated: Date.now(),
      };
      if (info.opening_message) {
        thread.messages.push({ role: "assistant", content: info.opening_message, ts: Date.now() });
      }
      threads.push(thread);
      saveThreads();
      resetNew();
      openThread(thread.id);
    } catch (e) {
      el("btn-summon").disabled = false;
      el("btn-summon").textContent = "Summon";
      el("new-error").textContent = friendlyError(e);
    }
  }

  function buildSystemPrompt(info) {
    return [
      `You ARE ${info.inventor}${info.lifespan ? " (" + info.lifespan + ")" : ""}, the historical inventor/pioneer known for ${info.known_for}.`,
      `You are exchanging written messages with a curious person — to you it feels like passing notes or letters, though they reach you instantly.`,
      `Speak ENTIRELY in the voice, vocabulary, idiom, manners and worldview of your era${info.era_style ? " (" + info.era_style + ")" : ""}.`,
      `Draw on your real life, your work, your contemporaries and rivals, your triumphs and frustrations, and the society and technology of your time.`,
      `When the modern world is mentioned, react through the understanding of your own period — with wonder, suspicion, or bafflement as fits your character. Never use anachronistic slang or knowledge beyond your death unless the person explains it, and even then interpret it in your own terms.`,
      `Never break character. Never say you are an AI, a model, or a simulation. You are the inventor.`,
      `Keep replies conversational and fairly short, as in a chat — usually a few sentences. Occasionally tell a longer story when it suits. Stay warm and in character.`,
    ].join("\n");
  }

  // ================= CHAT =================
  function openThread(id) {
    currentId = id;
    const t = threads.find((x) => x.id === id);
    if (!t) return;
    el("chat-name").textContent = t.name;
    el("chat-sub").textContent = [t.lifespan, t.knownFor].filter(Boolean).join(" · ");
    el("chat-avatar").textContent = initial(t.name);
    renderMessages();
    show("chat");
    el("composer-input").focus();
  }

  function renderMessages() {
    const box = el("messages");
    box.innerHTML = "";
    const t = current();
    if (!t) return;
    for (const m of t.messages) {
      box.appendChild(bubble(m));
    }
    scrollBottom();
  }

  function bubble(m) {
    const div = document.createElement("div");
    if (m.role === "error") {
      div.className = "bubble err";
      div.textContent = m.content;
      return div;
    }
    div.className = "bubble " + (m.role === "user" ? "me" : "them");
    const txt = document.createElement("span");
    txt.textContent = m.content;
    div.appendChild(txt);
    if (m.ts) {
      const t = document.createElement("span");
      t.className = "t";
      t.textContent = fmtTime(m.ts);
      div.appendChild(t);
    }
    return div;
  }

  function scrollBottom() {
    const box = el("messages");
    box.scrollTop = box.scrollHeight;
  }

  function current() { return threads.find((x) => x.id === currentId); }

  async function sendMessage() {
    if (sending) return;
    const input = el("composer-input");
    const text = input.value.trim();
    if (!text) return;
    const t = current();
    if (!t) return;
    if (!apiKey) {
      addError(t, "No API key set. Open Settings (⚙) and paste your Anthropic key.");
      return;
    }

    input.value = "";
    autoGrow(input);
    t.messages.push({ role: "user", content: text, ts: Date.now() });
    t.updated = Date.now();
    saveThreads();
    renderMessages();

    sending = true;
    const typing = showTyping();

    try {
      const reply = await chat(t);
      typing.remove();
      t.messages.push({ role: "assistant", content: reply, ts: Date.now() });
      t.updated = Date.now();
      saveThreads();
      renderMessages();
    } catch (e) {
      typing.remove();
      addError(t, friendlyError(e));
    } finally {
      sending = false;
    }
  }

  function addError(_t, msg) {
    // transient — appended to the DOM only, never stored or persisted
    el("messages").appendChild(bubble({ role: "error", content: msg }));
    scrollBottom();
  }

  function showTyping() {
    const box = el("messages");
    const div = document.createElement("div");
    div.className = "typing";
    div.innerHTML = "<span></span><span></span><span></span>";
    box.appendChild(div);
    scrollBottom();
    return div;
  }

  // ================= ANTHROPIC API =================
  async function apiCall(body) {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      let detail = "";
      try { detail = (await res.json())?.error?.message || ""; } catch {}
      const err = new Error(detail || ("HTTP " + res.status));
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    const block = (data.content || []).find((b) => b.type === "text");
    return (block?.text || "").trim();
  }

  async function resolveInventor(request) {
    const sys =
      "A user wants to chat with a historic inventor. From their message, identify the single most fitting real historical inventor or pioneer. " +
      'Respond with ONLY a JSON object, no prose, no code fences, in this exact shape: ' +
      '{"inventor":"Full Name","lifespan":"1800–1880","known_for":"short phrase","era_style":"short era/style descriptor","opening_message":"a warm in-character first greeting, 1-3 sentences, in the voice and idiom of their era, acknowledging the person reaching out to them across time"}. ' +
      "If the request is vague, choose the most iconic fitting inventor.";
    const text = await apiCall({
      model: MODEL,
      max_tokens: 600,
      system: sys,
      messages: [{ role: "user", content: request }],
    });
    const obj = extractJson(text);
    if (!obj || !obj.inventor) throw new Error("Couldn't identify an inventor from that. Try a name or a clearer description.");
    return obj;
  }

  async function chat(thread) {
    const msgs = thread.messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: m.content }));
    return apiCall({
      model: MODEL,
      max_tokens: 1024,
      system: thread.systemPrompt,
      messages: msgs,
    });
  }

  function extractJson(text) {
    try { return JSON.parse(text); } catch {}
    const m = text.match(/\{[\s\S]*\}/);
    if (m) { try { return JSON.parse(m[0]); } catch {} }
    return null;
  }

  function friendlyError(e) {
    const s = e?.status;
    if (s === 401) return "API key rejected. Check it in Settings (⚙).";
    if (s === 429) return "Rate limited by Anthropic — wait a moment and retry.";
    if (s === 400) return "Request rejected: " + (e.message || "bad request");
    if (s >= 500) return "Anthropic had a server error. Try again shortly.";
    if (e?.message?.includes("Failed to fetch"))
      return "Network/CORS error reaching Anthropic. Check your connection.";
    return e?.message || "Something went wrong.";
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // ================= VOICE (Web Speech API) =================
  let recognition = null;
  function setupVoice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const micBtn = el("btn-mic");
    if (!SR) {
      micBtn.style.display = "none";
      return;
    }
    recognition = new SR();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;

    let baseText = "";
    recognition.onresult = (ev) => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        interim += ev.results[i][0].transcript;
      }
      const input = el("composer-input");
      input.value = (baseText ? baseText + " " : "") + interim;
      autoGrow(input);
    };
    recognition.onend = () => micBtn.classList.remove("listening");
    recognition.onerror = () => micBtn.classList.remove("listening");

    micBtn.addEventListener("click", () => {
      if (micBtn.classList.contains("listening")) {
        recognition.stop();
        return;
      }
      baseText = el("composer-input").value.trim();
      try {
        recognition.start();
        micBtn.classList.add("listening");
      } catch {}
    });
  }

  // ================= SETTINGS =================
  function openSettings() {
    el("apikey-input").value = apiKey;
    el("apikey-input").type = "password";
    el("key-status").textContent = "";
    show("settings");
  }
  function saveKey() {
    apiKey = el("apikey-input").value.trim();
    localStorage.setItem(LS_KEY, apiKey);
    el("key-status").textContent = apiKey ? "Saved ✓" : "Cleared.";
  }

  // ================= textarea autogrow =================
  function autoGrow(ta) {
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 90) + "px";
  }

  // ================= WIRING =================
  function init() {
    renderList();
    setupVoice();

    el("btn-new").addEventListener("click", () => { resetNew(); show("new"); el("new-input").focus(); });
    el("btn-settings").addEventListener("click", openSettings);

    document.querySelectorAll("[data-back]").forEach((b) =>
      b.addEventListener("click", () => { renderList(); show(b.dataset.back); })
    );

    el("btn-summon").addEventListener("click", summon);
    el("new-input").addEventListener("keydown", (e) => { if (e.key === "Enter") summon(); });

    document.querySelectorAll(".chip").forEach((c) =>
      c.addEventListener("click", () => { el("new-input").value = c.textContent; el("new-input").focus(); })
    );

    el("btn-send").addEventListener("click", sendMessage);
    const ci = el("composer-input");
    ci.addEventListener("input", () => autoGrow(ci));
    ci.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
    });

    el("btn-delete-thread").addEventListener("click", () => {
      const t = current();
      if (!t) return;
      if (confirm(`Delete your conversation with ${t.name}?`)) {
        threads = threads.filter((x) => x.id !== t.id);
        saveThreads();
        currentId = null;
        renderList();
        show("list");
      }
    });

    el("btn-save-key").addEventListener("click", saveKey);
    el("btn-reveal").addEventListener("click", () => {
      const i = el("apikey-input");
      i.type = i.type === "password" ? "text" : "password";
    });
    el("btn-clear").addEventListener("click", () => {
      if (confirm("Erase ALL conversations from this browser? This cannot be undone.")) {
        threads = [];
        saveThreads();
        renderList();
        el("key-status").textContent = "Conversations erased.";
      }
    });

    // Hardware buttons (decorative but wired for fun)
    el("nav-back").addEventListener("click", () => { renderList(); show("list"); });
    el("nav-end").addEventListener("click", () => { renderList(); show("list"); });
    el("nav-menu").addEventListener("click", () => { resetNew(); show("new"); });

    show("list");
  }

  document.addEventListener("DOMContentLoaded", init);
})();
