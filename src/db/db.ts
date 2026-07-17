/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Ticket, TicketStatus, RiskLevel } from '../types';
import { supabase } from '../lib/supabase';
import { mapFrontendToDb, filterTicketPayload, sanitizeTicketPayload, registerValidUserId } from './schemaMapper';

// ==========================================
// SUPABASE UTILITIES & ERROR HANDLING
// ==========================================

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {},
    operationType,
    path
  };
  console.error('Database Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Session-level and localStorage-cached state to flag quota exhaustion and prevent continuous error calls
let isFirestoreQuotaExceeded = false;
if (typeof window !== 'undefined') {
  try {
    isFirestoreQuotaExceeded = window.localStorage.getItem('s360_quota_exceeded') === 'true';
  } catch (e) {
    // Keep as false
  }

  // ==========================================================================
  // STARTUP SANITIZATION: HEAL AND DECONGEST LOCALSTORAGE OF OLD BULKY IMAGES
  // ==========================================================================
  try {
    const keys = ['s360_hazards', 's360_near_misses_db', 's360_behavioral_observations', 's360_process_deviations', 's360_safety_repository'];
    keys.forEach(key => {
      const val = window.localStorage.getItem(key);
      if (val && val.includes('data:image') && val.length > 300000) {
        console.log(`[STARTUP SANITIZATION] Cleaning ${key} (${(val.length/1024).toFixed(1)} KB)...`);
        try {
          const parsed = JSON.parse(val);
          if (Array.isArray(parsed)) {
            const cleaned = parsed.map((item: any) => {
              if (item && typeof item === 'object') {
                for (const k of Object.keys(item)) {
                  if (typeof item[k] === 'string' && item[k].startsWith('data:image') && item[k].length > 25000) {
                    item[k] = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><rect width='100' height='100' fill='%23cbd5e1'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='10' fill='%23475569'>Optimized Image</text></svg>";
                  } else if (item[k] && typeof item[k] === 'object') {
                    for (const subK of Object.keys(item[k])) {
                      if (typeof item[k][subK] === 'string' && item[k][subK].startsWith('data:image') && item[k][subK].length > 25000) {
                        item[k][subK] = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><rect width='100' height='100' fill='%23cbd5e1'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='10' fill='%23475569'>Optimized Image</text></svg>";
                      }
                    }
                  }
                }
              }
              return item;
            });
            window.localStorage.setItem(key, JSON.stringify(cleaned));
          }
        } catch {
          window.localStorage.removeItem(key);
        }
      }
    });
  } catch (err) {
    console.warn("Startup sanitization failed:", err);
  }
}

// ============================================================================
// ULTRA-HIGH PERFORMANCE BASE64 RECIPROCATED COMPRESSION UTILITIES
// ============================================================================
async function compressBase64Image(base64Str: string, maxWidth = 180, maxHeight = 180, quality = 0.5): Promise<string> {
  if (typeof window === 'undefined') return base64Str;
  return new Promise((resolve) => {
    if (!base64Str || !base64Str.startsWith('data:image')) {
      resolve(base64Str);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }
        const canvas = window.document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(base64Str);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed);
      } catch (err) {
        resolve(base64Str);
      }
    };
    img.onerror = () => resolve(base64Str);
    img.src = base64Str;
  });
}

// Recursively clean and downscale bulky images in objects/lists
async function compressBulkyFieldsInObject(item: any): Promise<any> {
  if (item === null || item === undefined) return item;
  if (typeof item === 'string') {
    if (item.length > 5000 && item.startsWith('data:image')) {
      const compressed = await compressBase64Image(item);
      if (compressed.length > 30000) {
        return "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><rect width='100' height='100' fill='%23cbd5e1'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='10' fill='%23475569'>Optimized Image</text></svg>";
      }
      return compressed;
    }
    return item;
  }
  if (Array.isArray(item)) {
    const arr = [];
    for (const val of item) {
      arr.push(await compressBulkyFieldsInObject(val));
    }
    return arr;
  }
  if (typeof item === 'object') {
    const copy: any = {};
    for (const key of Object.keys(item)) {
      copy[key] = await compressBulkyFieldsInObject(item[key]);
    }
    return copy;
  }
  return item;
}

function hasBase64Image(obj: any): boolean {
  if (!obj) return false;
  if (typeof obj === 'string') {
    return obj.startsWith('data:image/');
  }
  if (Array.isArray(obj)) {
    return obj.some(item => hasBase64Image(item));
  }
  if (typeof obj === 'object') {
    return Object.values(obj).some(val => hasBase64Image(val));
  }
  return false;
}

function stripPayloadFields(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') {
    if (obj.startsWith('data:image/')) {
      console.log(`[STRIP] Stripping Base64 image data string`);
      return "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><rect width='100' height='100' fill='%23cbd5e1'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='10' fill='%23475569'>Stripped Image</text></svg>";
    }
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(item => stripPayloadFields(item));
  }
  if (typeof obj === 'object') {
    const copy: any = {};
    for (const key of Object.keys(obj)) {
      const lowerKey = key.toLowerCase();
      // 1. Strip history arrays
      if (key === 'history' && Array.isArray(obj[key])) {
        console.log(`[STRIP] Stripping history array field: ${key}`);
        continue;
      }
      // 2. Strip AI explanation text / objects
      if ((key === 'aiExplanation' || key === 'aiAnalysis' || lowerKey.includes('explanation') || lowerKey.includes('ai_analysis')) && typeof obj[key] === 'object') {
        console.log(`[STRIP] Stripping AI explanation/analysis field: ${key}`);
        continue;
      }
      if (key === 'aiExplanationText' || lowerKey.includes('aiexplanation') || lowerKey.includes('ai_explanation')) {
        console.log(`[STRIP] Stripping AI explanation text field: ${key}`);
        continue;
      }
      // 3. Strip temporary UI fields
      if (key.startsWith('_') || key === 'temp' || lowerKey.includes('tempui') || lowerKey.includes('temporary')) {
        console.log(`[STRIP] Stripping temporary UI field: ${key}`);
        continue;
      }
      copy[key] = stripPayloadFields(obj[key]);
    }
    return copy;
  }
  return obj;
}

function prepareFirestorePayload(payload: any, collection: string, id: string): any {
  if (!payload) return payload;

  const payloadStr = JSON.stringify(payload);
  let bytes = payloadStr.length;
  if (typeof TextEncoder !== 'undefined') {
    try {
      bytes = new TextEncoder().encode(payloadStr).length;
    } catch (e) {
      // ignore
    }
  }
  const payloadSizeKB = bytes / 1024;
  const numFields = Object.keys(payload).length;
  const hasBase64 = hasBase64Image(payload);

  console.log(`[FIRESTORE WRITE MONITOR] Write pending to '${collection}' (ID: ${id})`);
  console.log(`- Serialized payload size: ${payloadSizeKB.toFixed(2)} KB`);
  console.log(`- Top-level fields: ${numFields}`);
  console.log(`- Base64 images exist: ${hasBase64}`);

  if (payloadSizeKB > 500) {
    console.warn(`[FIRESTORE SIZE WARNING] Payload size of ${payloadSizeKB.toFixed(2)} KB exceeds 500 KB limit for '${collection}' (ID: ${id}). Initiating automatic stripping...`);
    const stripped = stripPayloadFields(payload);
    
    const updatedStr = JSON.stringify(stripped);
    let updatedBytes = updatedStr.length;
    if (typeof TextEncoder !== 'undefined') {
      try {
        updatedBytes = new TextEncoder().encode(updatedStr).length;
      } catch (e) {
        // ignore
      }
    }
    const updatedSizeKB = updatedBytes / 1024;
    console.log(`[FIRESTORE SIZE MONITOR] Post-stripping payload size: ${updatedSizeKB.toFixed(2)} KB`);
    return stripped;
  }

  return payload;
}

const camelToSnake = (str: string): string => {
  return str.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
};

export const convertKeysToSnake = (obj: any): any => {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(convertKeysToSnake);
  if (typeof obj === 'object') {
    const result: any = {};
    for (const key of Object.keys(obj)) {
      const snakeKey = camelToSnake(key);
      const val = obj[key];
      // Keep JSON properties as is
      if (['history', 'completionPhotos', 'aiVerificationResult', 'relatedHazards', 'evidence', 'aiAnalysis', 'activeCertifications', 'trainings', 'violationTags'].includes(key)) {
        result[snakeKey] = val;
      } else {
        result[snakeKey] = convertKeysToSnake(val);
      }
    }
    return result;
  }
  return obj;
};

export const saveToFirestore = async (collectionName: string, id: string, data: any) => {
  let logType = '';
  if (collectionName === 'tickets' || collectionName === 'hazards') {
    logType = 'Hazard';
  } else if (collectionName === 'near_misses') {
    logType = 'Near Miss';
  } else if (collectionName === 'observations' || collectionName === 'behavioral_observations') {
    logType = 'Behavioral Observation';
  } else if (collectionName === 'process_deviations' || collectionName === 'process_deviation') {
    logType = 'Process Deviation';
  }

  if (logType) {
    console.log(`[DB] Creating ${logType}: ${id}`);
  }

  try {
    // Clean and compress bulky fields asynchronously
    const compressedData = await compressBulkyFieldsInObject(data);
    const cleanData = JSON.parse(JSON.stringify(compressedData));
    
    // Remove fields with undefined values to prevent JSON issues
    Object.keys(cleanData).forEach(key => {
      if (cleanData[key] === undefined) {
        delete cleanData[key];
      }
    });

    // 1. INSTANT LOCAL STORAGE SYNC (OFFLINE-FIRST RESILIENCE FIRST)
    if (typeof window !== 'undefined') {
      try {
        if (collectionName === 'tickets') {
          const current = JSON.parse(window.localStorage.getItem('s360_hazards') || '[]');
          const filtered = current.filter((item: any) => item.id !== id);
          filtered.unshift(cleanData);
          window.localStorage.setItem('s360_hazards', JSON.stringify(filtered));
        } else if (collectionName === 'near_misses') {
          const current = JSON.parse(window.localStorage.getItem('s360_near_misses_db') || '[]');
          const filtered = current.filter((item: any) => item.id !== id);
          filtered.unshift(cleanData);
          window.localStorage.setItem('s360_near_misses_db', JSON.stringify(filtered));
        } else if (collectionName === 'observations' || collectionName === 'behavioral_observations') {
          const current = JSON.parse(window.localStorage.getItem('s360_behavioral_observations') || '[]');
          const filtered = current.filter((item: any) => item.id !== id);
          const cleanObj = {
            id: id || cleanData.id || `BBS-${Math.floor(Math.random() * 899 + 100)}`,
            observerName: cleanData.observerName || cleanData.observerOfficerName || 'Observer',
            observerRole: cleanData.observerRole || 'Safety Expert',
            department: cleanData.department || cleanData.targetDepartment || 'Store',
            timestamp: cleanData.timestamp || cleanData.createdAt || new Date().toISOString(),
            type: cleanData.type || cleanData.behaviorType || 'Safe Act',
            category: cleanData.category || cleanData.bbsCategory || 'General',
            description: cleanData.description || cleanData.detailedObservationNotes || '',
            severity: cleanData.severity || cleanData.riskSeverity || 'Medium',
            location: cleanData.location || 'Floor Area',
            immediateActionTaken: cleanData.immediateActionTaken || 'Logged',
            status: cleanData.status || 'Closed'
          };
          filtered.unshift(cleanObj);
          window.localStorage.setItem('s360_behavioral_observations', JSON.stringify(filtered));
        } else if (collectionName === 'users') {
          if (cleanData.isSession || cleanData.loginTimestamp) {
            const current = JSON.parse(window.localStorage.getItem('s360_sessions') || '[]');
            const filtered = current.filter((item: any) => item.sessionId !== id);
            filtered.unshift({ sessionId: id, ...cleanData });
            window.localStorage.setItem('s360_sessions', JSON.stringify(filtered));
          } else {
            const current = JSON.parse(window.localStorage.getItem('s360_users') || '[]');
            const filtered = current.filter((item: any) => item.username !== cleanData.username && item.userId !== id);
            filtered.unshift(cleanData);
            window.localStorage.setItem('s360_users', JSON.stringify(filtered));
          }
        } else if (collectionName === 'corrective_actions') {
          const current = JSON.parse(window.localStorage.getItem('s360_corrective_actions') || '[]');
          const filtered = current.filter((item: any) => item.hazardId !== id);
          filtered.unshift(cleanData);
          window.localStorage.setItem('s360_corrective_actions', JSON.stringify(filtered));
        } else if (collectionName === 'escalations') {
          const current = JSON.parse(window.localStorage.getItem('s360_escalations') || '[]');
          const filtered = current.filter((item: any) => item.id !== id);
          filtered.unshift(cleanData);
          window.localStorage.setItem('s360_escalations', JSON.stringify(filtered));
        } else if (collectionName === 'audit_trail') {
          const current = JSON.parse(window.localStorage.getItem('s360_audit_trail') || '[]');
          const filtered = current.filter((item: any) => item.id !== id);
          filtered.unshift(cleanData);
          window.localStorage.setItem('s360_audit_trail', JSON.stringify(filtered));
        } else if (collectionName === 'process_deviations' || collectionName === 'process_deviation') {
          const current = JSON.parse(window.localStorage.getItem('s360_process_deviations') || '[]');
          const filtered = current.filter((item: any) => item.id !== id);
          filtered.unshift(cleanData);
          window.localStorage.setItem('s360_process_deviations', JSON.stringify(filtered));
        }
        window.dispatchEvent(new Event('storage'));
      } catch (storageErr) {
        console.error("Local storage sync error:", storageErr);
      }
    }

    // 2. SUPABASE WRITE (ASYNCHRONOUS BACKGROUND FOR SNAPPY UI)
    Promise.resolve().then(async () => {
      let writeSuccess = false;
      let lastError: any = null;
      const maxAttempts = 3;

      let tableName = collectionName;
      let conflictColumn = 'id';

      if (tableName === 'tickets' || tableName === 'hazards') {
        tableName = 'tickets';
      } else if (tableName === 'near_misses') {
        tableName = 'near_misses';
      } else if (tableName === 'observations' || tableName === 'behavioral_observations') {
        tableName = 'behavioral_observations';
      } else if (tableName === 'users') {
        tableName = 'users';
        conflictColumn = 'user_id';
      } else if (tableName === 'corrective_actions') {
        tableName = 'corrective_actions';
        conflictColumn = 'hazard_id';
      } else if (tableName === 'escalations' || tableName === 'sla_escalation') {
        tableName = 'sla_escalations';
      } else if (tableName === 'audit_trail') {
        tableName = 'audit_trail';
      } else if (tableName === 'process_deviations' || tableName === 'process_deviation') {
        tableName = 'process_deviations';
      } else if (tableName === 'safety_repository') {
        tableName = 'safety_repository';
      } else if (tableName === 'safety_passports') {
        tableName = 'safety_passports';
      } else if (tableName === 'notifications') {
        tableName = 'notifications';
      } else if (tableName === 'notification_preferences') {
        tableName = 'notification_preferences';
        conflictColumn = 'user_id';
      }

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          let preppedCleanData = { ...cleanData };

          if (tableName === 'users') {
            preppedCleanData.userId = id;
            if (preppedCleanData.password && !preppedCleanData.password.startsWith('$pbkdf2$')) {
              preppedCleanData.password = hashPassword(preppedCleanData.password);
            }
          }

          if (tableName === 'safety_repository' && preppedCleanData.recordType === 'Hazard') {
            delete preppedCleanData.rawRecord;
            preppedCleanData.ticketRef = id;
            const metadataKeys = ['id', 'ticketRef', 'recordType', 'department', 'description', 'severity', 'status', 'reporterName', 'date', 'updatedAt'];
            Object.keys(preppedCleanData).forEach(k => {
              if (!metadataKeys.includes(k)) {
                delete preppedCleanData[k];
              }
            });
          }

          const mappedData = mapFrontendToDb(tableName, preppedCleanData);
          let dbRow = convertKeysToSnake(mappedData);
          if (tableName === 'tickets') {
            console.log("RAW PAYLOAD", JSON.stringify(dbRow, null, 2));
            console.log("KEYS", Object.keys(dbRow));
            const afterMapping = filterTicketPayload(dbRow);
            console.log("AFTER MAPPING", JSON.stringify(afterMapping, null, 2));
            const finalPayload = sanitizeTicketPayload(afterMapping);
            console.log("FINAL PAYLOAD", JSON.stringify(finalPayload, null, 2));
            console.log("SUPABASE INSERT", tableName, finalPayload);
            dbRow = finalPayload;

            // Step 7: Print every timestamp before insertion
            console.log("Timestamps", {
              created_at: dbRow.created_at,
              updated_at: dbRow.updated_at,
              captured_at: dbRow.captured_at,
              closure_date: dbRow.closure_date,
              verification_date: dbRow.verification_date,
              target_completion_date: dbRow.target_completion_date
            });
          }
          const { error } = await supabase.from(tableName).upsert(dbRow, { onConflict: conflictColumn });
          if (!error) {
            if (tableName === 'tickets') {
              console.log("INSERT SUCCESS", id);
            } else if (tableName === 'users') {
              registerValidUserId(dbRow.user_id || id);
            }
          }
          if (error) throw error;

          if (logType) {
            console.log(`[DB] ${logType} Saved Successfully in Supabase on attempt ${attempt}: ${id}`);
          }
          writeSuccess = true;
          break;
        } catch (err: any) {
          lastError = err;
          console.warn(`[SUPABASE WRITE WARNING] Table: ${tableName}, ID: ${id}, Attempt: ${attempt}/${maxAttempts}. Error: ${err?.message || String(err)}`);
          if (attempt < maxAttempts) {
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        }
      }
    });

    // 3. AUTO SYNC TO SAFETY REPOSITORY
    let repoRecord: any = null;
    const nowIso = new Date().toISOString();

    if (collectionName === 'tickets' || collectionName === 'hazards') {
      repoRecord = {
        id: cleanData.id || id,
        recordType: 'Hazard',
        department: cleanData.responsibleDept || cleanData.reportingDept || 'Store',
        description: cleanData.title || cleanData.type || '',
        severity: cleanData.riskLevel || 'Moderate',
        status: cleanData.status || 'Open',
        date: cleanData.createdAt || nowIso,
        reporterName: (cleanData.history && cleanData.history[0]?.user) || 'Operator',
        rawRecord: cleanData,
        updatedAt: nowIso
      };
    } else if (collectionName === 'near_misses') {
      repoRecord = {
        id: cleanData.id || id,
        recordType: 'Near Miss',
        department: cleanData.department || 'Store',
        description: cleanData.description || '',
        severity: cleanData.severity || 'Medium',
        status: cleanData.status || 'Open',
        date: cleanData.dateTime || nowIso,
        reporterName: cleanData.reportedBy || 'Staff',
        rawRecord: cleanData,
        updatedAt: nowIso
      };
    } else if (collectionName === 'observations' || collectionName === 'behavioral_observations') {
      repoRecord = {
        id: cleanData.id || id,
        recordType: 'Behavioral Observation',
        department: cleanData.department || cleanData.targetDepartment || 'Store',
        description: cleanData.description || cleanData.detailedObservationNotes || cleanData.category || '',
        severity: cleanData.severity || cleanData.riskSeverity || 'Medium',
        status: cleanData.status || 'Closed',
        date: cleanData.timestamp || cleanData.createdAt || nowIso,
        reporterName: cleanData.observerName || cleanData.observerOfficerName || 'Observer',
        rawRecord: cleanData,
        updatedAt: nowIso
      };
    } else if (collectionName === 'process_deviations' || collectionName === 'process_deviation') {
      repoRecord = {
        id: cleanData.id || id,
        recordType: 'Process Deviation',
        department: cleanData.department || 'Store',
        description: `Shortcut violation: ${cleanData.processName || ''} - ${cleanData.description || ''}`,
        severity: cleanData.aiAnalysis?.riskSeverity || 'Medium',
        status: cleanData.status || 'Open',
        date: cleanData.dateTime || nowIso,
        reporterName: cleanData.reportedBy || 'Staff',
        rawRecord: cleanData,
        updatedAt: nowIso
      };
    }

    if (repoRecord) {
      if (typeof window !== 'undefined') {
        try {
          const currentRepoList = JSON.parse(window.localStorage.getItem('s360_safety_repository') || '[]');
          const cleanList = currentRepoList.filter((item: any) => item.id !== repoRecord.id);
          cleanList.unshift(repoRecord);
          window.localStorage.setItem('s360_safety_repository', JSON.stringify(cleanList));
          window.dispatchEvent(new Event('storage'));
        } catch (e) {
          console.warn("Local storage repository sync error:", e);
        }
      }

      Promise.resolve().then(async () => {
        let writeSuccess = false;
        const maxAttempts = 3;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          try {
            const preppedRepoRecord = mapFrontendToDb('safety_repository', {
              ...repoRecord,
              ticketRef: (collectionName === 'tickets' || collectionName === 'hazards') ? id : repoRecord.ticketRef
            });

            const dbRow = convertKeysToSnake(preppedRepoRecord);
            const { error } = await supabase.from('safety_repository').upsert(dbRow, { onConflict: 'id' });
            if (error) throw error;
            writeSuccess = true;
            break;
          } catch (err) {
            console.warn(`[SUPABASE REPO WRITE WARNING] Attempt: ${attempt}/${maxAttempts}. Error:`, err);
            if (attempt < maxAttempts) {
              await new Promise(resolve => setTimeout(resolve, 1000));
            }
          }
        }
      });
    }
  } catch (error) {
    console.warn("Global database save handler warning:", error);
  }
};

async function testConnection() {
  try {
    const { error } = await supabase.from('users').select('username').limit(1);
    if (error) throw error;
    console.log("Supabase connection verified successfully.");
  } catch (error) {
    console.log("Supabase connection status checked:", error);
  }
}
testConnection();

// ==========================================
// 1. DATABASE SCHEMA TYPES
// ==========================================

// Synchronous robust custom hashing helper that converts a password into a 64-char hex string
export function hashPassword(password: string): string {
  if (!password) return "";
  let salted = password + "EnterpriseSafetySalt2026_SecureKey";
  let h1 = 0x811c9dc5;
  for (let i = 0; i < salted.length; i++) {
    h1 ^= salted.charCodeAt(i);
    h1 += (h1 << 1) + (h1 << 4) + (h1 << 7) + (h1 << 8) + (h1 << 24);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  
  let h2 = 0x55555555;
  for (let i = salted.length - 1; i >= 0; i--) {
    h2 ^= salted.charCodeAt(i);
    h2 += (h2 << 5) + (h2 << 2);
  }
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  
  let h3 = 0xAAAAAAAA;
  for (let i = 0; i < salted.length; i++) {
    h3 = Math.imul(h3 ^ salted.charCodeAt(i), 0x5bd1e995);
  }
  const part3 = (h3 >>> 0).toString(16).padStart(8, '0');

  let h4 = 0x12345678;
  for (let i = 0; i < salted.length; i += 2) {
    h4 ^= (salted.charCodeAt(i) << 8) | (salted.charCodeAt(i+1) || 0);
    h4 = Math.imul(h4, 19);
  }
  const part4 = (h4 >>> 0).toString(16).padStart(8, '0');

  return (part1 + part2 + part3 + part4).toUpperCase();
}

export interface DbUser {
  userId?: string;
  username: string;
  fullName: string;
  name: string;
  role: string;
  level: string; // 1 to 6 (system owner, fm, etc.)
  department: string;
  password?: string;
  loginType: 'Password' | 'One-Touch' | 'One-Touch Login';
  employeeId?: string;
  designation?: string;
  contactNumber?: string;
  email?: string;
  accountStatus?: 'Active' | 'Inactive' | 'Locked';
  oneTouchLogin?: boolean;
  loginMethod?: string;
  authenticationType?: string;
}

// Global deterministic mapping function for userIds
export function getUserIdByName(nameOrUsername: string | undefined | null): string {
  if (!nameOrUsername) return 'USR_SYSTEM';
  const clean = nameOrUsername.trim().toLowerCase();
  
  // Specific pre-defined direct matches for operators and safety passport owners
  if (clean === 'dinesh kumar' || clean === 'dinesh' || clean === 'shp-2026-0034') return 'USR_SHP_0034';
  if (clean === 'pooja sharma' || clean === 'pooja' || clean === 'shp-2026-0156') return 'USR_SHP_0156';
  if (clean === 'manoj singh' || clean === 'manoj' || clean === 'shp-2026-0241') return 'USR_SHP_0241';
  if (clean === 'amina khatun' || clean === 'amina' || clean === 'shp-2026-0562') return 'USR_SHP_0562';
  
  if (clean === 'krishna kumar' || clean === 'krishna.kumar') return 'USR_KRISHNA_KUMAR';
  if (clean === 'varalakshmi' || clean === 'store.hod' || clean === 'varalakshmi gm' || clean === 'oe.hod') return 'USR_VARALAKSHMI';
  if (clean === 'shivaraju' || clean === 'cad.hod') return 'USR_SHIVARAJU';
  if (clean === 'dhanaraj gopal' || clean === 'dhanaraj' || clean === 'sampling.hod') return 'USR_DHANARAJ_GOPAL';
  if (clean === 'sachin' || clean === 'cutting.hod') return 'USR_SACHIN';
  if (clean === 'vishal' || clean === 'sewing.hod') return 'USR_VISHAL';
  if (clean === 'murthy' || clean === 'finishing.hod') return 'USR_MURTHY';
  if (clean === 'arun' || clean === 'ie.hod') return 'USR_ARUN';
  if (clean === 'thulasi' || clean === 'quality.hod') return 'USR_THULASI';
  if (clean === 'balamurugan' || clean === 'safety.hod') return 'USR_BALAMURUGAN';
  if (clean === 'sudhakar' || clean === 'maintenance.hod') return 'USR_SUDHAKAR';
  if (clean === 'selvakumar' || clean === 'hr.hod') return 'USR_SELVAKUMAR';
  if (clean === 'sundharrajan' || clean === 'refinishing.hod') return 'USR_SUNDHARRAJAN';
  if (clean === 'anantha kumar' || clean === 'warehouse.hod') return 'USR_ANANTHA_KUMAR';

  if (clean === 'anil mehta') return 'USR_ANIL_MEHTA';
  if (clean === 'sunita rao') return 'USR_SUNITA_RAO';
  if (clean === 'david jin') return 'USR_DAVID_JIN';
  if (clean === 'priya sharma') return 'USR_PRIYA_SHARMA';
  if (clean === 'li wei') return 'USR_LI_WEI';
  if (clean === 'sanjay dutt') return 'USR_SANJAY_DUTT';
  if (clean === 'meenakshi nathan') return 'USR_MEENAKSHI_NATHAN';
  if (clean === 'rekha sen') return 'USR_REKHA_SEN';
  if (clean === 'rajesh kumar') return 'USR_RAJESH_KUMAR';
  if (clean === 'aslam khan') return 'USR_ASLAM_KHAN';

  // Fallback general pattern
  const formatted = clean.replace(/[^a-z0-9]/g, '_').toUpperCase();
  return `USR_${formatted}`;
}

export interface DbCorrectiveAction {
  hazardId: string;
  actionTaken: string;
  comments: string;
  uploadedBy: string;
  uploadDate: string;
  afterImage: string; // Base64 or URL
}

export interface DbEscalation {
  id: string;
  hazardId: string;
  level: number;
  escalationRole: string;
  ownerName: string;
  escalatedAt: string; // ISO
}

export interface DbAuditTrailEntry {
  id: string;
  timestamp: string; // ISO string
  hazardId: string;
  userName: string;
  department: string;
  role: string;
  actionPerformed: string;
  comments: string;
  previousStatus?: string;
  newStatus?: string;
}

// ==========================================
// 2. DEMO REPOSITORIES
// ==========================================

export const DEMO_CREDENTIALS: DbUser[] = [];
export const OLD_DEMO_CREDENTIALS: DbUser[] = [
  // Level 4 – Factory Manager
  {
    username: 'krishna.kumar',
    name: 'Krishna Kumar',
    fullName: 'Krishna Kumar',
    department: 'Factory Management',
    role: 'Factory Manager',
    level: 'L4',
    password: 'FM@2026',
    loginType: 'Password'
  },
  // Level 3 – HOD Accounts
  {
    username: 'store.hod',
    name: 'Varalakshmi',
    fullName: 'Varalakshmi',
    department: 'Store',
    role: 'HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  {
    username: 'cad.hod',
    name: 'Shivaraju',
    fullName: 'Shivaraju',
    department: 'CAD',
    role: 'HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  {
    username: 'sampling.hod',
    name: 'Dhanaraj Gopal',
    fullName: 'Dhanaraj Gopal',
    department: 'Sampling',
    role: 'HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  {
    username: 'cutting.hod',
    name: 'Sachin',
    fullName: 'Sachin',
    department: 'Cutting',
    role: 'HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  {
    username: 'sewing.hod',
    name: 'Vishal',
    fullName: 'Vishal',
    department: 'Sewing',
    role: 'HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  {
    username: 'finishing.hod',
    name: 'Murthy',
    fullName: 'Murthy',
    department: 'Finishing',
    role: 'HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  {
    username: 'ie.hod',
    name: 'Arun',
    fullName: 'Arun',
    department: 'Warehouse IE',
    role: 'HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  {
    username: 'quality.hod',
    name: 'Thulasi',
    fullName: 'Thulasi',
    department: 'Quality',
    role: 'HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  {
    username: 'oe.hod',
    name: 'Varalakshmi GM',
    fullName: 'Varalakshmi GM',
    department: 'Operational Excellence',
    role: 'HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  {
    username: 'safety.hod',
    name: 'Balamurugan',
    fullName: 'Balamurugan',
    department: 'Safety',
    role: 'Safety HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  {
    username: 'maintenance.hod',
    name: 'Sudhakar',
    fullName: 'Sudhakar',
    department: 'Maintenance',
    role: 'HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  {
    username: 'hr.hod',
    name: 'Selvakumar',
    fullName: 'Selvakumar',
    department: 'HR',
    role: 'HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  {
    username: 'refinishing.hod',
    name: 'Sundharrajan',
    fullName: 'Sundharrajan',
    department: 'Refinishing',
    role: 'HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  {
    username: 'warehouse.hod',
    name: 'Anantha Kumar',
    fullName: 'Anantha Kumar',
    department: 'Warehouse',
    role: 'HOD',
    level: 'L3',
    password: 'HOD@2026',
    loginType: 'Password'
  },
  // Level 2 – Supervisor Accounts
  {
    username: 'store.sup',
    name: 'Store Supervisor',
    fullName: 'Store Supervisor',
    department: 'Store',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'cad.sup',
    name: 'CAD Supervisor',
    fullName: 'CAD Supervisor',
    department: 'CAD',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'sampling.sup',
    name: 'Sampling Supervisor',
    fullName: 'Sampling Supervisor',
    department: 'Sampling',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'cutting.sup',
    name: 'Cutting Supervisor',
    fullName: 'Cutting Supervisor',
    department: 'Cutting',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'sewing.sup',
    name: 'Sewing Supervisor',
    fullName: 'Sewing Supervisor',
    department: 'Sewing',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'finishing.sup',
    name: 'Finishing Supervisor',
    fullName: 'Finishing Supervisor',
    department: 'Finishing',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'ie.sup',
    name: 'IE Supervisor',
    fullName: 'IE Supervisor',
    department: 'Warehouse IE',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'quality.sup',
    name: 'Quality Supervisor',
    fullName: 'Quality Supervisor',
    department: 'Quality',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'oe.sup',
    name: 'OE Supervisor',
    fullName: 'OE Supervisor',
    department: 'Operational Excellence',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'safety.sup',
    name: 'Safety Supervisor',
    fullName: 'Safety Supervisor',
    department: 'Safety',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'maintenance.sup',
    name: 'Maintenance Supervisor',
    fullName: 'Maintenance Supervisor',
    department: 'Maintenance',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'hr.sup',
    name: 'HR Supervisor',
    fullName: 'HR Supervisor',
    department: 'HR',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'refinishing.sup',
    name: 'Refinishing Supervisor',
    fullName: 'Refinishing Supervisor',
    department: 'Refinishing',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'warehouse.sup',
    name: 'Warehouse Supervisor',
    fullName: 'Warehouse Supervisor',
    department: 'Warehouse',
    role: 'Supervisor',
    level: 'L2',
    password: '',
    loginType: 'One-Touch Login'
  },
  // Level 1 – Operator Accounts
  {
    username: 'store.op',
    name: 'Store Operator',
    fullName: 'Store Operator',
    department: 'Store',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'cad.op',
    name: 'CAD Operator',
    fullName: 'CAD Operator',
    department: 'CAD',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'sampling.op',
    name: 'Sampling Operator',
    fullName: 'Sampling Operator',
    department: 'Sampling',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'cutting.op',
    name: 'Cutting Operator',
    fullName: 'Cutting Operator',
    department: 'Cutting',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'sewing.op',
    name: 'Sewing Operator',
    fullName: 'Sewing Operator',
    department: 'Sewing',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'finishing.op',
    name: 'Finishing Operator',
    fullName: 'Finishing Operator',
    department: 'Finishing',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'ie.op',
    name: 'IE Operator',
    fullName: 'IE Operator',
    department: 'Warehouse IE',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'quality.op',
    name: 'Quality Operator',
    fullName: 'Quality Operator',
    department: 'Quality',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'oe.op',
    name: 'OE Operator',
    fullName: 'OE Operator',
    department: 'Operational Excellence',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'safety.op',
    name: 'Safety Operator',
    fullName: 'Safety Operator',
    department: 'Safety',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'maintenance.op',
    name: 'Maintenance Operator',
    fullName: 'Maintenance Operator',
    department: 'Maintenance',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'hr.op',
    name: 'HR Operator',
    fullName: 'HR Operator',
    department: 'HR',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'refinishing.op',
    name: 'Refinishing Operator',
    fullName: 'Refinishing Operator',
    department: 'Refinishing',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  {
    username: 'warehouse.op',
    name: 'Warehouse Operator',
    fullName: 'Warehouse Operator',
    department: 'Warehouse',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login'
  },
  // Explicitly defined passport holder operators
  {
    username: 'dinesh.kumar',
    name: 'Dinesh Kumar',
    fullName: 'Dinesh Kumar',
    department: 'Cutting',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login',
    userId: 'USR_SHP_0034'
  },
  {
    username: 'pooja.sharma',
    name: 'Pooja Sharma',
    fullName: 'Pooja Sharma',
    department: 'Sewing',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login',
    userId: 'USR_SHP_0156'
  },
  {
    username: 'manoj.singh',
    name: 'Manoj Singh',
    fullName: 'Manoj Singh',
    department: 'Warehouse',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login',
    userId: 'USR_SHP_0241'
  },
  {
    username: 'amina.khatun',
    name: 'Amina Khatun',
    fullName: 'Amina Khatun',
    department: 'Sewing',
    role: 'Operator',
    level: 'L1',
    password: '',
    loginType: 'One-Touch Login',
    userId: 'USR_SHP_0562'
  }
];

// Seed historically closed hazards to populate the Closure Dashboard
export const SEED_CLOSED_TICKETS: Ticket[] = [
  {
    id: 'TCK-2026-0009',
    title: 'Exposed Electrical Cord under Sewing Bench 12',
    category: 'Safety Hazards',
    type: 'Exposed Electrical Wire',
    image: 'https://images.unsplash.com/photo-1473341304170-971dccb5ac1e?auto=format&fit=crop&w=600&q=80',
    severity: 85,
    riskLevel: 'Critical',
    reportingDept: 'Sewing',
    responsibleDept: 'Maintenance',
    location: 'Sewing Line 3 Area',
    verificationDept: 'Safety',
    rootCause: 'Under-bench conveyor motor drop cord worn from feet shear and lack of armored conduit casing.',
    correctiveAction: 'Completely replaced the damaged feed cable with armored flexible conduit and installed circuit breakers.',
    preventiveAction: 'Enforced bi-weekly visual sweep checklists on underneath bench electrical routings.',
    slaHours: 1,
    createdAt: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(), // 3 days ago
    targetCompletionDate: new Date(Date.now() - 3 * 24 * 3600 * 1000 + 1 * 3600 * 1000).toISOString(),
    status: 'Closed',
    currentEscalationLevel: 1,
    currentEscalationRole: 'Maintenance Supervisor',
    currentEscalationOwnerName: 'Aslam Khan',
    actionTakenText: 'Cable stripped and cut. Armored double-shielded heavy cables ran through metal brackets and certified safe with insulation test.',
    completionPhotos: ['https://images.unsplash.com/photo-1544724569-5f546fd6f2b5?auto=format&fit=crop&w=600&q=80'],
    aiVerificationResult: {
      hazardRemoved: 'YES',
      confidence: 99,
      recommendation: "Visual AI validates that bare high tension wire casing wraps have been replaced with insulated armored conduit sheath. Safe to restart sewing bench operations."
    },
    verifiedBy: 'Vikram Seth',
    closureDate: new Date(Date.now() - 2.9 * 24 * 3605 * 1000).toISOString(),
    timeTakenToCloseHours: 0.8,
    history: [] // will be augmented
  },
  {
    id: 'TCK-2026-0010',
    title: 'Oil Spill Pedestrian Path near Finishing Ironing Table',
    category: 'Safety Hazards',
    type: 'Oil Spill',
    image: 'https://images.unsplash.com/photo-1616401784845-180882ba9ba8?auto=format&fit=crop&w=600&q=80',
    severity: 65,
    riskLevel: 'High',
    reportingDept: 'Finishing',
    responsibleDept: 'Maintenance',
    location: 'Trimming Area Aisle',
    verificationDept: 'Safety',
    rootCause: 'Aged overhead grease seal dripped lubricant during peak ironing steam temperature surge.',
    correctiveAction: 'Wiped floor completely, spread grit absorbent sand, and replaced overhead line ceiling seals.',
    preventiveAction: 'Install secondary drip pan trays to catch grease leakage automatically.',
    slaHours: 8,
    createdAt: new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString(), // 5 days ago
    targetCompletionDate: new Date(Date.now() - 5 * 24 * 3600 * 1000 + 8 * 3600 * 1000).toISOString(),
    status: 'Closed',
    currentEscalationLevel: 1,
    currentEscalationRole: 'Maintenance Supervisor',
    currentEscalationOwnerName: 'Aslam Khan',
    actionTakenText: 'Industrial degreasing soap applied on floor tiles, power washed and dry mopped. Ceiling pipes checked and retrofitted with safety trays.',
    completionPhotos: ['https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=600&q=80'],
    aiVerificationResult: {
      hazardRemoved: 'YES',
      confidence: 95,
      recommendation: "AI scanner detects absolute dry surface reflection on walkway tile. No remaining reflective spill profile seen. Pathway is secure."
    },
    verifiedBy: 'Sanjay Dutt',
    closureDate: new Date(Date.now() - 4.8 * 24 * 3600 * 1000).toISOString(),
    timeTakenToCloseHours: 4.2,
    history: []
  },
  {
    id: 'TCK-2026-0011',
    title: 'Blocked emergency egress in Warehouse Section A',
    category: 'Safety Hazards',
    type: 'Blocked Fire Exit',
    image: 'https://images.unsplash.com/photo-1506012787146-f92b2d7d6d96?auto=format&fit=crop&w=600&q=80',
    severity: 95,
    riskLevel: 'Critical',
    reportingDept: 'Quality',
    responsibleDept: 'Warehouse',
    location: 'Warehouse Exit Corridor',
    verificationDept: 'Safety',
    rootCause: 'Grey fabric roll stock dumped in emergency exit lane temporarily due to heavy inbound shipment load.',
    correctiveAction: 'Transferred all rolls to Rack No. 12 and swept aisle path clean.',
    preventiveAction: 'Applied bright neon floor stripes and emergency exit warning banners.',
    slaHours: 1,
    createdAt: new Date(Date.now() - 1 * 24 * 3600 * 1000).toISOString(), // 1 day ago
    targetCompletionDate: new Date(Date.now() - 1 * 24 * 3600 * 1000 + 1 * 3600 * 1000).toISOString(),
    status: 'Closed',
    currentEscalationLevel: 1,
    currentEscalationRole: 'Warehouse Supervisor',
    currentEscalationOwnerName: 'Mohit Sharma',
    actionTakenText: 'Cleared all physical items. Verified clear push-bar passage doorway opens fully to muster point.',
    completionPhotos: ['https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80'],
    aiVerificationResult: {
      hazardRemoved: 'YES',
      confidence: 98,
      recommendation: "AI inspection: 100% path clearance verified. Yellow-lined boundary stripers are fully exposed and visible without boxes."
    },
    verifiedBy: 'Warehouse HOD Manager',
    closureDate: new Date(Date.now() - 0.98 * 24 * 3600 * 1000).toISOString(),
    timeTakenToCloseHours: 0.5,
    history: []
  }
];

// Helper to formulate seed audit logs for closed and active tickets so the logs are full and gorgeous
const GENERATE_INITIAL_AUDIT_TRAIL = (tickets: Ticket[]): DbAuditTrailEntry[] => {
  const auditLogs: DbAuditTrailEntry[] = [];

  const addLog = (hazId: string, offsetMins: number, user: string, role: string, dept: string, action: string, comments: string) => {
    const ticket = tickets.find(t => t.id === hazId);
    let baseTime = ticket ? new Date(ticket.createdAt).getTime() : Date.now();
    let computedTime = new Date(baseTime + offsetMins * 60 * 1000).toISOString();

    auditLogs.push({
      id: `ADT-${Math.floor(Math.random() * 89999 + 10000)}`,
      timestamp: computedTime,
      hazardId: hazId,
      userName: user,
      role: role,
      department: dept,
      actionPerformed: action,
      comments: comments
    });
  };

  // 1. Logs for TCK-2026-0001 (Active In-Progress Repair)
  addLog('TCK-2026-0001', 0, 'Rajesh Kumar', 'Sewing Supervisor', 'Sewing', 'Created Hazard', 'Submitted high needle cooling motor overload issues. Sewing station halted.');
  addLog('TCK-2026-0001', 30, 'System', 'System', 'System', 'Assigned to Supervisor', 'Routed ticket to Maintenance Department. Sent SMS and WhatsApp alerts to Supervisor Aslam Khan.');
  addLog('TCK-2026-0001', 60, 'Aslam Khan', 'Maintenance Supervisor', 'Maintenance', 'Assigned to Supervisor', 'Claimed ticket and assigned to mechanic Prem for immediate physical floor inspection.');

  // 2. Logs for TCK-2026-0002 (Active Moderate Facility Issue - Escalated)
  addLog('TCK-2026-0002', 0, 'Dinesh Selvan', 'CAD Supervisor', 'CAD', 'Created Hazard', 'Reported ceiling dampness right above high-resolution plotters.');
  addLog('TCK-2026-0002', 1, 'System', 'System', 'System', 'Assigned to Supervisor', 'Sent alert notifications to Maintenance Supervisor.');
  addLog('TCK-2026-0002', 15, 'System', 'System', 'System', 'Escalated to HOD', 'SLA limit hit 15m. Automatically escalated to Maintenance HOD (Level 2) Vikram Seth.');

  // 3. Logs for TCK-2026-0003 (Active, Awaiting Verification)
  addLog('TCK-2026-0003', 0, 'Mohit Sharma', 'Warehouse Supervisor', 'Warehouse', 'Created Hazard', 'Identified emergency door exit block in physical corridor.');
  addLog('TCK-2026-0003', 5, 'Warehouse Crew', 'L1 operator', 'Warehouse', 'Uploaded Completion Evidence', 'Halted line work, completely cleared pathway and stacked fabric rolls properly on racks.');
  addLog('TCK-2026-0003', 10, 'Mohit Sharma', 'Warehouse Supervisor', 'Warehouse', 'Assigned to Supervisor', 'Marked cleared. Ticket requested Safety Department verification.');

  // 4. Logs for TCK-2026-0004 (Active Open)
  addLog('TCK-2026-0004', 0, 'Employee Warehouse Reporter', 'L1 operator', 'Warehouse', 'Created Hazard', 'Reported physical hazard: Boxes placed outside yellow line boundary blocking Safe walkway.');
  addLog('TCK-2026-0004', 1, 'System', 'System', 'System', 'Assigned to Supervisor', 'Routed hazard ticket to Warehouse Department and dispatched SMS to Mohit Sharma.');

  // 5. Logs for Closed TCK-2026-0009
  addLog('TCK-2026-0009', 0, 'Sewing Line Operator', 'L1 operator', 'Sewing', 'Created Hazard', 'Found exposed bare wire hanging beneath sewing line bench 12.');
  addLog('TCK-2026-0009', 2, 'System', 'System', 'System', 'Assigned to Supervisor', 'Dispatched urgent safety alarm ticket to Maintenance Supervisor Aslam Khan.');
  addLog('TCK-2026-0009', 15, 'Prem', 'L1 mechanic', 'Maintenance', 'Uploaded Completion Evidence', 'Fitted armored cables, wrapped connectors, and certified insulated.');
  addLog('TCK-2026-0009', 30, 'Vikram Seth', 'Maintenance HOD Manager', 'Maintenance', 'Verified Hazard', 'HOD inspected the site, validated zero volt insulation leaks. Completed approval.');
  addLog('TCK-2026-0009', 48, 'Vikram Seth', 'Maintenance HOD Manager', 'Maintenance', 'Closed Hazard', 'Ticket verified, closed, and reward points credited.');

  // 6. Logs for Closed TCK-2026-0010
  addLog('TCK-2026-0010', 0, 'Finishing Supervisor', 'Finishing Supervisor', 'Finishing', 'Created Hazard', 'Warning: High volume industrial lubricant motor grease leakage on pedestrian aisle path.');
  addLog('TCK-2026-0010', 5, 'System', 'System', 'System', 'Assigned to Supervisor', 'Dispatched maintenance ticket to Supervisor Aslam Khan.');
  addLog('TCK-2026-0010', 30, 'Aslam Khan', 'Maintenance Supervisor', 'Maintenance', 'Uploaded Completion Evidence', 'Scrubbed floors, patched machinery joints, retrofitted overhead containment drip boxes.');
  addLog('TCK-2026-0010', 45, 'Sanjay Dutt', 'Safety HOD Manager', 'Safety', 'Verified Hazard', 'Safety HOD inspected site with AI and certified dry non-slip flooring profiles.');
  addLog('TCK-2026-0010', 50, 'Sanjay Dutt', 'Safety HOD Manager', 'Safety', 'Closed Hazard', 'Confirmed remediation fully safe. Locked and archived ticket.');

  // 7. Logs for Closed TCK-2026-0011
  addLog('TCK-2026-0011', 0, 'Quality Auditor', 'L1 auditor', 'Quality', 'Created Hazard', 'Grey fabric roll stock dumped in emergency exit lane blocking exit bar door.');
  addLog('TCK-2026-0011', 1, 'System', 'System', 'System', 'Assigned to Supervisor', 'Dispatched ticket to Warehouse Supervisor Mohit Sharma.');
  addLog('TCK-2026-0011', 15, 'Warehouse Staff', 'L2 Operator', 'Warehouse', 'Uploaded Completion Evidence', 'Moved grey rolls onto storage rack 12.');
  addLog('TCK-2026-0011', 25, 'Warehouse HOD Manager', 'Warehouse HOD', 'Warehouse', 'Verified Hazard', 'Warehouse HOD checked exit door opens properly.');
  addLog('TCK-2026-0011', 30, 'Warehouse HOD Manager', 'Warehouse HOD', 'Warehouse', 'Closed Hazard', 'Ticket closed.');

  return auditLogs;
};

// ==========================================
// 3. STORAGE GETTERS AND SETTERS
// ==========================================

export const getLocalStorageItem = <T>(key: string, defaultValue: T): T => {
  if (typeof window === 'undefined') return defaultValue;
  try {
    const item = window.localStorage.getItem(key);
    if (item) {
      return JSON.parse(item);
    } else {
      window.localStorage.setItem(key, JSON.stringify(defaultValue));
      return JSON.parse(JSON.stringify(defaultValue));
    }
  } catch (error) {
    console.warn(`Error reading localStorage key "${key}":`, error);
    try {
      return JSON.parse(JSON.stringify(defaultValue));
    } catch {
      return defaultValue;
    }
  }
};

export const setLocalStorageItem = <T>(key: string, value: T): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn(`Error setting localStorage key "${key}" initially, activating quota containment:`, error);
    try {
      if (Array.isArray(value)) {
        // Step 1: Prune rawRecord or history property if present to shrink entries
        console.log(`[QUOTA CONTAINMENT] Pruning bulky fields from list for "${key}"...`);
        let pruned: any[] = value.map((item: any) => {
          if (item && typeof item === 'object') {
            const { rawRecord, history, aiAnalysis, ...rest } = item;
            return rest;
          }
          return item;
        });
        
        try {
          window.localStorage.setItem(key, JSON.stringify(pruned));
          return;
        } catch {
          // Step 2: Slice list length to the most recent 50 elements
          console.log(`[QUOTA CONTAINMENT] Slicing list for "${key}" to last 50 entries...`);
          pruned = pruned.slice(0, 50);
          try {
            window.localStorage.setItem(key, JSON.stringify(pruned));
            return;
          } catch {
            // Step 3: Slice list length to last 15 elements
            console.log(`[QUOTA CONTAINMENT] Slicing list for "${key}" to last 15 entries...`);
             pruned = pruned.slice(0, 15);
            try {
              window.localStorage.setItem(key, JSON.stringify(pruned));
              return;
            } catch (err) {
              console.warn(`Local storage critically full. Could not write to "${key}":`, err);
            }
          }
        }
      }
    } catch (innerErr) {
      console.warn("Critical quality handling during local storage emergency compression flow:", innerErr);
    }
  }
};

// Global DB access points representing the 5 tables
export const db = {
  // 1. HAZARDS & CORRECTIVE ACTIONS (Linked to tickets/completed actions)
  getHazards: (allTickets: Ticket[]): Ticket[] => {
    return getLocalStorageItem('s360_hazards', allTickets);
  },
  saveHazards: (hazards: Ticket[]): void => {
    if (typeof window !== 'undefined') {
      try {
        const previous = JSON.parse(window.localStorage.getItem('s360_hazards') || '[]');
        hazards.forEach(h => {
          const prevMatch = previous.find((p: any) => p.id === h.id);
          if (!prevMatch || JSON.stringify(prevMatch) !== JSON.stringify(h)) {
            saveToFirestore('tickets', h.id, h);
          }
        });
      } catch (err) {
        hazards.forEach(h => {
          saveToFirestore('tickets', h.id, h);
        });
      }
    } else {
      hazards.forEach(h => {
        saveToFirestore('tickets', h.id, h);
      });
    }
    setLocalStorageItem('s360_hazards', hazards);
  },

  getCorrectiveActions: (allTickets: Ticket[]): DbCorrectiveAction[] => {
    // Generate dynamically from closed tickets or get cached list
    const defaultActions: DbCorrectiveAction[] = allTickets
      .filter(t => t.status === 'Closed')
      .map(t => ({
        hazardId: t.id,
        actionTaken: t.actionTakenText || t.correctiveAction,
        comments: t.verificationNotes || 'Corrective action verified and signed off.',
        uploadedBy: (t.history || []).find(h => h.action === 'Evidence Uploaded')?.user || t.currentEscalationOwnerName || 'Supervisor',
        uploadDate: (t.history || []).find(h => h.action === 'Evidence Uploaded')?.timestamp || t.closureDate || t.createdAt,
        afterImage: t.completionPhotos && t.completionPhotos.length > 0 ? t.completionPhotos[0] : 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=600&q=80'
      }));
    return getLocalStorageItem('s360_corrective_actions', defaultActions);
  },
  saveCorrectiveActions: (actions: DbCorrectiveAction[]): void => {
    if (typeof window !== 'undefined') {
      try {
        const previous = JSON.parse(window.localStorage.getItem('s360_corrective_actions') || '[]');
        actions.forEach(a => {
          const prevMatch = previous.find((p: any) => p.hazardId === a.hazardId);
          if (!prevMatch || JSON.stringify(prevMatch) !== JSON.stringify(a)) {
            saveToFirestore('corrective_actions', a.hazardId, a);
          }
        });
      } catch (err) {
        actions.forEach(a => {
          saveToFirestore('corrective_actions', a.hazardId, a);
        });
      }
    } else {
      actions.forEach(a => {
        saveToFirestore('corrective_actions', a.hazardId, a);
      });
    }
    setLocalStorageItem('s360_corrective_actions', actions);
  },

  // 2. USERS
  getUsers: (): DbUser[] => {
    const raw = getLocalStorageItem('s360_users', [] as DbUser[]);
    const uniqueMap = new Map<string, DbUser>();
    raw.forEach(u => {
      if (u && u.username) {
        const key = u.username.toLowerCase().trim();
        if (!uniqueMap.has(key)) {
          uniqueMap.set(key, u);
        }
      }
    });
    return Array.from(uniqueMap.values()).map(u => {
      const isL1 = u.level === 'L1' || u.level === '1';
      const isSupervisor = u.role === 'Supervisor' || u.level === 'L2' || u.level === '2';
      const defaultOneTouch = isL1 || (isSupervisor && (u.loginType === 'One-Touch' || u.loginType === 'One-Touch Login'));
      return {
        ...u,
        userId: u.userId || (u.username === 'admin' ? 'SYS001' : getUserIdByName(u.username)),
        oneTouchLogin: u.oneTouchLogin !== undefined ? u.oneTouchLogin : defaultOneTouch,
        loginMethod: u.loginMethod || u.loginType || 'Password',
        authenticationType: u.authenticationType || (defaultOneTouch ? 'One-Touch' : 'Password')
      };
    });
  },
  saveUsers: (users: DbUser[]): void => {
    const uniqueMap = new Map<string, DbUser>();
    users.forEach(u => {
      if (u && u.username) {
        const key = u.username.toLowerCase().trim();
        uniqueMap.set(key, u);
      }
    });
    const enriched = Array.from(uniqueMap.values()).map(u => {
      let uid = u.userId;
      if (u.username === 'admin') {
        uid = 'SYS001';
      }
      return {
        ...u,
        userId: uid || getUserIdByName(u.username)
      };
    });
    if (typeof window !== 'undefined') {
      try {
        const previous = JSON.parse(window.localStorage.getItem('s360_users') || '[]');
        enriched.forEach(u => {
          const prevMatch = previous.find((p: any) => p.username === u.username);
          if (!prevMatch || JSON.stringify(prevMatch) !== JSON.stringify(u)) {
            saveToFirestore('users', u.userId || u.username, u);
          }
        });
      } catch (err) {
        enriched.forEach(u => {
          saveToFirestore('users', u.userId || u.username, u);
        });
      }
    } else {
      enriched.forEach(u => {
        saveToFirestore('users', u.userId || u.username, u);
      });
    }
    setLocalStorageItem('s360_users', enriched);
  },

  // 3. ESCALATIONS
  getEscalations: (allTickets: Ticket[]): DbEscalation[] => {
    // Generate database from current levels of unresolved tickets
    const defaultEscalations: DbEscalation[] = [];
    allTickets.forEach(t => {
      if (t.currentEscalationLevel > 1) {
        defaultEscalations.push({
          id: `ESC-${t.id}-${t.currentEscalationLevel}`,
          hazardId: t.id,
          level: t.currentEscalationLevel,
          escalationRole: t.currentEscalationRole,
          ownerName: t.currentEscalationOwnerName,
          escalatedAt: (t.history || []).find(h => h.action.includes('Escalated'))?.timestamp || t.createdAt
        });
      }
    });
    return getLocalStorageItem('s360_escalations', defaultEscalations);
  },
  saveEscalations: (escalations: DbEscalation[]): void => {
    if (typeof window !== 'undefined') {
      try {
        const previous = JSON.parse(window.localStorage.getItem('s360_escalations') || '[]');
        escalations.forEach(e => {
          const prevMatch = previous.find((p: any) => p.id === e.id);
          if (!prevMatch || JSON.stringify(prevMatch) !== JSON.stringify(e)) {
            saveToFirestore('escalations', e.id, e);
          }
        });
      } catch (err) {
        escalations.forEach(e => {
          saveToFirestore('escalations', e.id, e);
        });
      }
    } else {
      escalations.forEach(e => {
        saveToFirestore('escalations', e.id, e);
      });
    }
    setLocalStorageItem('s360_escalations', escalations);
  },

  // 4. AUDIT TRAIL
  getAuditTrail: (allTickets: Ticket[]): DbAuditTrailEntry[] => {
    const initialTrail = GENERATE_INITIAL_AUDIT_TRAIL(allTickets);
    const storedTrail = getLocalStorageItem<DbAuditTrailEntry[]>('s360_audit_trail', initialTrail);
    const seenIds = new Set<string>();
    const seenContent = new Set<string>();
    const uniqueTrail: DbAuditTrailEntry[] = [];
    storedTrail.forEach(entry => {
      const contentKey = `${entry.hazardId}|${entry.timestamp}|${entry.actionPerformed}|${entry.comments}`;
      if (seenContent.has(contentKey)) {
        return;
      }
      let finalId = entry.id;
      if (seenIds.has(finalId)) {
        finalId = `ADT-${Math.floor(Math.random() * 89999 + 10000)}`;
      }
      seenContent.add(contentKey);
      seenIds.add(finalId);
      uniqueTrail.push({
        ...entry,
        id: finalId
      });
    });
    return uniqueTrail;
  },
  saveAuditTrail: (trail: DbAuditTrailEntry[]): void => {
    const seenIds = new Set<string>();
    const seenContent = new Set<string>();
    const uniqueTrail: DbAuditTrailEntry[] = [];
    trail.forEach(entry => {
      const contentKey = `${entry.hazardId}|${entry.timestamp}|${entry.actionPerformed}|${entry.comments}`;
      if (seenContent.has(contentKey)) {
        return;
      }
      let finalId = entry.id;
      if (seenIds.has(finalId)) {
        finalId = `ADT-${Math.floor(Math.random() * 89999 + 10000)}`;
      }
      seenContent.add(contentKey);
      seenIds.add(finalId);
      uniqueTrail.push({
        ...entry,
        id: finalId
      });
    });

    if (typeof window !== 'undefined') {
      try {
        const previous = JSON.parse(window.localStorage.getItem('s360_audit_trail') || '[]');
        uniqueTrail.forEach(t => {
          const prevMatch = previous.find((p: any) => p.id === t.id);
          if (!prevMatch || JSON.stringify(prevMatch) !== JSON.stringify(t)) {
            saveToFirestore('audit_trail', t.id, t);
          }
        });
      } catch (err) {
        uniqueTrail.forEach(t => {
          saveToFirestore('audit_trail', t.id, t);
        });
      }
    } else {
      uniqueTrail.forEach(t => {
        saveToFirestore('audit_trail', t.id, t);
      });
    }
    setLocalStorageItem('s360_audit_trail', uniqueTrail);
  },

  // Unified automatic audit entry creator
  addAuditLog: (entry: Omit<DbAuditTrailEntry, 'id'>): void => {
    const trail = getLocalStorageItem<DbAuditTrailEntry[]>('s360_audit_trail', []);
    const newEntry: DbAuditTrailEntry = {
      ...entry,
      id: `ADT-${Math.floor(Math.random() * 89999 + 10000)}`
    };
    const updated = [newEntry, ...trail];
    const seenIds = new Set<string>();
    const seenContent = new Set<string>();
    const uniqueTrail: DbAuditTrailEntry[] = [];
    updated.forEach(item => {
      const contentKey = `${item.hazardId}|${item.timestamp}|${item.actionPerformed}|${item.comments}`;
      if (seenContent.has(contentKey)) {
        return;
      }
      let finalId = item.id;
      if (seenIds.has(finalId)) {
        finalId = `ADT-${Math.floor(Math.random() * 89999 + 10000)}`;
      }
      seenContent.add(contentKey);
      seenIds.add(finalId);
      uniqueTrail.push({
        ...item,
        id: finalId
      });
    });
    setLocalStorageItem('s360_audit_trail', uniqueTrail);
    // Sync to Firestore
    saveToFirestore('audit_trail', newEntry.id, newEntry);
  },

  // 5. SAFETY DATA REPOSITORY
  getSafetyRepository: (defaultEntries: any[]): any[] => {
    return getLocalStorageItem('s360_safety_repository', defaultEntries);
  },
  saveSafetyRepository: (entries: any[]): void => {
    if (typeof window !== 'undefined') {
      try {
        const previous = JSON.parse(window.localStorage.getItem('s360_safety_repository') || '[]');
        entries.forEach(e => {
          const prevMatch = previous.find((p: any) => p.id === e.id);
          if (!prevMatch || JSON.stringify(prevMatch) !== JSON.stringify(e)) {
            saveToFirestore('safety_repository', e.id, e);
          }
        });
      } catch (err) {
        entries.forEach(e => {
          saveToFirestore('safety_repository', e.id, e);
        });
      }
    } else {
      entries.forEach(e => {
        saveToFirestore('safety_repository', e.id, e);
      });
    }
    setLocalStorageItem('s360_safety_repository', entries);
  }
};

export const deleteFromFirestore = async (collectionName: string, id: string) => {
  // 1. INSTANT LOCAL STORAGE DELETE (OFFLINE-FIRST RESILIENCE FIRST)
  if (typeof window !== 'undefined') {
    try {
      if (collectionName === 'tickets' || collectionName === 'hazards') {
        const current = JSON.parse(window.localStorage.getItem('s360_hazards') || '[]');
        const filtered = current.filter((item: any) => item.id !== id);
        window.localStorage.setItem('s360_hazards', JSON.stringify(filtered));
      } else if (collectionName === 'near_misses') {
        const current = JSON.parse(window.localStorage.getItem('s360_near_misses_db') || '[]');
        const filtered = current.filter((item: any) => item.id !== id);
        window.localStorage.setItem('s360_near_misses_db', JSON.stringify(filtered));
      } else if (collectionName === 'observations' || collectionName === 'behavioral_observations') {
        const current = JSON.parse(window.localStorage.getItem('s360_behavioral_observations') || '[]');
        const filtered = current.filter((item: any) => item.id !== id);
        window.localStorage.setItem('s360_behavioral_observations', JSON.stringify(filtered));
      } else if (collectionName === 'process_deviations' || collectionName === 'process_deviation') {
        const current = JSON.parse(window.localStorage.getItem('s360_process_deviations') || '[]');
        const filtered = current.filter((item: any) => item.id !== id);
        window.localStorage.setItem('s360_process_deviations', JSON.stringify(filtered));
      }

      const currentRepo = JSON.parse(window.localStorage.getItem('s360_safety_repository') || '[]');
      const filteredRepo = currentRepo.filter((item: any) => item.id !== id);
      window.localStorage.setItem('s360_safety_repository', JSON.stringify(filteredRepo));

      // Append code-defined deletion trackers
      const deletedIds = JSON.parse(window.localStorage.getItem('s360_deleted_record_ids') || '[]');
      let normCol = collectionName;
      if (normCol === 'hazards') normCol = 'tickets';
      if (normCol === 'observations') normCol = 'behavioral_observations';
      if (normCol === 'process_deviation') normCol = 'process_deviations';
      const key = `${normCol}_${id}`;
      if (!deletedIds.includes(key)) {
        deletedIds.push(key);
        window.localStorage.setItem('s360_deleted_record_ids', JSON.stringify(deletedIds));
      }

      window.dispatchEvent(new Event('storage'));
      console.log(`[DB] Local state deleted successfully: ${collectionName}/${id}`);
    } catch (e) {
      console.warn("Storage sync failed on delete:", e);
    }
  }

  // 2. SUPABASE DELETE OPERATION (ASYNCHRONOUS BACKGROUND AS IN ORIGINAL)
  Promise.resolve().then(async () => {
    try {
      let tableName = collectionName;
      let idCol = 'id';

      if (tableName === 'tickets' || tableName === 'hazards') {
        tableName = 'tickets';
      } else if (tableName === 'near_misses') {
        tableName = 'near_misses';
      } else if (tableName === 'observations' || tableName === 'behavioral_observations') {
        tableName = 'behavioral_observations';
      } else if (tableName === 'users') {
        tableName = 'users';
        idCol = 'user_id';
      } else if (tableName === 'corrective_actions') {
        tableName = 'corrective_actions';
        idCol = 'hazard_id';
      } else if (tableName === 'escalations' || tableName === 'sla_escalation') {
        tableName = 'sla_escalations';
      } else if (tableName === 'audit_trail') {
        tableName = 'audit_trail';
      } else if (tableName === 'process_deviations' || tableName === 'process_deviation') {
        tableName = 'process_deviations';
      } else if (tableName === 'safety_repository') {
        tableName = 'safety_repository';
      } else if (tableName === 'safety_passports') {
        tableName = 'safety_passports';
      } else if (tableName === 'notifications') {
        tableName = 'notifications';
      } else if (tableName === 'notification_preferences') {
        tableName = 'notification_preferences';
        idCol = 'user_id';
      }

      const { error } = await supabase.from(tableName).delete().eq(idCol, id);
      if (error) {
        throw error;
      }
      console.log(`[DB] Deleted record successfully from Supabase: ${tableName}/${id}`);

      // Delete from safety_repository table as well for cascading cleanup
      if (tableName === 'tickets') {
        await supabase.from('safety_repository').delete().eq('ticket_ref', id);
      } else {
        await supabase.from('safety_repository').delete().eq('id', id);
      }
    } catch (err) {
      console.warn(`[SUPABASE DELETE ERROR] ${collectionName}/${id}:`, err);
    }
  });
};

