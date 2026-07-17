/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { supabase } from '../lib/supabase';

// Local caches of valid user IDs to prevent database foreign key violations
export const validUserIds = new Set<string>();
export const DEFAULT_KNOWN_USERS = new Set([
  'SYS001',
  'USR_SYSTEM',
  'USR_SHP_0034',
  'USR_SHP_0156',
  'USR_SHP_0241',
  'USR_SHP_0562',
  'USR_KRISHNA_KUMAR',
  'USR_VARALAKSHMI',
  'USR_SHIVARAJU',
  'USR_DHANARAJ_GOPAL',
  'USR_SACHIN',
  'USR_VISHAL',
  'USR_MURTHY',
  'USR_ARUN',
  'USR_THULASI',
  'USR_BALAMURUGAN',
  'USR_SUDHAKAR',
  'USR_SELVAKUMAR',
  'USR_SUNDHARRAJAN',
  'USR_ANANTHA_KUMAR',
  'USR_ANIL_MEHTA',
  'USR_SUNITA_RAO',
  'USR_DAVID_JIN',
  'USR_PRIYA_SHARMA',
  'USR_LI_WEI',
  'USR_SANJAY_DUTT',
  'USR_MEENAKSHI_NATHAN',
  'USR_REKHA_SEN',
  'USR_RAJESH_KUMAR',
  'USR_ASLAM_KHAN'
]);

export async function fetchValidUserIds() {
  try {
    const { data, error } = await supabase.from('users').select('user_id');
    if (!error && data) {
      data.forEach((u: any) => {
        if (u.user_id) {
          validUserIds.add(u.user_id);
        }
      });
      console.log("[schemaMapper] Loaded valid user IDs from Supabase:", validUserIds.size);
    }
  } catch (err) {
    console.error("[schemaMapper] Failed to fetch valid user IDs:", err);
  }
}

export function registerValidUserId(userId: string) {
  if (userId) {
    validUserIds.add(userId);
  }
}

// Fire initial async load
fetchValidUserIds().catch(() => {});


/**
 * Maps frontend camelCase models to the physical Supabase database schema
 * to ensure all queries and upserts match the underlying PostgreSQL table definitions.
 */
export const mapFrontendToDb = (tableName: string, data: any): any => {
  if (data === null || data === undefined) return data;
  const copy = { ...data };

  if (tableName === 'audit_trail') {
    // Map userName -> user (table column is "user" and cannot be empty)
    if (copy.userName !== undefined) {
      copy.user = copy.userName;
      delete copy.userName;
    } else if (copy.user === undefined) {
      copy.user = 'System';
    }

    // Map previousStatus -> prev_status
    if (copy.previousStatus !== undefined) {
      copy.prevStatus = copy.previousStatus;
      delete copy.previousStatus;
    }

    // Ensure non-null action_performed
    if (copy.actionPerformed !== undefined) {
      copy.action_performed = copy.actionPerformed;
      delete copy.actionPerformed;
    } else if (copy.action_performed === undefined) {
      copy.action_performed = 'Action';
    }

    // Default comments
    if (copy.comments === undefined) {
      copy.comments = '';
    }
  }

  else if (tableName === 'safety_repository') {
    // Columns: id, ticket_ref, record_type, department, description, severity, status, reporter_name, date, updated_at, raw_record
    const raw_record = { ...copy };
    const reporter_name = copy.reporterName || copy.createdBy || 'System';
    const record_type = copy.recordType || copy.category || 'Hazard';
    const ticket_ref = copy.ticketRef || null;
    const date = copy.date || copy.createdAt || new Date().toISOString();
    const updated_at = copy.updatedAt || new Date().toISOString();

    return {
      id: copy.id,
      ticket_ref,
      record_type,
      department: copy.department || 'Safety',
      description: copy.description || copy.title || '',
      severity: copy.severity || 'Medium',
      status: copy.status || 'Approved',
      reporter_name,
      date,
      updated_at,
      raw_record
    };
  }

  else if (tableName === 'process_deviations') {
    // Columns: id, line_id, line_name, product_type, deviation_type, description, detected_at, detected_by, severity, status, immediate_correction, root_cause_analysis, correction_action, preventive_action, resolution_date, reported_by_user_id
    const rootCause = copy.rootCauseSection || {};
    const ai = copy.aiAnalysis || {};

    return {
      id: copy.id,
      line_id: copy.id || 'DEV-LINE',
      line_name: copy.processName || copy.department || 'Process Line',
      product_type: copy.location || 'Standard Area',
      deviation_type: copy.violationType || 'Inspection Skipped',
      description: copy.description || '',
      detected_at: copy.dateTime || new Date().toISOString(),
      detected_by: copy.reportedBy || 'Staff',
      severity: copy.severity || ai.riskSeverity || 'Medium',
      status: copy.status || 'Open',
      immediate_correction: rootCause.skippedProcess || null,
      root_cause_analysis: rootCause.whySkipped || null,
      correction_action: ai.recommendedCorrectiveAction || null,
      preventive_action: rootCause.preventable || null,
      reported_by_user_id: copy.reportedByUserId || null,
      created_at: copy.createdAt || new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
  }

  else if (tableName === 'users') {
    const validKeys = [
      'id',
      'userId',
      'username',
      'fullName',
      'name',
      'role',
      'level',
      'department',
      'password',
      'loginType',
      'employeeId',
      'oneTouchLogin',
      'loginMethod',
      'authenticationType',
      'pushSubscription',
      'createdAt',
      'updatedAt'
    ];
    const filtered: any = {};
    for (const key of validKeys) {
      if (copy[key] !== undefined) {
        filtered[key] = copy[key];
      }
    }
    if (!filtered.name && filtered.fullName) filtered.name = filtered.fullName;
    if (!filtered.fullName && filtered.name) filtered.fullName = filtered.name;
    return filtered;
  }

  else if (tableName === 'tickets') {
    const validKeys = [
      'id',
      'title',
      'category',
      'type',
      'image',
      'severity',
      'riskLevel',
      'reportingDept',
      'responsibleDept',
      'location',
      'verificationDept',
      'rootCause',
      'correctiveAction',
      'preventiveAction',
      'slaHours',
      'createdAt',
      'targetCompletionDate',
      'status',
      'currentEscalationLevel',
      'currentEscalationRole',
      'currentEscalationOwnerName',
      'history',
      'verificationNotes',
      'isCustomReported',
      'currentOwner',
      'escalationLevel',
      'escalated',
      'slaStatus',
      'escalatedAt',
      'lastEscalatedAt',
      'actionTakenText',
      'completionPhotos',
      'aiVerificationResult',
      'verifiedBy',
      'closureDate',
      'isImported',
      'reportedBy',
      'assignedTo',
      'timeTakenToCloseHours',
      'rejectionComment',
      'hazardImageUrl',
      'verificationImageUrl',
      'afterImageUrl',
      'closureImageUrl',
      'capturedAt',
      'uploadedBy',
      'department',
      'description',
      'reportedByUserId',
      'assignedToUserId',
      'closedByUserId',
      'isRecurring',
      'masterHazardId',
      'recurrenceCount',
      'relatedHazards',
      'firstOccurrenceDate',
      'lastOccurrenceDate',
      'recurrenceRiskScore',
      'temporaryFix',
      'permanentFix',
      'verificationDate',
      'effectivenessReview',
      'effectivenessStatus',
      'rootCauseStatus',
      'equipment',
      'asset',
      'contributingFactors',
      'updatedAt'
    ];
    const filtered: any = {};
    for (const key of validKeys) {
      if (copy[key] !== undefined) {
        filtered[key] = copy[key];
      }
    }
    return filtered;
  }

  return copy;
};

/**
 * Maps physical Supabase database rows back into camelCase models
 * expected by the React frontend components.
 */
export const mapDbToFrontend = (tableName: string, data: any): any => {
  if (data === null || data === undefined) return data;

  if (tableName === 'audit_trail') {
    const copy = { ...data };
    if (copy.user !== undefined) {
      copy.userName = copy.user;
      delete copy.user;
    }
    if (copy.prevStatus !== undefined) {
      copy.previousStatus = copy.prevStatus;
      delete copy.prevStatus;
    }
    if (copy.actionPerformed === undefined && copy.action_performed !== undefined) {
      copy.actionPerformed = copy.action_performed;
    }
    return copy;
  }

  else if (tableName === 'safety_repository') {
    if (data.raw_record || data.rawRecord) {
      try {
        const raw = data.raw_record || data.rawRecord;
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return {
          id: data.id,
          ...parsed
        };
      } catch (e) {
        console.warn("Failed to parse safety_repository raw_record:", e);
      }
    }
    // Fallback translation if raw_record is empty
    return {
      id: data.id,
      ticketRef: data.ticketRef || data.ticket_ref,
      recordType: data.recordType || data.record_type,
      department: data.department,
      description: data.description,
      severity: data.severity,
      status: data.status,
      reporterName: data.reporterName || data.reporter_name,
      date: data.date,
      updatedAt: data.updatedAt || data.updated_at
    };
  }

  else if (tableName === 'process_deviations') {
    return {
      id: data.id,
      reportedBy: data.detectedBy || data.detected_by,
      department: data.lineName || data.line_name || 'Process Line',
      dateTime: data.detectedAt || data.detected_at,
      location: data.productType || data.product_type || 'Standard Area',
      processName: data.lineName || data.line_name,
      violationType: data.deviationType || data.deviation_type,
      description: data.description,
      rootCauseSection: {
        skippedProcess: data.immediateCorrection || data.immediate_correction || '',
        responsiblePerson: 'Staff',
        whySkipped: data.rootCauseAnalysis || data.root_cause_analysis || '',
        resultingHazard: '',
        preventable: data.preventiveAction || data.preventive_action || 'Yes'
      },
      aiAnalysis: {
        rootCause: data.rootCauseAnalysis || data.root_cause_analysis || '',
        riskSeverity: data.severity || 'Medium',
        potentialConsequences: '',
        likelihoodOfRecurrence: 'Possible',
        recommendedCorrectiveAction: data.correctionAction || data.correction_action || '',
        isOfflineSimulated: true
      },
      status: data.status || 'Open',
      severity: data.severity || 'Medium',
      createdAt: data.createdAt || data.created_at,
      reportedByUserId: data.reportedByUserId || data.reported_by_user_id
    };
  }

  return data;
};

export const filterTicketPayload = (payload: any): any => {
  if (payload === null || payload === undefined) return payload;
  const VALID_TICKET_COLUMNS = new Set([
    'id', 'title', 'category', 'type', 'image', 'severity', 'risk_level',
    'reporting_dept', 'responsible_dept', 'location', 'verification_dept',
    'root_cause', 'corrective_action', 'preventive_action', 'sla_hours',
    'created_at', 'target_completion_date', 'status', 'current_escalation_level',
    'current_escalation_role', 'current_escalation_owner_name', 'history',
    'verification_notes', 'is_custom_reported', 'current_owner', 'escalation_level',
    'escalated', 'sla_status', 'escalated_at', 'last_escalated_at',
    'action_taken_text', 'completion_photos', 'ai_verification_result',
    'verified_by', 'closure_date', 'is_imported', 'reported_by', 'assigned_to',
    'time_taken_to_close_hours', 'rejection_comment', 'hazard_image_url',
    'verification_image_url', 'after_image_url', 'closure_image_url',
    'captured_at', 'uploaded_by', 'department', 'description',
    'reported_by_user_id', 'assigned_to_user_id', 'closed_by_user_id',
    'is_recurring', 'master_hazard_id', 'recurrence_count', 'related_hazards',
    'first_occurrence_date', 'last_occurrence_date', 'recurrence_risk_score',
    'temporary_fix', 'permanent_fix', 'verification_date', 'effectiveness_review',
    'effectiveness_status', 'root_cause_status', 'equipment', 'asset',
    'contributing_factors', 'updated_at'
  ]);

  const filtered: any = {};
  for (const key of Object.keys(payload)) {
    if (VALID_TICKET_COLUMNS.has(key)) {
      filtered[key] = payload[key];
    }
  }
  return filtered;
};

export const sanitizeTicketPayload = (payload: any): any => {
  if (payload === null || payload === undefined) return payload;
  const timestampFields = [
    "created_at",
    "updated_at",
    "captured_at",
    "closure_date",
    "verification_date",
    "target_completion_date",
    "first_occurrence_date",
    "last_occurrence_date",
    "escalated_at",
    "last_escalated_at"
  ];

  const cleaned = { ...payload };

  for (const field of timestampFields) {
    const val = cleaned[field];
    if (val === "" || val === undefined) {
      cleaned[field] = null;
    } else if (val !== null) {
      try {
        const d = new Date(val);
        if (!isNaN(d.getTime())) {
          cleaned[field] = d.toISOString();
        } else {
          cleaned[field] = null;
        }
      } catch (err) {
        cleaned[field] = null;
      }
    }
  }

  // Validate foreign key user fields to avoid fkey violations
  const userFields = ['reported_by_user_id', 'assigned_to_user_id', 'closed_by_user_id'];
  for (const field of userFields) {
    const val = cleaned[field];
    if (val === "" || val === undefined) {
      cleaned[field] = null;
    } else if (val !== null) {
      const isValid = (validUserIds.size > 0 && validUserIds.has(val)) || DEFAULT_KNOWN_USERS.has(val);
      if (!isValid) {
        console.warn(`[schemaMapper] Removing invalid foreign key user reference: ${field} = ${val}`);
        cleaned[field] = null;
      }
    }
  }

  return cleaned;
};

