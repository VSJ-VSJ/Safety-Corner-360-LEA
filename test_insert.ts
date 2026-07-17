import { supabase } from './src/lib/supabase';

async function main() {
  console.log("Testing insert with reported_by_user_id = 'USR_ADMIN'...");
  const dummyTicket = {
    id: "TEST-HZ-99999",
    title: "Blocked emergency egress in Warehouse Section A",
    category: "Safety Hazards",
    type: "Blocked Fire Exit",
    image: "https://images.unsplash.com/photo-1506012787146-f92b2d7d6d96?auto=format&fit=crop&w=600&q=80",
    severity: 95,
    risk_level: "Critical",
    reporting_dept: "Quality",
    responsible_dept: "Warehouse",
    location: "Warehouse Exit Corridor",
    verification_dept: "Safety",
    root_cause: "Grey fabric roll stock dumped in emergency exit lane temporarily due to heavy inbound shipment load.",
    corrective_action: "Transferred all rolls to Rack No. 12 and swept aisle path clean.",
    preventive_action: "Applied bright neon floor stripes and emergency exit warning banners.",
    sla_hours: 1,
    created_at: new Date().toISOString(),
    target_completion_date: new Date().toISOString(),
    status: "Closed",
    current_escalation_level: 1,
    current_escalation_role: "Warehouse Supervisor",
    current_escalation_owner_name: "Mohit Sharma",
    history: [],
    verification_notes: null,
    is_custom_reported: false,
    current_owner: null,
    escalation_level: 1,
    escalated: false,
    sla_status: "Active",
    escalated_at: null,
    last_escalated_at: null,
    action_taken_text: "Cleared all physical items. Verified clear push-bar passage doorway opens fully to muster point.",
    completion_photos: [
      "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80"
    ],
    ai_verification_result: {
      confidence: 98,
      hazardRemoved: "YES",
      recommendation: "AI inspection: 100% path clearance verified. Yellow-lined boundary stripers are fully exposed and visible without boxes."
    },
    verified_by: "Warehouse HOD Manager",
    closure_date: new Date().toISOString(),
    is_imported: false,
    reported_by: null,
    assigned_to: null,
    time_taken_to_close_hours: 0.5,
    rejection_comment: null,
    hazard_image_url: null,
    verification_image_url: null,
    after_image_url: null,
    closure_image_url: null,
    captured_at: null,
    uploaded_by: null,
    department: null,
    description: null,
    reported_by_user_id: "USR_ADMIN", // This is the focus field!
    assigned_to_user_id: null,
    closed_by_user_id: null,
    is_recurring: false,
    master_hazard_id: null,
    recurrence_count: 0,
    related_hazards: [],
    first_occurrence_date: null,
    last_occurrence_date: null,
    recurrence_risk_score: 0,
    temporary_fix: null,
    permanent_fix: null,
    verification_date: null,
    effectiveness_review: null,
    effectiveness_status: "Pending Review",
    root_cause_status: "Root Cause Pending",
    equipment: null,
    asset: null,
    contributing_factors: null,
    updated_at: new Date().toISOString()
  };

  const res1 = await supabase.from('tickets').insert(dummyTicket).select();
  if (res1.error) {
    console.error("Error inserting USR_ADMIN ticket:", res1.error);
  } else {
    console.log("Success inserting USR_ADMIN ticket!", res1.data);
    await supabase.from('tickets').delete().eq('id', 'TEST-HZ-99999');
  }

  console.log("\nTesting insert with reported_by_user_id = 'SYS001'...");
  const dummyTicket2 = {
    ...dummyTicket,
    id: "TEST-HZ-88888",
    reported_by_user_id: "SYS001"
  };
  const res2 = await supabase.from('tickets').insert(dummyTicket2).select();
  if (res2.error) {
    console.error("Error inserting SYS001 ticket:", res2.error);
  } else {
    console.log("Success inserting SYS001 ticket!", res2.data);
    await supabase.from('tickets').delete().eq('id', 'TEST-HZ-88888');
  }

  console.log("\nTesting insert with reported_by_user_id = null...");
  const dummyTicket3 = {
    ...dummyTicket,
    id: "TEST-HZ-77777",
    reported_by_user_id: null
  };
  const res3 = await supabase.from('tickets').insert(dummyTicket3).select();
  if (res3.error) {
    console.error("Error inserting null ticket:", res3.error);
  } else {
    console.log("Success inserting null ticket!", res3.data);
    await supabase.from('tickets').delete().eq('id', 'TEST-HZ-77777');
  }
}

main();
