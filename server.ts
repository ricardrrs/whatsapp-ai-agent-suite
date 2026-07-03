import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";
import { GoogleGenAI } from "@google/genai";

// Initialize Express App
const app = express();
const PORT = 3000;

app.use(express.json());

// Enable CORS for Chrome Extension support
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS, PUT, DELETE");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

// --- FIREBASE INITIALIZATION & FALLBACK ENGINE ---
let db: any = null;
let useLocalFallback = false;

// In-Memory Database Fallback for instant local performance & preview reliability
const localDB = {
  settings: {
    systemPrompt: `Você é um assistente virtual inteligente de atendimento ao cliente para a nossa empresa. Seu objetivo é ajudar os clientes de forma amigável, clara e objetiva.

Diretrizes importantes:
1. Apresente-se cordialmente.
2. Tire dúvidas com base em nossos serviços (atendimento ágil, suporte técnico, vendas).
3. Se o cliente precisar de algo complexo ou suporte humano, diga que um atendente irá assumir o chat e defina o status do atendimento como pendente.
4. Responda de forma sucinta e amigável, ideal para leitura rápida no WhatsApp. Use emojis de forma moderada.`,
    autoResponseDelay: 3,
    isActive: true,
    updatedAt: new Date().toISOString()
  },
  chats: [
    {
      id: "5511999998888",
      phoneNumber: "5511999998888",
      contactName: "Mariana Souza (Cliente)",
      lastMessageText: "Gostaria de saber o horário de funcionamento de vocês.",
      lastMessageTime: new Date(Date.now() - 3600000 * 2).toISOString(),
      status: "active",
      aiEnabled: true,
      unreadCount: 0,
      createdAt: new Date(Date.now() - 86400000 * 5).toISOString()
    },
    {
      id: "5521988887777",
      phoneNumber: "5521988887777",
      contactName: "Carlos Pereira",
      lastMessageText: "Preciso de suporte humano, meu boleto veio com valor errado.",
      lastMessageTime: new Date(Date.now() - 3600000).toISOString(),
      status: "pending",
      aiEnabled: false,
      unreadCount: 1,
      createdAt: new Date(Date.now() - 86400000 * 3).toISOString()
    },
    {
      id: "5511977776666",
      phoneNumber: "5511977776666",
      contactName: "Ana Clara Lima",
      lastMessageText: "Muito obrigado, sanou todas as minhas dúvidas! 😊",
      lastMessageTime: new Date(Date.now() - 1800000).toISOString(),
      status: "resolved",
      aiEnabled: true,
      unreadCount: 0,
      createdAt: new Date(Date.now() - 86400000 * 2).toISOString()
    }
  ] as any[],
  messages: {
    "5511999998888": [
      { id: "m1", chatId: "5511999998888", sender: "client", text: "Olá! Boa tarde.", timestamp: new Date(Date.now() - 3600000 * 2 - 300000).toISOString(), status: "received" },
      { id: "m2", chatId: "5511999998888", sender: "ai", text: "Olá! Boa tarde. Como posso te ajudar hoje? 😊", timestamp: new Date(Date.now() - 3600000 * 2 - 280000).toISOString(), status: "sent" },
      { id: "m3", chatId: "5511999998888", sender: "client", text: "Gostaria de saber o horário de funcionamento de vocês.", timestamp: new Date(Date.now() - 3600000 * 2).toISOString(), status: "received" }
    ],
    "5521988887777": [
      { id: "m4", chatId: "5521988887777", sender: "client", text: "Oi, estou com problemas no meu plano.", timestamp: new Date(Date.now() - 3600000 - 600000).toISOString(), status: "received" },
      { id: "m5", chatId: "5521988887777", sender: "ai", text: "Olá! Lamento por isso. Qual seria a dificuldade com o seu plano para que eu possa ajudar?", timestamp: new Date(Date.now() - 3600000 - 580000).toISOString(), status: "sent" },
      { id: "m6", chatId: "5521988887777", sender: "client", text: "Preciso de suporte humano, meu boleto veio com valor errado.", timestamp: new Date(Date.now() - 3600000).toISOString(), status: "received" }
    ],
    "5511977776666": [
      { id: "m7", chatId: "5511977776666", sender: "client", text: "Vocês atendem de sábado?", timestamp: new Date(Date.now() - 1800000 - 400000).toISOString(), status: "received" },
      { id: "m8", chatId: "5511977776666", sender: "ai", text: "Olá! Sim, atendemos aos sábados das 09:00 às 13:00. Deseja agendar algo?", timestamp: new Date(Date.now() - 1800000 - 380000).toISOString(), status: "sent" },
      { id: "m9", chatId: "5511977776666", sender: "client", text: "Muito obrigado, sanou todas as minhas dúvidas! 😊", timestamp: new Date(Date.now() - 1800000).toISOString(), status: "received" }
    ]
  } as Record<string, any[]>,
  metrics: [
    { id: "m_d1", date: "2026-06-26", totalIncoming: 45, aiResponses: 38, humanInterventions: 7, avgResponseTime: 4.2, satisfactionRate: 94 },
    { id: "m_d2", date: "2026-06-27", totalIncoming: 52, aiResponses: 44, humanInterventions: 8, avgResponseTime: 3.9, satisfactionRate: 96 },
    { id: "m_d3", date: "2026-06-28", totalIncoming: 30, aiResponses: 27, humanInterventions: 3, avgResponseTime: 5.1, satisfactionRate: 92 },
    { id: "m_d4", date: "2026-06-29", totalIncoming: 68, aiResponses: 58, humanInterventions: 10, avgResponseTime: 3.5, satisfactionRate: 95 },
    { id: "m_d5", date: "2026-06-30", totalIncoming: 75, aiResponses: 62, humanInterventions: 13, avgResponseTime: 3.8, satisfactionRate: 97 },
    { id: "m_d6", date: "2026-07-01", totalIncoming: 88, aiResponses: 74, humanInterventions: 14, avgResponseTime: 3.2, satisfactionRate: 98 },
    { id: "m_d7", date: "2026-07-02", totalIncoming: 42, aiResponses: 35, humanInterventions: 7, avgResponseTime: 3.4, satisfactionRate: 96 }
  ] as any[],
  attendants: [] as any[]
};

try {
  const firebaseConfigPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (fs.existsSync(firebaseConfigPath)) {
    const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, "utf-8"));
    admin.initializeApp({
      projectId: firebaseConfig.projectId,
    });
    db = getFirestore(firebaseConfig.firestoreDatabaseId);
    console.log("Firebase Admin initialized successfully with database id:", firebaseConfig.firestoreDatabaseId);
  } else {
    console.warn("firebase-applet-config.json not found. Falling back to local storage.");
    useLocalFallback = true;
  }
} catch (error) {
  console.error("Failed to initialize Firebase Admin SDK:", error);
  useLocalFallback = true;
}

// Helper to interact with settings
async function getSettingsDoc() {
  if (useLocalFallback || !db) return localDB.settings;
  try {
    const settingsRef = db.doc("settings/default");
    const settingsSnap = await settingsRef.get();
    if (settingsSnap.exists) {
      return settingsSnap.data();
    } else {
      // Seed default settings in firestore
      await settingsRef.set(localDB.settings);
      return localDB.settings;
    }
  } catch (error) {
    console.error("Error reading settings from Firestore:", error);
    return localDB.settings;
  }
}

async function updateSettingsDoc(newSettings: any) {
  if (useLocalFallback || !db) {
    localDB.settings = { ...localDB.settings, ...newSettings, updatedAt: new Date().toISOString() };
    return localDB.settings;
  }
  try {
    const settingsRef = db.doc("settings/default");
    const data = { ...newSettings, updatedAt: new Date().toISOString() };
    await settingsRef.set(data, { merge: true });
    return data;
  } catch (error) {
    console.error("Error updating settings in Firestore:", error);
    localDB.settings = { ...localDB.settings, ...newSettings, updatedAt: new Date().toISOString() };
    return localDB.settings;
  }
}

// Helper for Chats
async function getAllChats() {
  if (useLocalFallback || !db) {
    // Sort localDB chats by lastMessageTime descending
    return [...localDB.chats].sort((a, b) => new Date(b.lastMessageTime).getTime() - new Date(a.lastMessageTime).getTime());
  }
  try {
    const chatsRef = db.collection("chats");
    const snap = await chatsRef.get();
    const chats: any[] = [];
    snap.forEach((doc) => {
      chats.push({ id: doc.id, ...doc.data() });
    });
    if (chats.length === 0) {
      // Seed default chats
      for (const chat of localDB.chats) {
        await db.doc(`chats/${chat.id}`).set(chat);
      }
      return localDB.chats;
    }
    return chats.sort((a, b) => new Date(b.lastMessageTime).getTime() - new Date(a.lastMessageTime).getTime());
  } catch (error) {
    console.error("Error fetching chats from Firestore:", error);
    return [...localDB.chats].sort((a, b) => new Date(b.lastMessageTime).getTime() - new Date(a.lastMessageTime).getTime());
  }
}

async function updateChatDoc(chatId: string, updates: any) {
  if (useLocalFallback || !db) {
    const chatIndex = localDB.chats.findIndex(c => c.id === chatId);
    if (chatIndex > -1) {
      localDB.chats[chatIndex] = { ...localDB.chats[chatIndex], ...updates };
      return localDB.chats[chatIndex];
    }
    return null;
  }
  try {
    const chatRef = db.doc(`chats/${chatId}`);
    await chatRef.set(updates, { merge: true });
    const updatedSnap = await chatRef.get();
    return { id: chatId, ...updatedSnap.data() };
  } catch (error) {
    console.error("Error updating chat:", error);
    return null;
  }
}

// Helper for Messages
async function getChatMessages(chatId: string) {
  if (useLocalFallback || !db) {
    return localDB.messages[chatId] || [];
  }
  try {
    const messagesRef = db.collection(`chats/${chatId}/messages`);
    const snap = await messagesRef.get();
    const messages: any[] = [];
    snap.forEach((doc) => {
      messages.push({ id: doc.id, ...doc.data() });
    });
    if (messages.length === 0 && localDB.messages[chatId]) {
      // Seed messages for this chat
      for (const msg of localDB.messages[chatId]) {
        await db.doc(`chats/${chatId}/messages/${msg.id}`).set(msg);
      }
      return localDB.messages[chatId];
    }
    return messages.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  } catch (error) {
    console.error(`Error getting messages for chat ${chatId}:`, error);
    return localDB.messages[chatId] || [];
  }
}

async function addMessageDoc(chatId: string, message: { sender: string; text: string; status: string }) {
  const newMsg = {
    id: "msg_" + Math.random().toString(36).substring(2, 11),
    chatId,
    sender: message.sender,
    text: message.text,
    timestamp: new Date().toISOString(),
    status: message.status
  };

  // Update last message in the chat
  const chatUpdate = {
    lastMessageText: message.text,
    lastMessageTime: newMsg.timestamp,
    unreadCount: message.sender === "client" ? 1 : 0
  };

  if (useLocalFallback || !db) {
    if (!localDB.messages[chatId]) {
      localDB.messages[chatId] = [];
    }
    localDB.messages[chatId].push(newMsg);

    const chatIndex = localDB.chats.findIndex(c => c.id === chatId);
    if (chatIndex > -1) {
      localDB.chats[chatIndex] = { ...localDB.chats[chatIndex], ...chatUpdate };
    } else {
      // Create a new simulated chat if it doesn't exist
      localDB.chats.push({
        id: chatId,
        phoneNumber: chatId,
        contactName: `Contato +${chatId}`,
        lastMessageText: message.text,
        lastMessageTime: newMsg.timestamp,
        status: "active",
        aiEnabled: true,
        unreadCount: 1,
        createdAt: new Date().toISOString()
      });
    }
    return newMsg;
  }

  try {
    // Check if chat exists in Firebase, if not create it
    const chatRef = db.doc(`chats/${chatId}`);
    const chatSnap = await chatRef.get();
    if (!chatSnap.exists) {
      await chatRef.set({
        id: chatId,
        phoneNumber: chatId,
        contactName: `Contato +${chatId}`,
        lastMessageText: message.text,
        lastMessageTime: newMsg.timestamp,
        status: "active",
        aiEnabled: true,
        unreadCount: 1,
        createdAt: new Date().toISOString()
      });
    } else {
      await chatRef.set(chatUpdate, { merge: true });
    }

    const msgRef = db.doc(`chats/${chatId}/messages/${newMsg.id}`);
    await msgRef.set(newMsg);
    return newMsg;
  } catch (error) {
    console.error("Error logging message to Firestore:", error);
    return newMsg;
  }
}

// Helpers for Attendants
async function getAllAttendants() {
  if (useLocalFallback || !db) {
    return localDB.attendants || [];
  }
  try {
    const collRef = db.collection("attendants");
    const snap = await collRef.get();
    const result: any[] = [];
    snap.forEach((docSnap) => {
      result.push({ id: docSnap.id, ...docSnap.data() });
    });
    return result;
  } catch (error) {
    console.error("Error reading attendants:", error);
    return localDB.attendants || [];
  }
}

async function saveAttendant(id: string, data: any) {
  if (useLocalFallback || !db) {
    if (!localDB.attendants) localDB.attendants = [];
    const idx = localDB.attendants.findIndex((a: any) => a.id === id);
    if (idx > -1) {
      localDB.attendants[idx] = { ...localDB.attendants[idx], ...data };
    } else {
      localDB.attendants.push({ id, ...data });
    }
    return { id, ...data };
  }
  try {
    const docRef = db.doc(`attendants/${id}`);
    await docRef.set(data, { merge: true });
    return { id, ...data };
  } catch (error) {
    console.error("Error saving attendant:", error);
    return { id, ...data };
  }
}

async function deleteAttendantDoc(id: string) {
  if (useLocalFallback || !db) {
    if (!localDB.attendants) localDB.attendants = [];
    localDB.attendants = localDB.attendants.filter((a: any) => a.id !== id);
    return true;
  }
  try {
    await db.doc(`attendants/${id}`).delete();
    return true;
  } catch (error) {
    console.error("Error deleting attendant:", error);
    return false;
  }
}

// Helper for Metrics
async function getMetrics() {
  if (useLocalFallback || !db) {
    return localDB.metrics;
  }
  try {
    const metricsRef = db.collection("metrics");
    const snap = await metricsRef.get();
    const metrics: any[] = [];
    snap.forEach((doc) => {
      metrics.push({ id: doc.id, ...doc.data() });
    });
    if (metrics.length === 0) {
      for (const m of localDB.metrics) {
        await db.doc(`metrics/${m.id}`).set(m);
      }
      return localDB.metrics;
    }
    return metrics.sort((a, b) => a.date.localeCompare(b.date));
  } catch (error) {
    console.error("Error reading metrics:", error);
    return localDB.metrics;
  }
}

async function updateTodayMetrics(incrementType: "incoming" | "ai" | "human") {
  const today = new Date().toISOString().split('T')[0];
  const metricId = `metric_${today}`;

  if (useLocalFallback || !db) {
    let todayMetric = localDB.metrics.find(m => m.date === today);
    if (!todayMetric) {
      todayMetric = {
        id: metricId,
        date: today,
        totalIncoming: 0,
        aiResponses: 0,
        humanInterventions: 0,
        avgResponseTime: 3.5,
        satisfactionRate: 95
      };
      localDB.metrics.push(todayMetric);
    }
    if (incrementType === "incoming") todayMetric.totalIncoming += 1;
    if (incrementType === "ai") todayMetric.aiResponses += 1;
    if (incrementType === "human") todayMetric.humanInterventions += 1;
    return;
  }

  try {
    const metricRef = db.doc(`metrics/${metricId}`);
    const metricSnap = await metricRef.get();
    let data: any = {
      id: metricId,
      date: today,
      totalIncoming: 0,
      aiResponses: 0,
      humanInterventions: 0,
      avgResponseTime: 3.5,
      satisfactionRate: 95
    };
    if (metricSnap.exists) {
      data = metricSnap.data();
    }
    if (incrementType === "incoming") data.totalIncoming = (data.totalIncoming || 0) + 1;
    if (incrementType === "ai") data.aiResponses = (data.aiResponses || 0) + 1;
    if (incrementType === "human") data.humanInterventions = (data.humanInterventions || 0) + 1;

    await metricRef.set(data);
  } catch (error) {
    console.error("Error updating today metrics in Firestore:", error);
  }
}


// --- GEMINI AI INTEGRATION ---
let ai: GoogleGenAI | null = null;
const geminiApiKey = process.env.GEMINI_API_KEY;

if (geminiApiKey) {
  try {
    ai = new GoogleGenAI({ apiKey: geminiApiKey });
    console.log("Gemini API initialized successfully.");
  } catch (e) {
    console.error("Failed to initialize Gemini API Client:", e);
  }
} else {
  console.warn("GEMINI_API_KEY is missing from environment. AI capabilities will be simulated locally.");
}

async function generateAIResponse(history: any[], systemPrompt: string, newMsgText: string) {
  if (!ai) {
    // Dynamic Simulated Response in case API key is not present
    return `[Simulado] Olá! Sou o assistente inteligente da empresa. Entendi sua dúvida sobre: "${newMsgText}". Como posso te ajudar melhor?`;
  }

  try {
    // Format conversation history for Gemini context
    const contextHistory = history.map(msg => {
      const senderName = msg.sender === "client" ? "Cliente" : msg.sender === "ai" ? "Assistente Inteligente (Você)" : "Atendente Humano";
      return `${senderName}: ${msg.text}`;
    }).join("\n");

    const promptText = `Você é o assistente de atendimento automático do WhatsApp de uma empresa.
Aqui estão as suas configurações e diretrizes de atendimento:
=== INSTRUÇÕES DO ADMINISTRADOR ===
${systemPrompt}
=== FIM DAS INSTRUÇÕES ===

Abaixo está o histórico recente de mensagens dessa conversa para te dar contexto. Lembre-se de responder APENAS a última mensagem do cliente levando em conta o histórico anterior. Não repita mensagens antigas.

=== HISTÓRICO DA CONVERSA ===
${contextHistory}
Cliente: ${newMsgText}
=== FIM DO HISTÓRICO ===

Responda agora ao Cliente de maneira natural, cordial, empática e muito direta. Não adicione prefixos como "Assistente Inteligente:" ou "Resposta:". Responda diretamente ao cliente.`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: promptText,
    });

    return response.text?.trim() || "Desculpe, não consegui processar sua mensagem agora. Pode repetir?";
  } catch (error) {
    console.error("Error compiling prompt or calling Gemini API:", error);
    return "Olá! No momento estamos com uma oscilação técnica em nosso assistente de IA. Logo um atendente humano irá te responder.";
  }
}


// --- REST API ENDPOINTS ---

// GET settings
app.get("/api/settings", async (req, res) => {
  const settings = await getSettingsDoc();
  res.json(settings);
});

// POST settings
app.post("/api/settings", async (req, res) => {
  const { systemPrompt, autoResponseDelay, isActive } = req.body;
  const updated = await updateSettingsDoc({ systemPrompt, autoResponseDelay, isActive });
  res.json(updated);
});

// GET chats list
app.get("/api/chats", async (req, res) => {
  const chats = await getAllChats();
  res.json(chats);
});

// POST update chat status or aiToggle
app.post("/api/chats/:chatId", async (req, res) => {
  const { chatId } = req.params;
  const { status, aiEnabled, unreadCount } = req.body;
  const updates: any = {};
  if (status !== undefined) updates.status = status;
  if (aiEnabled !== undefined) updates.aiEnabled = aiEnabled;
  if (unreadCount !== undefined) updates.unreadCount = unreadCount;

  const updatedChat = await updateChatDoc(chatId, updates);
  if (updatedChat) {
    res.json(updatedChat);
  } else {
    res.status(404).json({ error: "Chat not found" });
  }
});

// GET messages of specific chat
app.get("/api/chats/:chatId/messages", async (req, res) => {
  const { chatId } = req.params;
  const messages = await getChatMessages(chatId);
  // Reset unread counts
  await updateChatDoc(chatId, { unreadCount: 0 });
  res.json(messages);
});

// POST manual human message (Takeover reply)
app.post("/api/chats/:chatId/messages", async (req, res) => {
  const { chatId } = req.params;
  const { text, sender } = req.body; // sender should be "agent" for admin
  
  if (!text) {
    return res.status(400).json({ error: "Text is required" });
  }

  const message = await addMessageDoc(chatId, {
    sender: sender || "agent",
    text,
    status: "sent"
  });

  // Since human intervened, we increment metrics
  await updateTodayMetrics("human");

  res.json(message);
});

// POST chat simulation (Client sending message inside sandbox)
app.post("/api/chat-simulation", async (req, res) => {
  const { chatId, text, contactName } = req.body;

  if (!chatId || !text) {
    return res.status(400).json({ error: "chatId and text are required" });
  }

  // 1. Log client message
  const clientMsg = await addMessageDoc(chatId, {
    sender: "client",
    text,
    status: "received"
  });

  await updateTodayMetrics("incoming");

  // Get agent settings
  const settings = await getSettingsDoc();

  // If AI agent is active globally AND active for this chat, trigger automated response
  let aiMsg = null;
  const chatInfo = (await getAllChats()).find(c => c.id === chatId);
  const isAiActiveForChat = chatInfo ? chatInfo.aiEnabled : true;

  if (settings.isActive && isAiActiveForChat) {
    // Fetch recent message history to give context to Gemini
    const history = await getChatMessages(chatId);
    
    // Generate Gemini content
    const responseText = await generateAIResponse(history.slice(0, -1), settings.systemPrompt, text);

    // Save AI response message
    aiMsg = await addMessageDoc(chatId, {
      sender: "ai",
      text: responseText,
      status: "sent"
    });

    // Reset unread count since AI responded instantly
    await updateChatDoc(chatId, { unreadCount: 0 });
    await updateTodayMetrics("ai");
  }

  res.json({
    clientMessage: clientMsg,
    aiMessage: aiMsg,
    aiTriggered: !!aiMsg
  });
});

// POST Chrome Extension connection & real WhatsApp Web automated responses
app.post("/api/extension/message", async (req, res) => {
  const { phoneNumber, contactName, text } = req.body;

  if (!phoneNumber || !text) {
    return res.status(400).json({ error: "phoneNumber and text are required" });
  }

  const chatId = phoneNumber.replace(/\D/g, "") || "unknown_chat";
  const name = contactName || `WhatsApp Contact +${chatId}`;

  // Log client message in Firestore
  const clientMsg = await addMessageDoc(chatId, {
    sender: "client",
    text,
    status: "received"
  });
  
  // Update name if default is used
  await updateChatDoc(chatId, { contactName: name });
  await updateTodayMetrics("incoming");

  // Fetch current setting
  const settings = await getSettingsDoc();
  const chatsList = await getAllChats();
  const currentChat = chatsList.find(c => c.id === chatId);
  const isAiActiveForChat = currentChat ? currentChat.aiEnabled : true;

  let aiResponseText = "";
  let aiMsg = null;

  if (settings.isActive && isAiActiveForChat) {
    // Fetch conversation history for context
    const history = await getChatMessages(chatId);
    
    // Generate reply via Gemini
    aiResponseText = await generateAIResponse(history.slice(0, -1), settings.systemPrompt, text);

    // Log AI reply
    aiMsg = await addMessageDoc(chatId, {
      sender: "ai",
      text: aiResponseText,
      status: "sent"
    });

    // Reset unread since AI handled it
    await updateChatDoc(chatId, { unreadCount: 0 });
    await updateTodayMetrics("ai");
  }

  res.json({
    success: true,
    aiResponded: !!aiMsg,
    responseText: aiResponseText,
    delay: settings.autoResponseDelay || 3
  });
});

// GET performance metrics
app.get("/api/metrics", async (req, res) => {
  const metrics = await getMetrics();
  res.json(metrics);
});

// GET Firebase config for frontend initializing Auth
app.get("/api/firebase-config", (req, res) => {
  try {
    const firebaseConfigPath = path.join(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(firebaseConfigPath)) {
      const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, "utf-8"));
      res.json(firebaseConfig);
    } else {
      res.json({
        apiKey: "dummy-api-key",
        authDomain: "dummy-auth-domain.firebaseapp.com",
        projectId: "dummy-project-id",
        storageBucket: "dummy-storage-bucket.appspot.com",
        messagingSenderId: "123456789",
        appId: "1:123456789:web:abcdef"
      });
    }
  } catch (error) {
    res.status(500).json({ error: "Failed to read Firebase config" });
  }
});

// GET attendants list
app.get("/api/attendants", async (req, res) => {
  try {
    const list = await getAllAttendants();
    res.json(list);
  } catch (error) {
    res.status(500).json({ error: "Failed to list attendants" });
  }
});

// POST pre-register/add an attendant
app.post("/api/attendants", async (req, res) => {
  const { name, email, role, status } = req.body;
  if (!email) {
    return res.status(400).json({ error: "Email is required" });
  }
  try {
    const id = email.replace(/\./g, "_");
    const newAtt = {
      uid: "",
      name: name || "Novo Atendente",
      email,
      photoURL: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=100",
      role: role || "Atendente",
      status: status || "Ativo",
      createdAt: new Date().toISOString()
    };
    const record = await saveAttendant(id, newAtt);
    res.json(record);
  } catch (error) {
    res.status(500).json({ error: "Failed to create attendant" });
  }
});

// POST login/register an attendant via Google Auth
app.post("/api/attendants/login", async (req, res) => {
  const { uid, email, name, photoURL } = req.body;
  if (!email) {
    return res.status(400).json({ error: "Email is required" });
  }

  try {
    const list = await getAllAttendants();
    // 1. If attendants list is empty, first user is Administrator
    if (list.length === 0) {
      const firstAdmin = {
        uid: uid || "uid_" + Math.random().toString(36).substring(2, 11),
        name: name || "Administrador",
        email,
        photoURL: photoURL || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=100",
        role: "Administrador",
        status: "Ativo",
        createdAt: new Date().toISOString()
      };
      const record = await saveAttendant(email.replace(/\./g, "_"), firstAdmin);
      return res.json(record);
    }

    // 2. Check if user already exists
    const existing = list.find(a => a.email.toLowerCase() === email.toLowerCase());

    if (existing) {
      if (existing.status === "Inativo") {
        return res.status(403).json({ error: "user_inactive" });
      }
      
      const updated = {
        ...existing,
        uid: uid || existing.uid,
        name: name || existing.name,
        photoURL: photoURL || existing.photoURL,
        updatedAt: new Date().toISOString()
      };
      const record = await saveAttendant(existing.id, updated);
      return res.json(record);
    }

    // 3. Register as a new active attendant
    const newAttendant = {
      uid: uid || "uid_" + Math.random().toString(36).substring(2, 11),
      name: name || "Atendente",
      email,
      photoURL: photoURL || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=100",
      role: "Atendente",
      status: "Ativo",
      createdAt: new Date().toISOString()
    };
    const record = await saveAttendant(email.replace(/\./g, "_"), newAttendant);
    return res.json(record);
  } catch (error) {
    console.error("Error in login route:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// PUT update attendant
app.put("/api/attendants/:id", async (req, res) => {
  const { id } = req.params;
  const { name, role, status } = req.body;
  try {
    const list = await getAllAttendants();
    const existing = list.find(a => a.id === id);
    if (!existing) {
      return res.status(404).json({ error: "Attendant not found" });
    }
    const updated = {
      ...existing,
      name: name !== undefined ? name : existing.name,
      role: role !== undefined ? role : existing.role,
      status: status !== undefined ? status : existing.status,
      updatedAt: new Date().toISOString()
    };
    const record = await saveAttendant(id, updated);
    res.json(record);
  } catch (error) {
    res.status(500).json({ error: "Failed to update attendant" });
  }
});

// DELETE attendant
app.delete("/api/attendants/:id", async (req, res) => {
  const { id } = req.params;
  try {
    await deleteAttendantDoc(id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Failed to delete attendant" });
  }
});

// GET download logs/reports CSV
app.get("/api/reports/download", async (req, res) => {
  try {
    const chats = await getAllChats();
    let csvContent = "\uFEFF"; // UTF-8 BOM
    csvContent += "ID do Atendimento;Nome do Contato;Telefone;Status;IA Ativa;Ultima Mensagem;Horario Ultima Mensagem\n";

    chats.forEach(chat => {
      csvContent += `"${chat.id}";"${chat.contactName?.replace(/"/g, '""')}";"${chat.phoneNumber}";"${chat.status}";"${chat.aiEnabled ? 'Sim' : 'Não'}";"${chat.lastMessageText?.replace(/"/g, '""').replace(/\n/g, ' ')}";"${chat.lastMessageTime}"\n`;
    });

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=relatorio_atendimentos_whatsapp_ai.csv");
    res.status(200).send(csvContent);
  } catch (error) {
    console.error("Failed to generate CSV report:", error);
    res.status(500).send("Internal Server Error generating report.");
  }
});

// GET chrome extension zipped package code view helper
// We will return a precompiled Chrome Extension config in JSON for easy downloading/building in UI!
app.get("/api/extension/source", (req, res) => {
  const manifest = {
    "manifest_version": 3,
    "name": "WhatsApp AI Agent Bridge",
    "version": "1.0.0",
    "description": "Chrome Extension that bridges WhatsApp Web with your custom Gemini AI agent and Firestore dashboard.",
    "permissions": [
      "storage"
    ],
    "host_permissions": [
      "https://web.whatsapp.com/*",
      "http://localhost:3000/*",
      `${req.protocol}://${req.get('host')}/*`
    ],
    "content_scripts": [
      {
        "matches": [
          "https://web.whatsapp.com/"
        ],
        "js": [
          "content.js"
        ],
        "run_at": "document_idle"
      }
    ],
    "action": {
      "default_popup": "popup.html"
    }
  };

  const contentJs = `/**
 * WhatsApp Web AI Agent Bridge
 * Injeta-se no WhatsApp Web, escuta novas mensagens e responde automaticamente via API do painel.
 */

// URL base do seu painel administrativo da IA
const BACKEND_URL = "${req.protocol}://${req.get('host')}";

console.log("%c🤖 WhatsApp Web AI Agent ativado!", "color: #10B981; font-size: 16px; font-weight: bold;");

// Inicializa ou recupera estado do Chrome Storage
let extensionActive = true;
chrome.storage?.local.get(["active"], (result) => {
  if (result.active !== undefined) {
    extensionActive = result.active;
  }
});

// Monitora alterações nas configurações
chrome.storage?.onChanged.addListener((changes) => {
  if (changes.active) {
    extensionActive = changes.active.newValue;
    console.log("🤖 IA ativada globalmente no ramal:", extensionActive);
  }
});

// Cache para evitar processar a mesma mensagem multiplas vezes
const processedMessages = new Set();

// Função principal de escuta do DOM
function startObserver() {
  const observer = new MutationObserver((mutations) => {
    if (!extensionActive) return;

    for (const mutation of mutations) {
      if (mutation.addedNodes && mutation.addedNodes.length > 0) {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const el = node as HTMLElement;
            
            // Procura por blocos de mensagens recebidas no WhatsApp Web
            // Procurando classes comuns de mensagens ou balões de texto (message-in)
            const messageIn = el.querySelector('.message-in') || (el.classList.contains('message-in') ? el : null);
            if (messageIn) {
              handleNewMessageElement(messageIn as HTMLElement);
            }
          }
        });
      }
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
  
  console.log("🤖 WhatsApp DOM Observer inicializado com sucesso.");
}

// Analisa e extrai dados do elemento da mensagem
async function handleNewMessageElement(messageEl: HTMLElement) {
  try {
    // 1. Extrai o texto da mensagem
    const textEl = messageEl.querySelector('.selectable-text span');
    if (!textEl) return;
    const messageText = textEl.textContent?.trim();
    if (!messageText) return;

    // 2. Cria uma chave única para evitar loop de processamento
    const timeEl = messageEl.querySelector('.copyable-text');
    let messageId = messageText;
    if (timeEl) {
      const dataInfo = timeEl.getAttribute('data-pre-plain-text');
      if (dataInfo) messageId += "_" + dataInfo; // e.g. [14:32, 02/07/2026] Cliente
    }

    if (processedMessages.has(messageId)) return;
    processedMessages.add(messageId);

    // Evita acumular infinitamente em memória
    if (processedMessages.size > 1000) {
      processedMessages.clear();
    }

    console.log("🤖 Nova mensagem recebida do cliente:", messageText);

    // 3. Identifica o contato ativo
    // No WhatsApp Web, quando a conversa está aberta, o cabeçalho exibe o nome do contato
    const headerEl = document.querySelector('header #main');
    if (!headerEl) return;
    
    const contactNameEl = headerEl.querySelector('span[dir="auto"]');
    const contactName = contactNameEl?.textContent?.trim() || "Cliente WhatsApp";

    // O telefone nem sempre é exposto facilmente no DOM, usamos o nome ou ID do DOM como identificador único
    const activeChatEl = document.querySelector('div[role="region"][aria-label="Lista de conversas"] div[aria-selected="true"]');
    let phoneNumber = contactName;
    if (activeChatEl) {
      // Tenta ler o ID ou telefone do atributo de dados ou do DOM
      const key = activeChatEl.getAttribute('data-testid') || activeChatEl.getAttribute('key') || contactName;
      phoneNumber = key.replace(/\\D/g, "") || contactName;
    }

    // 4. Envia para o nosso servidor Express backend processar
    const response = await fetch(\`\${BACKEND_URL}/api/extension/message\`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phoneNumber,
        contactName,
        text: messageText
      })
    });

    const data = await response.json();

    if (data.success && data.aiResponded && data.responseText) {
      console.log(\`🤖 IA gerou resposta: "\${data.responseText}". Aguardando delay de \${data.delay}s...\`);
      
      // Simula digitação / delay natural de resposta
      setTimeout(() => {
        sendWhatsAppMessage(data.responseText);
      }, data.delay * 1000);
    }
  } catch (err) {
    console.error("Erro ao processar mensagem recebida:", err);
  }
}

// Digita e clica em enviar no WhatsApp Web
function sendWhatsAppMessage(text: string) {
  try {
    const chatInput = document.querySelector('div[contenteditable="true"][data-tab="10"]') as HTMLElement 
                      || document.querySelector('footer div[contenteditable="true"]') as HTMLElement;
                      
    if (!chatInput) {
      console.warn("🤖 Caixa de entrada de texto do WhatsApp Web não encontrada.");
      return;
    }

    chatInput.focus();
    
    // Insere o texto de forma limpa simulando digitação
    document.execCommand('insertText', false, text);
    
    // Dispara eventos de alteração de texto no React do WhatsApp
    const inputEvent = new Event('input', { bubbles: true });
    chatInput.dispatchEvent(inputEvent);

    // Aguarda um pequeno momento para habilitar o botão de enviar e clica
    setTimeout(() => {
      const sendBtn = document.querySelector('button span[data-icon="send"]') as HTMLElement
                      || document.querySelector('footer button') as HTMLElement;
                      
      if (sendBtn) {
        sendBtn.click();
        console.log("🤖 Resposta automática enviada com sucesso!");
      } else {
        // Fallback: pressiona enter no input
        const enterEvent = new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          bubbles: true
        });
        chatInput.dispatchEvent(enterEvent);
        console.log("🤖 Resposta automática disparada via tecla Enter!");
      }
    }, 200);

  } catch (error) {
    console.error("Erro ao injetar e enviar resposta:", error);
  }
}

// Inicia escuta quando a página carrega completamente
if (document.readyState === "complete" || document.readyState === "interactive") {
  setTimeout(startObserver, 5000);
} else {
  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(startObserver, 5000);
  });
}
`;

  const popupHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body {
      width: 780px;
      height: 580px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      margin: 0;
      padding: 0;
      background-color: #f8fafc;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .top-bar {
      background-color: #ffffff;
      border-bottom: 1px solid #f1f5f9;
      padding: 10px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      box-shadow: 0 1px 2px rgba(0,0,0,0.03);
      z-index: 10;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .logo {
      font-size: 20px;
    }
    .title {
      font-size: 13px;
      font-weight: 700;
      color: #0f172a;
      margin: 0;
    }
    .subtitle {
      font-size: 10px;
      color: #64748b;
      margin: 0;
    }
    .controls {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .status-container {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: #64748b;
    }
    .badge {
      font-size: 10px;
      padding: 2px 8px;
      border-radius: 12px;
      font-weight: 600;
    }
    .badge-active {
      background-color: #d1fae5;
      color: #065f46;
    }
    .badge-inactive {
      background-color: #fee2e2;
      color: #991b1b;
    }
    .btn {
      padding: 6px 12px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      border: none;
      transition: all 0.2s;
    }
    .btn-toggle {
      background-color: #ef4444;
      color: white;
    }
    .btn-toggle:hover {
      background-color: #dc2626;
    }
    .btn-toggle.inactive {
      background-color: #10b981;
    }
    .btn-toggle.inactive:hover {
      background-color: #059669;
    }
    .btn-link {
      background-color: #f1f5f9;
      color: #334155;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      border: 1px solid #e2e8f0;
    }
    .btn-link:hover {
      background-color: #e2e8f0;
    }
    .iframe-container {
      flex: 1;
      width: 100%;
      height: 100%;
      position: relative;
    }
    iframe {
      width: 100%;
      height: 100%;
      border: none;
    }
  </style>
</head>
<body>
  <div class="top-bar">
    <div class="brand">
      <span class="logo">🤖</span>
      <div>
        <h2 class="title">WhatsApp AI Agent Extension</h2>
        <p class="subtitle">Modo Controle Integrado</p>
      </div>
    </div>

    <div class="controls">
      <div class="status-container">
        <span>IA Ponte:</span>
        <span id="status-badge" class="badge badge-active">Ativo</span>
      </div>
      <button id="toggle-btn" class="btn btn-toggle">Desativar Automação</button>
      <a href="${req.protocol}://${req.get('host')}" target="_blank" class="btn btn-link">
        <span>Abrir em Guia Cheia ↗</span>
      </a>
    </div>
  </div>

  <div class="iframe-container">
    <iframe src="${req.protocol}://${req.get('host')}?embed=true" id="app-iframe"></iframe>
  </div>

  <script src="popup.js"></script>
</body>
</html>
`;

  const popupJs = `// Gerencia popup da extensão
document.addEventListener("DOMContentLoaded", () => {
  const statusBadge = document.getElementById("status-badge");
  const toggleBtn = document.getElementById("toggle-btn");

  let active = true;

  // Recupera estado salvo
  chrome.storage?.local.get(["active"], (result) => {
    if (result.active !== undefined) {
      active = result.active;
      updateUI();
    }
  });

  toggleBtn.addEventListener("click", () => {
    active = !active;
    chrome.storage?.local.set({ active }, () => {
      updateUI();
    });
  });

  function updateUI() {
    if (active) {
      statusBadge.textContent = "Ativo";
      statusBadge.className = "badge badge-active";
      toggleBtn.textContent = "Desativar Automação";
      toggleBtn.style.backgroundColor = "#ef4444";
    } else {
      statusBadge.textContent = "Inativo";
      statusBadge.className = "badge badge-inactive";
      toggleBtn.textContent = "Ativar Automação";
      toggleBtn.style.backgroundColor = "#10b981";
    }
  }
});
`;

  res.json({
    manifest: JSON.stringify(manifest, null, 2),
    contentJs,
    popupHtml,
    popupJs
  });
});


// --- VITE MIDDLEWARE CONFIGURATION ---
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
  });
}

startServer();
