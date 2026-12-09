import { SpeechRecognition } from "@capacitor-community/speech-recognition";

const API_URL = "https://zippo-ai.onrender.com/api/chat";
const API_BASE = "https://zippo-ai.onrender.com/api";

// Supabase project connection
const SUPABASE_URL = "https://coninfldumhxnrkiamyz.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_mCvlr2J_Yz_LPyU9JGDQsA_mUsCSxO2";

let currentCompanion = "Alex";
let conversationHistory = [];
let sending = false;

let ownerAccessToken =
  localStorage.getItem("zippoOwnerAccessToken") || "";

let ownerRefreshToken =
  localStorage.getItem("zippoOwnerRefreshToken") || "";

let companionNames = {
  Alex: localStorage.getItem("zippoAlexName") || "Alex",
  Sofia: localStorage.getItem("zippoSofiaName") || "Sofia"
};

// Voice state
let voiceRecognition = null;
let voiceListening = false;

const messages = document.getElementById("messages");
const input = document.getElementById("messageInput");
const heading = document.getElementById("companionName");

// General helpers
function getElement(id) {
  return document.getElementById(id);
}

function setText(id, value) {
  const element = getElement(id);
  if (element) element.textContent = value;
}

function getDisplayName(name) {
  return companionNames[name] || name;
}

async function readResponse(response) {
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.error || data.message || "Request failed. Please try again."
    );
  }

  return data;
}

// Chat messages
function addMessage(text, type) {
  const p = document.createElement("p");

  p.textContent = type === "user"
    ? "You: " + text
    : getDisplayName(currentCompanion) + ": " + text;

  if (messages) {
    messages.appendChild(p);
    messages.scrollTop = messages.scrollHeight;
  }

  return p;
}

// Companion names
function updateNameDisplays() {
  if (getElement("alexDisplayName")) {
    getElement("alexDisplayName").textContent = getDisplayName("Alex");
  }

  if (getElement("sofiaDisplayName")) {
    getElement("sofiaDisplayName").textContent = getDisplayName("Sofia");
  }

  if (getElement("alexNameInput")) {
    getElement("alexNameInput").value = getDisplayName("Alex");
  }

  if (getElement("sofiaNameInput")) {
    getElement("sofiaNameInput").value = getDisplayName("Sofia");
  }

  if (heading) {
    heading.textContent =
      getDisplayName(currentCompanion) + " AI companion";
  }
}

function saveCompanionNames() {
  const alexInput = getElement("alexNameInput");
  const sofiaInput = getElement("sofiaNameInput");

  if (!alexInput || !sofiaInput) return;

  const alexName = alexInput.value.trim();
  const sofiaName = sofiaInput.value.trim();

  if (!alexName || !sofiaName) {
    setText("settingsMessage", "Please enter both companion names.");
    return;
  }

  companionNames.Alex = alexName;
  companionNames.Sofia = sofiaName;

  localStorage.setItem("zippoAlexName", alexName);
  localStorage.setItem("zippoSofiaName", sofiaName);

  updateNameDisplays();
  setText("settingsMessage", "Your companion names have been saved!");
}

function selectCompanion(name) {
  if (!["Alex", "Sofia"].includes(name)) return;

  stopVoiceInput();
  stopSpeaking();

  currentCompanion = name;
  conversationHistory = [];

  if (heading) {
    heading.textContent = getDisplayName(name) + " AI companion";
  }

  if (messages) messages.innerHTML = "";

  const greeting =
    "Sawubona! I'm " + getDisplayName(name) + ". Unjani?";

  addMessage(greeting, "ai");
}

// =================================
// ZIPPO AI VOICE ENGINE
// =================================

function setVoiceStatus(message) {
  setText("voiceStatus", message);
}

// Speak AI replies
function speakReply(text) {
  const speakCheckbox = getElement("speakReplies");

  if (!speakCheckbox || !speakCheckbox.checked) return;

  if (!("speechSynthesis" in window)) {
    setVoiceStatus("Voice playback is not supported on this device.");
    return;
  }

  window.speechSynthesis.cancel();

  const language =
    getElement("voiceLanguage")?.value || "en-ZA";

  const speech = new SpeechSynthesisUtterance(text);

  speech.lang = language;
  speech.rate = 1;
  speech.pitch = currentCompanion === "Sofia" ? 1.05 : 0.95;

  const voices = window.speechSynthesis.getVoices();

  const matchingVoice =
    voices.find(voice => voice.lang.toLowerCase() === language.toLowerCase()) ||
    voices.find(voice =>
      voice.lang.toLowerCase().startsWith(
        language.split("-")[0].toLowerCase()
      )
    );

  if (matchingVoice) {
    speech.voice = matchingVoice;
  }

  speech.onstart = () => {
    setVoiceStatus(getDisplayName(currentCompanion) + " is speaking...");
  };

  speech.onend = () => {
    setVoiceStatus("AI finished speaking. You can talk again.");
  };

  speech.onerror = () => {
    setVoiceStatus("Could not play the AI voice.");
  };

  window.speechSynthesis.speak(speech);
}

// Start microphone
function startVoiceInput() {
  const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    setVoiceStatus(
      "Speech recognition is not supported here. " +
      "Try using your Android keyboard microphone."
    );
    return;
  }

  if (voiceListening || sending) return;

  stopSpeaking();

  voiceRecognition = new SpeechRecognition();

  voiceRecognition.lang =
    getElement("voiceLanguage")?.value || "en-ZA";

  voiceRecognition.continuous = false;
  voiceRecognition.interimResults = false;
  voiceRecognition.maxAlternatives = 1;

  voiceRecognition.onstart = () => {
    voiceListening = true;
    setVoiceStatus("Listening... Speak now.");
  };

  voiceRecognition.onresult = event => {
    const spokenText =
      event.results[0][0].transcript.trim();

    if (!spokenText) {
      setVoiceStatus("No speech detected. Try again.");
      return;
    }

    if (input) {
      input.value = spokenText;
      setVoiceStatus("You said: " + spokenText);
      sendMessage();
    }
  };

  voiceRecognition.onerror = event => {
    voiceListening = false;

    const errorMessages = {
      "not-allowed": "Please allow microphone permission.",
      "no-speech": "No speech detected. Please try again.",
      "network": "Speech service network error. Please try again.",
      "audio-capture": "No microphone was found."
    };

    setVoiceStatus(
      errorMessages[event.error] ||
      "Microphone error: " + event.error
    );
  };

  voiceRecognition.onend = () => {
    voiceListening = false;
  };

  try {
    voiceRecognition.start();
  } catch (error) {
    voiceListening = false;
    setVoiceStatus("Could not start microphone. Please try again.");
  }
}

// Stop microphone
function stopVoiceInput() {
  if (voiceRecognition && voiceListening) {
    try {
      voiceRecognition.stop();
    } catch (error) {
      // Recognition may already have stopped.
    }
  }

  voiceListening = false;
  setVoiceStatus("Microphone stopped.");
}

// Stop AI voice
function stopSpeaking() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }

  setVoiceStatus("AI voice stopped.");
}

// Send messages to ZIPPO AI
async function sendMessage() {
  if (!input || !messages) return;

  const message = input.value.trim();

  if (!message || sending) return;

  sending = true;
  input.disabled = true;

  addMessage(message, "user");
  input.value = "";

  const loading = addMessage(
    "Thinking... Ngicela ulinde.",
    "ai"
  );

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        companion: currentCompanion,
        message,
        history: conversationHistory
      })
    });

    const data = await readResponse(response);

    if (!data.reply) {
      throw new Error("The AI did not return a reply.");
    }

    loading.remove();
    addMessage(data.reply, "ai");

    // Speak the AI reply
    speakReply(data.reply);

    conversationHistory.push(
      { role: "user", text: message },
      { role: "model", text: data.reply }
    );

    conversationHistory = conversationHistory.slice(-12);

  } catch (error) {
    loading.textContent = "Error: " + error.message;
  } finally {
    sending = false;
    input.disabled = false;
    input.focus();
  }
}

// Video call preview
function previewCall() {
  setText(
    "videoMessage",
    "Real AI video calling is coming soon!"
  );
}

// OWNER LOGIN
function showOwnerLogin() {
  const section = getElement("ownerLoginSection");
  if (section) section.hidden = false;

  const email = getElement("ownerEmail");
  if (email) email.focus();
}

function hideOwnerLogin() {
  const section = getElement("ownerLoginSection");
  if (section) section.hidden = true;
}

function saveOwnerTokens(data) {
  ownerAccessToken = data.access_token || "";
  ownerRefreshToken = data.refresh_token || "";

  if (ownerAccessToken) {
    localStorage.setItem(
      "zippoOwnerAccessToken",
      ownerAccessToken
    );
  }

  if (ownerRefreshToken) {
    localStorage.setItem(
      "zippoOwnerRefreshToken",
      ownerRefreshToken
    );
  }
}

async function ownerLogin() {
  const email = getElement("ownerEmail")?.value.trim();
  const password = getElement("ownerPassword")?.value;

  if (!email || !password) {
    setText("ownerLoginMessage", "Enter your email and password.");
    return;
  }

  setText("ownerLoginMessage", "Signing in...");

  try {
    const response = await fetch(
      SUPABASE_URL + "/auth/v1/token?grant_type=password",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": SUPABASE_PUBLISHABLE_KEY
        },
        body: JSON.stringify({ email, password })
      }
    );

    const data = await readResponse(response);

    if (!data.access_token) {
      throw new Error("Login did not return an access token.");
    }

    saveOwnerTokens(data);

    if (getElement("ownerPassword")) {
      getElement("ownerPassword").value = "";
    }

    setText("ownerLoginMessage", "Login successful!");

    const loginSection = getElement("ownerLoginSection");
    const adminPanel = getElement("ownerAdminPanel");

    if (loginSection) loginSection.hidden = true;
    if (adminPanel) adminPanel.hidden = false;

    await loadAdminPersonalities();

  } catch (error) {
    setText("ownerLoginMessage", "Login failed: " + error.message);
  }
}

// Refresh expired owner access tokens
async function refreshOwnerToken() {
  if (!ownerRefreshToken) return false;

  try {
    const response = await fetch(
      SUPABASE_URL + "/auth/v1/token?grant_type=refresh_token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": SUPABASE_PUBLISHABLE_KEY
        },
        body: JSON.stringify({
          refresh_token: ownerRefreshToken
        })
      }
    );

    const data = await readResponse(response);

    if (!data.access_token) return false;

    saveOwnerTokens(data);
    return true;

  } catch {
    return false;
  }
}

// Secure owner requests
async function ownerRequest(path, options = {}, retry = true) {
  if (!ownerAccessToken) {
    throw new Error("Please log in as the owner first.");
  }

  const response = await fetch(API_BASE + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
      "Authorization": "Bearer " + ownerAccessToken
    }
  });

  if (response.status === 401 && retry) {
    const refreshed = await refreshOwnerToken();

    if (refreshed) {
      return ownerRequest(path, options, false);
    }

    ownerLogout();
    throw new Error("Your session expired. Please log in again.");
  }

  return readResponse(response);
}

// OWNER ADMIN PANEL
async function loadAdminPersonalities() {
  const list = getElement("adminPersonalities");

  setText("adminMessage", "Loading personalities...");

  try {
    const data = await ownerRequest("/admin/personalities");

    const personalities = Array.isArray(data)
      ? data
      : data.personalities || data.data || [];

    if (!list) return;

    list.innerHTML = "";

    if (!personalities.length) {
      list.textContent = "No personalities found.";
      setText("adminMessage", "");
      return;
    }

    personalities.forEach(personality => {
      const card = document.createElement("div");
      card.className = "admin-personality";

      const title = document.createElement("h3");
      title.textContent =
        personality.personality_name || "Unnamed personality";

      const details = document.createElement("p");
      details.textContent =
        "Companion: " + (personality.companion_key || "") +
        " | " +
        (personality.is_available ? "Published" : "Unpublished") +
        " | " +
        (personality.is_active ? "Active" : "Inactive");

      const description = document.createElement("textarea");
      description.value = personality.description || "";
      description.placeholder = "Personality description";

      const instructions = document.createElement("textarea");
      instructions.value = personality.instructions || "";
      instructions.placeholder = "AI instructions";

      const name = document.createElement("input");
      name.value = personality.personality_name || "";
      name.placeholder = "Personality name";

      const availableLabel = document.createElement("label");
      const available = document.createElement("input");
      available.type = "checkbox";
      available.checked = Boolean(personality.is_available);

      availableLabel.appendChild(available);
      availableLabel.appendChild(
        document.createTextNode(" Published and available")
      );

      const saveButton = document.createElement("button");
      saveButton.textContent = "Save changes";
      saveButton.addEventListener("click", async () => {
        try {
          await ownerRequest(
            "/admin/personalities/" + encodeURIComponent(personality.id),
            {
              method: "PATCH",
              body: JSON.stringify({
                personality_name: name.value.trim(),
                description: description.value.trim(),
                instructions: instructions.value.trim(),
                is_available: available.checked
              })
            }
          );

          setText("adminMessage", "Personality updated successfully.");
          await loadAdminPersonalities();

        } catch (error) {
          setText("adminMessage", error.message);
        }
      });

      const activateButton = document.createElement("button");
      activateButton.textContent = "Make active";
      activateButton.addEventListener("click", async () => {
        try {
          await ownerRequest(
            "/admin/personalities/" +
              encodeURIComponent(personality.id) +
              "/activate",
            { method: "POST", body: JSON.stringify({}) }
          );

          setText("adminMessage", "Active personality updated.");
          await loadAdminPersonalities();

        } catch (error) {
          setText("adminMessage", error.message);
        }
      });

      const deleteButton = document.createElement("button");
      deleteButton.textContent = "Delete";
      deleteButton.addEventListener("click", async () => {
        if (!confirm("Are you sure you want to delete this personality?")) {
          return;
        }

        try {
          await ownerRequest(
            "/admin/personalities/" + encodeURIComponent(personality.id),
            { method: "DELETE" }
          );

          setText("adminMessage", "Personality deleted.");
          await loadAdminPersonalities();

        } catch (error) {
          setText("adminMessage", error.message);
        }
      });

      card.appendChild(title);
      card.appendChild(details);
      card.appendChild(name);
      card.appendChild(description);
      card.appendChild(instructions);
      card.appendChild(availableLabel);
      card.appendChild(saveButton);
      card.appendChild(activateButton);
      card.appendChild(deleteButton);

      list.appendChild(card);
    });

    setText("adminMessage", "Personalities loaded.");

  } catch (error) {
    setText("adminMessage", error.message);
  }
}

// Create a new personality
async function createPersonality() {
  const companion = getElement("personalityCompanion")?.value;
  const name = getElement("personalityName")?.value.trim();
  const description =
    getElement("personalityDescription")?.value.trim();
  const instructions =
    getElement("personalityInstructions")?.value.trim();
  const available =
    getElement("personalityAvailable")?.checked ?? true;

  if (!companion || !name || !description || !instructions) {
    setText("adminMessage", "Please complete all personality fields.");
    return;
  }

  setText("adminMessage", "Creating personality...");

  try {
    await ownerRequest("/admin/personalities", {
      method: "POST",
      body: JSON.stringify({
        companion_key: companion,
        personality_name: name,
        description,
        instructions,
        is_available: available
      })
    });

    if (getElement("personalityName")) {
      getElement("personalityName").value = "";
    }

    if (getElement("personalityDescription")) {
      getElement("personalityDescription").value = "";
    }

    if (getElement("personalityInstructions")) {
      getElement("personalityInstructions").value = "";
    }

    setText("adminMessage", "New personality created successfully!");

    await loadAdminPersonalities();

  } catch (error) {
    setText("adminMessage", "Could not create personality: " + error.message);
  }
}

// OWNER LOGOUT
function ownerLogout() {
  ownerAccessToken = "";
  ownerRefreshToken = "";

  localStorage.removeItem("zippoOwnerAccessToken");
  localStorage.removeItem("zippoOwnerRefreshToken");

  const adminPanel = getElement("ownerAdminPanel");
  if (adminPanel) adminPanel.hidden = true;

  const loginSection = getElement("ownerLoginSection");
  if (loginSection) loginSection.hidden = false;

  setText("ownerLoginMessage", "You have been logged out.");
  setText("adminMessage", "");
}

// Initialise ZIPPO AI
updateNameDisplays();
selectCompanion("Alex");

// Restore owner panel if session exists
if (ownerAccessToken) {
  const adminPanel = getElement("ownerAdminPanel");

  if (adminPanel) {
    adminPanel.hidden = false;
    loadAdminPersonalities();
  }
}
