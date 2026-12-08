
const API_URL = "https://zippo-ai.onrender.com/api/chat";

let currentCompanion = "Alex";
let conversationHistory = [];
let sending = false;

// Load saved companion names
let companionNames = {
  Alex: localStorage.getItem("zippoAlexName") || "Alex",
  Sofia: localStorage.getItem("zippoSofiaName") || "Sofia"
};

const messages = document.getElementById("messages");
const input = document.getElementById("messageInput");
const heading = document.getElementById("companionName");

function getDisplayName(name) {
  return companionNames[name] || name;
}

// Display messages using the custom companion name
function addMessage(text, type) {
  const p = document.createElement("p");

  p.textContent = type === "user"
    ? "You: " + text
    : getDisplayName(currentCompanion) + ": " + text;

  messages.appendChild(p);
  messages.scrollTop = messages.scrollHeight;

  return p;
}

// Update names shown on the companion buttons
function updateNameDisplays() {
  document.getElementById("alexDisplayName").textContent =
    getDisplayName("Alex");

  document.getElementById("sofiaDisplayName").textContent =
    getDisplayName("Sofia");

  document.getElementById("alexNameInput").value =
    getDisplayName("Alex");

  document.getElementById("sofiaNameInput").value =
    getDisplayName("Sofia");

  heading.textContent =
    getDisplayName(currentCompanion) + " AI companion";
}

// Save custom names on this phone
function saveCompanionNames() {
  const alexName =
    document.getElementById("alexNameInput").value.trim();

  const sofiaName =
    document.getElementById("sofiaNameInput").value.trim();

  const status = document.getElementById("settingsMessage");

  if (!alexName || !sofiaName) {
    status.textContent = "Please enter both companion names.";
    return;
  }

  companionNames.Alex = alexName;
  companionNames.Sofia = sofiaName;

  localStorage.setItem("zippoAlexName", alexName);
  localStorage.setItem("zippoSofiaName", sofiaName);

  updateNameDisplays();

  status.textContent = "Your companion names have been saved!";
}

// Select a companion using their original AI identity
function selectCompanion(name) {
  currentCompanion = name;
  conversationHistory = [];

  heading.textContent =
    getDisplayName(name) + " AI companion";

  messages.innerHTML = "";

  const greeting =
    name === "Alex"
      ? "Sawubona! I'm " + getDisplayName("Alex") + ". Unjani?"
      : "Sawubona! I'm " + getDisplayName("Sofia") + ". Unjani?";

  addMessage(greeting, "ai");
}

// Send messages to the AI backend
async function sendMessage() {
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

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error || "AI connection failed"
      );
    }

    loading.remove();
    addMessage(data.reply, "ai");

    conversationHistory.push(
      { role: "user", text: message },
      { role: "model", text: data.reply }
    );

    conversationHistory =
      conversationHistory.slice(-12);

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
  document.getElementById("videoMessage").textContent =
    "Real AI video calling is coming soon!";
}

// Initialise ZIPPO AI
updateNameDisplays();
selectCompanion("Alex");
