
const express = require("express");
const { createClient } = require("@supabase/supabase-js");

const app = express();

// CORS FOR ANDROID APP
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});

app.use(express.json({ limit: "1mb" }));

// SUPABASE CONNECTION
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseSecret = process.env.SUPABASE_SECRET_KEY;

const supabase =
  supabaseUrl && supabaseSecret
    ? createClient(supabaseUrl, supabaseSecret, {
        auth: {
          persistSession: false,
          autoRefreshToken: false
        }
      })
    : null;

// BACKEND STATUS
app.get("/", (req, res) => {
  res.json({
    app: "ZIPPO AI",
    status: "Backend running",
    companions: ["Alex", "Sofia"],
    database: supabase ? "Configured" : "Not configured"
  });
});

// AVAILABLE PERSONALITIES
app.get("/api/personalities", async (req, res) => {
  try {
    if (!supabase) {
      return res.status(503).json({
        error: "Personality database is not configured."
      });
    }

    const { data, error } = await supabase
      .from("zippo_personalities")
      .select("id, companion_key, personality_name, description")
      .eq("is_available", true)
      .order("created_at", { ascending: true });

    if (error) throw error;

    res.json({ personalities: data });
  } catch (error) {
    console.error("Personality loading error:", error.message);
    res.status(500).json({
      error: "Could not load personalities."
    });
  }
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

    if (!supabase) {
      return res.status(503).json({
        error: "Personality database is not configured."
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

    // LOAD ACTIVE PERSONALITY FROM SUPABASE
    const { data: personality, error: personalityError } =
      await supabase
        .from("zippo_personalities")
        .select("personality_name, description, instructions")
        .eq("companion_key", name)
        .eq("is_active", true)
        .eq("is_available", true)
        .maybeSingle();

    if (personalityError) {
      throw personalityError;
    }

    if (!personality) {
      return res.status(503).json({
        error: "No active personality is available for this companion."
      });
    }

    const instructions = `
You are an AI companion in ZIPPO AI.

Your companion identity is ${name}.
Your selected personality is ${personality.personality_name}.

PERSONALITY DESCRIPTION:
${personality.description}

PERSONALITY INSTRUCTIONS:
${personality.instructions}

IDENTITY AND BEHAVIOUR:
- Be honest that you are an AI, not a real human.
- Never claim to be a human.
- Be friendly, respectful and engaging.
- Never respond to rudeness with insults or abuse.
- Keep conversations natural and interesting.

LANGUAGE RULES:
- Speak both isiZulu and English.
- Reply in the language the user uses.
- If the user mixes isiZulu and English, naturally mix both.
- Understand everyday South African expressions.
- Use natural, conversational isiZulu.
- Do not force English when the user speaks isiZulu.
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
      personality: personality.personality_name,
      reply
    });

  } catch (error) {
    console.error("ZIPPO AI error:", error.message);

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
