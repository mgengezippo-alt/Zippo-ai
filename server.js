
const express = require("express");
const { createClient } = require("@supabase/supabase-js");

const app = express();

// CORS FOR ANDROID APP
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header(
    "Access-Control-Allow-Methods",
    "GET, POST, PATCH, DELETE, OPTIONS"
  );
  res.header(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization"
  );

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});

app.use(express.json({ limit: "1mb" }));

// SUPABASE CONNECTION
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseSecret = process.env.SUPABASE_SECRET_KEY;
const ownerUserId = process.env.ZIPPO_OWNER_USER_ID;

const supabase =
  supabaseUrl && supabaseSecret
    ? createClient(supabaseUrl, supabaseSecret, {
        auth: {
          persistSession: false,
          autoRefreshToken: false
        }
      })
    : null;

// OWNER AUTHENTICATION
async function requireOwner(req, res, next) {
  try {
    if (!supabase || !ownerUserId) {
      return res.status(503).json({
        error: "Owner security is not configured."
      });
    }

    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7)
      : "";

    if (!token) {
      return res.status(401).json({
        error: "Please log in as the owner."
      });
    }

    const { data, error } =
      await supabase.auth.getUser(token);

    if (
      error ||
      !data.user ||
      data.user.id !== ownerUserId
    ) {
      return res.status(403).json({
        error: "Owner access denied."
      });
    }

    req.owner = data.user;
    next();

  } catch (error) {
    console.error("Owner authentication error:", error.message);

    res.status(401).json({
      error: "Owner authentication failed."
    });
  }
}

// BACKEND STATUS
app.get("/", (req, res) => {
  res.json({
    app: "ZIPPO AI",
    status: "Backend running",
    companions: ["Alex", "Sofia"],
    database: supabase ? "Configured" : "Not configured",
    ownerSecurity: ownerUserId ? "Configured" : "Not configured"
  });
});

// PUBLIC PERSONALITIES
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

// OWNER: VIEW ALL PERSONALITIES
app.get(
  "/api/admin/personalities",
  requireOwner,
  async (req, res) => {
    try {
      const { data, error } = await supabase
        .from("zippo_personalities")
        .select("*")
        .order("created_at", { ascending: true });

      if (error) throw error;

      res.json({ personalities: data });

    } catch (error) {
      console.error("Admin loading error:", error.message);

      res.status(500).json({
        error: "Could not load admin personalities."
      });
    }
  }
);

// OWNER: CREATE PERSONALITY
app.post(
  "/api/admin/personalities",
  requireOwner,
  async (req, res) => {
    try {
      const {
        companion_key,
        personality_name,
        description,
        instructions,
        is_available = false
      } = req.body || {};

      if (
        !["Alex", "Sofia"].includes(companion_key) ||
        typeof personality_name !== "string" ||
        !personality_name.trim() ||
        typeof description !== "string" ||
        !description.trim() ||
        typeof instructions !== "string" ||
        !instructions.trim()
      ) {
        return res.status(400).json({
          error: "Please provide valid personality details."
        });
      }

      const { data, error } = await supabase
        .from("zippo_personalities")
        .insert({
          companion_key,
          personality_name: personality_name.trim(),
          description: description.trim(),
          instructions: instructions.trim(),
          is_active: false,
          is_available: Boolean(is_available)
        })
        .select()
        .single();

      if (error) throw error;

      res.status(201).json({
        message: "Personality created successfully.",
        personality: data
      });

    } catch (error) {
      console.error("Personality creation error:", error.message);

      res.status(500).json({
        error: "Could not create personality."
      });
    }
  }
);

// OWNER: EDIT PERSONALITY
app.patch(
  "/api/admin/personalities/:id",
  requireOwner,
  async (req, res) => {
    try {
      const allowedFields = [
        "personality_name",
        "description",
        "instructions",
        "is_available"
      ];

      const updates = {};

      for (const field of allowedFields) {
        if (
          Object.prototype.hasOwnProperty.call(req.body || {}, field)
        ) {
          updates[field] = req.body[field];
        }
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({
          error: "No valid changes supplied."
        });
      }

      for (const field of [
        "personality_name",
        "description",
        "instructions"
      ]) {
        if (
          field in updates &&
          (typeof updates[field] !== "string" ||
            !updates[field].trim())
        ) {
          return res.status(400).json({
            error: "Personality text fields cannot be empty."
          });
        }

        if (field in updates) {
          updates[field] = updates[field].trim();
        }
      }

      if ("is_available" in updates) {
        if (typeof updates.is_available !== "boolean") {
          return res.status(400).json({
            error: "Invalid availability setting."
          });
        }
      }

      const { data, error } = await supabase
        .from("zippo_personalities")
        .update(updates)
        .eq("id", req.params.id)
        .select()
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return res.status(404).json({
          error: "Personality not found."
        });
      }

      res.json({
        message: "Personality updated successfully.",
        personality: data
      });

    } catch (error) {
      console.error("Personality editing error:", error.message);

      res.status(500).json({
        error: "Could not update personality."
      });
    }
  }
);

// OWNER: ACTIVATE PERSONALITY
app.post(
  "/api/admin/personalities/:id/activate",
  requireOwner,
  async (req, res) => {
    try {
      const { data: selected, error: findError } =
        await supabase
          .from("zippo_personalities")
          .select("id, companion_key, is_available")
          .eq("id", req.params.id)
          .maybeSingle();

      if (findError) throw findError;

      if (!selected) {
        return res.status(404).json({
          error: "Personality not found."
        });
      }

      if (!selected.is_available) {
        return res.status(400).json({
          error: "Publish this personality before activating it."
        });
      }

      const { error: deactivateError } = await supabase
        .from("zippo_personalities")
        .update({ is_active: false })
        .eq("companion_key", selected.companion_key)
        .eq("is_active", true);

      if (deactivateError) throw deactivateError;

      const { data, error } = await supabase
        .from("zippo_personalities")
        .update({ is_active: true })
        .eq("id", selected.id)
        .select()
        .single();

      if (error) throw error;

      res.json({
        message: "Personality activated successfully.",
        personality: data
      });

    } catch (error) {
      console.error("Personality activation error:", error.message);

      res.status(500).json({
        error: "Could not activate personality."
      });
    }
  }
);

// OWNER: DELETE PERSONALITY
app.delete(
  "/api/admin/personalities/:id",
  requireOwner,
  async (req, res) => {
    try {
      const { data: existing, error: findError } =
        await supabase
          .from("zippo_personalities")
          .select("id, is_active")
          .eq("id", req.params.id)
          .maybeSingle();

      if (findError) throw findError;

      if (!existing) {
        return res.status(404).json({
          error: "Personality not found."
        });
      }

      if (existing.is_active) {
        return res.status(400).json({
          error: "Deactivate this personality before deleting it."
        });
      }

      const { error } = await supabase
        .from("zippo_personalities")
        .delete()
        .eq("id", req.params.id);

      if (error) throw error;

      res.json({
        message: "Personality deleted successfully."
      });

    } catch (error) {
      console.error("Personality deletion error:", error.message);

      res.status(500).json({
        error: "Could not delete personality."
      });
    }
  }
);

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
