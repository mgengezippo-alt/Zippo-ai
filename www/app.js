
import { SpeechRecognition } from "@capacitor-community/speech-recognition";
import { TextToSpeech } from "@capacitor-community/text-to-speech";

const API_URL = "https://zippo-ai.onrender.com/api/chat";
const API_BASE = "https://zippo-ai.onrender.com/api";

const SUPABASE_URL = "https://coninfldumhxnrkiamyz.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_mCvlr2J_Yz_LPyU9JGDQsA_mUsCSxO2";

let currentCompanion = "Alex";
let conversationHistory = [];
let sending = false;

let voiceListening = false;
let handsFreeMode = false;
let voiceSessionId = 0;
let voiceRestartTimer = null;

let cameraStream = null;
let speakingAnimationTimer = null;

// OWNER SESSION

let ownerAccessToken =
  localStorage.getItem("zippoOwnerAccessToken") || "";

let ownerRefreshToken =
  localStorage.getItem("zippoOwnerRefreshToken") || "";

let companionNames = {
  Alex: localStorage.getItem("zippoAlexName") || "Alex",
  Sofia: localStorage.getItem("zippoSofiaName") || "Sofia"
};

const messages = document.getElementById("messages");
const input = document.getElementById("messageInput");
const heading = document.getElementById("companionName");

// GENERAL HELPERS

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

// COMPANION SPEAKING ANIMATION

function setCompanionSpeaking(isSpeaking) {
  const avatar = getElement("callAvatar");
  const callName = getElement("callCompanionName");

  if (avatar) {
    avatar.classList.toggle("avatar-speaking", isSpeaking);
  }

  if (callName) {
    callName.classList.toggle("companion-speaking", isSpeaking);
  }

  clearTimeout(speakingAnimationTimer);

  if (isSpeaking) {
    speakingAnimationTimer = setTimeout(() => {
      setCompanionSpeaking(false);
    }, 120000);
  }
}

// CHAT MESSAGES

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

// COMPANION NAMES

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

function selectCompanion(name, initialLoad = false) {
  if (!["Alex", "Sofia"].includes(name)) return;

  if (!initialLoad && (voiceListening || handsFreeMode)) {
    stopVoiceInput(true);
  }

  if (!initialLoad) {
    stopSpeaking();
  }

  setCompanionSpeaking(false);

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
// ZIPPO AI HANDS-FREE VOICE ENGINE
// =================================

function setVoiceStatus(message) {
  setText("voiceStatus", message);
}

function updateVoiceButtons() {
  setText(
    "startVoiceButton",
    handsFreeMode ? "🎤 Conversation Active" : "🎤 Start Speaking"
  );

  setText(
    "stopVoiceButton",
    handsFreeMode ? "Stop Conversation" : "Stop Speaking"
  );
}

function scheduleVoiceListening(sessionId) {
  if (!handsFreeMode || sessionId !== voiceSessionId) return;

  clearTimeout(voiceRestartTimer);

  setVoiceStatus("Your companion is ready to listen again...");

  voiceRestartTimer = setTimeout(() => {
    if (!handsFreeMode || sessionId !== voiceSessionId) return;

    listenForNextTurn(sessionId);
  }, 900);
}

// =================================
// NATIVE ANDROID TEXT-TO-SPEECH
// =================================

async function speakReply(text, onFinished) {
  const speakCheckbox = getElement("speakReplies");

  let finished = false;

  function finishSpeaking() {
    if (finished) return;
    finished = true;

    setCompanionSpeaking(false);

    if (typeof onFinished === "function") {
      onFinished();
    }
  }

  if (!speakCheckbox || !speakCheckbox.checked) {
    setVoiceStatus("Voice replies are switched off.");
    finishSpeaking();
    return;
  }

  if (!text || !text.trim()) {
    finishSpeaking();
    return;
  }

  try {
    setCompanionSpeaking(false);

    setVoiceStatus(
      getDisplayName(currentCompanion) + " is preparing to speak..."
    );

    await TextToSpeech.stop();

    const selectedLanguage =
      getElement("voiceLanguage")?.value || "en-ZA";

    let language = selectedLanguage;

    try {
      const languageCheck =
        await TextToSpeech.isLanguageSupported({
          lang: selectedLanguage
        });

      if (!languageCheck.supported) {
        const fallbackLanguages = [
          "en-ZA",
          "en-GB",
          "en-US"
        ];

        let foundLanguage = false;

        for (const fallback of fallbackLanguages) {
          const check =
            await TextToSpeech.isLanguageSupported({
              lang: fallback
            });

          if (check.supported) {
            language = fallback;
            foundLanguage = true;
            break;
          }
        }

        if (!foundLanguage) {
          throw new Error(
            "No supported English voice was found on this device."
          );
        }
      }
    } catch (languageError) {
      console.warn("Language check warning:", languageError);
    }

    setVoiceStatus(
      getDisplayName(currentCompanion) + " is speaking..."
    );

    setCompanionSpeaking(true);

    await TextToSpeech.speak({
      text: text,
      lang: language,
      rate: 1.0,
      pitch: currentCompanion === "Sofia" ? 1.08 : 0.95,
      volume: 1.0
    });

    setVoiceStatus("AI finished speaking.");

  } catch (error) {
    console.error("ZIPPO AI native speech error:", error);

    setVoiceStatus(
      "Voice playback error: " +
      (error?.message || "Check your Android Text-to-Speech settings.")
    );

  } finally {
    finishSpeaking();
  }
}

// START HANDS-FREE CONVERSATION

async function startVoiceInput() {
  if (handsFreeMode || voiceListening || sending) return;

  handsFreeMode = true;
  voiceSessionId++;

  const sessionId = voiceSessionId;

  updateVoiceButtons();
  stopSpeaking();

  try {
    setVoiceStatus("Checking speech recognition...");

    const availability = await SpeechRecognition.available();

    if (!availability.available) {
      throw new Error(
        "Speech recognition is unavailable on this device."
      );
    }

    let permission = await SpeechRecognition.checkPermissions();

    if (permission.speechRecognition !== "granted") {
      setVoiceStatus("Requesting microphone permission...");
      permission = await SpeechRecognition.requestPermissions();
    }

    if (permission.speechRecognition !== "granted") {
      throw new Error(
        "Microphone permission was not granted. Check Android settings."
      );
    }

    if (!handsFreeMode || sessionId !== voiceSessionId) return;

    setVoiceStatus(
      "Hands-free conversation started. Speak when the microphone opens."
    );

    await listenForNextTurn(sessionId);

  } catch (error) {
    if (sessionId !== voiceSessionId) return;

    console.error("ZIPPO AI voice startup error:", error);

    handsFreeMode = false;
    voiceListening = false;

    updateVoiceButtons();

    setVoiceStatus(
      "Voice error: " +
      (error?.message || String(error) || "Please try again.")
    );
  }
}

// LISTEN FOR THE NEXT USER MESSAGE

async function listenForNextTurn(sessionId) {
  if (!handsFreeMode || sessionId !== voiceSessionId) return;
  if (voiceListening || sending) return;

  try {
    const language =
      getElement("voiceLanguage")?.value || "en-ZA";

    voiceListening = true;

    setVoiceStatus("Listening... Speak now.");

    const result = await SpeechRecognition.start({
      language,
      maxResults: 1,
      prompt: "Speak to your ZIPPO AI companion",
      popup: true,
      partialResults: false
    });

    voiceListening = false;

    if (!handsFreeMode || sessionId !== voiceSessionId) return;

    const spokenText = result.matches?.[0]?.trim();

    if (!spokenText) {
      setVoiceStatus("I didn't hear anything. Listening again...");
      scheduleVoiceListening(sessionId);
      return;
    }

    if (input) {
      input.value = spokenText;
      setVoiceStatus("You said: " + spokenText);
      await sendMessage();
    } else {
      setVoiceStatus("Chat input is unavailable.");
      scheduleVoiceListening(sessionId);
    }

  } catch (error) {
    voiceListening = false;

    if (!handsFreeMode || sessionId !== voiceSessionId) return;

    console.error("ZIPPO AI recognition error:", error);

    setVoiceStatus(
      "Listening error: " +
      (error?.message || String(error))
    );

    scheduleVoiceListening(sessionId);
  }
}

// STOP HANDS-FREE CONVERSATION

async function stopVoiceInput(silent = false) {
  handsFreeMode = false;
  voiceSessionId++;

  clearTimeout(voiceRestartTimer);

  try {
    const status = await SpeechRecognition.isListening();

    if (status.listening) {
      await SpeechRecognition.stop();
    }
  } catch (error) {
    console.warn("Speech recognition stop:", error);
  }

  voiceListening = false;

  updateVoiceButtons();

  if (!silent) {
    setVoiceStatus("Your voice conversation has ended.");
  }
}

// STOP AI VOICE

async function stopSpeaking() {
  setCompanionSpeaking(false);

  try {
    await TextToSpeech.stop();
  } catch (error) {
    console.warn("Text-to-speech stop:", error);
  }

  setVoiceStatus("AI voice stopped.");
}

// SEND MESSAGES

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

    conversationHistory.push(
      { role: "user", text: message },
      { role: "model", text: data.reply }
    );

    conversationHistory = conversationHistory.slice(-12);

    speakReply(data.reply, () => {
      if (handsFreeMode) {
        scheduleVoiceListening(voiceSessionId);
      }
    });

  } catch (error) {
    loading.textContent = "Error: " + error.message;

    if (handsFreeMode) {
      scheduleVoiceListening(voiceSessionId);
    }

  } finally {
    sending = false;
    input.disabled = false;
    input.focus();
  }
}

// =================================
// ZIPPO AI CAMERA ENGINE
// =================================

async function startCamera() {
  const video = getElement("cameraPreview");

  if (!video) {
    setText("videoMessage", "Camera preview screen was not found.");
    return;
  }

  if (!navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia) {
    setText(
      "videoMessage",
      "Camera access is not supported in this app environment."
    );
    return;
  }

  try {
    setText("videoMessage", "Requesting camera permission...");

    stopCamera(false);

    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: "user",
        width: { ideal: 1280 },
        height: { ideal: 720 }
      }
    });

    video.srcObject = cameraStream;

    await video.play();

    setText(
      "videoMessage",
      "Camera is on. You are seeing your live camera preview."
    );

  } catch (error) {
    console.error("ZIPPO AI camera error:", error);

    if (error.name === "NotAllowedError" ||
        error.name === "PermissionDeniedError") {
      setText(
        "videoMessage",
        "Camera permission was denied. Please allow camera access in Android settings."
      );
    } else if (error.name === "NotFoundError") {
      setText(
        "videoMessage",
        "No front camera was found on this device."
      );
    } else {
      setText(
        "videoMessage",
        "Could not start camera: " +
        (error.message || "Please try again.")
      );
    }

    cameraStream = null;
  }
}

function stopCamera(showMessage = true) {
  const video = getElement("cameraPreview");

  if (cameraStream) {
    cameraStream.getTracks().forEach(track => {
      track.stop();
    });

    cameraStream = null;
  }

  if (video) {
    video.pause();
    video.srcObject = null;
  }

  if (showMessage) {
    setText("videoMessage", "Your camera is off.");
  }
}

// STOP CAMERA WHEN APP PAGE CLOSES

window.addEventListener("pagehide", () => {
  stopCamera(false);
  setCompanionSpeaking(false);
});

// VIDEO CALL PREVIEW

function previewCall() {
  setText(
    "videoMessage",
    "Real AI video calling is being developed."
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

// REFRESH OWNER TOKEN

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

// SECURE OWNER REQUESTS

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

// CREATE PERSONALITY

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

// MAKE HTML BUTTON FUNCTIONS AVAILABLE

Object.assign(window, {
  selectCompanion,
  saveCompanionNames,
  startVoiceInput,
  stopVoiceInput,
  stopSpeaking,
  sendMessage,
  previewCall,
  startCamera,
  stopCamera,
  showOwnerLogin,
  hideOwnerLogin,
  ownerLogin,
  loadAdminPersonalities,
  createPersonality
});

// INITIALISE ZIPPO AI

updateNameDisplays();
updateVoiceButtons();
selectCompanion("Alex", true);

// RESTORE OWNER PANEL IF SESSION EXISTS

if (ownerAccessToken) {
  const adminPanel = getElement("ownerAdminPanel");

  if (adminPanel) {
    adminPanel.hidden = false;
    loadAdminPersonalities();
  }
}
