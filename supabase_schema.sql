-- Supabase PostgreSQL Schema for Safety Corner 360
-- This file contains the complete definition of tables, enums, indexes, and relationships for the Supabase migration.

-- Enable UUID extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ==========================================
-- 1. ENUMS & TYPE DEFINITIONS
-- ==========================================
CREATE TYPE issue_category AS ENUM ('Safety Hazards', 'Maintenance Requests', 'Quality Issues', 'Facility Issues');
CREATE TYPE risk_level AS ENUM ('Low', 'Moderate', 'High', 'Critical');
CREATE TYPE ticket_status AS ENUM ('Open', 'Under Review', 'Assigned', 'In Progress', 'Awaiting Verification', 'Closed', 'Escalated', 'Reopened', 'Awaiting Evidence', 'Evidence Uploaded');
CREATE TYPE shift_type AS ENUM ('Morning', 'Afternoon', 'Night');
CREATE TYPE severity_level AS ENUM ('Minor', 'Moderate', 'Major', 'Low', 'Medium', 'High', 'Critical');
CREATE TYPE observation_type AS ENUM ('Safe Act', 'Unsafe Act', 'PPE Violation', 'Safe Condition', 'Unsafe Condition');
CREATE TYPE passport_status AS ENUM ('Active', 'Under Review', 'Suspended');

-- ==========================================
-- 2. CORE TABLES
-- ==========================================

-- USERS TABLE
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR(50) UNIQUE NOT NULL,
    username VARCHAR(100) UNIQUE NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    role VARCHAR(100) NOT NULL,
    level VARCHAR(10) NOT NULL, -- e.g., L1, L2, etc.
    department VARCHAR(100) NOT NULL,
    password TEXT, -- hashed
    login_type VARCHAR(50) NOT NULL DEFAULT 'Password',
    employee_id VARCHAR(50) UNIQUE,
    one_touch_login BOOLEAN DEFAULT FALSE,
    login_method VARCHAR(50) DEFAULT 'Password',
    authentication_type VARCHAR(50) DEFAULT 'Password',
    push_subscription JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- TICKETS TABLE (Safety Hazards, Maintenance, etc.)
CREATE TABLE IF NOT EXISTS tickets (
    id VARCHAR(50) PRIMARY KEY, -- e.g., HAZ-1002
    title TEXT NOT NULL,
    category issue_category NOT NULL,
    type VARCHAR(100) NOT NULL,
    image TEXT, -- Base64, placeholder keyword, or Storage URL
    severity INTEGER NOT NULL CHECK (severity >= 1 AND severity <= 100),
    risk_level risk_level NOT NULL,
    reporting_dept VARCHAR(100) NOT NULL,
    responsible_dept VARCHAR(100) NOT NULL,
    location VARCHAR(255) NOT NULL,
    verification_dept VARCHAR(100) NOT NULL,
    root_cause TEXT NOT NULL,
    corrective_action TEXT NOT NULL,
    preventive_action TEXT NOT NULL,
    sla_hours INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc', NOW()),
    target_completion_date TIMESTAMP WITH TIME ZONE NOT NULL,
    status ticket_status NOT NULL DEFAULT 'Open',
    current_escalation_level INTEGER NOT NULL DEFAULT 1,
    current_escalation_role VARCHAR(100) NOT NULL,
    current_escalation_owner_name VARCHAR(255) NOT NULL,
    history JSONB DEFAULT '[]'::jsonb, -- Array of HistoryEvents
    verification_notes TEXT,
    is_custom_reported BOOLEAN DEFAULT FALSE,
    current_owner VARCHAR(255),
    escalation_level INTEGER DEFAULT 1,
    escalated BOOLEAN DEFAULT FALSE,
    sla_status VARCHAR(20) DEFAULT 'Active' CHECK (sla_status IN ('Active', 'Expired')),
    escalated_at TIMESTAMP WITH TIME ZONE,
    last_escalated_at TIMESTAMP WITH TIME ZONE,
    action_taken_text TEXT,
    completion_photos JSONB DEFAULT '[]'::jsonb, -- Array of strings
    ai_verification_result JSONB, -- AI analysis object
    verified_by VARCHAR(255),
    closure_date TIMESTAMP WITH TIME ZONE,
    is_imported BOOLEAN DEFAULT FALSE,
    reported_by VARCHAR(255),
    assigned_to VARCHAR(255),
    time_taken_to_close_hours NUMERIC,
    rejection_comment TEXT,
    hazard_image_url TEXT,
    verification_image_url TEXT,
    after_image_url TEXT,
    closure_image_url TEXT,
    captured_at TIMESTAMP WITH TIME ZONE,
    uploaded_by VARCHAR(255),
    department VARCHAR(100),
    description TEXT,
    reported_by_user_id VARCHAR(50) REFERENCES users(user_id) ON DELETE SET NULL,
    assigned_to_user_id VARCHAR(50) REFERENCES users(user_id) ON DELETE SET NULL,
    closed_by_user_id VARCHAR(50) REFERENCES users(user_id) ON DELETE SET NULL,
    
    -- Recurring Hazard Intelligence System attributes
    is_recurring BOOLEAN DEFAULT FALSE,
    master_hazard_id VARCHAR(50),
    recurrence_count INTEGER DEFAULT 0,
    related_hazards JSONB DEFAULT '[]'::jsonb,
    first_occurrence_date TIMESTAMP WITH TIME ZONE,
    last_occurrence_date TIMESTAMP WITH TIME ZONE,
    recurrence_risk_score NUMERIC DEFAULT 0,
    temporary_fix TEXT,
    permanent_fix TEXT,
    verification_date TIMESTAMP WITH TIME ZONE,
    effectiveness_review TEXT,
    effectiveness_status VARCHAR(50) DEFAULT 'Pending Review',
    root_cause_status VARCHAR(50) DEFAULT 'Root Cause Pending',
    equipment VARCHAR(255),
    asset VARCHAR(255),
    contributing_factors TEXT,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- SAFETY DATA REPOSITORY
CREATE TABLE IF NOT EXISTS safety_repository (
    id VARCHAR(50) PRIMARY KEY, -- matches ticket id or separate repository id
    ticket_ref VARCHAR(50) REFERENCES tickets(id) ON DELETE CASCADE,
    record_type VARCHAR(100) NOT NULL, -- e.g., Hazard, BBS, Near Miss, Process Deviation
    department VARCHAR(100) NOT NULL,
    description TEXT,
    severity VARCHAR(50) NOT NULL,
    status VARCHAR(50) NOT NULL,
    reporter_name VARCHAR(255) NOT NULL,
    date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc', NOW()),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc', NOW()),
    raw_record JSONB -- Store complete original record for reference
);

-- AUDIT TRAIL TABLE
CREATE TABLE IF NOT EXISTS audit_trail (
    id VARCHAR(50) PRIMARY KEY, -- e.g. ADT-12345
    hazard_id VARCHAR(50) REFERENCES tickets(id) ON DELETE CASCADE,
    timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc', NOW()),
    action_performed TEXT NOT NULL,
    comments TEXT,
    "user" VARCHAR(255) NOT NULL,
    prev_status VARCHAR(50),
    new_status VARCHAR(50),
    level INTEGER,
    department VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- CORRECTIVE ACTIONS TABLE
CREATE TABLE IF NOT EXISTS corrective_actions (
    hazard_id VARCHAR(50) PRIMARY KEY REFERENCES tickets(id) ON DELETE CASCADE,
    action_taken TEXT NOT NULL,
    comments TEXT,
    uploaded_by VARCHAR(255) NOT NULL,
    upload_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc', NOW()),
    after_image TEXT, -- Base64 or Public URL
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- SLA ESCALATION TABLE
CREATE TABLE IF NOT EXISTS sla_escalations (
    id VARCHAR(50) PRIMARY KEY, -- e.g. ESC-HAZ-1002-2
    hazard_id VARCHAR(50) REFERENCES tickets(id) ON DELETE CASCADE,
    level INTEGER NOT NULL,
    escalation_role VARCHAR(100) NOT NULL,
    owner_name VARCHAR(255) NOT NULL,
    escalated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc', NOW()),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- NOTIFICATIONS TABLE
CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(50) PRIMARY KEY, -- e.g. NOT-12345
    user_id VARCHAR(255) NOT NULL, -- username or 'All'
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc', NOW()),
    status VARCHAR(20) NOT NULL DEFAULT 'unread' CHECK (status IN ('unread', 'read')),
    type VARCHAR(50) NOT NULL DEFAULT 'general',
    read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- NEAR MISSES TABLE
CREATE TABLE IF NOT EXISTS near_misses (
    id VARCHAR(50) PRIMARY KEY, -- e.g. NMR-102
    date_time TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc', NOW()),
    reported_by VARCHAR(255) NOT NULL,
    department VARCHAR(100) NOT NULL,
    location VARCHAR(255) NOT NULL,
    shift shift_type NOT NULL,
    description TEXT NOT NULL,
    potential_consequence TEXT NOT NULL,
    root_cause TEXT NOT NULL,
    immediate_action TEXT NOT NULL,
    severity risk_level NOT NULL DEFAULT 'Medium',
    probability VARCHAR(50) NOT NULL DEFAULT 'Possible',
    evidence JSONB DEFAULT '{}'::jsonb, -- { photo, video, doc }
    ai_analysis JSONB DEFAULT '{}'::jsonb, -- prediction analysis
    status VARCHAR(50) NOT NULL DEFAULT 'Open',
    reported_by_user_id VARCHAR(50) REFERENCES users(user_id) ON DELETE SET NULL,
    assigned_to_user_id VARCHAR(50) REFERENCES users(user_id) ON DELETE SET NULL,
    closed_by_user_id VARCHAR(50) REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- BEHAVIORAL OBSERVATIONS (BBS) TABLE
CREATE TABLE IF NOT EXISTS behavioral_observations (
    id VARCHAR(50) PRIMARY KEY, -- e.g. BBS-123
    observer_name VARCHAR(255) NOT NULL,
    observer_role VARCHAR(100) NOT NULL,
    department VARCHAR(100) NOT NULL,
    timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc', NOW()),
    type VARCHAR(50) NOT NULL, -- Safe Act / Unsafe Act etc.
    category VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    severity VARCHAR(50) NOT NULL DEFAULT 'Medium',
    location VARCHAR(255) DEFAULT 'Floor Area',
    immediate_action_taken TEXT DEFAULT 'Logged',
    status VARCHAR(50) DEFAULT 'Closed',
    reported_by_user_id VARCHAR(50) REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- PROCESS DEVIATIONS TABLE
CREATE TABLE IF NOT EXISTS process_deviations (
    id VARCHAR(50) PRIMARY KEY, -- e.g. DEV-102
    line_id VARCHAR(50) NOT NULL,
    line_name VARCHAR(100) NOT NULL,
    product_type VARCHAR(100) NOT NULL,
    deviation_type VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    detected_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT TIMEZONE('utc', NOW()),
    detected_by VARCHAR(255) NOT NULL,
    severity VARCHAR(50) NOT NULL DEFAULT 'Medium',
    status VARCHAR(50) NOT NULL DEFAULT 'Open',
    immediate_correction TEXT,
    root_cause_analysis TEXT,
    correction_action TEXT,
    preventive_action TEXT,
    resolution_date TIMESTAMP WITH TIME ZONE,
    reported_by_user_id VARCHAR(50) REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- EMPLOYEE SAFETY PASSPORTS TABLE
CREATE TABLE IF NOT EXISTS safety_passports (
    id VARCHAR(50) PRIMARY KEY, -- e.g. EMP-2490
    user_id VARCHAR(50) UNIQUE NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    department VARCHAR(100) NOT NULL,
    avatar TEXT NOT NULL,
    safety_score INTEGER NOT NULL CHECK (safety_score >= 0 AND safety_score <= 100),
    violations INTEGER NOT NULL DEFAULT 0,
    hazards_reported INTEGER NOT NULL DEFAULT 0,
    hazards_closed INTEGER NOT NULL DEFAULT 0,
    near_misses_reported INTEGER NOT NULL DEFAULT 0,
    observations_submitted INTEGER NOT NULL DEFAULT 0,
    deviations_reported INTEGER NOT NULL DEFAULT 0,
    reward_points INTEGER NOT NULL DEFAULT 0,
    training_completed INTEGER NOT NULL DEFAULT 0,
    active_certifications JSONB DEFAULT '[]'::jsonb, -- array of strings
    
    -- Custom editable fields
    section VARCHAR(100),
    designation VARCHAR(100),
    recognition_level VARCHAR(100) DEFAULT 'Bronze',
    status passport_status NOT NULL DEFAULT 'Active',
    trainings JSONB DEFAULT '[]'::jsonb, -- array of trainings
    violation_tags JSONB DEFAULT '[]'::jsonb, -- array of violation tags
    
    -- Custom offline / custom metrics
    custom_hazards_reported INTEGER DEFAULT 0,
    custom_hazards_closed INTEGER DEFAULT 0,
    custom_near_misses_reported INTEGER DEFAULT 0,
    custom_observations_submitted INTEGER DEFAULT 0,
    custom_deviations_reported INTEGER DEFAULT 0,
    custom_reward_points INTEGER DEFAULT 0,
    custom_safety_score INTEGER DEFAULT 0,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- NOTIFICATION PREFERENCES TABLE
CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id VARCHAR(255) PRIMARY KEY, -- username or 'All' or user ID
    push_enabled BOOLEAN DEFAULT TRUE,
    desktop_enabled BOOLEAN DEFAULT TRUE,
    email_enabled BOOLEAN DEFAULT TRUE,
    sms_enabled BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);


-- ==========================================
-- 3. RECOMMENDED INDEXES FOR OPTIMAL QUERIES
-- ==========================================
CREATE INDEX IF NOT EXISTS idx_tickets_category ON tickets(category);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_responsible_dept ON tickets(responsible_dept);
CREATE INDEX IF NOT EXISTS idx_safety_repository_ticket_ref ON safety_repository(ticket_ref);
CREATE INDEX IF NOT EXISTS idx_audit_trail_hazard_id ON audit_trail(hazard_id);
CREATE INDEX IF NOT EXISTS idx_near_misses_department ON near_misses(department);
CREATE INDEX IF NOT EXISTS idx_near_misses_status ON near_misses(status);
CREATE INDEX IF NOT EXISTS idx_behavioral_observations_dept ON behavioral_observations(department);
CREATE INDEX IF NOT EXISTS idx_process_deviations_status ON process_deviations(status);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id_status ON notifications(user_id, status);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
