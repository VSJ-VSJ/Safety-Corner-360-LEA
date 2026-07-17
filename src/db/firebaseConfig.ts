/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// ============================================================================
// SOLID LOCALSTORAGE PLASTICITY POLYFILL TO ABSOLUTELY PREVENT QUOTA EXCEEDED CRASHES
// ============================================================================
if (typeof window !== 'undefined') {
  try {
    const originalSetItem = window.localStorage.setItem;
    
    const cleanRecursive = (item: any): any => {
      if (item === null || item === undefined) return item;
      if (typeof item === 'string') {
        if (item.length > 10000 && item.startsWith('data:')) {
          return "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><rect width='100' height='100' fill='%23e2e8f0'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='10' fill='%2364748b'>Stored in Cloud</text></svg>";
        }
        return item;
      }
      if (Array.isArray(item)) {
        return item.map(cleanRecursive);
      }
      if (typeof item === 'object') {
        const copy: any = {};
        for (const key of Object.keys(item)) {
          copy[key] = cleanRecursive(item[key]);
        }
        return copy;
      }
      return item;
    };

    window.localStorage.setItem = function (key: string, value: string) {
      try {
        originalSetItem.call(window.localStorage, key, value);
      } catch (err: any) {
        if (err.name === 'QuotaExceededError' || err.message?.includes('exceeded the quota') || err.code === 22) {
          console.warn(`[localStorage polyfill] QuotaExceededError writing "${key}". Intercepting and pruning...`);
          try {
            const parsed = JSON.parse(value);
            let cleaned = cleanRecursive(parsed);
            
            if (Array.isArray(cleaned)) {
              cleaned = cleaned.map((item: any) => {
                if (item && typeof item === 'object') {
                  const { rawRecord, history, aiAnalysis, ...rest } = item;
                  return rest;
                }
                return item;
              });
              
              try {
                originalSetItem.call(window.localStorage, key, JSON.stringify(cleaned));
                return;
              } catch {
                cleaned = cleaned.slice(0, 20);
                try {
                  originalSetItem.call(window.localStorage, key, JSON.stringify(cleaned));
                  return;
                } catch {
                  cleaned = cleaned.slice(0, 5);
                  try {
                    originalSetItem.call(window.localStorage, key, JSON.stringify(cleaned));
                    return;
                  } catch (lastErr) {
                    console.warn("[localStorage polyfill] Critically failed to set list even after pruning:", lastErr);
                  }
                }
              }
            } else {
              try {
                originalSetItem.call(window.localStorage, key, JSON.stringify(cleaned));
              } catch (nonArrErr) {
                console.warn("[localStorage polyfill] Failed to write non-array item:", nonArrErr);
              }
              return;
            }
          } catch (pErr) {
            try {
              originalSetItem.call(window.localStorage, key, value.substring(0, 500));
            } catch (slErr) {
              console.warn("[localStorage polyfill] Critical non-JSON string write failure:", slErr);
            }
          }
        } else {
          try {
            originalSetItem.call(window.localStorage, key, value);
          } catch {
            // Suppress secondary crash
          }
        }
      }
    };
  } catch (polyErr) {
    console.error("Failed to inject localStorage resilience polyfill:", polyErr);
  }
}

import { supabase } from '../lib/supabase';
import { mapFrontendToDb, mapDbToFrontend, filterTicketPayload, sanitizeTicketPayload } from './schemaMapper';

// Multi-retry / casing conversion helpers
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

// Database mock reference structures
export const db = { type: 'database' };
export const auth = { type: 'auth' };
export const storage = { type: 'storage' };

// Mock snapshots
export class MockDocumentSnapshot {
  id: string;
  _data: any;
  _exists: boolean;
  constructor(id: string, data: any, exists = true) {
    this.id = id;
    this._data = data;
    this._exists = exists;
  }
  exists() {
    return this._exists;
  }
  data() {
    return this._data;
  }
}

export class MockQuerySnapshot {
  docs: MockDocumentSnapshot[];
  empty: boolean;
  size: number;
  constructor(docs: MockDocumentSnapshot[]) {
    this.docs = docs;
    this.empty = docs.length === 0;
    this.size = docs.length;
  }
  forEach(callback: (doc: MockDocumentSnapshot) => void) {
    this.docs.forEach(callback);
  }
  docChanges() {
    return this.docs.map(doc => ({
      type: 'added',
      doc
    }));
  }
}

// Map firestore paths to Supabase tables
const getTableName = (path: string): string => {
  let tableName = path;
  if (tableName === 'tickets' || tableName === 'hazards') tableName = 'tickets';
  else if (tableName === 'near_misses') tableName = 'near_misses';
  else if (tableName === 'behavioral_observations' || tableName === 'observations') tableName = 'behavioral_observations';
  else if (tableName === 'process_deviations' || tableName === 'process_deviation') tableName = 'process_deviations';
  else if (tableName === 'users') tableName = 'users';
  else if (tableName === 'safety_repository') tableName = 'safety_repository';
  else if (tableName === 'notifications') tableName = 'notifications';
  else if (tableName === 'notification_preferences') tableName = 'notification_preferences';
  else if (tableName === 'quickHazardTemplates' || tableName === 'quick_hazard_templates') tableName = 'quick_hazard_templates';
  return tableName;
};

// Mock Firestore functions
export const collection = (dbObj: any, path: string) => {
  return { type: 'collection', path };
};

export const doc = (dbObj: any, path: string, id: string) => {
  return { type: 'document', path, id };
};

export const getDoc = async (ref: any) => {
  const tableName = getTableName(ref.path);
  const idCol = tableName === 'users' ? 'user_id' : 'id';
  
  const { data, error } = await supabase
    .from(tableName)
    .select('*')
    .eq(idCol, ref.id)
    .maybeSingle();

  if (error) throw error;
  const mappedData = mapDbToFrontend(tableName, convertKeysToCamel(data));
  return new MockDocumentSnapshot(ref.id, mappedData, !!data);
};

export const getDocs = async (ref: any) => {
  const tableName = getTableName(ref.path);
  
  const { data, error } = await supabase
    .from(tableName)
    .select('*');

  if (error) throw error;
  const camelData = convertKeysToCamel(data || []);
  const docSnaps = camelData.map((row: any) => {
    const docId = tableName === 'users' ? (row.userId || row.username) : row.id;
    const mappedData = mapDbToFrontend(tableName, row);
    return new MockDocumentSnapshot(docId, mappedData, true);
  });
  return new MockQuerySnapshot(docSnaps);
};

export const setDoc = async (ref: any, data: any, options?: any) => {
  const tableName = getTableName(ref.path);
  const idCol = tableName === 'users' ? 'user_id' : 'id';

  let finalData = data;
  if (options && options.merge) {
    const { data: current } = await supabase
      .from(tableName)
      .select('*')
      .eq(idCol, ref.id)
      .maybeSingle();
    if (current) {
      finalData = { ...convertKeysToCamel(current), ...data };
    }
  }

  const preppedData = mapFrontendToDb(tableName, finalData);
  let dbRow = {
    [idCol]: ref.id,
    ...convertKeysToSnake(preppedData)
  };

  if (tableName === 'tickets') {
    console.log("RAW PAYLOAD", JSON.stringify(dbRow, null, 2));
    console.log("KEYS", Object.keys(dbRow));
    const afterMapping = filterTicketPayload(dbRow);
    console.log("AFTER MAPPING", JSON.stringify(afterMapping, null, 2));
    const finalPayload = sanitizeTicketPayload(afterMapping);
    console.log("FINAL PAYLOAD", JSON.stringify(finalPayload, null, 2));
    console.log("SUPABASE INSERT", tableName, finalPayload);
    dbRow = finalPayload;

    console.log("Timestamps", {
      created_at: dbRow.created_at,
      updated_at: dbRow.updated_at,
      captured_at: dbRow.captured_at,
      closure_date: dbRow.closure_date,
      verification_date: dbRow.verification_date,
      target_completion_date: dbRow.target_completion_date
    });
  }

  const { error } = await supabase
    .from(tableName)
    .upsert(dbRow, { onConflict: idCol });

  if (!error && tableName === 'tickets') {
    console.log("INSERT SUCCESS", ref.id);
  }

  if (error) throw error;
};

export const updateDoc = async (ref: any, data: any) => {
  const tableName = getTableName(ref.path);
  const idCol = tableName === 'users' ? 'user_id' : 'id';

  const preppedData = mapFrontendToDb(tableName, data);
  let dbRow = convertKeysToSnake(preppedData);

  if (tableName === 'tickets') {
    console.log("RAW PAYLOAD", JSON.stringify(dbRow, null, 2));
    console.log("KEYS", Object.keys(dbRow));
    const afterMapping = filterTicketPayload(dbRow);
    console.log("AFTER MAPPING", JSON.stringify(afterMapping, null, 2));
    const finalPayload = sanitizeTicketPayload(afterMapping);
    console.log("FINAL PAYLOAD", JSON.stringify(finalPayload, null, 2));
    console.log("SUPABASE INSERT", tableName, finalPayload);
    dbRow = finalPayload;

    console.log("Timestamps", {
      created_at: dbRow.created_at,
      updated_at: dbRow.updated_at,
      captured_at: dbRow.captured_at,
      closure_date: dbRow.closure_date,
      verification_date: dbRow.verification_date,
      target_completion_date: dbRow.target_completion_date
    });
  }

  const { error } = await supabase
    .from(tableName)
    .update(dbRow)
    .eq(idCol, ref.id);

  if (!error && tableName === 'tickets') {
    console.log("INSERT SUCCESS", ref.id);
  }

  if (error) throw error;
};

export const deleteDoc = async (ref: any) => {
  const tableName = getTableName(ref.path);
  const idCol = tableName === 'users' ? 'user_id' : 'id';

  const { error } = await supabase
    .from(tableName)
    .delete()
    .eq(idCol, ref.id);

  if (error) throw error;
};

export const onSnapshot = (ref: any, onNext: (snap: any) => void, onError?: (err: any) => void): (() => void) => {
  let active = true;
  let channel: any = null;

  const sync = async () => {
    try {
      if (!active) return;
      const tableName = getTableName(ref.path);

      if (ref.type === 'document') {
        const idCol = tableName === 'users' ? 'user_id' : 'id';
        const { data, error } = await supabase
          .from(tableName)
          .select('*')
          .eq(idCol, ref.id)
          .maybeSingle();

        if (error) throw error;
        if (!active) return;

        const camelData = convertKeysToCamel(data);
        const mappedData = mapDbToFrontend(tableName, camelData);
        onNext(new MockDocumentSnapshot(ref.id, mappedData, !!data));
      } else {
        const { data, error } = await supabase
          .from(tableName)
          .select('*');

        if (error) throw error;
        if (!active) return;

        const camelData = convertKeysToCamel(data || []);
        const docSnaps = camelData.map((row: any) => {
          const docId = tableName === 'users' ? (row.userId || row.username) : row.id;
          const mappedData = mapDbToFrontend(tableName, row);
          return new MockDocumentSnapshot(docId, mappedData, true);
        });
        onNext(new MockQuerySnapshot(docSnaps));
      }
    } catch (err) {
      console.warn(`[SUPABASE SYNC WARNING] Table ${ref.path} query fallback:`, err);
      if (onError) onError(err);
    }
  };

  sync();

  const tableName = getTableName(ref.path);
  channel = supabase
    .channel(`sync:${tableName}:${Math.random().toString(36).substring(7)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: tableName }, () => {
      console.log(`[REALTIME UPDATE] Received change event for table: ${tableName}`);
      sync();
    })
    .subscribe();

  return () => {
    active = false;
    if (channel) {
      supabase.removeChannel(channel);
    }
  };
};

export const writeBatch = (dbObj: any) => {
  const operations: Array<() => Promise<void>> = [];
  return {
    set: (ref: any, data: any) => {
      operations.push(() => setDoc(ref, data));
    },
    update: (ref: any, data: any) => {
      operations.push(() => updateDoc(ref, data));
    },
    delete: (ref: any) => {
      operations.push(() => deleteDoc(ref));
    },
    commit: async () => {
      for (const op of operations) {
        await op();
      }
    }
  };
};

// Mock Storage functions
export const ref = (storageObj: any, path: string) => {
  return { type: 'storage_ref', path };
};

export const uploadBytes = async (ref: any, file: any, metadata?: any) => {
  const { data, error } = await supabase.storage
    .from('hazard-images')
    .upload(ref.path, file, {
      contentType: metadata?.contentType || 'image/jpeg',
      upsert: true
    });
  if (error) throw error;
  return { ref };
};

export const getDownloadURL = async (ref: any) => {
  const { data } = supabase.storage
    .from('hazard-images')
    .getPublicUrl(ref.path);
  if (!data || !data.publicUrl) {
    throw new Error("Failed to get public URL from Supabase Storage");
  }
  return data.publicUrl;
};

export const deleteObject = async (ref: any) => {
  const { error } = await supabase.storage
    .from('hazard-images')
    .remove([ref.path]);
  if (error) throw error;
};

// Mock Auth functions
export const signInAnonymously = async (authObj: any) => {
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  return {
    user: {
      uid: data.user?.id
    }
  };
};

export const signOut = async (authObj: any) => {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
};

export const onAuthStateChanged = (authObj: any, callback: (user: any) => void) => {
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    if (session?.user) {
      callback({
        uid: session.user.id
      });
    } else {
      callback(null);
    }
  });

  supabase.auth.getSession().then(({ data: { session } }) => {
    if (session?.user) {
      callback({
        uid: session.user.id
      });
    } else {
      callback(null);
    }
  });

  return () => {
    subscription.unsubscribe();
  };
};
