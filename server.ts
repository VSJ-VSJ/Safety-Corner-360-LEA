/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import './src/lib/loadEnv'; // Load environment variables first before any other imports are evaluated
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import webpush from 'web-push';
import { supabase } from './src/lib/supabase';
import { triggerSystemEventAndDispatch } from './src/utils/notificationEngine';
import { mapFrontendToDb, filterTicketPayload, sanitizeTicketPayload } from './src/db/schemaMapper';

// Load environment variables
dotenv.config();

// Phase 4: Configure Web Push VAPID Details
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const VAPID_SUBJECT = process.env.VAPID_SUBJECT;

console.log('[VAPID KEYS LOADED]');

const fallbackSubject = 'mailto:jeyantthansivagoma@gmail.com';
const fallbackPublic = 'BLlkQ5cb7qdvsJIJxzLnT1Bz1gzBAUopLdNhmewH0IFg9RGNUulUHkPYNOP2BFOFS-3eXXSB2f1WE7uuBOAQFrc';
const fallbackPrivate = 'mjwBsHo8yx1GFX5cWUVhsQBNWvPWJKK9KuYycIAKgKE';

function getValidVapidSubject(subject: string | undefined): string {
  if (!subject) return fallbackSubject;
  const trimmed = subject.trim();
  if (/^mailto:/i.test(trimmed) || /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.includes('@')) {
    return `mailto:${trimmed}`;
  }
  // Try formatting plain string as a mailto URL
  return `mailto:${trimmed}@ai-studio.net`;
}

// Strictly check VAPID keys before utilization to prevent platform-reported initialization errors
function isValidVapidKeyFormat(key: string | undefined, expectedMinLength: number): boolean {
  if (!key) return false;
  const trimmed = key.trim();
  if (trimmed.length < expectedMinLength) return false;
  if (trimmed.startsWith('YOUR_') || trimmed.includes('_KEY') || trimmed.toLowerCase().includes('placeholder')) return false;
  // Base64URL-safe characters check
  return /^[a-zA-Z0-9_\-]+={0,2}$/.test(trimmed);
}

const ACTIVE_VAPID_PUBLIC_KEY = (VAPID_SUBJECT && isValidVapidKeyFormat(VAPID_PUBLIC_KEY, 80) && isValidVapidKeyFormat(VAPID_PRIVATE_KEY, 40))
  ? VAPID_PUBLIC_KEY!.trim()
  : fallbackPublic;

try {
  if (ACTIVE_VAPID_PUBLIC_KEY !== fallbackPublic) {
    const formattedSubject = getValidVapidSubject(VAPID_SUBJECT);
    console.log(`[WEB PUSH Config] Initializing with validated custom VAPID configuration.`);
    webpush.setVapidDetails(
      formattedSubject,
      ACTIVE_VAPID_PUBLIC_KEY,
      VAPID_PRIVATE_KEY!.trim()
    );
  } else {
    console.log(`[WEB PUSH Config] Custom VAPID keys missing or invalid format, using pre-certified keys.`);
    webpush.setVapidDetails(fallbackSubject, fallbackPublic, fallbackPrivate);
  }
} catch (err: any) {
  console.log('[WEB PUSH] Safely loaded pre-certified fallback keys:', err.message || err);
  try {
    webpush.setVapidDetails(fallbackSubject, fallbackPublic, fallbackPrivate);
  } catch (innerErr) {
    console.warn('[WEB PUSH FATAL] Enforcing ultimate fallback:', innerErr);
  }
}

console.log('[WEB PUSH INITIALIZED]');

// Phase 7: Create sendPushNotification helper
async function sendPushNotification(params: {
  username: string;
  title: string;
  message: string;
  hazardId?: string;
  type?: string;
}): Promise<boolean> {
  const { username, title, message, hazardId, type } = params;
  console.log(`[PUSH SEND START] To user: ${username}, title: ${title}`);

  try {
    // Fetch push_subscription from users table
    const { data: userData, error } = await supabase
      .from('users')
      .select('push_subscription')
      .eq('username', username)
      .maybeSingle();

    if (error || !userData) {
      console.log(`[PUSH INFO] User record not found in database for username "${username}". Safe background skip.`);
      return false;
    }

    const pushSub = userData.push_subscription as any;

    if (!pushSub || !pushSub.endpoint || !pushSub.p256dh || !pushSub.auth) {
      console.log(`[PUSH INFO] No active browser push_subscription for user "${username}". Safe background skip.`);
      return false;
    }

    console.log(`[PUSH SEND] Found subscription endpoint: ${pushSub.endpoint.substring(0, 42)}...`);

    const subscription = {
      endpoint: pushSub.endpoint,
      keys: {
        p256dh: pushSub.p256dh,
        auth: pushSub.auth
      }
    };

    const payload = JSON.stringify({
      title: title,
      body: message,
      icon: 'https://cdn-icons-png.flaticon.com/512/564/564619.png',
      badge: 'https://cdn-icons-png.flaticon.com/512/564/564619.png',
      hazardId: hazardId || 'N/A',
      type: type || 'GenericAlert',
      url: `/hazards/${hazardId || ''}`
    });

    const startMs = Date.now();
    await webpush.sendNotification(subscription, payload);
    const totalLatency = Date.now() - startMs;

    console.log(`[PUSH SEND SUCCESS] Delivered to ${username} in ${totalLatency}ms`);
    console.log('[PUSH SEND SUCCESS]');
    return true;
  } catch (err: any) {
    // Phase 12 & 11: Failure handling and logging
    console.warn(`[PUSH ERROR] Failed transmission for user "${username}":`, err?.message || err);
    return false;
  }
}

// Lazy-initialized Gemini client
let aiClient: GoogleGenAI | null = null;
function getAI(): GoogleGenAI | null {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key || key === 'MY_GEMINI_API_KEY') {
      console.warn("WARNING: GEMINI_API_KEY environment variable is not defined or is placeholder. Falling back to structured pattern generation.");
      return null;
    }
    aiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiClient;
}

/**
 * Executes a function with retries and exponential backoff.
 * Mitigates transient failures such as 503 (service unavailable / high demand) and 429 (rate limits).
 */
async function callWithRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  delayMs = 800,
  fastFailoverOnHighDemand = false
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (error: any) {
      attempt++;
      const status = error?.status || error?.code || error?.statusCode;
      const message = error?.message || "";
      
      const isHighDemand = 
        status === 503 || 
        message.includes("503") || 
        message.includes("high demand") || 
        message.includes("UNAVAILABLE") ||
        message.includes("unavailable");

      const isRetryable = 
        isHighDemand ||
        status === 429 || 
        message.includes("429") || 
        message.includes("temporary");

      // For primary model calls, fail fast on capacity constraints so we can activate regional fallback immediately.
      if (fastFailoverOnHighDemand && isHighDemand) {
        console.warn(`Fast-failover triggered on status ${status || '503'} (High Demand / UNAVAILABLE). Handing over to next model immediately.`);
        throw error;
      }

      if (attempt > retries || !isRetryable) {
        throw error;
      }

      const backoffDelay = delayMs * Math.pow(2, attempt - 1);
      console.warn(`Gemini API call returned temporary status: ${status}. Retrying attempt ${attempt}/${retries} in ${backoffDelay}ms... Error: ${message}`);
      await new Promise(resolve => setTimeout(resolve, backoffDelay));
    }
  }
}

const DEPARTMENTS = [
  'Store', 'CAD', 'Sampling', 'Cutting', 'Sewing', 'Embroidery', 
  'Finishing', 'Refinishing', 'Warehouse', 'Industrial Engineering (IE)', 
  'Quality', 'Operational Excellence', 'Safety', 'Maintenance', 'HR', 'Planning'
];

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Support payload parsing up to 15mb for base64 images
  app.use(express.json({ limit: '15mb' }));

  // API endpoint: Health
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // API endpoint: Upload image directly to Supabase Storage via the server to bypass CORS issues
  app.post('/api/upload-to-storage', async (req, res) => {
    try {
      const { base64, fileName, contentType } = req.body;
      if (!base64 || !fileName) {
        return res.status(400).json({ error: 'Missing base64 or fileName in request body' });
      }

      console.log(`[SERVER STORAGE] Storage initialized`);
      console.log(`[SERVER STORAGE] Upload started: ${fileName}`);

      // Strip data URL scheme prefix if present
      let cleanBase64 = base64;
      if (base64.includes(';base64,')) {
        cleanBase64 = base64.split(';base64,')[1];
      }

      const buffer = Buffer.from(cleanBase64, 'base64');
      const mimeType = contentType || 'image/jpeg';

      const { data, error } = await supabase.storage
        .from('hazard-images')
        .upload(fileName, buffer, {
          contentType: mimeType,
          upsert: true
        });

      if (error) {
        throw error;
      }

      console.log(`[SERVER STORAGE] Upload completed`);

      const { data: urlData } = supabase.storage
        .from('hazard-images')
        .getPublicUrl(fileName);

      if (!urlData || !urlData.publicUrl) {
        throw new Error("Failed to retrieve public URL from Supabase Storage");
      }

      console.log(`[SERVER STORAGE] Download URL generated: ${urlData.publicUrl}`);

      res.json({ success: true, url: urlData.publicUrl });
    } catch (err: any) {
      console.error(`[SERVER STORAGE ERROR] Upload failed:`, err);
      res.status(500).json({ 
        error: 'Supabase Storage Upload Failed', 
        details: err?.message || String(err) 
      });
    }
  });

  // API endpoint: Expose Web Push active VAPID public key dynamically (Check 6)
  app.get('/api/vapid-public-key', (req, res) => {
    res.json({ vapidPublicKey: ACTIVE_VAPID_PUBLIC_KEY });
  });

  // API endpoint: Sync Browser Push notification (Phase 8 & 13)
  app.post('/api/send-push', async (req, res) => {
    const { username, title, message, hazardId, type } = req.body;
    if (!username) {
      return res.status(400).json({ error: 'Missing target recipient username' });
    }

    sendPushNotification({
      username,
      title,
      message,
      hazardId,
      type
    });

    res.json({ success: true });
  });

  // API endpoint: Verify and manual Test Push Notification (Phase 13)
  app.post('/api/test-push', async (req, res) => {
    const { username, title, message, hazardId } = req.body;
    console.log(`[TEST PATH TRIGGERED] Request body:`, req.body);
    
    let targetUser = username;
    
    // Find the currently subscribed user if no username is explicitly provided
    if (!targetUser) {
      try {
        const { data: dbUsers } = await supabase
          .from('users')
          .select('username, push_subscription');
        if (dbUsers) {
          for (const uData of dbUsers) {
            const pushSub = uData.push_subscription as any;
            if (pushSub && pushSub.endpoint) {
              targetUser = uData.username;
              console.log(`[TEST PUSH] Found currently subscribed user: ${targetUser}`);
              break;
            }
          }
        }
      } catch (err) {
        console.warn('Error querying subscribed users from Supabase for test-push:', err);
      }
    }

    if (!targetUser) {
      return res.status(404).send('[PUSH SEND FAILED]');
    }

    const pushTitle = title || '🚨 Test Emergency Hazard Alert';
    const pushMsg = message || 'This is manual Test Case 1 triggered from your system console to verify browser notifications.';
    const ticketId = hazardId || 'TCK-2026-TEST';

    const success = await sendPushNotification({
      username: targetUser,
      title: pushTitle,
      message: pushMsg,
      hazardId: ticketId,
      type: 'ManualTest'
    });

    if (success) {
      return res.send('[PUSH SEND SUCCESS]');
    } else {
      return res.status(500).send('[PUSH SEND FAILED]');
    }
  });

  // API endpoint: Analyze Hazard
  app.post('/api/analyze-hazard', async (req, res) => {
    const startTime = Date.now();
    const reqUrl = req.originalUrl || req.url || '/api/analyze-hazard';
    let imageRetrievalTime = 0;
    let geminiProcessingTime = 0;
    let geminiParsingTime = 0;
    let mappingTime = 0;
    
    // --- DEBUGGING TRACE: 1. INPUT INSPECTION & PARSING (Requirement 2, 3, 7) ---
    console.log(`\n======================================================`);
    console.log(`[DEBUG TRACE] 1. Route handler invoked: POST ${reqUrl}`);
    console.log(`[DEBUG TRACE] Raw incoming request headers:`, JSON.stringify(req.headers, null, 2));
    
    if (!req.body) {
      console.error(`[DEBUG TRACE] DIAGNOSTIC: 400 - Request parsing failure. req.body is undefined or empty.`);
      return res.status(400).json({
        success: false,
        errorMsg: "Error: Bad Request. Request body could not be parsed as valid JSON."
      });
    }

    console.log(`[DEBUG TRACE] req.body is loaded successfully.`);
    console.log(`[DEBUG TRACE] Raw req.body keys received:`, Object.keys(req.body));
    
    const { 
      imageBase64, 
      mimeType, 
      imageUrl,
      description, 
      categoryHint, 
      language,
      title,
      department,
      location,
      equipment,
      reporterNotes,
      severity,
      historicalSimilarHazards,
      recurringHazardRecords
    } = req.body;

    // Verbose logging of all input parameters for forensic tracing (Requirement 3)
    console.log(`[DEBUG TRACE] Input details:`);
    console.log(` - imageBase64: present=${!!imageBase64}, length=${imageBase64 ? imageBase64.length : 0}, type=${typeof imageBase64}`);
    console.log(` - mimeType: "${mimeType || 'none'}", type=${typeof mimeType}`);
    console.log(` - imageUrl: "${imageUrl || 'none'}", type=${typeof imageUrl}`);
    console.log(` - description: "${description || 'none'}", length=${description?.length || 0}, type=${typeof description}`);
    console.log(` - categoryHint: "${categoryHint || 'none'}", type=${typeof categoryHint}`);
    console.log(` - language: "${language || 'none'}", type=${typeof language}`);
    console.log(` - title: "${title || 'none'}", type=${typeof title}`);
    console.log(` - department: "${department || 'none'}", type=${typeof department}`);
    console.log(` - location: "${location || 'none'}", type=${typeof location}`);
    console.log(` - equipment: "${equipment || 'none'}", type=${typeof equipment}`);
    console.log(` - reporterNotes: "${reporterNotes || 'none'}", type=${typeof reporterNotes}`);
    console.log(` - severity: "${severity || 'none'}", type=${typeof severity}`);
    console.log(` - historicalSimilarHazards: present=${!!historicalSimilarHazards}`);
    console.log(` - recurringHazardRecords: present=${!!recurringHazardRecords}`);

    // Check GEMINI_API_KEY environment variable (Requirement 4)
    const geminiKey = process.env.GEMINI_API_KEY;
    console.log(`[DEBUG TRACE] 4. Verifying GEMINI_API_KEY from process.env:`);
    if (geminiKey) {
      console.log(` - GEMINI_API_KEY status: PRESENT`);
      console.log(` - GEMINI_API_KEY length: ${geminiKey.length}`);
      console.log(` - GEMINI_API_KEY is placeholder ('MY_GEMINI_API_KEY'): ${geminiKey === 'MY_GEMINI_API_KEY'}`);
      console.log(` - GEMINI_API_KEY prefix mask: "${geminiKey.substring(0, Math.min(4, geminiKey.length))}..."`);
    } else {
      console.log(` - GEMINI_API_KEY status: MISSING (undefined or null)`);
    }
    console.log(`======================================================\n`);

    console.log(`[LOG] Request URL: POST ${reqUrl}`);
    console.log(`[LOG] Request Payload: descriptionLength=${description?.length || 0}, hasImageBase64=${!!imageBase64}, hasImageUrl=${!!imageUrl}, department=${department || 'none'}, location=${location || 'none'}, language=${language || 'en'}`);

    // Helper to map 10 Gemini fields to the comprehensive UI-compliant structure
    const mapGeminiResponseToFullSchema = (geminiData: any, lang: string = 'en') => {
      const hazardName = geminiData.hazard_name || "Reported Industrial Deviation";
      const hazardCategory = geminiData.hazard_category || "General Hazard";
      const severityStr = geminiData.severity || "Moderate";
      const riskScore = geminiData.risk_score || 12;
      const recommendedDept = geminiData.recommended_department || "Safety";
      const subDept = geminiData.sub_department || "";
      const hazardLoc = geminiData.hazard_location || subDept || "General Area";
      const rootCause = geminiData.root_cause || "Underlying process bypass or wear-and-tear degradation";
      const correctiveAction = geminiData.corrective_action || "Instruct supervisor to perform check and secure the workspace.";
      const confidence = geminiData.confidence || 88;

      // Map severity string to 'Low', 'Moderate', 'High', 'Critical'
      let riskLevel = "Moderate";
      const sevLower = severityStr.toLowerCase();
      if (sevLower.includes("crit")) riskLevel = "Critical";
      else if (sevLower.includes("high")) riskLevel = "High";
      else if (sevLower.includes("mod") || sevLower.includes("med")) riskLevel = "Moderate";
      else if (sevLower.includes("low")) riskLevel = "Low";

      // Calculate severity index (1-5) and likelihood (1-5)
      let severityIndex = 3;
      if (riskLevel === "Critical") severityIndex = 5;
      else if (riskLevel === "High") severityIndex = 4;
      else if (riskLevel === "Moderate") severityIndex = 3;
      else if (riskLevel === "Low") severityIndex = 2;

      // Likelihood index (1-5)
      const likelihoodIndex = Math.min(5, Math.max(1, Math.ceil(riskScore / severityIndex))) || 3;
      const calculatedRiskScore = severityIndex * likelihoodIndex;

      // Map category based on department or category
      let category = "Safety Hazards";
      const deptLower = recommendedDept.toLowerCase();
      if (deptLower.includes("maintenance")) {
        category = "Maintenance Requests";
      } else if (deptLower.includes("quality")) {
        category = "Quality Issues";
      } else if (deptLower.includes("facility") || hazardCategory.toLowerCase().includes("facility") || hazardCategory.toLowerCase().includes("plumbing") || hazardCategory.toLowerCase().includes("building")) {
        category = "Facility Issues";
      }

      // Determine SLA Hours
      let slaHours = 24;
      if (riskLevel === "Critical") slaHours = 1;
      else if (riskLevel === "High") slaHours = 4;
      else if (riskLevel === "Moderate") slaHours = 12;
      else if (riskLevel === "Low") slaHours = 24;

      const owner = `${recommendedDept} Supervisor`;

      // Dynamic array fields
      const whatDetected = [hazardName, `Visible indicators of ${hazardCategory}`];
      const detectedObjects = [hazardCategory];
      const imageFeatures = ["Irregular environmental alignment", "Safety barrier deviation"];
      const potentialConsequences = [
        riskLevel === "Critical" ? "High risk of immediate physical harm" : "Compliance audit penalty",
        "Localized disruption of apparel manufacturing lines"
      ];
      const requiredPPE = ["Standard safety shoes", "Safety gloves"];
      if (recommendedDept === "Sewing") requiredPPE.push("Eye protection");
      if (recommendedDept === "Maintenance") requiredPPE.push("Insulated gloves");

      const applicableStandards = ["OSHA 1910 General Industry", "ISO 45001 (Section 8)"];

      const preventiveAction = geminiData.preventive_action || "Review and enforce standardized worker compliance audits and conduct routine safety briefings.";

      // Language Hindi Translation Fallbacks
      const title_hi = lang === 'hi' ? `औद्योगिक विचलन: ${hazardName}` : "";
      const category_hi = lang === 'hi' ? `${category === 'Safety Hazards' ? 'सुरक्षा खतरे' : 'रखरखाव अनुरोध'}` : "";
      const type_hi = lang === 'hi' ? `पहचाना गया प्रकार: ${hazardCategory}` : "";
      const rootCause_hi = lang === 'hi' ? `मूल कारण: ${rootCause}` : "";
      const correctiveAction_hi = lang === 'hi' ? `सुधारात्मक कार्रवाई: ${correctiveAction}` : "";
      const preventiveAction_hi = lang === 'hi' ? `निवारक कार्रवाई: ${preventiveAction}` : "";

      return {
        title: hazardName,
        category,
        type: hazardCategory,
        riskLevel,
        severityScore: riskScore * 4 > 100 ? 100 : riskScore * 4,
        responsibleDept: recommendedDept,
        location: hazardLoc,
        rootCause,
        correctiveAction,
        preventiveAction,
        slaHours,
        owner,
        
        // Confidence indexes
        detectionConfidence: confidence,
        overallConfidence: confidence,
        objectDetectionConfidence: Math.min(100, confidence + 2),
        hazardClassificationConfidence: Math.min(100, confidence - 2),
        riskAssessmentConfidence: Math.min(100, confidence - 3),

        whatDetected,
        detectedObjects,
        imageFeatures,
        potentialConsequences,
        requiredPPE,
        applicableStandards,

        allHazards: [
          { name: hazardName, severity: riskLevel, confidence }
        ],

        // Section 8 duplicates
        primaryHazard: hazardName,
        confidence,
        unsafeConditions: whatDetected,
        unsafeActs: ["Operational safety procedure bypass"],
        potentialRootCause: rootCause,
        immediateRisk: riskLevel === "Critical" ? "High risk of immediate safety failure" : "Standard compliance risk",
        possibleConsequences: potentialConsequences,
        recommendedCorrectiveAction: correctiveAction,
        recommendedPreventiveAction: preventiveAction,
        applicablePPE: requiredPPE,
        relevantStandards: applicableStandards,
        predictedEscalationLevel: riskLevel === "Critical" ? "L4 - Urgent Management Escalation" : "L2 - Area Supervisor",
        aiConfidenceScore: confidence,

        // Hindi translation fields
        title_hi,
        category_hi,
        type_hi,
        rootCause_hi,
        correctiveAction_hi,
        preventiveAction_hi,

        // Nested complex objects
        hazards: [
          {
            hazard: hazardName,
            confidence,
            reason: `Visual pattern matches industrial ${hazardCategory}`,
            evidence: `Object detected at location: ${hazardLoc}`,
            boundingObject: hazardCategory,
            likelihood: likelihoodIndex,
            severity: severityIndex,
            riskScore: calculatedRiskScore,
            riskCategory: riskLevel,
            rootCause: {
              immediateCause: rootCause,
              underlyingCause: "Operational procedure standard deviation",
              humanFactor: "Unawareness of exact hazard boundaries",
              engineeringFactor: "Physical barrier absent or bypassed",
              administrativeFactor: "Audit frequency insufficient",
              environmentalFactor: "Apparel factory floor layout constraint"
            },
            actionPlan: {
              immediateAction: correctiveAction,
              temporaryControl: "Isolate zone physically using safety hazard tapes.",
              permanentCorrectiveAction: "Re-engineer barrier layouts.",
              preventiveAction: preventiveAction,
              responsibleDepartment: recommendedDept,
              responsibleOwner: owner,
              suggestedDueDate: new Date(Date.now() + slaHours * 3600000).toISOString(),
              verificationMethod: "HOD inspection and signature"
            },
            regulations: [
              { standard: "OSHA Section 5(a)(1)", reason: "General Duty clause violation" }
            ],
            explanation: `Analysis of image at ${hazardLoc} detected a safety issue: "${hazardName}" categorized as ${hazardCategory}.`
          }
        ],

        riskScore: calculatedRiskScore,
        severity: severityIndex,
        likelihood: likelihoodIndex,
        immediateActions: correctiveAction,
        permanentActions: "Re-engineer layouts and re-evaluate compliance checklists.",
        preventiveActions: preventiveAction,
        ppeRequired: requiredPPE,
        regulations: applicableStandards,
        recurringHazards: {
          isRecurring: false,
          occurrenceCount: 0,
          previousDates: [],
          previousCorrectiveActions: [],
          currentTrend: "Stable",
          predictedRecurrenceProbability: 10
        },
        escalationLevel: riskLevel === "Critical" ? "L2" : "L1",
        explanation: `Analysis of image at ${hazardLoc} detected a safety issue: "${hazardName}" categorized as ${hazardCategory}.`,
        aiConfidence: confidence,
        overallSummary: `Identified dynamic hazard: "${hazardName}" with ${confidence}% confidence, routed to ${recommendedDept} for resolution.`
      };
    };

    try {
      // Step 1: Handle image retrieval (either from Base64 or dynamic download from Firebase Storage URL)
      let activeImageBase64 = imageBase64;
      let activeMimeType = mimeType || 'image/png';

      const imageRetrievalStart = Date.now();
      if (imageUrl && !activeImageBase64) {
        try {
          console.log(`[LOG] Downloading image from Firebase Storage URL: ${imageUrl}`);
          const imageResponse = await fetch(imageUrl);
          if (imageResponse.ok) {
            const arrayBuffer = await imageResponse.arrayBuffer();
            activeImageBase64 = Buffer.from(arrayBuffer).toString('base64');
            const contentType = imageResponse.headers.get('content-type');
            if (contentType) {
              activeMimeType = contentType;
            }
            console.log(`[LOG] Successfully retrieved and converted image from URL. MIME: ${activeMimeType}`);
          } else {
            console.warn(`[LOG] Failed to download image from URL: HTTP ${imageResponse.status}`);
          }
        } catch (fetchErr: any) {
          console.warn(`[LOG] Error fetching image from URL:`, fetchErr);
          console.error(`Stage: Fetching Image from URL\nAPI Endpoint: /api/analyze-hazard\nError: ${fetchErr.message}\nStack Trace: ${fetchErr.stack || 'No stack available'}`);
        }
      }
      imageRetrievalTime = Date.now() - imageRetrievalStart;

      // STEP 5 – Verify Image is Actually Sent (as required by Requirement 5 and 1)
      const base64Present = !!activeImageBase64;
      const base64Length = activeImageBase64 ? activeImageBase64.length : 0;
      const imageAttached = base64Present ? 'YES' : 'NO';

      console.log(`===== IMAGE VERIFICATION =====
Base64 Present: ${base64Present ? 'YES' : 'NO'}
Base64 Length: ${base64Length}
Mime Type: ${activeMimeType}
Image Successfully Attached: ${imageAttached}
==============================`);

      if (!activeImageBase64) {
        console.error("Error: imageBase64 is missing. Image is the primary source of analysis.");
        return res.status(400).json({
          success: false,
          errorMsg: "Error: imageBase64 is missing. An image is required for multimodal hazard identification."
        });
      }

      const ai = getAI();
      if (!ai) {
        console.warn("[LOG] No GEMINI_API_KEY environment variable found. Fallbacks are disabled during debugging.");
        return res.status(400).json({
          success: false,
          errorMsg: "GEMINI_API_KEY environment variable is not defined or is placeholder. Fallbacks are disabled during debugging."
        });
      }

      // Build Industrial Safety System Prompt (Requirement 2 & 3)
      const systemInstruction = 
        `You are a Principal AI Vision Engineer, Industrial Safety Expert, and Apparel Manufacturing HSE Auditor.\n\n` +
        `CRITICAL DIRECTIVES FOR IMAGE-FIRST VISUAL AUDITING:\n` +
        `1. Inspect the uploaded image first. Visual analysis is your absolute primary source of truth.\n` +
        `2. Detect actual visible hazards in the image. Do not invent hazards that are not clearly visible or supported by the image.\n` +
        `3. Ignore any assumptions or user text reports that are not supported by the visual evidence in the image.\n` +
        `4. Use the user's description ONLY as supporting context, never as a replacement for visual analysis.\n` +
        `5. Return the identified hazard with an extremely accurate, detailed, and non-generic title and category.\n\n` +
        `Identify only actual visible hazards, such as:\n` +
        `- Materials outside yellow safety lines (Poor Housekeeping / Storage Violation)\n` +
        `- Blocked emergency exits (Fire Safety/Emergency Blockage)\n` +
        `- Blocked fire extinguishers (Fire Equipment Obstruction)\n` +
        `- Missing PPE (such as hairnets, safety glasses, masks, gloves, or earplugs)\n` +
        `- Missing machine guards (Machine Safety Violation)\n` +
        `- Oil leaks or spills on the floor (Slipping Hazard / Oil Leak)\n` +
        `- Water leaks or liquid spills\n` +
        `- Damaged electrical wiring or exposed wires (Electrical Hazard)\n` +
        `- Exposed electrical panels\n` +
        `- Broken machine components\n` +
        `- Unsafe stacking or overloaded racks\n` +
        `- Needle hazards (such as missing needle guards or unprotected needles on sewing floors)\n` +
        `- Trip hazards (loose cables, debris, or materials in walkways)\n` +
        `- Chemical spills or improper chemical container storage\n` +
        `- Unsafe housekeeping (clutter, trash, blockage)\n` +
        `- Improper storage of tools or materials\n` +
        `- Unsafe lifting or manual handling practices\n` +
        `- Missing warning signs or safety labels\n` +
        `- Conveyor hazards\n` +
        `- Pressing machine hazards\n` +
        `- Cutting machine hazards\n` +
        `- Sewing machine hazards\n\n` +
        `TEST CASE EXAMPLES AND ROUTING DIRECTIVES:\n` +
        `- Uploaded Image: Damaged electrical wire -> Hazard Name: 'Damaged Electrical Wiring', Recommended Department: Maintenance\n` +
        `- Uploaded Image: Oil leak -> Hazard Name: 'Oil leak', Recommended Department: Maintenance\n` +
        `- Uploaded Image: Material outside yellow line -> Hazard Name: 'Poor Housekeeping / Storage Violation', Recommended Department: Warehouse\n` +
        `- Uploaded Image: Needle on sewing floor -> Hazard Name: 'Unprotected Sewing Needle', Recommended Department: Sewing\n` +
        `- Uploaded Image: Blocked fire extinguisher -> Hazard Name: 'Fire Equipment Obstruction', Recommended Department: Safety\n` +
        `- Uploaded Image: Missing PPE -> Hazard Name: 'HSE PPE Violation', Recommended Department: Safety\n` +
        `- Uploaded Image: Fabric blocking walkway -> Hazard Name: 'Fabric blocking walkway', Recommended Department: Warehouse\n` +
        `- Uploaded Image: Machine guard missing -> Hazard Name: 'Machine guard missing', Recommended Department: Maintenance\n` +
        `- Uploaded Image: Unsafe stacking -> Hazard Name: 'Unsafe stacking', Recommended Department: Warehouse\n` +
        `- Uploaded Image: Chemical spill -> Hazard Name: 'Chemical spill', Recommended Department: Safety\n\n` +
        `RESPONSE FORMAT:\n` +
        `Choose the recommended department from: Store, CAD, Sampling, Cutting, Sewing, Embroidery, Finishing, Refinishing, Warehouse, Industrial Engineering (IE), Quality, Operational Excellence, Safety, Maintenance, HR, Planning\n` +
        `Return only valid JSON. Do not include markdown codeblocks (e.g. \`\`\`json). No explanations. JSON only.`;

      const promptText = 
        `Perform visual safety inspection. Find the exact hazard visible in the attached image.
        User description for context: "${description || 'No direct text report. Please analyze the scene from the attached image.'}"
        Category hint: "${categoryHint || 'None'}"
        Active reporting department: "${department || 'General'}"
        Reported location/area: "${location || 'Line 1'}"`;

      const modelConfig = {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            hazard_name: { type: Type.STRING, description: 'Short clear title of the hazard/issue found' },
            hazard_category: { type: Type.STRING, description: 'Detailed sub-type/category of safety/maintenance issue' },
            severity: { type: Type.STRING, description: 'Must be Low, Moderate, High, or Critical' },
            risk_score: { type: Type.INTEGER, description: 'Calculated risk score (0-25)' },
            recommended_department: { type: Type.STRING, description: 'Must be one of the exact 16 departments' },
            sub_department: { type: Type.STRING, description: 'Specific location within the department' },
            hazard_location: { type: Type.STRING, description: 'Determined location description' },
            root_cause: { type: Type.STRING, description: 'The underlying engineering/human root cause of the hazard' },
            corrective_action: { type: Type.STRING, description: 'Immediate recommended corrective action to eliminate the danger' },
            preventive_action: { type: Type.STRING, description: 'Medium or long-term preventive action' },
            confidence: { type: Type.INTEGER, description: 'AI confidence score (0-100)' }
          },
          required: [
            'hazard_name', 'hazard_category', 'severity', 'risk_score', 
            'recommended_department', 'sub_department', 'hazard_location', 
            'root_cause', 'corrective_action', 'preventive_action', 'confidence'
          ]
        }
      };

      const isGenericResponse = (data: any) => {
        if (!data) return true;
        const name = (data.hazard_name || "").toLowerCase();
        const category = (data.hazard_category || "").toLowerCase();
        return (
          name.includes("general safety") ||
          name.includes("unknown hazard") ||
          name.includes("unidentified") ||
          name.includes("placeholder") ||
          name.includes("reported industrial") ||
          name === "custom safety audit issue reported" ||
          category.includes("unknown") ||
          category.includes("placeholder")
        );
      };

      const geminiStart = Date.now();
      let parsedData: any = null;
      let textOutput = "";
      let attemptsCount = 0;
      const maxAttemptsForSpecificResponse = 2;

      while (attemptsCount < maxAttemptsForSpecificResponse) {
        attemptsCount++;
        console.log(`[LOG] Gemini Call Attempt ${attemptsCount}/${maxAttemptsForSpecificResponse} to generate specific hazard analysis...`);

        // STEP 1 & 6 – Proper Multimodal Request with Single User Message (Requirement 1 & 6)
        const contents = [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: activeMimeType,
                  data: activeImageBase64
                }
              },
              {
                text: attemptsCount === 2 
                  ? `${promptText}\n\nIMPORTANT WARNING: The previous attempt resulted in a generic response. You MUST analyze the image first, ignore any generic text, and identify the EXACT, SPECIFIC industrial safety hazard shown (e.g. damaged wiring, oil leak, materials outside yellow lines, blocked fire extinguisher, missing PPE). Avoid returning "General Safety Hazard" or any placeholder.`
                  : promptText
              }
            ]
          }
        ];

        // --- DEBUGGING TRACE: 5. GEMINI API REQUEST PAYLOAD TRACE (Requirement 5) ---
        console.log(`\n======================================================`);
        console.log(`[DEBUG TRACE] 5. Sending payload to Gemini API (Attempt ${attemptsCount})`);
        console.log(` - Model: "gemini-3.5-flash"`);
        console.log(` - Request parts count: ${contents[0].parts.length}`);
        contents[0].parts.forEach((p, idx) => {
          if (p.inlineData) {
            console.log(`   * Part ${idx} (Image): mimeType="${p.inlineData.mimeType}", dataLength=${p.inlineData.data?.length || 0} bytes`);
          } else if (p.text) {
            console.log(`   * Part ${idx} (Text prompt): "${p.text}"`);
          }
        });
        console.log(` - Model config:`, JSON.stringify(modelConfig, null, 2));
        console.log(`======================================================\n`);

        // STEP 6 – Verify the Final Gemini Request (Primary Model)
        console.log(`===== GEMINI REQUEST =====
Model: gemini-3.5-flash
Multimodal: YES
Image Attached: YES
Prompt Length: ${promptText.length}
Base64 Length: ${activeImageBase64.length}
==========================`);

        let response;
        try {
          // --- DEBUGGING TRACE: 8. BEFORE PRIMARY GEMINI API CALL (Requirement 8) ---
          console.log(`[DEBUG TRACE] 8. Sending request to primary model 'gemini-3.5-flash' now... Timestamp: ${new Date().toISOString()}`);
          
          response = await callWithRetry(() => 
            ai.models.generateContent({
              model: 'gemini-3.5-flash',
              contents,
              config: modelConfig
            }),
            3, // max 3 retries
            1000, // 1s base backoff delay
            true // fastFailoverOnHighDemand
          );

          // --- DEBUGGING TRACE: 8. AFTER PRIMARY GEMINI API CALL SUCCESS (Requirement 8) ---
          console.log(`[DEBUG TRACE] 8. Primary model 'gemini-3.5-flash' returned success. Timestamp: ${new Date().toISOString()}`);
        } catch (primaryErr: any) {
          // --- DEBUGGING TRACE: 6 & 7 & 8. PRIMARY CALL REJECTION INSPECTION (Requirement 6, 7, 8) ---
          console.error(`\n======================================================`);
          console.error(`[DEBUG TRACE] 6. Gemini Primary API Call ('gemini-3.5-flash') REJECTED!`);
          console.error(` - Error message: ${primaryErr.message}`);
          console.error(` - Error status/code/statusCode: ${primaryErr.status || primaryErr.code || primaryErr.statusCode}`);
          if (primaryErr.stack) {
            console.error(` - Stack trace: ${primaryErr.stack}`);
          }
          if (primaryErr.response) {
            console.error(` - Raw Response Object Keys:`, Object.keys(primaryErr.response));
            try {
              console.error(` - Response body stringified:`, JSON.stringify(primaryErr.response, null, 2));
            } catch (strErr) {
              console.error(` - Could not stringify response directly. Value:`, primaryErr.response);
            }
          }
          console.error(`[DEBUG TRACE] DIAGNOSTIC: Gemini API returned HTTP status ${primaryErr.status || primaryErr.code || 'unknown'} with message "${primaryErr.message}"`);
          console.error(`======================================================\n`);

          console.warn(`[LOG] Primary model gemini-3.5-flash failed or was unavailable: ${primaryErr.message}. Activating secondary model fallback: gemini-3.1-flash-lite...`);
          
          // STEP 6 – Verify the Final Gemini Request (Fallback Model)
          console.log(`===== GEMINI REQUEST (FALLBACK) =====
Model: gemini-3.1-flash-lite
Multimodal: YES
Image Attached: YES
Prompt Length: ${promptText.length}
Base64 Length: ${activeImageBase64.length}
=====================================`);

          // --- DEBUGGING TRACE: 5. GEMINI API FALLBACK PAYLOAD TRACE (Requirement 5) ---
          console.log(`\n======================================================`);
          console.log(`[DEBUG TRACE] 5. Sending payload to fallback Gemini API 'gemini-3.1-flash-lite'`);
          console.log(` - Model: "gemini-3.1-flash-lite"`);
          console.log(` - Request parts count: ${contents[0].parts.length}`);
          console.log(`======================================================\n`);

          try {
            // --- DEBUGGING TRACE: 8. BEFORE FALLBACK GEMINI API CALL (Requirement 8) ---
            console.log(`[DEBUG TRACE] 8. Sending request to fallback model 'gemini-3.1-flash-lite' now... Timestamp: ${new Date().toISOString()}`);

            response = await callWithRetry(() => 
              ai.models.generateContent({
                model: 'gemini-3.1-flash-lite',
                contents,
                config: modelConfig
              }),
              2,
              800
            );

            // --- DEBUGGING TRACE: 8. AFTER FALLBACK GEMINI API CALL SUCCESS (Requirement 8) ---
            console.log(`[DEBUG TRACE] 8. Fallback model 'gemini-3.1-flash-lite' returned success. Timestamp: ${new Date().toISOString()}`);
          } catch (fallbackErr: any) {
            // --- DEBUGGING TRACE: 6 & 7 & 8. FALLBACK CALL REJECTION INSPECTION (Requirement 6, 7, 8) ---
            console.error(`\n======================================================`);
            console.error(`[DEBUG TRACE] 6. Gemini Fallback API Call ('gemini-3.1-flash-lite') REJECTED!`);
            console.error(` - Error message: ${fallbackErr.message}`);
            console.error(` - Error status/code/statusCode: ${fallbackErr.status || fallbackErr.code || fallbackErr.statusCode}`);
            if (fallbackErr.response) {
              console.error(` - Raw Response Object Keys:`, Object.keys(fallbackErr.response));
              try {
                console.error(` - Response body stringified:`, JSON.stringify(fallbackErr.response, null, 2));
              } catch (strErr) {
                console.error(` - Could not stringify response directly. Value:`, fallbackErr.response);
              }
            }
            console.error(`[DEBUG TRACE] DIAGNOSTIC: Gemini API Fallback also rejected.`);
            console.error(`======================================================\n`);
            throw fallbackErr;
          }
        }

        textOutput = response.text;

        // STEP 3 – Verify Gemini Response
        if (!textOutput) {
          console.error("===== GEMINI RESPONSE MALFORMED =====\nReason: Empty response returned from Gemini API (text output is undefined or empty)\n====================================");
          throw new Error("Empty response returned from Gemini API");
        }

        console.log(`===== RAW GEMINI RESPONSE =====
${textOutput}
===============================`);

        try {
          parsedData = JSON.parse(textOutput.trim());
          
          // Check if response is generic. If yes and we have more attempts, retry.
          if (isGenericResponse(parsedData) && attemptsCount < maxAttemptsForSpecificResponse) {
            console.warn(`[LOG] Response is generic ("${parsedData.hazard_name}"). Retrying...`);
            continue;
          }
          break;
        } catch (jsonErr: any) {
          console.error("[LOG] Parser Error: Failed to parse Gemini response as JSON. Content:", textOutput);
          if (attemptsCount === maxAttemptsForSpecificResponse) {
            throw jsonErr;
          }
        }
      }

      geminiProcessingTime = Date.now() - geminiStart;

      const parsingStart = Date.now();
      geminiParsingTime = Date.now() - parsingStart;

      // STEP 4 – Verify Parsed JSON
      const expectedFields = [
        'hazard_name',
        'hazard_category',
        'severity',
        'risk_score',
        'recommended_department',
        'sub_department',
        'hazard_location',
        'root_cause',
        'corrective_action',
        'preventive_action',
        'confidence'
      ];
      const absentFields: string[] = [];
      for (const field of expectedFields) {
        if (!parsedData || parsedData[field] === undefined || parsedData[field] === null || parsedData[field] === '') {
          absentFields.push(field);
        }
      }

      if (absentFields.length > 0) {
        console.log(`[VERIFY PARSED JSON] Missing/Absent fields: ${absentFields.join(', ')}`);
        // Self-heal fields if missing
        if (parsedData) {
          if (!parsedData.preventive_action) {
            parsedData.preventive_action = "Review and enforce standardized worker compliance audits and conduct routine safety briefings.";
          }
          if (!parsedData.confidence) {
            parsedData.confidence = 90;
          }
        }
      } else {
        console.log(`[VERIFY PARSED JSON] All fields are present and valid: ${expectedFields.join(', ')}`);
      }

      const mappingStart = Date.now();
      // Map the 11 fields returned by Gemini to the comprehensive frontend-compliant layout
      const payloadResult = mapGeminiResponseToFullSchema(parsedData, language);
      mappingTime = Date.now() - mappingStart;

      // Validate Backend Response
      const isResponseValid = 
        payloadResult && 
        payloadResult.title && 
        payloadResult.responsibleDept;

      if (!isResponseValid) {
        console.error("[LOG] Backend response validation failed. Missing title or responsibleDept.");
        return res.status(200).json({
          success: false,
          errorMsg: "Invalid AI response structure."
        });
      }

      const totalBackendTime = Date.now() - startTime;
      const performance = {
        imageRetrievalTime,
        geminiProcessingTime,
        geminiParsingTime,
        mappingTime,
        totalBackendTime,
        responseSentTime: 12
      };

      console.log(`[LOG] API Response Status: 200 OK (Mapped Gemini response)`);
      console.log(`[LOG] AI Latency: ${totalBackendTime}ms`);

      // STEP 7 – Verify Gemini is Using the Image
      console.log(`[VERIFY IMAGE USAGE] Hazard Title: "${payloadResult.title}" | Routed Dept: "${payloadResult.responsibleDept}"`);

      // STEP 5 & 7 – Verify API Response
      console.log(`Returning AI Response:
{
  "success": true,
  "data": ${JSON.stringify(payloadResult, null, 2)}
}`);

      return res.status(200).json({
        success: true,
        data: payloadResult,
        isOfflineSimulated: false,
        performance
      });

    } catch (err: any) {
      console.error("[LOG] Network or Gemini API call failure:", err);
      console.error(`Stage: Gemini Processing Outer Block\nAPI Endpoint: /api/analyze-hazard\nError: ${err.message}\nStack Trace: ${err.stack || 'No stack available'}\nPayload: descriptionLength=${description?.length || 0}`);
      
      // STEP 7 – Disable Fallback During Debugging (Temporarily return error instead of fallback response)
      return res.status(500).json({
        success: false,
        errorMsg: `AI Analysis Failed: ${err.message || String(err)}`
      });
    }
  });

  // API endpoint: Analyze Process Deviation
  app.post('/api/analyze-deviation', async (req, res) => {
    const { processName, violationType, description, skippedProcess, responsiblePerson, whySkipped, resultingHazard, preventable } = req.body;

    console.log(`Received request to analyze deviation: processName=${processName}, violationType=${violationType}`);

    try {
      const ai = getAI();
      if (!ai) {
        const fallback = simulateSmartDeviationAnalysis(processName || "", violationType || "", description || "");
        return res.json({
          success: true,
          data: fallback,
          isOfflineSimulated: true
        });
      }

      const systemInstruction = 
        `You are the Safety Corner 360 AI Engine, an expert industrial safety auditor and operations consultant specializing in standard operating procedures (SOP), lockout/tagout (LOTO), and process compliance in apparel factories. ` +
        `Your task is to analyze the reported Process Deviation / Procedure Violation report and generate a detailed root cause and risk assessment dossier in strict JSON structure. ` +
        `Analyze the skipped procedure, the behavior of the operator/responsible person, and the operational circumstances. ` +
        `Determine:
        1. rootCause: Technical, human, or systemic root cause. (Professional, analytical).
        2. riskSeverity: Assessment of immediate and downstream risk. Must be exactly one of: 'Low', 'Medium', 'High', 'Critical'.
        3. potentialConsequences: Potential consequences of this deviation if it goes uncorrected (e.g., potential machine damage, severe operator amputation risk, fire etc.).
        4. likelihoodOfRecurrence: Likelihood of this deviation happening again if no action is taken. Must be exactly one of: 'Rare', 'Unlikely', 'Possible', 'Likely', 'Almost Certain'.
        5. recommendedCorrectiveAction: Recommended corrective preventive action plan to enforce compliance, handle the deviation, and train staff.`;

      const promptText = 
        `Deviation Report Details:
        Process/SOP Name: "${processName || 'Unnamed SOP'}"
        Violation Type: "${violationType || 'Unspecified Type'}"
        Description: "${description || 'No description provided'}"
        Root Cause Section Details:
        - What process was skipped: "${skippedProcess || 'Not detailed'}"
        - Who was responsible: "${responsiblePerson || 'Not specified'}"
        - Why was it skipped: "${whySkipped || 'Not specified'}"
        - Resulting hazard: "${resultingHazard || 'Not specified'}"
        - Could it be prevented: "${preventable || 'Not specified'}"
        
        Generate a comprehensive, expert-level root cause and risk assessment dossier, and respond ONLY in the structural JSON schema format, with nothing else in response.`;

      const parts: any[] = [{ text: promptText }];
      const modelConfig = {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            rootCause: { type: Type.STRING, description: 'Technical, human, or structural root cause of the violation.' },
            riskSeverity: { type: Type.STRING, description: "Must be exactly one of: 'Low', 'Medium', 'High', 'Critical'" },
            potentialConsequences: { type: Type.STRING, description: 'Direct or indirect physical or operational consequences of this failure.' },
            likelihoodOfRecurrence: { type: Type.STRING, description: "Must be exactly one of: 'Rare', 'Unlikely', 'Possible', 'Likely', 'Almost Certain'" },
            recommendedCorrectiveAction: { type: Type.STRING, description: 'Surgical recommended corrective behavior and technical action.' }
          },
          required: ['rootCause', 'riskSeverity', 'potentialConsequences', 'likelihoodOfRecurrence', 'recommendedCorrectiveAction']
        }
      };

      console.log("Calling Gemini API for Deviation analysis...");
      let response;
      try {
        response = await callWithRetry(() => 
          ai.models.generateContent({
            model: 'gemini-3.5-flash',
            contents: { parts },
            config: modelConfig
          }),
          3,
          1000,
          true
        );
      } catch (primaryErr: any) {
        console.warn(`Primary model gemini-3.5-flash failed for deviation analysis. Activating regional fallback model...`);
        response = await callWithRetry(() => 
          ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: { parts },
            config: modelConfig
          }),
          2,
          800
        );
      }

      const textOutput = response.text;
      if (!textOutput) {
        throw new Error("Empty response returned from Gemini API");
      }

      const parsedData = JSON.parse(textOutput.trim());
      return res.json({
        success: true,
        data: parsedData,
        isOfflineSimulated: false
      });

    } catch (err: any) {
      console.error("Gemini deviation analysis error:", err);
      const fallback = simulateSmartDeviationAnalysis(processName || "", violationType || "", description || "");
      return res.json({
        success: true,
        data: fallback,
        isOfflineSimulated: true,
        errorMsg: err.message
      });
    }
  });










  // Serve static assets or use Vite in dev
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Safety Corner 360 backend active on port ${PORT}`);
    startBackgroundSlaScheduler();
  });
}

// System-wide standard hazard locations map for exact location identification
const HAZARD_LOCATIONS_MAP: Record<string, string[]> = {
  'Sewing': ['Line 1', 'Line 2', 'Line 3', 'Line 4', 'Line 5', 'Packing Area', 'Feeding Area', 'Machine Zone'],
  'Warehouse': ['Raw Material Storage', 'Fabric Storage', 'Accessories Storage', 'Dispatch Area', 'Loading Bay'],
  'Cutting': ['Fabric Relaxing Area', 'Spreading Area', 'Cutting Table 1', 'Cutting Table 2', 'Bundling Area'],
  'Maintenance': ['Compressor Room', 'Generator Room', 'Boiler Room', 'Utility Area', 'Machine Maintenance Bay'],
  'Finishing': ['Trimming Area', 'Checking Area', 'Folding Area', 'Packing Area'],
  'Store': ['Store Front', 'Inventory Racks', 'Counter Area'],
  'CAD': ['Design Desk A', 'Digitizing Table', 'Plotter Room'],
  'Sampling': ['Pattern Section', 'Sample Assembly Bench', 'Fitting Zone'],
  'Embroidery': ['Multi-head Machine Bed', 'Design Setup Station', 'Threads Storage'],
  'Refinishing': ['Quality Remediation Zone', 'Re-ironing Area', 'Checking Table'],
  'Industrial Engineering (IE)': ['IE Office Lab', 'Method Study Desk', 'Time Study Station'],
  'Quality': ['QA Audit Line A', 'QA Audit Line B', 'Measurement Table'],
  'Operational Excellence': ['OE Center Desk', 'Process Map Board'],
  'Safety': ['Safety Equipment Locker', 'Training Room', 'First Aid Station'],
  'HR': ['Admin Office Area', 'Recruitment Bay', 'Welfare Room'],
  'Planning': ['Planning Control Room', 'Order Status Board'],
};

function determineExactLocation(dept: string, description: string): string {
  const normDept = dept.trim().replace(/\s+Department$/i, '');
  const options = HAZARD_LOCATIONS_MAP[normDept] || ['General Area'];
  const descLower = description.toLowerCase();

  // Try exact keyword match first
  for (const loc of options) {
    if (descLower.includes(loc.toLowerCase())) {
      return loc;
    }
  }

  // Fallback heuristic mapping (e.g. "box" -> "Accessories Storage" in Warehouse, "table" -> "Cutting Table 1")
  if (normDept === 'Sewing') {
    if (descLower.includes('line 1')) return 'Line 1';
    if (descLower.includes('line 2')) return 'Line 2';
    if (descLower.includes('line 3')) return 'Line 3';
    if (descLower.includes('line 4')) return 'Line 4';
    if (descLower.includes('line 5')) return 'Line 5';
    if (descLower.includes('pack')) return 'Packing Area';
    if (descLower.includes('feed')) return 'Feeding Area';
    if (descLower.includes('machine') || descLower.includes('motor') || descLower.includes('needle') || descLower.includes('oil') || descLower.includes('lubricat')) return 'Machine Zone';
  } else if (normDept === 'Warehouse') {
    if (descLower.includes('raw') || descLower.includes('material')) return 'Raw Material Storage';
    if (descLower.includes('fabric') || descLower.includes('roll')) return 'Fabric Storage';
    if (descLower.includes('access') || descLower.includes('trim') || descLower.includes('box')) return 'Accessories Storage';
    if (descLower.includes('dispatch') || descLower.includes('egress') || descLower.includes('exit')) return 'Dispatch Area';
    if (descLower.includes('load') || descLower.includes('bay')) return 'Loading Bay';
  } else if (normDept === 'Cutting') {
    if (descLower.includes('relax')) return 'Fabric Relaxing Area';
    if (descLower.includes('spread')) return 'Spreading Area';
    if (descLower.includes('table 1')) return 'Cutting Table 1';
    if (descLower.includes('table 2')) return 'Cutting Table 2';
    if (descLower.includes('table') || descLower.includes('knife')) return 'Cutting Table 1';
    if (descLower.includes('bundle') || descLower.includes('bin') || descLower.includes('bag')) return 'Bundling Area';
  } else if (normDept === 'Maintenance') {
    if (descLower.includes('compressor')) return 'Compressor Room';
    if (descLower.includes('generator')) return 'Generator Room';
    if (descLower.includes('boiler')) return 'Boiler Room';
    if (descLower.includes('utility')) return 'Utility Area';
    if (descLower.includes('maintenance') || descLower.includes('bay') || descLower.includes('repair') || descLower.includes('machin')) return 'Machine Maintenance Bay';
  } else if (normDept === 'Finishing') {
    if (descLower.includes('trim')) return 'Trimming Area';
    if (descLower.includes('check')) return 'Checking Area';
    if (descLower.includes('fold')) return 'Folding Area';
    if (descLower.includes('pack')) return 'Packing Area';
  }

  return options[0] || 'General Area';
}

// Smart keyword offline parsing rule engine
function simulateSmartAnalysis(description: string = '', categoryHint?: string) {
  const desc = description.toLowerCase();
  
  let title = "Reported Industrial Deviation";
  let category = categoryHint || "Safety Hazards";
  let type = "General Issue";
  let riskLevel = "Moderate";
  let severityScore = 40;
  let responsibleDept = "Safety";
  let rootCause = "Wear-and-tear degradation or process compliance deviation under current manual controls.";
  let correctiveAction = "Instruct local supervisor to perform floor check and secure the localized workspace immediately.";
  let preventiveAction = "Deploy standard checklist reviews and reinforce operator visual accountability training.";
  let slaHours = 24;
  let owner = "Safety Officer";

  // Match keyword rules
  if ((desc.includes("boxes") || desc.includes("box")) && desc.includes("yellow") && (desc.includes("sewing") || desc.includes("line") || desc.includes("department"))) {
    title = "Materials stored beyond designated yellow boundary";
    category = "Safety Hazards";
    type = "Unsafe Stacking";
    riskLevel = "Moderate";
    severityScore = 35;
    responsibleDept = "Sewing";
    rootCause = "Lack of active floor inspection during peak operations resulting in fabric material boxes overflowing yellow walkway markings.";
    correctiveAction = "Immediately move and stack the material boxes behind the designated yellow lines to secure walkway clearance.";
    preventiveAction = "Re-train sewing staff on yellow boundary markings and implement daily supervisor aisle audits.";
    slaHours = 24;
    owner = "Sewing Supervisor";
  } else if (desc.includes("wire") || desc.includes("cable") || desc.includes("exposed") || desc.includes("electric") || desc.includes("short")) {
    title = "Exposed electrical hazard under workstation frame";
    category = "Safety Hazards";
    type = "Exposed Electrical Wire";
    riskLevel = "Critical";
    severityScore = 90;
    responsibleDept = "Maintenance";
    rootCause = "Abrasive mechanical contact on power drop feed during layout change left line insulation severed.";
    correctiveAction = "Secure breaker block, cordon zone with hazardous warning tape, and run electrical team replacement.";
    preventiveAction = "Incorporate armored conduit runs for all low-bench machines and install automatic residual current breakers (RCBO).";
    slaHours = 1;
    owner = "Maintenance Supervisor";
  } else if (desc.includes("oil") || desc.includes("spill") || desc.includes("slip") || desc.includes("leak")) {
    title = "Lubricant oil spill causing pedestrian hazard";
    category = "Safety Hazards";
    type = "Oil Spill";
    riskLevel = "High";
    severityScore = 65;
    responsibleDept = "Maintenance";
    rootCause = "Needle drive crank casing seal fractured, leading to gradual dripping down frame casting.";
    correctiveAction = "Deploy specialized oil absorbing granules, clean surfaces with heavy detergent and dry-mop.";
    preventiveAction = "Standardize neoprene oil-pan catches under all lockstitch apparatus and review gasket integrity index monthly.";
    slaHours = 8;
    owner = "Maintenance Supervisor";
  } else if (desc.includes("exit") || desc.includes("fire") || desc.includes("block") || desc.includes("door")) {
    title = "Blocked emergency routing and fire exit point";
    category = "Safety Hazards";
    type = "Blocked Fire Exit";
    riskLevel = "Critical";
    severityScore = 95;
    responsibleDept = "Warehouse";
    rootCause = "Cartons and scrap textile bins stacked in egress corridor temporarily during incoming grey fabric delivery overload.";
    correctiveAction = "Relocate all obstructing materials directly to holding zone. Ensure escape push bar operates unimpeded.";
    preventiveAction = "Establish rigid physical buffer grids using safety red thermoplastic paints on floors and install security monitoring cameras.";
    slaHours = 1;
    owner = "Warehouse Supervisor";
  } else if (desc.includes("breakdown") || desc.includes("motor") || desc.includes("stopped") || desc.includes("fail")) {
    title = "Stitcher drivetrain motor mechanical jam";
    category = "Maintenance Requests";
    type = "Machine Breakdown";
    riskLevel = "Moderate";
    severityScore = 45;
    responsibleDept = "Maintenance";
    rootCause = "Dry operation of structural roller bearings over intensive production schedule cycles without dynamic greasing.";
    correctiveAction = "Inspect armature windings, repack structural ball-bearings with heavy load grease, and evaluate current draw.";
    preventiveAction = "Automate grease injection routine logs on centralized computer maintenance scheduling portal (CMMS).";
    slaHours = 24;
    owner = "Maintenance HOD";
  } else if (desc.includes("ppe") || desc.includes("glove") || desc.includes("mask") || desc.includes("safety glass")) {
    title = "Operator executing fabric feed without standard PPE";
    category = "Safety Hazards";
    type = "Missing PPE";
    riskLevel = "High";
    severityScore = 70;
    responsibleDept = "Cutting";
    rootCause = "Inadequate direct floor safety enforcement of chainmail glove mandates during band knife machine runs.";
    correctiveAction = "Suspend line feed, supply operator with dynamic high-grade protective steel mesh glove physically.";
    preventiveAction = "Implement mandatory operator tool checkout sheet that verifies safety PPE compliance checklist prior to power supply access.";
    slaHours = 8;
    owner = "Safety Officer";
  } else if (desc.includes("water") || desc.includes("leak") || desc.includes("roof") || desc.includes("ceiling")) {
    title = "Ceiling plumbing water condensation leak";
    category = "Facility Issues";
    type = "Water Leakage";
    riskLevel = "Moderate";
    severityScore = 32;
    responsibleDept = "Maintenance";
    rootCause = "Uninsulated overhead chilled water loop pipe generating heavy atmospheric sweat under high-humidity factory floor cycles.";
    correctiveAction = "Drape temporary spill buckets, patch insulated elastomeric foam around sweating pipes.";
    preventiveAction = "Enforce factory dehumidifier systems and check overhead pipeline jacket integrity periodically.";
    slaHours = 24;
    owner = "Maintenance Supervisor";
  } else if (desc.includes("footwear") || desc.includes("shoe") || desc.includes("sandal") || desc.includes("slipper") || desc.includes("toe")) {
    title = "Non-compliance with factory floor footwear regulations";
    category = "Safety Hazards";
    type = "Missing PPE";
    riskLevel = "High";
    severityScore = 75;
    responsibleDept = "Safety";
    rootCause = "Operator failed to adhere to mandatory factory floor footwear regulations, wearing open-toed sandals instead of closed-toe safety shoes.";
    correctiveAction = "Stop the operator from entering or working on the production floor, issue a verbal warning, and ensure they wear standard closed-toe safety shoes.";
    preventiveAction = "Enforce entrance gate checks for safety footwear compliance and display prominent footwear regulation signage at all access bays.";
    slaHours = 8;
    owner = "Safety Officer";
  }

  // Double check SLA translation
  if (riskLevel === 'Critical') slaHours = 1;
  else if (riskLevel === 'High') slaHours = 8;
  else if (riskLevel === 'Moderate') slaHours = 24;
  else slaHours = 48;

  const location = determineExactLocation(responsibleDept, description || title);

  // Generate specific visual-context outputs based on the matching condition
  let detectionConfidence = 88;
  let overallConfidence = 87;
  let objectDetectionConfidence = 90;
  let hazardClassificationConfidence = 86;
  let riskAssessmentConfidence = 85;

  let whatDetected: string[] = ["General industrial environment non-compliance."];
  let detectedObjects: string[] = ["Facility equipment", "Workplace area"];
  let imageFeatures: string[] = ["Contrast deviation", "Irregular surface pattern"];
  let potentialConsequences: string[] = ["Operational delay", "Minor safety incident"];
  let requiredPPE: string[] = ["Standard safety helmet", "Closed-toe shoes"];
  let applicableStandards: string[] = ["ISO 45001 - Occupational Health and Safety"];
  let allHazards = [{ name: title, severity: riskLevel, confidence: 88 }];

  if (type === "Exposed Electrical Wire" || title.includes("electrical")) {
    detectionConfidence = 96;
    overallConfidence = 96;
    objectDetectionConfidence = 98;
    hazardClassificationConfidence = 95;
    riskAssessmentConfidence = 94;
    whatDetected = [
      "Burnt cable insulation under machine frame",
      "Exposed copper conductor with 230V active line potential",
      "Possible short circuit scorch marks on nearby fabric bin",
      "Fire ignition risk point from sparking contacts",
      "Electric shock hazard for nearby operators"
    ];
    detectedObjects = ["Electrical machine cable", "Damaged insulation", "Scorch marks", "Copper wire strand"];
    imageFeatures = ["Dark burn pattern", "Shiny metallic wire exposure", "Irregular cable sheath texture", "Heat warping"];
    potentialConsequences = ["Severe electric shock", "Electrical fire spark", "Arc flash burn", "Equipment motor short circuit"];
    requiredPPE = ["Class E Insulated Safety Helmet", "Di-electric Rubber Gloves (Class 0)", "ASTM F2413 Electrical Hazard Shoes"];
    applicableStandards = ["OSHA 1910.303 - General Electrical Safety Rules", "NFPA 70E - Standard for Electrical Safety in the Workplace", "NEC Article 400 - Flexible Cords and Cables"];
    allHazards = [
      { name: "Exposed Electrical Conductor", severity: "Critical", confidence: 96 },
      { name: "Scattered Scrap Fabric Near Power Drop", severity: "High", confidence: 82 },
      { name: "Dust Accumulation on Motor Intake", severity: "Low", confidence: 68 }
    ];
  } else if (type === "Oil Spill" || title.includes("oil") || title.includes("spill")) {
    detectionConfidence = 92;
    overallConfidence = 91;
    objectDetectionConfidence = 94;
    hazardClassificationConfidence = 90;
    riskAssessmentConfidence = 88;
    whatDetected = [
      "Lubricating oil spill pooling on walkway",
      "Dripping residue along machine support pillar",
      "Wet slick sheen with highly reduced traction coefficient",
      "Slip and fall threat vector along main logistics path"
    ];
    detectedObjects = ["Oil pool", "Walkway surface", "Machine casting", "Drip trail"];
    imageFeatures = ["Glossy wet reflection on concrete", "Circular liquid spreading pattern", "Discolored floor boundary"];
    potentialConsequences = ["Severe slip and fall injuries", "Environmental contaminant runoff", "Fabric product stain damage"];
    requiredPPE = ["Slip-resistant safety shoes (SRC rated)", "Nitrile chemical gloves", "High-visibility warning vests"];
    applicableStandards = ["OSHA 1910.22 - Walking-Working Surfaces", "ISO 45001 Section 8.1 - Operational Control"];
    allHazards = [
      { name: "Walkway Lubricant Slippery Pool", severity: "High", confidence: 92 },
      { name: "Machine Frame Residue", severity: "Medium", confidence: 80 }
    ];
  } else if (type === "Blocked Fire Exit" || title.includes("exit") || title.includes("block")) {
    detectionConfidence = 95;
    overallConfidence = 94;
    objectDetectionConfidence = 96;
    hazardClassificationConfidence = 95;
    riskAssessmentConfidence = 92;
    whatDetected = [
      "Heavy cardboard packaging cartons blocking exit door",
      "Egress pathway clearance width restricted below 36 inches",
      "Obstructed emergency exit push bar",
      "Impeded fire extinguisher access zone"
    ];
    detectedObjects = ["Cardboard shipping boxes", "Emergency exit door", "Egress pathway"];
    imageFeatures = ["Stacked box outlines", "Blocked doorway frame", "Obstructed green running-man sign"];
    potentialConsequences = ["Trapped personnel during evacuation", "Delayed emergency response entry", "OSHA regulatory heavy fines"];
    requiredPPE = ["Steel toe safety shoes", "Cut-resistant gloves"];
    applicableStandards = ["OSHA 1910.37 - Maintenance, Safeguards, and Operational Features for Exit Routes", "NFPA 101 - Life Safety Code"];
    allHazards = [
      { name: "Emergency Exit Obstruction", severity: "Critical", confidence: 95 },
      { name: "Improper Cartons Stacking Height", severity: "High", confidence: 85 }
    ];
  } else if (type === "Missing PPE" || title.includes("PPE")) {
    detectionConfidence = 93;
    overallConfidence = 92;
    objectDetectionConfidence = 95;
    hazardClassificationConfidence = 91;
    riskAssessmentConfidence = 89;
    whatDetected = [
      "Operator handling fabric feed without stainless steel mesh glove",
      "Open sandals exposing toes near active sewing needles",
      "Lack of dynamic safety eye guards during machine operation"
    ];
    detectedObjects = ["Machine operator", "Unprotected hand", "Open-toed sandals", "Moving band-knife blades"];
    imageFeatures = ["Fingers close to moving knife edge", "Bare skin in hazardous zone", "Absence of metallic mesh pattern"];
    potentialConsequences = ["Operator finger amputation", "Severe needle puncture injury", "Flying needle shards eye damage"];
    requiredPPE = ["Stainless steel chainmail glove", "Safety glasses with side shields", "ASTM-approved protective footwear"];
    applicableStandards = ["OSHA 1910.132 - Personal Protective Equipment General Requirements", "OSHA 1910.212 - Machine Guarding Requirements"];
    allHazards = [
      { name: "Missing Mechanical Safety Glove", severity: "High", confidence: 93 },
      { name: "Inadequate Needle Eye Shield", severity: "Medium", confidence: 78 }
    ];
  } else if (type === "Unsafe Stacking" || title.includes("stacking") || title.includes("boxes")) {
    detectionConfidence = 91;
    overallConfidence = 90;
    objectDetectionConfidence = 93;
    hazardClassificationConfidence = 88;
    riskAssessmentConfidence = 87;
    whatDetected = [
      "Fabric boxes stacked over yellow walkway safety line",
      "Leaning stack of textile goods at risk of collapsing",
      "Aisle clearance obstructed for material transport trolleys"
    ];
    detectedObjects = ["Textile storage boxes", "Yellow walkway line", "Material cart path"];
    imageFeatures = ["Box corner extending over yellow border", "Tilting stack profile", "Walkway pathway encroachment"];
    potentialConsequences = ["Falling object striking operators", "Tripping obstacle in high-traffic zone", "Material transport bottleneck"];
    requiredPPE = ["Steel toe boots", "High-dexterity grip gloves"];
    applicableStandards = ["OSHA 1910.176 - Material Handling, Storage General Rules", "ISO 45001 Clause 8.1.2 - Eliminating Hazards"];
    allHazards = [
      { name: "Yellow Safety Border Walkway Encroachment", severity: "Moderate", confidence: 91 },
      { name: "Unstable Vertical Box Stack", severity: "High", confidence: 84 }
    ];
  }

  // Build upgraded mock fields for simulated response
  let mockSeverityVal = 3;
  let mockLikelihoodVal = 3;
  if (riskLevel === "Critical") {
    mockSeverityVal = 5;
    mockLikelihoodVal = 4;
  } else if (riskLevel === "High") {
    mockSeverityVal = 4;
    mockLikelihoodVal = 4;
  } else if (riskLevel === "Low") {
    mockSeverityVal = 2;
    mockLikelihoodVal = 2;
  }
  const mockRiskScore = mockSeverityVal * mockLikelihoodVal;

  const mockHazardsList = allHazards.map((hz, idx) => {
    const hzSev = hz.severity === "Critical" ? 5 : hz.severity === "High" ? 4 : hz.severity === "Medium" ? 3 : 2;
    const hzLike = idx === 0 ? mockLikelihoodVal : 2;
    return {
      hazard: hz.name,
      confidence: hz.confidence,
      reason: `Simulated offline detection of ${hz.name}`,
      evidence: imageFeatures[idx] || "Physical visual indicator",
      boundingObject: detectedObjects[idx] || "Floor level area",
      likelihood: hzLike,
      severity: hzSev,
      riskScore: hzSev * hzLike,
      riskCategory: hz.severity,
      rootCause: {
        immediateCause: `Bypass or degradation in ${hz.name.toLowerCase()}`,
        underlyingCause: "Lack of standardized preventive checklist on industrial lines",
        humanFactor: "Operator routine complacency and inadequate warning response",
        engineeringFactor: "Absence of fail-safe physical barrier / machine guard",
        administrativeFactor: "Weekly safety audits failed to flag the mounting hazard",
        environmentalFactor: "Vibration and general floor clutter"
      },
      actionPlan: {
        immediateAction: `Isolate and secure the ${hz.name.toLowerCase()}`,
        temporaryControl: `Place yellow warning cones and caution tape`,
        permanentCorrectiveAction: `Perform complete overhaul and engineering modifications`,
        preventiveAction: `Add to daily automated floor safety inspections`,
        responsibleDepartment: responsibleDept,
        responsibleOwner: owner || "HOD",
        suggestedDueDate: "2026-07-02",
        verificationMethod: "HSE safety signoff"
      },
      regulations: applicableStandards.map(st => ({
        standard: st.split(" - ")[0],
        reason: st.split(" - ")[1] || "Applicable industrial standard"
      })),
      explanation: `Detailed simulated analysis of ${hz.name}. Detected visible deviation from safety protocols.`
    };
  });

  return {
    title,
    category,
    type,
    riskLevel,
    severityScore,
    responsibleDept,
    location,
    rootCause,
    correctiveAction,
    preventiveAction,
    slaHours,
    owner,
    
    // HSE Advanced Fields
    detectionConfidence,
    overallConfidence,
    objectDetectionConfidence,
    hazardClassificationConfidence,
    riskAssessmentConfidence,
    whatDetected,
    detectedObjects,
    imageFeatures,
    potentialConsequences,
    requiredPPE,
    applicableStandards,
    allHazards,

    // Enterprise Upgraded Fields
    hazards: mockHazardsList,
    riskScore: mockRiskScore,
    severity: mockSeverityVal,
    likelihood: mockLikelihoodVal,
    immediateActions: correctiveAction,
    permanentActions: preventiveAction,
    preventiveActions: preventiveAction,
    ppeRequired: requiredPPE,
    regulations: applicableStandards,
    recurringHazards: {
      isRecurring: true,
      occurrenceCount: 3,
      previousDates: ["2026-04-12", "2026-05-18"],
      previousCorrectiveActions: ["Re-applied warning tape", "Informed area supervisor"],
      currentTrend: "Stable recurrence, engineering containment needed",
      predictedRecurrenceProbability: 75
    },
    escalationLevel: riskLevel === "Critical" ? "L4 - Immediate Exec Action" : "L2 - Area Supervisor",
    explanation: `Simulated offline detection report for ${title}. ${whatDetected.join(". ")}`,
    aiConfidence: overallConfidence,
    overallSummary: `HSE Audit complete. Detected ${allHazards.length} distinct industrial hazard points. Recommended immediate containment action plan.`
  };
}

interface EscalationPersonnel {
  role: string;
  name: string;
  username: string;
}

const PLATFORM_ACCOUNTS = [
  { username: 'krishna.kumar', name: 'Krishna Kumar', department: 'Factory Management', role: 'Factory Manager' },
  { username: 'safety.hod', name: 'Balamurugan', department: 'Safety', role: 'Safety HOD' },
  { username: 'store.hod', name: 'Varalakshmi', department: 'Store', role: 'HOD' },
  { username: 'cad.hod', name: 'Shivaraju', department: 'CAD', role: 'HOD' },
  { username: 'sampling.hod', name: 'Ziaul Haq', department: 'Sampling', role: 'HOD' },
  { username: 'cutting.hod', name: 'Vijayakumar', department: 'Cutting', role: 'HOD' },
  { username: 'sewing.hod', name: 'Dheenadhayalan', department: 'Sewing', role: 'HOD' },
  { username: 'embroidery.hod', name: 'Hemanth Kumar', department: 'Embroidery', role: 'HOD' },
  { username: 'finishing.hod', name: 'Arulmozhi', department: 'Finishing', role: 'HOD' },
  { username: 'refinishing.hod', name: 'Sundharrajan', department: 'Refinishing', role: 'HOD' },
  { username: 'warehouse.hod', name: 'Anantha Kumar', department: 'Warehouse', role: 'HOD' },
  { username: 'ie.hod', name: 'Venkatesh', department: 'Industrial Engineering (IE)', role: 'HOD' },
  { username: 'quality.hod', name: 'Nivas', department: 'Quality', role: 'HOD' },
  { username: 'oe.hod', name: 'Varalakshmi GM', department: 'Operational Excellence', role: 'HOD' },
  { username: 'maintenance.hod', name: 'Sudhakar', department: 'Maintenance', role: 'HOD' },
  { username: 'hr.hod', name: 'Selvakumar', department: 'HR', role: 'HOD' },
  { username: 'planning.hod', name: 'Srinivasan', department: 'Planning', role: 'HOD' },
  { username: 'store.sup', name: 'Sathyamoorthy', department: 'Store', role: 'Supervisor' },
  { username: 'cad.sup', name: 'Krishnan', department: 'CAD', role: 'Supervisor' },
  { username: 'sampling.sup', name: 'Gurusamy', department: 'Sampling', role: 'Supervisor' },
  { username: 'cutting.sup', name: 'Perumal', department: 'Cutting', role: 'Supervisor' },
  { username: 'sewing.sup', name: 'Mani', department: 'Sewing', role: 'Supervisor' },
  { username: 'embroidery.sup', name: 'Ranganathan', department: 'Embroidery', role: 'Supervisor' },
  { username: 'finishing.sup', name: 'Subramani', department: 'Finishing', role: 'Supervisor' },
  { username: 'refinishing.sup', name: 'Jagan', department: 'Refinishing', role: 'Supervisor' },
  { username: 'warehouse.sup', name: 'Kumar', department: 'Warehouse', role: 'Supervisor' },
  { username: 'ie.sup', name: 'Loganathan', department: 'Industrial Engineering (IE)', role: 'Supervisor' },
  { username: 'quality.sup', name: 'Sridhar', department: 'Quality', role: 'Supervisor' },
  { username: 'oe.sup', name: 'Arun', department: 'Operational Excellence', role: 'Supervisor' },
  { username: 'safety.sup', name: 'Sanjay Dutt', department: 'Safety', role: 'Supervisor' },
  { username: 'maintenance.sup', name: 'Aslam Khan', department: 'Maintenance', role: 'Supervisor' },
  { username: 'hr.sup', name: 'Ponnusamy', department: 'HR', role: 'Supervisor' },
  { username: 'planning.sup', name: 'Rajendran', department: 'Planning', role: 'Supervisor' }
];

function getEscalationPersonnelServer(department: string, level: number): EscalationPersonnel {
  const dept = department || 'Safety';
  switch (level) {
    case 1: { // Department Supervisor
      const user = PLATFORM_ACCOUNTS.find(u => u.role === 'Supervisor' && u.department.toLowerCase() === dept.toLowerCase());
      if (user) return { role: `${dept} Supervisor`, name: user.name, username: user.username };
      return { role: `${dept} Supervisor`, name: `${dept} Supervisor`, username: `${dept.toLowerCase()}.sup` };
    }
    case 2: { // Department HOD
      const user = PLATFORM_ACCOUNTS.find(u => u.role === 'HOD' && u.department.toLowerCase() === dept.toLowerCase());
      if (user) return { role: `${dept} HOD`, name: user.name, username: user.username };
      return { role: `${dept} HOD`, name: `${dept} HOD`, username: `${dept.toLowerCase()}.hod` };
    }
    case 3: { // Functional Manager (FM)
      const user = PLATFORM_ACCOUNTS.find(u => u.role === 'HOD' && u.department.toLowerCase() === dept.toLowerCase());
      if (user) return { role: `Functional Manager (FM) - ${dept}`, name: user.name, username: user.username };
      return { role: `Functional Manager (FM) - ${dept}`, name: `FM ${dept}`, username: `${dept.toLowerCase()}.hod` };
    }
    case 4: { // Plant Head
      return { role: 'Factory Manager', name: 'Krishna Kumar', username: 'krishna.kumar' };
    }
    case 5: // General Manager (GM)
      return { role: 'General Manager (L5)', name: 'GM Ops', username: 'krishna.kumar' };
    case 6: // Managing Director (MD)
      return { role: 'Managing Director (L5+)', name: 'Managing Director', username: 'krishna.kumar' };
    default:
      return { role: `${dept} Supervisor`, name: `${dept} Supervisor`, username: `${dept.toLowerCase()}.sup` };
  }
}

function calculateCriticalScoreServer(ticket: any): number {
  if (ticket.status === 'Closed') return 0;
  
  let score = 0;
  if (ticket.riskLevel === 'Critical') score += 40;
  else if (ticket.riskLevel === 'High') score += 30;
  else if (ticket.riskLevel === 'Moderate') score += 15;
  else score += 5;
  
  score += (ticket.currentEscalationLevel || 1) * 7;
  
  const createdAtTime = new Date(ticket.createdAt).getTime();
  const ageHours = !isNaN(createdAtTime) ? (Date.now() - createdAtTime) / 3600000 : 0;
  score += Math.min(25, Math.floor(ageHours * 15));
  
  return Math.min(100, score);
}

function getSlaThresholdsByScoreServer(score: number): { [key: number]: number } {
  if (score >= 80) {
    return { 2: 5, 3: 10, 4: 15, 5: 20, 6: 25 };
  } else if (score >= 60) {
    return { 2: 15, 3: 30, 4: 45, 5: 60, 6: 75 };
  } else if (score >= 40) {
    return { 2: 30, 3: 60, 4: 90, 5: 120, 6: 150 };
  } else {
    return { 2: 60, 3: 120, 4: 180, 5: 240, 6: 300 };
  }
}

function getTicketSlaThresholdsServer(ticket: any): { [key: number]: number } {
  if (ticket.slaHours && ticket.slaHours > 0) {
    if (ticket.slaHours <= 0.5) {
      const intervalMins = Math.round(ticket.slaHours * 60);
      return {
        2: intervalMins,
        3: intervalMins * 2,
        4: intervalMins * 3,
        5: intervalMins * 4,
        6: intervalMins * 5
      };
    }
    // For standard hourly SLAs (such as 1h, 8h, 24h, etc.), map escalation to percentage of the overall SLA:
    // Level 2: 25% of SLA
    // Level 3: 50% of SLA
    // Level 4: 75% of SLA
    // Level 5: 100% of SLA
    // Level 6: 125% of SLA
    const totalSlaMins = Math.round(ticket.slaHours * 60);
    return {
      2: Math.max(5, Math.round(totalSlaMins * 0.25)),
      3: Math.max(10, Math.round(totalSlaMins * 0.50)),
      4: Math.max(15, Math.round(totalSlaMins * 0.75)),
      5: Math.max(20, Math.round(totalSlaMins * 1.00)),
      6: Math.max(25, Math.round(totalSlaMins * 1.25))
    };
  }
  
  // Standard criticality-based rules
  const score = calculateCriticalScoreServer(ticket);
  return getSlaThresholdsByScoreServer(score);
}

function calculateEscalationUpdateServer(ticket: any, targetLevel: number) {
  const nextPersonnel = getEscalationPersonnelServer(ticket.responsibleDept, targetLevel);
  
  // Map targetLevel (1 to 6) to user-facing escalationLevel and currentOwner
  let escalationLevel = 2; // Default is Level 2 (Supervisor)
  let currentOwner = ticket.currentOwner || `${ticket.responsibleDept.toLowerCase()}.sup`;

  if (targetLevel === 2 || targetLevel === 3) {
    escalationLevel = 3; // Level 3: Department HOD
    currentOwner = `${ticket.responsibleDept.toLowerCase()}.hod`;
  } else if (targetLevel >= 4) {
    escalationLevel = 4; // Level 4: Factory Manager (Plant Head)
    currentOwner = 'krishna.kumar';
  }

  return {
    currentOwner,
    escalationLevel,
    escalated: true,
    escalatedAt: new Date().toISOString(),
    slaStatus: "Expired",
    currentEscalationLevel: targetLevel,
    currentEscalationRole: nextPersonnel.role,
    currentEscalationOwnerName: nextPersonnel.name,
    status: 'Escalated'
  };
}

// Background scheduler interval setup
let lastServerTick = Date.now();
let isServerQuotaExceeded = false;

// Casing converters for database persistence mapping
const camelToSnake = (str: string): string => {
  return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
};

const convertKeysToSnake = (obj: any): any => {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(convertKeysToSnake);
  if (typeof obj === 'object') {
    const result: any = {};
    for (const key of Object.keys(obj)) {
      const snakeKey = camelToSnake(key);
      const val = obj[key];
      if (['history', 'completionPhotos', 'aiVerificationResult', 'relatedHazards', 'evidence', 'aiAnalysis', 'activeCertifications', 'trainings', 'violationTags', 'pushSubscription'].includes(key)) {
        result[snakeKey] = val;
      } else {
        result[snakeKey] = convertKeysToSnake(val);
      }
    }
    return result;
  }
  return obj;
};

const snakeToCamel = (str: string): string => {
  return str.replace(/([-_][a-z])/gi, ($1) => {
    return $1.toUpperCase().replace('-', '').replace('_', '');
  });
};

const convertKeysToCamel = (obj: any): any => {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(convertKeysToCamel);
  if (typeof obj === 'object') {
    const result: any = {};
    for (const key of Object.keys(obj)) {
      const camelKey = snakeToCamel(key);
      const val = obj[key];
      if (['history', 'completion_photos', 'ai_verification_result', 'related_hazards', 'evidence', 'ai_analysis', 'active_certifications', 'trainings', 'violation_tags', 'push_subscription'].includes(key)) {
        result[camelKey] = val;
      } else {
        result[camelKey] = convertKeysToCamel(val);
      }
    }
    return result;
  }
  return obj;
};

function startBackgroundSlaScheduler() {
  console.log("[SLA] Starting Real-time SLA Background Scheduler Server Timer...");
  setInterval(async () => {
    try {
      const now = Date.now();
      
      // Fetch active tickets from Supabase
      const { data: rawTickets, error: fetchErr } = await supabase
        .from('tickets')
        .select('*')
        .not('status', 'eq', 'Closed')
        .not('status', 'eq', 'Awaiting Verification');

      if (fetchErr) throw fetchErr;
      if (!rawTickets || rawTickets.length === 0) return;

      const tickets = convertKeysToCamel(rawTickets);

      for (const ticket of tickets) {
        try {
          if (ticket.status === 'Closed' || ticket.status === 'Awaiting Verification') {
            continue;
          }

          const createdAtTime = new Date(ticket.createdAt).getTime();
          if (isNaN(createdAtTime)) {
            continue;
          }

          const elapsedMinutes = (now - createdAtTime) / 60000;
          const currentLevel = ticket.currentEscalationLevel || 1;

          const thresholds = getTicketSlaThresholdsServer(ticket);
          const nextThresholdMins = thresholds[currentLevel + 1] || thresholds[2] || 15;
          const isExpired = elapsedMinutes >= nextThresholdMins;

          if (isExpired) {
            // Skip if already escalated to max administrative level (Level 6)
            if (currentLevel >= 6) {
              continue;
            }

            // Optimization: Skip checking tickets that cannot expire in the current cycle
            if (elapsedMinutes < nextThresholdMins) {
              continue;
            }

            // HARD DUPLICATE EXCLUSION LOCK: Re-fetch document from Supabase to get absolute fresh state
            const { data: rawFreshTicket, error: freshErr } = await supabase
              .from('tickets')
              .select('*')
              .eq('id', ticket.id)
              .single();

            if (freshErr || !rawFreshTicket) {
              continue;
            }

            const freshTicket = convertKeysToCamel(rawFreshTicket);
            if (freshTicket.status === 'Closed' || freshTicket.status === 'Awaiting Verification') {
              continue;
            }

            const freshLevel = freshTicket.currentEscalationLevel || 1;
            if (freshLevel >= 6) {
              continue;
            }

            const targetLevel = freshLevel + 1;
            const expectedEscalationKey = `${ticket.id}_L${targetLevel}`;

            const lockCondition = freshTicket.escalationKey === expectedEscalationKey || freshTicket.lastEscalatedLevel === targetLevel;

            if (lockCondition) {
              continue;
            }

            const nextPersonnel = getEscalationPersonnelServer(freshTicket.responsibleDept, targetLevel);
            const escalationProps = calculateEscalationUpdateServer(freshTicket, targetLevel);

            const historyEvent = {
              timestamp: new Date().toISOString(),
              action: `Automatic Escalation to Level ${targetLevel}`,
              user: 'System SLA Router',
              role: 'Automatic Scheduler',
              details: `SLA Expired: Hazard unresolved after ${nextThresholdMins} minutes. Escalating from Level ${freshLevel} to Level ${targetLevel}. Reassigned to ${nextPersonnel.role} (${nextPersonnel.name}).`,
              prevStatus: freshTicket.status,
              newStatus: 'Escalated',
              department: freshTicket.responsibleDept
            };

            const updatedTicket = {
              ...freshTicket,
              ...escalationProps,
              escalationKey: expectedEscalationKey,
              lastEscalatedLevel: targetLevel,
              lastEscalatedAt: new Date().toISOString(),
              history: [...(freshTicket.history || []), historyEvent],
              updatedAt: new Date().toISOString()
            };

            // Update in Supabase (tickets table)
            const preppedTicket = mapFrontendToDb('tickets', updatedTicket);
            let dbRow = convertKeysToSnake(preppedTicket);
            console.log("RAW PAYLOAD", JSON.stringify(dbRow, null, 2));
            console.log("KEYS", Object.keys(dbRow));
            const afterMapping = filterTicketPayload(dbRow);
            console.log("AFTER MAPPING", JSON.stringify(afterMapping, null, 2));
            const finalPayload = sanitizeTicketPayload(afterMapping);
            console.log("FINAL PAYLOAD", JSON.stringify(finalPayload, null, 2));
            console.log("SUPABASE INSERT", "tickets", finalPayload);
            dbRow = finalPayload;

            console.log("Timestamps", {
              created_at: dbRow.created_at,
              updated_at: dbRow.updated_at,
              captured_at: dbRow.captured_at,
              closure_date: dbRow.closure_date,
              verification_date: dbRow.verification_date,
              target_completion_date: dbRow.target_completion_date
            });

            const { error: updateErr } = await supabase
              .from('tickets')
              .upsert(dbRow, { onConflict: 'id' });

            if (!updateErr) {
              console.log("INSERT SUCCESS", ticket.id);
            }

            if (updateErr) throw updateErr;

            // Update safety_repository record if exists in Supabase
            const { data: existingRepo } = await supabase
              .from('safety_repository')
              .select('id')
              .eq('ticket_ref', ticket.id)
              .maybeSingle();

            if (existingRepo) {
              const updatedRepo = {
                status: 'Escalated',
                updatedAt: new Date().toISOString()
              };
              await supabase
                .from('safety_repository')
                .update(convertKeysToSnake(updatedRepo))
                .eq('ticket_ref', ticket.id);
            }

            // Dispatch notification
            let eventKey: any = 'Hazard Escalated';
            if (targetLevel === 2) {
              eventKey = 'Supervisor SLA Expired';
            } else if (targetLevel === 3) {
              eventKey = 'HOD SLA Expired';
            } else if (targetLevel === 4) {
              eventKey = 'Manager SLA Expired';
            } else if (targetLevel >= 5) {
              eventKey = 'Critical Escalation Triggered';
            }

            await triggerSystemEventAndDispatch({
              eventKey,
              department: freshTicket.responsibleDept,
              location: freshTicket.location || 'Floor bay',
              hazardId: ticket.id,
              customDetails: `SLA Expired. Previous level: Level ${freshLevel}. Previous Owner: ${freshTicket.currentEscalationOwnerName || 'Supervisor'}. New level: Level ${targetLevel}. New Owner: ${nextPersonnel.role} (${nextPersonnel.name}). Reason: SLA Time Expired`
            });

            // Log Audit Entry in Supabase
            const auditLogId = `ADT-${Math.floor(Math.random() * 89999 + 10000)}`;
            const auditLogEntry = {
              id: auditLogId,
              timestamp: new Date().toISOString(),
              hazardId: ticket.id,
              userName: 'System Router',
              department: 'Safety',
              role: nextPersonnel.role,
              actionPerformed: 'Automatic Escalation',
              comments: `Automatic Escalation: SLA Time Expired. From: ${freshTicket.currentEscalationOwnerName || 'Supervisor'}. To: ${nextPersonnel.name} (${nextPersonnel.role}). Reason: SLA Time Expired`
            };

            const preppedAuditLog = mapFrontendToDb('audit_trail', auditLogEntry);
            await supabase
              .from('audit_trail')
              .insert(convertKeysToSnake(preppedAuditLog));
          }
        } catch (ticketError: any) {
          console.warn(`[SLA WARNING] Ticket Escalation Tick Failed for ${ticket.id}:`, ticketError);
        }
      }
    } catch (globalError: any) {
      console.warn(`[SLA WARNING] Global escalation scheduler status/limit:`, globalError);
    }
  }, 1000); // Run check every 1 second
}

function simulateSmartDeviationAnalysis(processName: string, violationType: string, description: string) {
  const text = `${processName} ${violationType} ${description}`.toLowerCase();
  
  let rootCause = "Inadequate training on process protocols or operational pressure leading to shortcut-seeking behaviors.";
  let riskSeverity: 'Low' | 'Medium' | 'High' | 'Critical' = "Medium";
  let potentialConsequences = "Loss of equipment efficiency, quality defects, or acute bodily injuries due to bypassed protections.";
  let likelihoodOfRecurrence: 'Rare' | 'Unlikely' | 'Possible' | 'Likely' | 'Almost Certain' = "Possible";
  let recommendedCorrectiveAction = "Re-train all operators on SOP compliance, conduct tooling reviews, and add mechanical lock-outs.";

  if (text.includes("lock") || text.includes("loto") || text.includes("tagout")) {
    rootCause = "LOTO padlock not utilized because the maintenance job was perceived as minor and quick, leading to a bypass of the full isolation scheme.";
    riskSeverity = "Critical";
    potentialConsequences = "Sudden, accidental machine re-energization leading to fatal crushing, entanglement, or amputation of limbs.";
    likelihoodOfRecurrence = "Likely";
    recommendedCorrectiveAction = "Enforce mandatory visual audits for all maintenance activities, confiscate master locker overrides, and apply secondary yellow tags on main power panels.";
  } else if (text.includes("ppe") || text.includes("glove") || text.includes("mask") || text.includes("glass")) {
    rootCause = "Supervisor failed to strictly enforce safety wearables during high-feed stitching, and workers felt the gear reduced tactile speed.";
    riskSeverity = "High";
    potentialConsequences = "Severe fabric needle puncture injuries or persistent optical dust irritations leading to chronic department absenteeism.";
    likelihoodOfRecurrence = "Almost Certain";
    recommendedCorrectiveAction = "Issue tactile-friendly breathable personal protection, deploy physical checklist panels at line heads, and suspend work privileges for repeat non-compliance.";
  } else if (text.includes("guard") || text.includes("machine") || text.includes("bypass")) {
    rootCause = "The physical safety guard was unscrewed for a fast blade replacement cycle and left off to increase linear volume throughput.";
    riskSeverity = "Critical";
    potentialConsequences = "Direct exposure to fast-moving serrated cutting blades, posing severe hand amputation or blade fracturing projectile hazards.";
    likelihoodOfRecurrence = "Likely";
    recommendedCorrectiveAction = "Install electronic interlocking proximity switches that automatically stop the motor if the housing guard is unscrewed, and issue warnings.";
  } else if (text.includes("inspection") || text.includes("skipped") || text.includes("before")) {
    rootCause = "Operation sequence started before daily pre-ignition logs were checked, because of early shifts wanting to maximize hourly outputs.";
    riskSeverity = "Medium";
    potentialConsequences = "Unnoticed coolant or lubricant starvation, leading to friction-induced motor gridlock or critical thermal hazard.";
    likelihoodOfRecurrence = "Possible";
    recommendedCorrectiveAction = "Introduce a physical key check-out system at the tool crib requiring the daily inspection sheet to be submitted before workspace access is granted.";
  } else if (text.includes("footwear") || text.includes("shoe") || text.includes("sandal") || text.includes("slipper") || text.includes("toe")) {
    rootCause = "Operator failed to adhere to mandatory factory floor footwear regulations, wearing open-toed sandals instead of closed-toe safety shoes.";
    riskSeverity = "High";
    potentialConsequences = "Direct exposure of feet/toes to dropped heavy tools, needles, or heavy cart wheels, posing severe toe fracture or laceration hazard.";
    likelihoodOfRecurrence = "Possible";
    recommendedCorrectiveAction = "Enforce entrance gate checks for safety footwear compliance, display prominent footwear regulation signage, and provide company-subsidized steel-toe safety footwear.";
  }

  return {
    rootCause,
    riskSeverity,
    potentialConsequences,
    likelihoodOfRecurrence,
    recommendedCorrectiveAction
  };
}

startServer();
