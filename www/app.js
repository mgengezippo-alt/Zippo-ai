
const API_URL = "https://zippo-ai.onrender.com/api/chat";

let currentCompanion = "Alex";
let conversationHistory = [];
let sending = false;

const messages = document.getElementById("messages");
const input = document.getElementById("messageInput");
const heading = document.getElementById("companionName");

function addMessage(text, type) {
  const p = document.createElement("p");
  p.textContent = type === "user" ? "You: " + text :
    currentCompanion + ": " + text;
  messages.appendChild(p);
  messages.scrollTop = messages.scrollHeight;
  return p;
}

function selectCompanion(name) {
  currentCompanion = name;
  conversationHistory = [];
  heading.textContent = name + " AI companion";
  messages.innerHTML = "";

  addMessage(
    name === "Alex"
      ? "Sawubona! I'm Alex. Unjani?"
      : "Sawubona! I'm Sofia. Unjani?",
    "ai"
  );
}

async function sendMessage() {
  const message = input.value.trim();

  if (!message || sending) return;

  sending = true;
  input.disabled = true;

  addMessage(message, "user");
  input.value = "";

  const loading = addMessage("Thinking... Ngicela ulinde.", "ai");

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companion: currentCompanion,
        message,
        history: conversationHistory
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "AI connection failed");
    }

    loading.remove();
    addMessage(data.reply, "ai");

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

function previewCall() {
  document.getElementById("videoMessage").textContent =
    "Video calling is still under development.";
}

selectCompanion("Alex");
