import express from "express";
import { createServer as createViteServer } from "vite";
import helmet from "helmet";
import { GoogleGenAI } from "@google/genai";
import path from "path";
import { fileURLToPath } from "url";

import { Resend } from "resend";
import { configFromEnv, createSearchRouter, syncRecord } from "./src/server/searchApi";
import { createAccountRouter } from "./src/server/accountApi";
import { createComplaintsRouter } from "./src/server/complaintsApi";
import { createActionsRouter } from "./src/server/actionsApi";
import { linkPreview } from "./src/server/linkPreview";
import { firestoreDeps } from "./src/server/firestoreDeps";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  // Cloud Run / most PaaS providers inject PORT. Default to 3000 for local dev.
  const PORT = parseInt(process.env.PORT || "3000", 10);

  const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

  // Trust the Cloud Run / load-balancer proxy so req.protocol and req.get("host")
  // reflect the original https URL the client used (needed for OAuth redirect URIs).
  app.set("trust proxy", true);

  // No cross-site access: only our own pages call this API.
  app.use(express.json({ limit: "50kb" }));

  // Use a more relaxed helmet config for dev/iframe compatibility
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      // helmet's default COOP ("same-origin") cuts the link between the page and
      // the Google sign-in popup, so Firebase reports auth/popup-closed-by-user.
      crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    })
  );

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Search. Off until the three TYPESENSE_ settings exist (docs/SEARCH_SETUP.md).
  const searchConfig = configFromEnv();
  const projectId = process.env.VITE_FIREBASE_TARGET === "staging" ? "tankonomics-staging" : "tankonomics";
  const deps = firestoreDeps(projectId);
  app.use("/api/search", createSearchRouter(searchConfig, deps));
  console.log(`Search: ${searchConfig ? "Typesense" : "not set up, using the old search"}`);

  // Alerts, survey votes, claims, AI help and link previews. Every call needs
  // a signed-in, approved member (docs/SECURITY_FIXES.md).
  const from = process.env.MAIL_FROM || "Tankonomics <onboarding@resend.dev>";
  const gemini = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;
  const sendEmail = resend && (async (to: string, subject: string, text: string) => {
    const { error } = await resend.emails.send({ from, to: [to], subject, text });
    if (error) throw new Error(error.message);
  });
  // A member's own data: download it, or delete the account (docs/ACCOUNT_CONTROLS.md).
  const syncSearch = searchConfig && (async (collection: string, id: string) => { await syncRecord(searchConfig, deps, collection, id); });
  app.use("/api/account", createAccountRouter({ ...deps, sendEmail, syncSearch }));
  // Complaints, removals and their deadlines (docs/COMPLAINTS.md).
  app.use("/api/complaints", createComplaintsRouter({ ...deps, sendEmail, syncSearch }));
  app.use("/api/actions", createActionsRouter({
    ...deps,
    preview: linkPreview,
    mailFrom: from,
    sendEmail,
    writeTip: gemini && (async (draft) => (await gemini.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `You are a technical editor for an industrial networking platform focused on tank storage and logistics.
        Take the following draft post and enhance it by adding a concise, professional technical "industry insight" or "tip" that makes the content more valuable to industry peers.
        Ensure the output is one cohesive professional post.

        Draft: "${draft}"`,
    })).text || ""),
  }));
  app.all("/api/*", (_req, res) => { res.status(404).json({ error: "Not found." }); });

  // Vite middleware for development; static-serve the built bundle in production.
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
    console.log(`Server running on http://0.0.0.0:${PORT}`);
    console.log(`Firebase project: ${process.env.VITE_FIREBASE_TARGET === "staging" ? "STAGING (tankonomics-staging)" : "production (tankonomics)"}`);
  });
}

startServer();
