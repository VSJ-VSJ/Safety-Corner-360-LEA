import React, { useState, useEffect, useRef } from 'react';
import { 
  collection, 
  doc, 
  getDocs, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  writeBatch,
  ref, 
  uploadBytes, 
  getDownloadURL, 
  deleteObject,
  db as firestoreDb, 
  storage 
} from '../db/firebaseConfig';
import { uploadToFirebaseStorage } from '../utils/storageHelper';
import { 
  Plus, 
  Search, 
  Filter, 
  Edit, 
  Trash2, 
  Upload, 
  Sparkles, 
  Loader2, 
  ImagePlus, 
  CheckCircle2, 
  AlertTriangle, 
  Eye, 
  GripVertical, 
  Power, 
  X,
  FileText,
  Clock,
  ShieldCheck,
  AlertCircle
} from 'lucide-react';

// Definitions
interface QuickHazardTemplate {
  templateId: string;
  hazardName: string;
  category: string;
  description: string;
  severity: 'Critical' | 'High' | 'Moderate' | 'Low';
  riskLevel: 'Critical' | 'High' | 'Moderate' | 'Low';
  department: string;
  assignedOwner: string;
  rootCause: string;
  immediateAction: string;
  preventiveAction: string;
  ppe: string[];
  standards: string[];
  sla: number;
  escalation: number;
  imageUrl: string;
  defaultImageUrl?: string;
  displayOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

// Default images for seeding
const DEFAULT_IMAGES: { [key: string]: string } = {
  'temp-1': 'https://images.unsplash.com/photo-1544724480-223b5936c0f8?auto=format&fit=crop&w=600&q=80',
  'temp-2': 'https://images.unsplash.com/photo-1579684389782-64d84b5e901a?auto=format&fit=crop&w=600&q=80',
  'temp-3': 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=600&q=80',
  'temp-4': 'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&fit=crop&w=600&q=80',
  'temp-5': 'https://images.unsplash.com/photo-1513530534585-c7b1394c6d51?auto=format&fit=crop&w=600&q=80',
  'temp-6': 'https://images.unsplash.com/photo-1590233649088-e8c95b0ab02b?auto=format&fit=crop&w=600&q=80',
  'temp-7': 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80',
  'temp-8': 'https://images.unsplash.com/photo-1518156677180-95a2893f3e9f?auto=format&fit=crop&w=600&q=80',
  'temp-9': 'https://images.unsplash.com/photo-1558346490-a72e53ae2d4f?auto=format&fit=crop&w=600&q=80',
  'temp-10': 'https://images.unsplash.com/photo-1485081661826-cd7c98e407c0?auto=format&fit=crop&w=600&q=80'
};

const DEFAULT_TEMPLATES_SEED: any[] = [
  {
    id: 'temp-1',
    name: 'Exposed Electrical Wire',
    category: 'Safety Hazards',
    severity: 'Critical',
    riskLevel: 'Critical',
    description: 'Live copper wire exposed on machine power cord, high electrocution risk.',
    department: 'Maintenance',
    assignedOwner: 'Maintenance Supervisor',
    rootCause: 'Abrasive friction against metal frame over prolonged operations deteriorated the PVC insulation.',
    immediateAction: 'Shut off circuit breaker, tag out machine, tape wire temporarily before full replacement.',
    preventiveAction: 'Install flexible plastic protective conduit tubes over all machine power supply lines.',
    ppe: ['Insulated Gloves', 'Safety Shoes', 'Helmet'],
    standards: ['OSHA 1910.303', 'ISO 45001'],
    sla: 1,
    escalation: 2,
    imageUrl: DEFAULT_IMAGES['temp-1']
  },
  {
    id: 'temp-2',
    name: 'Oil Leakage from Machine',
    category: 'Safety Hazards',
    severity: 'High',
    riskLevel: 'High',
    description: 'Puddle of hydraulic machine lubricating oil gathered under sewing line station, raising slip risks.',
    department: 'Maintenance',
    assignedOwner: 'Maintenance Supervisor',
    rootCause: 'Failed gasket seal on high-speed lockstitch machine head motor leaking fluid onto structural floor.',
    immediateAction: 'Cordon off the zone, apply dry absorption clay granules, clean with industrial degreaser.',
    preventiveAction: 'Install catch-pans underneath high-speed sewing machines and include oil seal replacement in PM schedule.',
    ppe: ['Nitrile Gloves', 'Slip-resistant Shoes'],
    standards: ['OSHA 1910.22', 'ISO 45001'],
    sla: 4,
    escalation: 1,
    imageUrl: DEFAULT_IMAGES['temp-2']
  },
  {
    id: 'temp-3',
    name: 'Water Leakage / Slippery Floor',
    category: 'Facility Issues',
    severity: 'Moderate',
    riskLevel: 'Moderate',
    description: 'Water dripping from overhead HVAC duct onto primary pedestrian walkway creating extremely slippery tiles.',
    department: 'Maintenance',
    assignedOwner: 'Maintenance Supervisor',
    rootCause: 'Clogged condensation drainage pipe in the primary air handling unit causing water overflow.',
    immediateAction: 'Place "Caution: Wet Floor" signage, mop the standing water, put a temporary containment bucket.',
    preventiveAction: 'Implement bi-monthly cleaning of HVAC condensation drain lines across all factory sectors.',
    ppe: ['Slip-resistant Footwear'],
    standards: ['OSHA 1910.22'],
    sla: 12,
    escalation: 1,
    imageUrl: DEFAULT_IMAGES['temp-3']
  },
  {
    id: 'temp-4',
    name: 'Missing Machine Guard',
    category: 'Safety Hazards',
    severity: 'High',
    riskLevel: 'High',
    description: 'Belt drive protective cover on manual fabric cutting band knife left detached after recent maintenance.',
    department: 'Cutting',
    assignedOwner: 'Cutting Supervisor',
    rootCause: 'Operator forgot to reinstall safety housing after adjusting pulley belt tension during rush shift.',
    immediateAction: 'Lock out the machine, attach "Do Not Operate" tag, and reinstall the plastic composite guard immediately.',
    preventiveAction: 'Install safety magnetic interlock switches that prevent cutting motor from starting when the guard is detached.',
    ppe: ['Chainmail Safety Glove', 'Steel-toe Boots'],
    standards: ['OSHA 1910.212'],
    sla: 4,
    escalation: 2,
    imageUrl: DEFAULT_IMAGES['temp-4']
  },
  {
    id: 'temp-5',
    name: 'Blocked Emergency Exit',
    category: 'Safety Hazards',
    severity: 'Critical',
    riskLevel: 'Critical',
    description: 'Scrap disposal bins and cardboard boxes blocking the primary fire exit door in finishing area.',
    department: 'Finishing',
    assignedOwner: 'Finishing Supervisor',
    rootCause: 'Housekeeping team stacked recycling bins near exit corridor due to lack of space in main dump yard.',
    immediateAction: 'Move all bins and boxes away from the emergency exit corridor immediately to secure clear passage.',
    preventiveAction: 'Paint clear yellow hatch borders around egress lanes with "Keep Clear" signs and hold shift egress drills.',
    ppe: ['Standard Safety Shoes'],
    standards: ['OSHA 1910.37', 'NFPA 101'],
    sla: 1,
    escalation: 3,
    imageUrl: DEFAULT_IMAGES['temp-5']
  }
];

interface QuickHazardManagerProps {
  loggedInUser: any;
}

export default function QuickHazardManager({ loggedInUser }: QuickHazardManagerProps) {
  // States
  const [templates, setTemplates] = useState<QuickHazardTemplate[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  
  // Filters
  const [filterCategory, setFilterCategory] = useState<string>('All');
  const [filterSeverity, setFilterSeverity] = useState<string>('All');
  const [filterStatus, setFilterStatus] = useState<string>('All'); // All, Active, Inactive

  // Modals / Editor forms
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [editingTemplate, setEditingTemplate] = useState<QuickHazardTemplate | null>(null);
  const [deleteConfirmTemplate, setDeleteConfirmTemplate] = useState<QuickHazardTemplate | null>(null);
  
  // Notification / Success messages
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  // Drag and drop local states
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Form Fields State
  const [formName, setFormName] = useState<string>('');
  const [formCategory, setFormCategory] = useState<string>('Safety Hazards');
  const [formDescription, setFormDescription] = useState<string>('');
  const [formSeverity, setFormSeverity] = useState<'Critical' | 'High' | 'Moderate' | 'Low'>('Moderate');
  const [formRiskLevel, setFormRiskLevel] = useState<'Critical' | 'High' | 'Moderate' | 'Low'>('Moderate');
  const [formDepartment, setFormDepartment] = useState<string>('Sewing');
  const [formOwner, setFormOwner] = useState<string>('');
  const [formRootCause, setFormRootCause] = useState<string>('');
  const [formImmediateAction, setFormImmediateAction] = useState<string>('');
  const [formPreventiveAction, setFormPreventiveAction] = useState<string>('');
  const [formPpeInput, setFormPpeInput] = useState<string>('');
  const [formStandardsInput, setFormStandardsInput] = useState<string>('');
  const [formSla, setFormSla] = useState<number>(4);
  const [formEscalation, setFormEscalation] = useState<number>(1);
  const [formActive, setFormActive] = useState<boolean>(true);
  const [formImageUrl, setFormImageUrl] = useState<string>('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch templates on load
  const loadTemplates = async (forceSeed = false) => {
    setIsLoading(true);
    try {
      const colRef = collection(firestoreDb, 'quickHazardTemplates');
      const snapshot = await getDocs(colRef);
      
      let loaded: QuickHazardTemplate[] = [];
      snapshot.forEach(doc => {
        loaded.push(doc.data() as QuickHazardTemplate);
      });

      // If database is completely empty or forced to reseed, seed with standard defaults
      if (loaded.length === 0 || forceSeed) {
        console.log("[HAZARD MANAGER] Seeding quick hazard templates...");
        const seededTemplates: QuickHazardTemplate[] = DEFAULT_TEMPLATES_SEED.map((t, idx) => ({
          templateId: t.id,
          hazardName: t.name,
          category: t.category,
          description: t.description,
          severity: t.severity,
          riskLevel: t.riskLevel,
          department: t.department,
          assignedOwner: t.assignedOwner,
          rootCause: t.rootCause,
          immediateAction: t.immediateAction,
          preventiveAction: t.preventiveAction,
          ppe: t.ppe,
          standards: t.standards,
          sla: t.sla,
          escalation: t.escalation,
          imageUrl: t.imageUrl,
          defaultImageUrl: t.imageUrl,
          displayOrder: idx + 1,
          active: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }));

        for (const temp of seededTemplates) {
          const docRef = doc(firestoreDb, 'quickHazardTemplates', temp.templateId);
          await setDoc(docRef, temp);
        }
        loaded = seededTemplates;
      }

      // Sort templates by displayOrder
      loaded.sort((a, b) => a.displayOrder - b.displayOrder);
      setTemplates(loaded);
    } catch (err) {
      console.error("Failed to load quick hazard templates:", err);
      showTemporaryBanner("Failed to retrieve templates from Firestore.", "error");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadTemplates();
  }, []);

  const showTemporaryBanner = (msg: string, type: 'success' | 'error') => {
    if (type === 'success') {
      setSuccessMessage(msg);
      setTimeout(() => setSuccessMessage(null), 4000);
    } else {
      setErrorMessage(msg);
      setTimeout(() => setErrorMessage(null), 4000);
    }
  };

  // Pre-populate form when opening Modal
  const openFormModal = (template: QuickHazardTemplate | null = null) => {
    setValidationErrors([]);
    setImageFile(null);

    if (template) {
      // Edit mode
      setEditingTemplate(template);
      setFormName(template.hazardName);
      setFormCategory(template.category);
      setFormDescription(template.description);
      setFormSeverity(template.severity);
      setFormRiskLevel(template.riskLevel || template.severity);
      setFormDepartment(template.department);
      setFormOwner(template.assignedOwner);
      setFormRootCause(template.rootCause);
      setFormImmediateAction(template.immediateAction);
      setFormPreventiveAction(template.preventiveAction);
      setFormPpeInput((template.ppe || []).join(', '));
      setFormStandardsInput((template.standards || []).join(', '));
      setFormSla(template.sla || 4);
      setFormEscalation(template.escalation || 1);
      setFormActive(template.active !== false);
      setFormImageUrl(template.imageUrl || '');
      setImagePreviewUrl(template.imageUrl || '');
    } else {
      // Create mode
      setEditingTemplate(null);
      setFormName('');
      setFormCategory('Safety Hazards');
      setFormDescription('');
      setFormSeverity('Moderate');
      setFormRiskLevel('Moderate');
      setFormDepartment('Sewing');
      setFormOwner('');
      setFormRootCause('');
      setFormImmediateAction('');
      setFormPreventiveAction('');
      setFormPpeInput('');
      setFormStandardsInput('');
      setFormSla(4);
      setFormEscalation(1);
      setFormActive(true);
      setFormImageUrl('');
      setImagePreviewUrl('');
    }
    setIsFormOpen(true);
  };

  // Handle image attachment selection
  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Check file types
      const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
      if (!allowed.includes(file.type)) {
        alert("Unsupported file format! Please upload JPG, PNG, or WebP.");
        return;
      }
      setImageFile(file);
      const url = URL.createObjectURL(file);
      setImagePreviewUrl(url);
    }
  };

  // Remove/Delete image action in form
  const handleRemoveImage = () => {
    setImageFile(null);
    setFormImageUrl('');
    setImagePreviewUrl('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Validate form fields before saving
  const validateForm = () => {
    const errors: string[] = [];
    if (!formName.trim()) {
      errors.push("Hazard Name is required.");
    }
    if (!formCategory.trim()) {
      errors.push("Hazard Category is required.");
    }
    if (!formSeverity) {
      errors.push("Default Severity level is required.");
    }
    if (!formDescription.trim()) {
      errors.push("Short Description is required.");
    }

    // Check duplicate hazard name
    const lowercaseName = formName.trim().toLowerCase();
    const isDuplicate = templates.some(t => 
      t.hazardName.toLowerCase() === lowercaseName && 
      (!editingTemplate || t.templateId !== editingTemplate.templateId)
    );
    if (isDuplicate) {
      errors.push(`A template with the name "${formName.trim()}" already exists. Duplicate names are not allowed.`);
    }

    setValidationErrors(errors);
    return errors.length === 0;
  };

  // Create or Update hazard template
  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setActionLoading(true);
    try {
      let finalId = editingTemplate ? editingTemplate.templateId : `temp-${Date.now()}`;
      let finalImageUrl = formImageUrl;

      // 1. Upload new image if provided
      if (imageFile) {
        const fileExt = imageFile.name.split('.').pop() || 'jpg';
        const storagePath = `quickHazardTemplates/${finalId}_${Date.now()}.${fileExt}`;
        
        finalImageUrl = await uploadToFirebaseStorage(imageFile, storagePath);
      }

      // If image removed and no new image, default placeholder
      if (!finalImageUrl && !imageFile) {
        finalImageUrl = 'https://images.unsplash.com/photo-1558346490-a72e53ae2d4f?auto=format&fit=crop&w=600&q=80';
      }

      const ppeArray = formPpeInput
        ? formPpeInput.split(',').map(s => s.trim()).filter(Boolean)
        : [];
      
      const standardsArray = formStandardsInput
        ? formStandardsInput.split(',').map(s => s.trim()).filter(Boolean)
        : [];

      const docPayload: QuickHazardTemplate = {
        templateId: finalId,
        hazardName: formName.trim(),
        category: formCategory.trim(),
        description: formDescription.trim(),
        severity: formSeverity,
        riskLevel: formRiskLevel || formSeverity,
        department: formDepartment,
        assignedOwner: formOwner.trim() || `${formDepartment} Supervisor`,
        rootCause: formRootCause.trim(),
        immediateAction: formImmediateAction.trim(),
        preventiveAction: formPreventiveAction.trim(),
        ppe: ppeArray,
        standards: standardsArray,
        sla: Number(formSla) || 4,
        escalation: Number(formEscalation) || 1,
        imageUrl: finalImageUrl,
        defaultImageUrl: editingTemplate?.defaultImageUrl || finalImageUrl,
        displayOrder: editingTemplate ? editingTemplate.displayOrder : (templates.length + 1),
        active: formActive,
        createdAt: editingTemplate ? editingTemplate.createdAt : new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      const docRef = doc(firestoreDb, 'quickHazardTemplates', finalId);
      await setDoc(docRef, docPayload);

      showTemporaryBanner(
        editingTemplate 
          ? `Template "${docPayload.hazardName}" updated successfully.` 
          : `Template "${docPayload.hazardName}" created successfully.`,
        "success"
      );

      setIsFormOpen(false);
      loadTemplates();
    } catch (err) {
      console.error("Failed to save hazard template:", err);
      showTemporaryBanner("An error occurred while saving the template.", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Toggle active/inactive state instantly
  const handleToggleActive = async (template: QuickHazardTemplate) => {
    try {
      const updatedStatus = !template.active;
      const docRef = doc(firestoreDb, 'quickHazardTemplates', template.templateId);
      await updateDoc(docRef, { active: updatedStatus, updatedAt: new Date().toISOString() });
      
      setTemplates(prev => 
        prev.map(t => t.templateId === template.templateId ? { ...t, active: updatedStatus } : t)
      );
      
      showTemporaryBanner(`Template "${template.hazardName}" set to ${updatedStatus ? 'Active' : 'Inactive'}.`, "success");
    } catch (err) {
      console.error("Failed to toggle template active status:", err);
      showTemporaryBanner("Failed to update template status.", "error");
    }
  };

  // Delete hazard template
  const handleDeleteTemplate = async () => {
    if (!deleteConfirmTemplate) return;
    setActionLoading(true);

    try {
      const { templateId, hazardName, imageUrl } = deleteConfirmTemplate;

      // 1. Delete associated Storage file if custom-uploaded
      if (imageUrl && imageUrl.includes('firebasestorage.googleapis.com')) {
        try {
          const imageRef = ref(storage, imageUrl);
          await deleteObject(imageRef);
          console.log(`[STORAGE] Deleted associated image: ${imageUrl}`);
        } catch (stErr) {
          console.warn("Storage image deletion warning (it might have already been deleted or missing):", stErr);
        }
      }

      // 2. Delete Firestore document
      const docRef = doc(firestoreDb, 'quickHazardTemplates', templateId);
      await deleteDoc(docRef);

      showTemporaryBanner(`Template "${hazardName}" has been permanently deleted.`, "success");
      setDeleteConfirmTemplate(null);
      loadTemplates();
    } catch (err) {
      console.error("Failed to delete template:", err);
      showTemporaryBanner("An error occurred during template deletion.", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // HTML5 Drag and Drop Handlers
  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggedId(id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, id: string) => {
    e.preventDefault();
    if (id !== draggedId) {
      setDragOverId(id);
    }
  };

  const handleDrop = async (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }

    // Reorder array local state
    const items = [...templates];
    const draggedIdx = items.findIndex(item => item.templateId === draggedId);
    const targetIdx = items.findIndex(item => item.templateId === targetId);

    if (draggedIdx !== -1 && targetIdx !== -1) {
      const [draggedItem] = items.splice(draggedIdx, 1);
      items.splice(targetIdx, 0, draggedItem);

      // Re-assign displayOrder sequence values
      const updatedItems = items.map((item, idx) => ({
        ...item,
        displayOrder: idx + 1,
        updatedAt: new Date().toISOString()
      }));

      setTemplates(updatedItems);

      // Persist display orders to Firestore in a batch write
      try {
        const batch = writeBatch(firestoreDb);
        updatedItems.forEach(item => {
          const docRef = doc(firestoreDb, 'quickHazardTemplates', item.templateId);
          batch.update(docRef, { displayOrder: item.displayOrder, updatedAt: item.updatedAt });
        });
        await batch.commit();
        console.log("[DRAG-N-DROP] Display order sequence synchronized to Firestore successfully!");
        showTemporaryBanner("Hazard templates reordered successfully.", "success");
      } catch (err) {
        console.error("Failed to save reordered templates display sequence:", err);
        showTemporaryBanner("Failed to save new drag-and-drop order in Firestore.", "error");
      }
    }

    setDraggedId(null);
    setDragOverId(null);
  };

  // Filtering & Searching logic
  const filteredTemplates = templates.filter(t => {
    const matchesSearch = 
      t.hazardName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.department.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.description.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesCategory = filterCategory === 'All' || t.category === filterCategory;
    const matchesSeverity = filterSeverity === 'All' || t.severity === filterSeverity;
    const matchesStatus = 
      filterStatus === 'All' || 
      (filterStatus === 'Active' && t.active !== false) ||
      (filterStatus === 'Inactive' && t.active === false);

    return matchesSearch && matchesCategory && matchesSeverity && matchesStatus;
  });

  // Extract unique categories for filter select options
  const categoriesList = ['All', 'Safety Hazards', 'Facility Issues', 'Fire Safety', 'PPE Violation', 'Chemical Spill', 'Mechanical Hazard', 'Electrical Hazard', 'Slip Hazard', 'Egress Obstruction', 'Unsafe Stacking', 'Steam Leak'];

  return (
    <div className="space-y-6" id="quick-hazard-manager-panel">
      {/* HEADER BANNER */}
      <div className="bg-slate-900 text-white rounded-3xl p-6 shadow-xl relative overflow-hidden border border-slate-800">
        <div className="absolute top-0 right-0 w-96 h-96 bg-orange-500/10 rounded-full blur-3xl -mr-20 -mt-20"></div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-[10px] font-mono text-orange-400 font-bold uppercase tracking-widest bg-orange-500/10 px-2.5 py-1 rounded-md border border-orange-500/20">
              🛠️ SYSTEM ADMINISTRATION TERMINAL
            </span>
            <h2 className="text-xl font-display font-black tracking-tight mt-2 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-orange-400" />
              Quick Hazard Selection templates
            </h2>
            <p className="text-xs text-slate-300 max-w-xl font-medium leading-relaxed">
              Design, customize, edit, and reorder the pre-populated compliance audit hazard cards dynamically. Modifications are synchronized instantly to Firestore and available in the Report Module.
            </p>
          </div>
          <div className="flex gap-2.5 flex-wrap">
            <button
              onClick={() => openFormModal()}
              className="bg-orange-500 hover:bg-orange-600 text-white px-4 py-2.5 rounded-xl font-mono font-bold text-xs flex items-center gap-1.5 transition-all shadow-md active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Add Hazard</span>
            </button>
            <button
              onClick={() => loadTemplates(true)}
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700/60 px-3.5 py-2.5 rounded-xl font-mono font-bold text-xs transition-all cursor-pointer"
              title="Reset templates to original industrial compliance defaults"
            >
              🔄 Reseed Defaults
            </button>
          </div>
        </div>
      </div>

      {/* BANNER NOTIFICATIONS */}
      {successMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-xl flex items-center gap-3 shadow-sm animate-fade-in" id="manager-success-banner">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          <span className="text-xs font-bold font-mono">{successMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 p-4 rounded-xl flex items-center gap-3 shadow-sm animate-fade-in" id="manager-error-banner">
          <AlertTriangle className="w-5 h-5 text-rose-600 flex-shrink-0" />
          <span className="text-xs font-bold font-mono">{errorMessage}</span>
        </div>
      )}

      {/* FILTER AND SEARCH BAR */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4.5 shadow-xs grid grid-cols-1 md:grid-cols-4 gap-3.5 items-center">
        {/* Search Input */}
        <div className="relative md:col-span-1">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search templates..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 hover:bg-slate-100/70 focus:bg-white text-xs border border-slate-200 focus:border-orange-500 rounded-xl pl-9 pr-4 py-2.5 outline-none transition-all font-semibold text-slate-800"
          />
        </div>

        {/* Category Filter */}
        <div className="flex items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-700 outline-none transition-all"
          >
            <option value="All">Category: All</option>
            {categoriesList.filter(c => c !== 'All').map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>

        {/* Severity Filter */}
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <select
            value={filterSeverity}
            onChange={(e) => setFilterSeverity(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-700 outline-none transition-all"
          >
            <option value="All">Severity: All</option>
            <option value="Critical">Critical Only</option>
            <option value="High">High Only</option>
            <option value="Moderate">Moderate Only</option>
            <option value="Low">Low Only</option>
          </select>
        </div>

        {/* Active State Filter */}
        <div className="flex items-center gap-2">
          <Power className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-700 outline-none transition-all"
          >
            <option value="All">Status: All</option>
            <option value="Active">Active Templates</option>
            <option value="Inactive">Inactive Templates</option>
          </select>
        </div>
      </div>

      {/* TEMPLATES CONTAINER */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24 gap-3 bg-white border border-slate-200 rounded-3xl shadow-xs">
          <Loader2 className="w-8 h-8 text-orange-500 animate-spin" />
          <p className="text-xs font-mono font-bold text-slate-500 uppercase tracking-widest animate-pulse">
            Connecting to Firestore database...
          </p>
        </div>
      ) : filteredTemplates.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white border border-slate-200 rounded-3xl text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
            <Search className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-800">No hazard templates found</h3>
          <p className="text-xs text-slate-500 max-w-sm">
            Try adjusting your query, clearing filters, or click "+ Add Hazard" to register a new template card.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="text-[10px] text-slate-400 font-mono uppercase tracking-wider font-bold px-1.5 flex items-center gap-1">
            <span>💡 Drag & drop vertical handles to customize order. Displays instantly in reporting module.</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredTemplates.map((template) => {
              const isDragged = draggedId === template.templateId;
              const isOver = dragOverId === template.templateId;

              const severityStyle = 
                template.severity === 'Critical' ? 'bg-red-50 text-red-700 border-red-200' :
                template.severity === 'High' ? 'bg-orange-50 text-orange-700 border-orange-200' :
                template.severity === 'Moderate' ? 'bg-yellow-50 text-yellow-700 border-yellow-200' :
                'bg-slate-50 text-slate-700 border-slate-200';

              return (
                <div
                  key={template.templateId}
                  draggable
                  onDragStart={(e) => handleDragStart(e, template.templateId)}
                  onDragOver={(e) => handleDragOver(e, template.templateId)}
                  onDrop={(e) => handleDrop(e, template.templateId)}
                  className={`group bg-white border rounded-2xl overflow-hidden transition-all duration-200 flex flex-col sm:flex-row h-full ${
                    isDragged ? 'opacity-40 scale-[0.98] border-dashed border-slate-400 bg-slate-50' : 
                    isOver ? 'border-orange-400 ring-2 ring-orange-400/20 scale-[1.01] bg-orange-50/5' : 
                    'border-slate-200 hover:border-slate-350 hover:shadow-md'
                  }`}
                  id={`manager-template-card-${template.templateId}`}
                >
                  {/* Left Column: Drag Handle & Visual Image Preview */}
                  <div className="relative w-full sm:w-44 h-40 sm:h-auto bg-slate-100 flex-shrink-0">
                    <img
                      src={template.imageUrl || 'https://images.unsplash.com/photo-1558346490-a72e53ae2d4f?auto=format&fit=crop&w=600&q=80'}
                      alt={template.hazardName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />

                    {/* Drag Handle Overlay */}
                    <div 
                      className="absolute left-2.5 top-2.5 bg-slate-900/85 hover:bg-slate-950 text-white p-1.5 rounded-lg cursor-grab active:cursor-grabbing shadow-lg transition-colors flex items-center justify-center border border-slate-800"
                      title="Hold and drag to reorder card"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </div>

                    {/* Status Badge ON/OFF */}
                    <button
                      onClick={() => handleToggleActive(template)}
                      className={`absolute right-2.5 top-2.5 font-mono text-[9px] font-black tracking-widest uppercase px-2 py-1 rounded-md shadow-md border cursor-pointer transition-colors ${
                        template.active !== false 
                          ? 'bg-emerald-600 border-emerald-500 text-white hover:bg-emerald-700' 
                          : 'bg-rose-600 border-rose-500 text-white hover:bg-rose-700'
                      }`}
                    >
                      {template.active !== false ? 'ON' : 'OFF'}
                    </button>

                    {/* Sequence Badge */}
                    <div className="absolute left-2.5 bottom-2.5 bg-slate-900/75 border border-slate-700 text-orange-400 text-[10px] font-mono font-black px-2 py-0.5 rounded shadow-sm">
                      #{template.displayOrder}
                    </div>
                  </div>

                  {/* Right Column: Template Fields Info and Admin controls */}
                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1 flex-wrap">
                        <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-widest">
                          {template.category}
                        </span>
                        <div className="flex gap-1.5 items-center">
                          <span className={`text-[9px] font-mono font-black uppercase px-2 py-0.5 rounded border ${severityStyle}`}>
                            {template.severity}
                          </span>
                          {!template.active && (
                            <span className="text-[8.5px] bg-slate-100 text-slate-500 px-1.5 py-0.2 rounded font-mono font-bold border border-slate-200 uppercase">
                              Disabled
                            </span>
                          )}
                        </div>
                      </div>

                      <h4 className="text-sm font-bold text-slate-800 group-hover:text-orange-600 transition-colors line-clamp-1">
                        {template.hazardName}
                      </h4>

                      <p className="text-[11px] text-slate-500 leading-relaxed font-medium line-clamp-2">
                        {template.description}
                      </p>

                      <div className="grid grid-cols-2 gap-x-2 gap-y-1 pt-1 text-[10px] font-mono font-bold text-slate-400 uppercase">
                        <div>Dept: <span className="text-slate-600 lowercase font-sans font-semibold capitalize">{template.department}</span></div>
                        <div>SLA: <span className="text-slate-600 lowercase font-sans font-semibold capitalize">{template.sla || 4}h</span></div>
                      </div>
                    </div>

                    {/* Footer buttons */}
                    <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                      <span className="text-[9.5px] text-slate-400 font-mono uppercase tracking-wider font-semibold">
                        Owner: {template.assignedOwner || 'Supervisor'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openFormModal(template)}
                          className="bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 hover:border-slate-300 p-1.5 rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1"
                        >
                          <Edit className="w-3.5 h-3.5 text-slate-600" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmTemplate(template)}
                          className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-100 hover:border-rose-200 p-1.5 rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto animate-fade-in">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="bg-slate-950 text-white p-5 flex items-center justify-between">
              <div className="space-y-0.5">
                <span className="text-[9.5px] font-mono text-orange-400 font-bold tracking-widest uppercase">
                  {editingTemplate ? 'Modify Current Template' : 'Add New Custom Template'}
                </span>
                <h3 className="text-base font-bold text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-orange-400" />
                  {editingTemplate ? '✏️ Edit Hazard Card' : '＋ Create New Hazard Card'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Validation warning banner */}
            {validationErrors.length > 0 && (
              <div className="bg-rose-50 border-b border-rose-150 text-rose-800 p-4 space-y-1 flex-shrink-0" id="form-validation-errors">
                <div className="flex items-center gap-2 text-xs font-bold text-rose-900">
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                  <span>Please resolve the following configuration issues:</span>
                </div>
                <ul className="list-disc pl-6 text-[10.5px] font-mono space-y-0.5 leading-normal">
                  {validationErrors.map((e, idx) => <li key={idx}>{e}</li>)}
                </ul>
              </div>
            )}

            {/* Modal Form scrollable content */}
            <form onSubmit={handleSaveTemplate} className="overflow-y-auto p-6 flex-1 space-y-5">
              
              {/* IMAGE UPLOADER PREVIEW SECTION */}
              <div className="space-y-2">
                <label className="text-[10.5px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                  Hazard Template Visual Cover Image
                </label>
                
                <div className="flex flex-col sm:flex-row gap-4 items-center bg-slate-50 border border-slate-200/60 p-3.5 rounded-2xl">
                  {/* Preview aspect container */}
                  <div className="w-full sm:w-44 h-28 rounded-xl border border-slate-250 bg-slate-200 overflow-hidden relative flex-shrink-0">
                    {imagePreviewUrl ? (
                      <img
                        src={imagePreviewUrl}
                        alt="Preview cover"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1 p-2 text-center">
                        <FileText className="w-6 h-6 text-slate-300" />
                        <span className="text-[9px] font-semibold leading-tight">No Cover Image Assigned</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5 flex-1 w-full text-center sm:text-left">
                    <p className="text-[10.5px] text-slate-500 font-medium leading-relaxed">
                      Upload a clean, non-AI-generated, high-quality photograph of real-world compliance failure issues. Supported formats: JPG, PNG, WebP. Store images in Firebase Storage.
                    </p>
                    <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-mono font-bold px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-slate-500" />
                        <span>{imagePreviewUrl ? 'Change Image' : 'Upload Image'}</span>
                      </button>
                      
                      {imagePreviewUrl && (
                        <button
                          type="button"
                          onClick={handleRemoveImage}
                          className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-100 text-xs font-mono font-bold px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                        >
                          Remove Image
                        </button>
                      )}
                    </div>
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleImageSelect}
                      accept="image/png, image/jpeg, image/jpg, image/webp"
                      className="hidden"
                    />
                  </div>
                </div>
              </div>

              {/* GRID BASIC FIELDS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                
                {/* Name */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                    Hazard Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Broken Glass Overflow"
                    className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs font-semibold border border-slate-200 focus:border-orange-500 rounded-xl px-3.5 py-2.5 outline-none transition-all"
                  />
                </div>

                {/* Category */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                    Hazard Category <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-700 outline-none transition-all"
                  >
                    <option value="Safety Hazards">Safety Hazards</option>
                    <option value="Facility Issues">Facility Issues</option>
                    <option value="Fire Safety">Fire Safety</option>
                    <option value="PPE Violation">PPE Violation</option>
                    <option value="Chemical Spill">Chemical Spill</option>
                    <option value="Mechanical Hazard">Mechanical Hazard</option>
                    <option value="Electrical Hazard">Electrical Hazard</option>
                    <option value="Slip Hazard">Slip Hazard</option>
                    <option value="Egress Obstruction">Egress Obstruction</option>
                    <option value="Unsafe Stacking">Unsafe Stacking</option>
                    <option value="Steam Leak">Steam Leak</option>
                  </select>
                </div>

                {/* Severity */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                    Default Severity <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={formSeverity}
                    onChange={(e) => setFormSeverity(e.target.value as any)}
                    className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-700 outline-none transition-all"
                  >
                    <option value="Critical">🔴 Critical Priority</option>
                    <option value="High">🟠 High Priority</option>
                    <option value="Moderate">🟡 Moderate Priority</option>
                    <option value="Low">⚪ Low Priority</option>
                  </select>
                </div>

                {/* Risk Level */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                    Default Risk Level
                  </label>
                  <select
                    value={formRiskLevel}
                    onChange={(e) => setFormRiskLevel(e.target.value as any)}
                    className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-700 outline-none transition-all"
                  >
                    <option value="Critical">Critical Risk</option>
                    <option value="High">High Risk</option>
                    <option value="Moderate">Moderate Risk</option>
                    <option value="Low">Low Risk</option>
                  </select>
                </div>

                {/* Department */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                    Department Route
                  </label>
                  <select
                    value={formDepartment}
                    onChange={(e) => setFormDepartment(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-700 outline-none transition-all"
                  >
                    <option value="Sewing">Sewing Department</option>
                    <option value="Cutting">Cutting Department</option>
                    <option value="Finishing">Finishing Department</option>
                    <option value="Warehouse">Warehouse Department</option>
                    <option value="Embroidery">Embroidery Department</option>
                    <option value="Maintenance">Maintenance Department</option>
                    <option value="Sampling">Sampling Department</option>
                    <option value="Quality Assurance">Quality Assurance</option>
                  </select>
                </div>

                {/* Assigned Owner */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                    Assigned Owner / Role
                  </label>
                  <input
                    type="text"
                    value={formOwner}
                    onChange={(e) => setFormOwner(e.target.value)}
                    placeholder="e.g. Quality Supervisor"
                    className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs font-semibold border border-slate-200 focus:border-orange-500 rounded-xl px-3.5 py-2.5 outline-none transition-all"
                  />
                </div>

                {/* SLA Hours */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                    Default SLA (Hours)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="168"
                    value={formSla}
                    onChange={(e) => setFormSla(Number(e.target.value))}
                    className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs font-mono font-bold border border-slate-200 focus:border-orange-500 rounded-xl px-3.5 py-2.5 outline-none transition-all"
                  />
                </div>

                {/* Escalation Level */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                    Default Escalation Level
                  </label>
                  <select
                    value={formEscalation}
                    onChange={(e) => setFormEscalation(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-700 outline-none transition-all"
                  >
                    <option value={1}>Level 1: Supervisor</option>
                    <option value={2}>Level 2: HOD Manager</option>
                    <option value={3}>Level 3: Functional Manager</option>
                    <option value={4}>Level 4: Plant Head</option>
                    <option value={5}>Level 5: Factory Manager</option>
                  </select>
                </div>

              </div>

              {/* DESCRIPTION & ROOT CAUSE */}
              <div className="space-y-4">
                {/* Description */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                    Short Description <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={2}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Provide a clear, brief compliance failure description..."
                    className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs font-medium border border-slate-200 focus:border-orange-500 rounded-xl px-3.5 py-2 outline-none transition-all resize-none leading-relaxed"
                  />
                </div>

                {/* Root Cause */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                    Pre-defined Root Cause Analysis
                  </label>
                  <textarea
                    rows={2}
                    value={formRootCause}
                    onChange={(e) => setFormRootCause(e.target.value)}
                    placeholder="Describe the underlying operational failure or root cause..."
                    className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs font-medium border border-slate-200 focus:border-orange-500 rounded-xl px-3.5 py-2 outline-none transition-all resize-none leading-relaxed"
                  />
                </div>

                {/* Immediate & Preventive Action */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                      Immediate Corrective Action Taken
                    </label>
                    <textarea
                      rows={2}
                      value={formImmediateAction}
                      onChange={(e) => setFormImmediateAction(e.target.value)}
                      placeholder="Immediate mitigation action taken on floor..."
                      className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs font-medium border border-slate-200 focus:border-orange-500 rounded-xl px-3.5 py-2 outline-none transition-all resize-none leading-relaxed"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                      Long-Term Preventive Action Plan
                    </label>
                    <textarea
                      rows={2}
                      value={formPreventiveAction}
                      onChange={(e) => setFormPreventiveAction(e.target.value)}
                      placeholder="Preventive plan to eliminate recurrence..."
                      className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs font-medium border border-slate-200 focus:border-orange-500 rounded-xl px-3.5 py-2 outline-none transition-all resize-none leading-relaxed"
                    />
                  </div>
                </div>
              </div>

              {/* COMPLIANCE META (PPE & STANDARDS) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                
                {/* PPE Required */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                    Required PPE (Comma-separated)
                  </label>
                  <input
                    type="text"
                    value={formPpeInput}
                    onChange={(e) => setFormPpeInput(e.target.value)}
                    placeholder="Earplugs, Insulated Gloves, Steel-toe Boots"
                    className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs font-semibold border border-slate-200 focus:border-orange-500 rounded-xl px-3.5 py-2.5 outline-none transition-all"
                  />
                </div>

                {/* Standards */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-slate-400 font-black uppercase tracking-wider block">
                    Applicable Standards (Comma-separated)
                  </label>
                  <input
                    type="text"
                    value={formStandardsInput}
                    onChange={(e) => setFormStandardsInput(e.target.value)}
                    placeholder="OSHA 1910.303, ISO 45001"
                    className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs font-semibold border border-slate-200 focus:border-orange-500 rounded-xl px-3.5 py-2.5 outline-none transition-all"
                  />
                </div>

              </div>

              {/* ACTIVE STATUS TOGGLE */}
              <div className="flex items-center justify-between bg-slate-50 border border-slate-200/60 p-4 rounded-2xl">
                <div>
                  <h4 className="text-xs font-bold text-slate-800">Card Active / Enabled Status</h4>
                  <p className="text-[10.5px] text-slate-500 font-medium leading-relaxed">
                    Inactive hazard templates will be archived in Firestore but hidden from regular users in the Reporting menu.
                  </p>
                </div>
                
                <button
                  type="button"
                  onClick={() => setFormActive(!formActive)}
                  className={`w-12 h-6 rounded-full p-1 transition-colors duration-250 cursor-pointer outline-none ${
                    formActive ? 'bg-orange-500 flex justify-end' : 'bg-slate-300 flex justify-start'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-white shadow-md block" />
                </button>
              </div>

              {/* Form Actions Footer */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  disabled={actionLoading}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2.5 rounded-xl font-mono font-bold text-xs transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white px-5 py-2.5 rounded-xl font-mono font-bold text-xs transition-all shadow-md active:scale-95 flex items-center gap-1.5 cursor-pointer"
                >
                  {actionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingTemplate ? 'Save Changes' : 'Create Template'}</span>
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteConfirmTemplate && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden p-6 space-y-5">
            <div className="flex items-center gap-3 text-red-600">
              <AlertTriangle className="w-6 h-6 animate-pulse" />
              <h3 className="text-sm font-bold text-slate-900">Delete this hazard template?</h3>
            </div>
            
            <p className="text-xs text-slate-500 leading-relaxed font-semibold">
              This action will permanently delete <span className="text-slate-800 font-bold">"{deleteConfirmTemplate.hazardName}"</span> from the Firestore template registry and purge any associated cover image from Storage. This action cannot be undone.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setDeleteConfirmTemplate(null)}
                disabled={actionLoading}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-xl font-mono font-bold text-xs transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteTemplate}
                disabled={actionLoading}
                className="bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white px-4 py-2 rounded-xl font-mono font-bold text-xs transition-all shadow-md active:scale-95 flex items-center gap-1.5 cursor-pointer"
              >
                {actionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
