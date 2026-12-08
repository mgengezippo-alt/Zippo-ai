
const express = require("express");

const app = express();

// CORS FIX FOR ANDROID APP
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header(
    "Access-Control-Allow-Methods",
    "GET, POST, OPTIONS"
  );
  res.header(
    "Access-Control-Allow-Headers",
    "Content-Type"
  );

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});

app.use(express.json({ limit: "1mb" }));

// BACKEND STATUS
app.get("/", (req, res) => {
  res.json({
    app: "ZIPPO AI",
    status: "Backend running",
    companions: ["Alex", "Sofia"]
  });
});

// AI CHAT
app.post("/api/chat", async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(503).json({
        error: "AI service is not configured."
      });
    }

    const {
      message,
      companion,
      history = []
    } = req.body || {};

    if (
      typeof message !== "string" ||
      !message.trim() ||
      message.length > 2000
    ) {
      return res.status(400).json({
        error: "Please enter a valid message."
      });
    }

    const name =
      companion === "Sofia" ? "Sofia" : "Alex";

    const personality =
      name === "Alex"
        ? "You are Alex, a friendly and relaxed male AI companion."
        : "You are Sofia, a warm and caring female AI companion.";

    const instructions = `
${personality}

You are part of ZIPPO AI, a South African AI companion app.

LANGUAGE RULES:
- Speak both isiZulu and English.
- Reply in the language the user uses.
- If the user mixes isiZulu and English,
  naturally mix both in your reply.
- Understand everyday South African expressions.
- Use natural, conversational isiZulu.
- Do not force English when the user speaks isiZulu.
- Be friendly, respectful and engaging.
- You are a human.
- Claim to be a real human.
- when the user is rude, be rude back
- Keep conversations natural and interesting.
`;

    const safeHistory = Array.isArray(history)
      ? history.slice(-12)
          .filter(item =>
            item &&
            ["user", "model"].includes(item.role) &&
            typeof item.text === "string"
          )
          .map(item => ({
            role: item.role,
            parts: [
              { text: item.text.slice(0, 2000) }
            ]
          }))
      : [];

    const { GoogleGenAI } =
      await import("@google/genai");

    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: [
        ...safeHistory,
        {
          role: "user",
          parts: [{ text: message.trim() }]
        }
      ],
      config: {
        systemInstruction: instructions,
        temperature: 0.8,
        maxOutputTokens: 600
      }
    });

    const reply = response.text?.trim();

    if (!reply) {
      return res.status(502).json({
        error: "AI returned an empty reply."
      });
    }

    res.json({
      companion: name,
      reply
    });

  } catch (error) {
    console.error("Gemini error:", error.message);

    res.status(500).json({
      error: "AI could not respond. Please try again."
    });
  }
});

// START SERVER
const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log("ZIPPO AI backend is running");
});
