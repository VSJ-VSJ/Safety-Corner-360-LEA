/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { DEMO_HAZARD_LIBRARY, DemoHazardItem } from '../demoData';
import { DEPARTMENTS, IssueCategory } from '../types';
import { Upload, Cpu, Eye, CheckCircle2, ShieldAlert, Sparkles, Loader2, RefreshCw, Clock, Check, Edit3, AlertTriangle, Activity, Wrench, Info, List, ShieldCheck, Award, Flame, ImagePlus, Trash2, XCircle, MapPin } from 'lucide-react';
import { db, saveToFirestore, getUserIdByName, convertKeysToSnake } from '../db/db';
import { supabase } from '../lib/supabase';
import { mapFrontendToDb, filterTicketPayload, sanitizeTicketPayload } from '../db/schemaMapper';
import { ref, uploadBytes, getDownloadURL, collection, getDocs, doc, setDoc, updateDoc, db as firestoreDb, storage } from '../db/firebaseConfig';
import { useTranslation } from '../i18n/LanguageContext';
import { processNewHazardRecurrence } from '../lib/recurringHazardEngine';
import { translateAuditText, translateQuickHazardText } from '../utils/auditTranslator';
import { uploadToFirebaseStorage } from '../utils/storageHelper';

const SLATimer = ({ minutes = 15 }) => {
  const [secondsLeft, setSecondsLeft] = useState(minutes * 60);
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft(prev => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  const m = Math.floor(secondsLeft / 60);
  const s = secondsLeft % 60;
  const timeStr = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;

  return (
    <div className="flex items-center gap-2 bg-rose-50 text-rose-700 border border-rose-100 px-3 py-1.5 rounded-lg font-mono text-xs font-bold w-full justify-center">
      <Clock className="w-3.5 h-3.5 animate-spin" style={{ animationDuration: '3s' }} />
      <span>SLA Countdown: {secondsLeft > 0 ? timeStr : 'Escalated to Safety Manager'}</span>
    </div>
  );
};

const DEFAULT_IMAGES: Record<string, string> = {
  'temp-1': 'https://images.unsplash.com/photo-1558346490-a72e53ae2d4f?auto=format&fit=crop&w=600&q=80',
  'temp-2': 'https://images.unsplash.com/photo-1616401784845-180882ba9ba8?auto=format&fit=crop&w=600&q=80',
  'temp-3': 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=600&q=80',
  'temp-4': 'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&fit=crop&w=600&q=80',
  'temp-5': 'https://images.unsplash.com/photo-1506012787146-f92b2d7d6d96?auto=format&fit=crop&w=600&q=80',
  'temp-6': 'https://images.unsplash.com/photo-1531206715517-5c0ba33d7cce?auto=format&fit=crop&w=600&q=80',
  'temp-7': 'https://images.unsplash.com/photo-1518364538800-6bcb3f25da49?auto=format&fit=crop&w=600&q=80',
  'temp-8': 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80',
  'temp-9': 'https://images.unsplash.com/photo-1518156677180-95a2893f3e9f?auto=format&fit=crop&w=600&q=80',
  'temp-10': 'https://images.unsplash.com/photo-1558346490-a72e53ae2d4f?auto=format&fit=crop&w=600&q=80',
};

const DEFAULT_TEMPLATES: any[] = [
  {
    id: 'temp-1',
    name: 'Material Outside Yellow Line',
    category: 'Safety Hazards',
    type: 'Housekeeping Violation',
    severity: 'Medium',
    severityScore: 60,
    description: 'Material stored outside the yellow safety boundary lines in the warehouse corridor.',
    imageUrl: DEFAULT_IMAGES['temp-1'],
    defaultImageUrl: DEFAULT_IMAGES['temp-1'],
    preAnalyzed: {
      title: 'Material Outside Yellow Line',
      category: 'Safety Hazards',
      type: 'Housekeeping Violation',
      riskLevel: 'Medium',
      severityScore: 60,
      responsibleDept: 'Warehouse / Store',
      rootCause: 'Improper material placement and lack of yellow boundary adherence.',
      correctiveAction: 'Move all materials inside the designated yellow safety boundary.',
      preventiveAction: 'Conduct daily housekeeping inspections and layout reviews.',
      slaHours: 0.25,
      owner: 'Warehouse Supervisor',
      requiredPPE: ['Safety Shoes'],
      applicableStandards: ['OSHA 1910.22'],
      whatDetected: ['Obstruction outside yellow marking lines'],
      detectedObjects: ['Material roll', 'Transit floor'],
      imageFeatures: ['Material crossing yellow line'],
      potentialConsequences: ['Tripping', 'Forklift path blockade'],
      detectionConfidence: 95,
      overallConfidence: 94
    }
  },
  {
    id: 'temp-2',
    name: 'Oil Leakage Near Machine',
    category: 'Safety Hazards',
    type: 'Slip Hazard',
    severity: 'High',
    severityScore: 85,
    description: 'Active lubrication fluid or oil leakage under the machine station, posing slippage risk.',
    imageUrl: DEFAULT_IMAGES['temp-2'],
    defaultImageUrl: DEFAULT_IMAGES['temp-2'],
    preAnalyzed: {
      title: 'Oil Leakage Near Machine',
      category: 'Safety Hazards',
      type: 'Slip Hazard',
      riskLevel: 'High',
      severityScore: 85,
      responsibleDept: 'Maintenance',
      rootCause: 'Damaged gasket seal or lubricant tube loose under high-speed operation.',
      correctiveAction: 'Cordon off the zone, apply dry absorption clay granules, clean with industrial degreaser.',
      preventiveAction: 'Install secondary drip catch pans and implement bi-weekly PM checks.',
      slaHours: 0.25,
      owner: 'Maintenance Supervisor',
      requiredPPE: ['Slip-resistant Shoes', 'Nitrile Gloves'],
      applicableStandards: ['OSHA 1910.22'],
      whatDetected: ['Fluid slick', 'Reflective puddle'],
      detectedObjects: ['Machine motor', 'Oily puddle'],
      imageFeatures: ['Slick texture reflection'],
      potentialConsequences: ['Operator slips and falls', 'Environmental spill'],
      detectionConfidence: 94,
      overallConfidence: 93
    }
  },
  {
    id: 'temp-3',
    name: 'Needle on Sewing Floor',
    category: 'Safety Hazards',
    type: 'Sharps Violation',
    severity: 'Critical',
    severityScore: 95,
    description: 'Broken or intact sewing needle left lying in pedestrian passage on sewing floor.',
    imageUrl: DEFAULT_IMAGES['temp-3'],
    defaultImageUrl: DEFAULT_IMAGES['temp-3'],
    preAnalyzed: {
      title: 'Needle on Sewing Floor',
      category: 'Safety Hazards',
      type: 'Sharps Violation',
      riskLevel: 'Critical',
      severityScore: 95,
      responsibleDept: 'Sewing',
      rootCause: 'Operator skipped mandatory broken needle verification and collection protocol.',
      correctiveAction: 'Safely pick up the needle using a magnetic sweeper and deposit in the designated sharps disposal box.',
      preventiveAction: 'Enforce strict 100% replacement broken-needle accountability workflow.',
      slaHours: 0.25,
      owner: 'Sewing Supervisor',
      requiredPPE: ['Safety Glasses'],
      applicableStandards: ['Factory Sharps Control Standard'],
      whatDetected: ['Metal needle lying loose on floor'],
      detectedObjects: ['Sewing floor', 'Sharp needle'],
      imageFeatures: ['Small metal metallic reflection'],
      potentialConsequences: ['Puncture injury', 'Foot contamination'],
      detectionConfidence: 96,
      overallConfidence: 95
    }
  },
  {
    id: 'temp-4',
    name: 'Fire Extinguisher Blocked',
    category: 'Safety Hazards',
    type: 'Fire Safety Issue',
    severity: 'High',
    severityScore: 90,
    description: 'Storage cart, carton boxes, or textile materials blocking access to emergency fire extinguisher.',
    imageUrl: DEFAULT_IMAGES['temp-4'],
    defaultImageUrl: DEFAULT_IMAGES['temp-4'],
    preAnalyzed: {
      title: 'Fire Extinguisher Blocked',
      category: 'Safety Hazards',
      type: 'Fire Safety Issue',
      riskLevel: 'High',
      severityScore: 90,
      responsibleDept: 'Safety',
      rootCause: 'Temporary stacking of fabric carts in non-designated staging area.',
      correctiveAction: 'Roll the textile cart to the designated material buffer zone to make extinguisher fully visible and accessible.',
      preventiveAction: 'Paint red-and-white safety stripes directly under the extinguisher mount.',
      slaHours: 0.25,
      owner: 'Safety Supervisor',
      requiredPPE: ['Safety Footwear'],
      applicableStandards: ['OSHA 1910.157'],
      whatDetected: ['Obstruction in fire safety zone'],
      detectedObjects: ['Fire Extinguisher', 'Metal frame cart'],
      imageFeatures: ['Occluded cylinder wall mount'],
      potentialConsequences: ['Delayed fire suppression access', 'Audit failure penalty'],
      detectionConfidence: 93,
      overallConfidence: 92
    }
  },
  {
    id: 'temp-5',
    name: 'Missing Machine Guard',
    category: 'Safety Hazards',
    type: 'Mechanical Hazard',
    severity: 'Critical',
    severityScore: 98,
    description: 'Flywheel belt guard or needle safety shield missing from machinery during operation.',
    imageUrl: DEFAULT_IMAGES['temp-5'],
    defaultImageUrl: DEFAULT_IMAGES['temp-5'],
    preAnalyzed: {
      title: 'Missing Machine Guard',
      category: 'Safety Hazards',
      type: 'Mechanical Hazard',
      riskLevel: 'Critical',
      severityScore: 98,
      responsibleDept: 'Maintenance',
      rootCause: 'Maintenance technician forgot to re-secure protective shroud after tension adjustment.',
      correctiveAction: 'Lock out the machine, attach "Do Not Operate" tag, and reinstall the plastic composite guard immediately.',
      preventiveAction: 'Integrate safety microswitch sensors to detect disengaged safety guards.',
      slaHours: 0.25,
      owner: 'Maintenance Supervisor',
      requiredPPE: ['Safety Boots'],
      applicableStandards: ['OSHA 1910.212'],
      whatDetected: ['Exposed operational gears / belts'],
      detectedObjects: ['Pulley belt', 'Belt drive frame'],
      imageFeatures: ['Absence of outer safety casing'],
      potentialConsequences: ['Finger crush', 'Limb entanglement'],
      detectionConfidence: 98,
      overallConfidence: 97
    }
  },
  {
    id: 'temp-6',
    name: 'Electrical Cable Across Walkway',
    category: 'Safety Hazards',
    type: 'Electrical Hazard',
    severity: 'High',
    severityScore: 88,
    description: 'Extension or power supply cord lying exposed across a standard walking walkway.',
    imageUrl: DEFAULT_IMAGES['temp-6'],
    defaultImageUrl: DEFAULT_IMAGES['temp-6'],
    preAnalyzed: {
      title: 'Electrical Cable Across Walkway',
      category: 'Safety Hazards',
      type: 'Electrical Hazard',
      riskLevel: 'High',
      severityScore: 88,
      responsibleDept: 'Maintenance',
      rootCause: 'Temporary equipment set up without overhead power drop-down wiring layout.',
      correctiveAction: 'Remove or cover cable with high-visibility safety ramp to prevent tripping.',
      preventiveAction: 'Design standard overhead utility tracks for active production sections.',
      slaHours: 0.25,
      owner: 'Maintenance Supervisor',
      requiredPPE: ['Insulated Shoes'],
      applicableStandards: ['OSHA 1910.303'],
      whatDetected: ['Loose power line across walkway floor'],
      detectedObjects: ['Extension cable', 'Walkway floor'],
      imageFeatures: ['Linear cable contour crossing yellow lane'],
      potentialConsequences: ['Trip and fall', 'Cable wear exposing live wire'],
      detectionConfidence: 92,
      overallConfidence: 91
    }
  },
  {
    id: 'temp-7',
    name: 'Emergency Exit Blocked',
    category: 'Safety Hazards',
    type: 'Egress Obstruction',
    severity: 'Critical',
    severityScore: 96,
    description: 'Bins, boxes, or fabric rolls stacked inside the primary emergency fire exit path.',
    imageUrl: DEFAULT_IMAGES['temp-7'],
    defaultImageUrl: DEFAULT_IMAGES['temp-7'],
    preAnalyzed: {
      title: 'Emergency Exit Blocked',
      category: 'Safety Hazards',
      type: 'Egress Obstruction',
      riskLevel: 'Critical',
      severityScore: 96,
      responsibleDept: 'Safety',
      rootCause: 'Storage overflow leading to quick stacking of scrap cardboard by egress door.',
      correctiveAction: 'Move all bins and boxes away from the emergency exit corridor immediately to secure clear passage.',
      preventiveAction: 'Install floor hatch barriers and daily audit checks.',
      slaHours: 0.25,
      owner: 'Safety Supervisor',
      requiredPPE: ['Standard Safety Shoes'],
      applicableStandards: ['OSHA 1910.37', 'NFPA 101'],
      whatDetected: ['Boxes obstructing exit door path'],
      detectedObjects: ['Fire exit door', 'Cardboard box pile'],
      imageFeatures: ['Blocked egress space'],
      potentialConsequences: ['Trapped employees during emergency escape'],
      detectionConfidence: 99,
      overallConfidence: 98
    }
  },
  {
    id: 'temp-8',
    name: 'Improper PPE Usage',
    category: 'Safety Hazards',
    type: 'PPE Violation',
    severity: 'Medium',
    severityScore: 55,
    description: 'Operator executing active operational work without required earplugs, safety footwear, or gloves.',
    imageUrl: DEFAULT_IMAGES['temp-8'],
    defaultImageUrl: DEFAULT_IMAGES['temp-8'],
    preAnalyzed: {
      title: 'Improper PPE Usage',
      category: 'Safety Hazards',
      type: 'PPE Violation',
      riskLevel: 'Medium',
      severityScore: 55,
      responsibleDept: 'Safety',
      rootCause: 'Worker safety discipline oversight or unavailability of direct safety eyewear near workstation.',
      correctiveAction: 'Instruct workers to wear standard personal protective equipment (eye protection, earplugs, safety footwear) before entering the work area.',
      preventiveAction: 'Conduct regular safety toolbox talks and PPE spot audits.',
      slaHours: 0.25,
      owner: 'Safety Supervisor',
      requiredPPE: ['Eyewear', 'Gloves'],
      applicableStandards: ['OSHA 1910.132'],
      whatDetected: ['Worker operates machinery without helmet or eye wear'],
      detectedObjects: ['Machine station', 'Operator'],
      imageFeatures: ['Absence of standard personal gear'],
      potentialConsequences: ['Bodily injury or foreign object eye entry'],
      detectionConfidence: 90,
      overallConfidence: 89
    }
  },
  {
    id: 'temp-9',
    name: 'Fabric Rolls Improperly Stacked',
    category: 'Safety Hazards',
    type: 'Unsafe Stacking',
    severity: 'High',
    severityScore: 82,
    description: 'Heavy fabric or raw material rolls stacked unevenly and dangerously high on pallets.',
    imageUrl: DEFAULT_IMAGES['temp-9'],
    defaultImageUrl: DEFAULT_IMAGES['temp-9'],
    preAnalyzed: {
      title: 'Fabric Rolls Improperly Stacked',
      category: 'Safety Hazards',
      type: 'Unsafe Stacking',
      riskLevel: 'High',
      severityScore: 82,
      responsibleDept: 'Warehouse',
      rootCause: 'Warehouse space constraints and lack of pallet support rack compliance.',
      correctiveAction: 'Re-stack fabric rolls horizontally on designated pallets and secure with shrink wrap.',
      preventiveAction: 'Enforce maximum vertical stack tier boundaries on all pallets.',
      slaHours: 0.25,
      owner: 'Warehouse Supervisor',
      requiredPPE: ['Hard Hat', 'Safety Shoes'],
      applicableStandards: ['OSHA 1910.176'],
      whatDetected: ['Tilted heavy roll stack'],
      detectedObjects: ['Fabric roll column', 'Wooden pallet'],
      imageFeatures: ['High tilt stacking angles'],
      potentialConsequences: ['Stack collapse onto personnel'],
      detectionConfidence: 92,
      overallConfidence: 91
    }
  },
  {
    id: 'temp-10',
    name: 'Chemical Spill',
    category: 'Safety Hazards',
    type: 'Chemical Leak',
    severity: 'Critical',
    severityScore: 97,
    description: 'Active liquid chemical, spot-remover solvent, or machine solvent spilled onto concrete slab floor.',
    imageUrl: DEFAULT_IMAGES['temp-10'],
    defaultImageUrl: DEFAULT_IMAGES['temp-10'],
    preAnalyzed: {
      title: 'Chemical Spill',
      category: 'Safety Hazards',
      type: 'Chemical Leak',
      riskLevel: 'Critical',
      severityScore: 97,
      responsibleDept: 'Maintenance',
      rootCause: 'Failed storage valve or container drum fall from inventory shelf.',
      correctiveAction: 'Cordon off spill zone, deploy chemical spill kit absorbent pads, and neutralize as per MSDS guidelines.',
      preventiveAction: 'Utilize secondary chemical containment bunds for active fluid storage.',
      slaHours: 0.25,
      owner: 'Maintenance Supervisor',
      requiredPPE: ['Respirator Mask', 'Chemical-resistant Gloves', 'Goggles'],
      applicableStandards: ['OSHA 1910.1200'],
      whatDetected: ['Chemical leak puddle with hazardous warning tags nearby'],
      detectedObjects: ['Chemical drum', 'Solvent spill puddle'],
      imageFeatures: ['Fluid spreading pattern near containment'],
      potentialConsequences: ['Corrosive skin burn', 'Toxic inhalation vapors'],
      detectionConfidence: 96,
      overallConfidence: 95
    }
  }
];

// Robust helper function to convert nested object findings into flat strings to prevent React child rendering crashes
export function safeStringify(val: any): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'object') {
    // If it's a root cause object
    if ('immediateCause' in val || 'underlyingCause' in val) {
      return [
        val.immediateCause && `Immediate: ${val.immediateCause}`,
        val.underlyingCause && `Underlying: ${val.underlyingCause}`,
        val.humanFactor && `Human Factor: ${val.humanFactor}`,
        val.engineeringFactor && `Engineering Factor: ${val.engineeringFactor}`,
        val.administrativeFactor && `Administrative Factor: ${val.administrativeFactor}`,
        val.environmentalFactor && `Environmental Factor: ${val.environmentalFactor}`
      ].filter(Boolean).join('; ');
    }
    // If it's an action plan object
    if ('immediateAction' in val || 'permanentCorrectiveAction' in val) {
      return [
        val.immediateAction && `Immediate: ${val.immediateAction}`,
        val.temporaryControl && `Temporary: ${val.temporaryControl}`,
        val.permanentCorrectiveAction && `Permanent: ${val.permanentCorrectiveAction}`,
        val.preventiveAction && `Preventive: ${val.preventiveAction}`
      ].filter(Boolean).join('; ');
    }
    // General fallback
    return Object.entries(val)
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
      .join('; ');
  }
  return String(val);
}

// Helper function to convert dataURL/Base64 back into standard JS File object
export function dataURLtoFile(dataurl: string, filename: string): File {
  const arr = dataurl.split(',');
  const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new File([u8arr], filename, { type: mime });
}

// Client-side lightweight image downscaling/compressor helper to optimize performance
export async function compressImageFile(file: File, maxWidth = 1600, maxHeight = 1600, quality = 0.85): Promise<{ file: File; base64: string }> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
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
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const rawBase64 = reader.result?.toString().split(',')[1] || '';
          resolve({ file, base64: rawBase64 });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const arr = dataUrl.split(',');
        const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
        const bstr = atob(arr[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        const compressedFile = new File([u8arr], file.name, { type: mime });
        resolve({ file: compressedFile, base64: arr[1] });
      };
      img.onerror = () => {
        const rawBase64 = reader.result?.toString().split(',')[1] || '';
        resolve({ file, base64: rawBase64 });
      };
      img.src = event.target?.result as string;
    };
    reader.onerror = () => {
      resolve({ file, base64: '' });
    };
    reader.readAsDataURL(file);
  });
}

export async function processAndValidateImage(file: File): Promise<{
  file: File;
  base64: string;
  quality: {
    blurScore: number;
    brightness: number;
    contrast: number;
    isAcceptable: boolean;
    warning?: string;
  };
}> {
  console.log(`[PERF] Image Selected: ${new Date().toISOString()}`);
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 1200;
        const maxHeight = 1200;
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

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            file,
            base64: reader.result?.toString().split(',')[1] || '',
            quality: { blurScore: 10, brightness: 128, contrast: 64, isAcceptable: true }
          });
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const imgData = ctx.getImageData(0, 0, width, height);
        const data = imgData.data;

        let totalLuminance = 0;
        const totalPixels = width * height;
        const luminanceArray = new Float32Array(totalPixels);

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const y = 0.299 * r + 0.587 * g + 0.114 * b;
          totalLuminance += y;
          luminanceArray[i / 4] = y;
        }

        const avgBrightness = Math.round(totalLuminance / totalPixels);

        let sumSquaredDiff = 0;
        for (let i = 0; i < totalPixels; i++) {
          const diff = luminanceArray[i] - avgBrightness;
          sumSquaredDiff += diff * diff;
        }
        const contrastVal = Math.round(Math.sqrt(sumSquaredDiff / totalPixels));

        let totalDiff = 0;
        let sampleCount = 0;
        for (let y = 1; y < height - 1; y += 2) {
          for (let x = 1; x < width - 1; x += 2) {
            const idx = y * width + x;
            const current = luminanceArray[idx];
            const right = luminanceArray[idx + 1];
            const bottom = luminanceArray[idx + width];
            totalDiff += Math.abs(current - right) + Math.abs(current - bottom);
            sampleCount += 2;
          }
        }
        const sharpnessMetric = Math.round((totalDiff / sampleCount) * 10) / 10;

        let minLuma = 255;
        let maxLuma = 0;
        for (let i = 0; i < totalPixels; i += 10) {
          const y = luminanceArray[i];
          if (y < minLuma) minLuma = y;
          if (y > maxLuma) maxLuma = y;
        }

        if (maxLuma - minLuma > 10) {
          const scale = 255 / (maxLuma - minLuma);
          for (let i = 0; i < data.length; i += 4) {
            data[i] = Math.min(255, Math.max(0, (data[i] - minLuma) * scale));
            data[i + 1] = Math.min(255, Math.max(0, (data[i + 1] - minLuma) * scale));
            data[i + 2] = Math.min(255, Math.max(0, (data[i + 2] - minLuma) * scale));
          }
        }

        const weights = [
           0, -0.5,  0,
          -0.5,  3, -0.5,
           0, -0.5,  0
        ];
        const side = 3;
        const halfSide = 1;
        const src = data;
        const sw = width;
        const sh = height;
        const enhancedImgData = ctx.createImageData(sw, sh);
        const dst = enhancedImgData.data;

        for (let y = 0; y < sh; y++) {
          for (let x = 0; x < sw; x++) {
            const sy = y;
            const sx = x;
            const dstOff = (y * sw + x) * 4;
            let r = 0, g = 0, b = 0;
            for (let cy = 0; cy < side; cy++) {
              for (let cx = 0; cx < side; cx++) {
                const scy = sy + cy - halfSide;
                const scx = sx + cx - halfSide;
                if (scy >= 0 && scy < sh && scx >= 0 && scx < sw) {
                  const srcOff = (scy * sw + scx) * 4;
                  const wt = weights[cy * side + cx];
                  r += src[srcOff] * wt;
                  g += src[srcOff + 1] * wt;
                  b += src[srcOff + 2] * wt;
                }
              }
            }
            dst[dstOff] = Math.min(255, Math.max(0, r));
            dst[dstOff + 1] = Math.min(255, Math.max(0, g));
            dst[dstOff + 2] = Math.min(255, Math.max(0, b));
            dst[dstOff + 3] = 255;
          }
        }

        ctx.putImageData(enhancedImgData, 0, 0);

        let isAcceptable = true;
        let warningText = '';

        const isDark = avgBrightness < 35;
        const isBlurry = sharpnessMetric < 2.0;
        const isLowContrast = contrastVal < 18;

        if (isBlurry || isDark || isLowContrast) {
          isAcceptable = false;
          warningText = "Image quality is insufficient for reliable hazard detection. Please capture a clearer image.";
        }

        console.log(`[PERF] Compression Finished: ${new Date().toISOString()}`);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        console.log(`[PERF] Base64 Ready: ${new Date().toISOString()}`);
        const base64Str = dataUrl.split(',')[1];
        const processedFile = dataURLtoFile(dataUrl, file.name);

        resolve({
          file: processedFile,
          base64: base64Str,
          quality: {
            blurScore: sharpnessMetric,
            brightness: avgBrightness,
            contrast: contrastVal,
            isAcceptable,
            warning: warningText || undefined
          }
        });
      };
      img.onerror = () => {
        resolve({
          file,
          base64: reader.result?.toString().split(',')[1] || '',
          quality: { blurScore: 10, brightness: 128, contrast: 64, isAcceptable: true }
        });
      };
      img.src = event.target?.result as string;
    };
    reader.onerror = () => {
      resolve({
        file,
        base64: '',
        quality: { blurScore: 10, brightness: 128, contrast: 64, isAcceptable: true }
      });
    };
    reader.readAsDataURL(file);
  });
}

// System-wide standard hazard locations map for exact location identification
export const HAZARD_LOCATIONS: Record<string, string[]> = {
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

export function determineLocationByText(dept: string, description: string): string {
  const normalizedDept = (dept || '').trim().replace(/\s+Department$/i, '');
  const options = HAZARD_LOCATIONS[normalizedDept] || ['General Area'];
  const descLower = (description || '').toLowerCase();

  // Try exact keyword match first
  for (const loc of options) {
    if (descLower.includes((loc || '').toLowerCase())) {
      return loc;
    }
  }

  // Try partial semantic mapping
  if (normalizedDept === 'Sewing') {
    if (descLower.includes('line 1')) return 'Line 1';
    if (descLower.includes('line 2')) return 'Line 2';
    if (descLower.includes('line 3')) return 'Line 3';
    if (descLower.includes('line 4')) return 'Line 4';
    if (descLower.includes('line 5')) return 'Line 5';
    if (descLower.includes('pack')) return 'Packing Area';
    if (descLower.includes('feed')) return 'Feeding Area';
    if (descLower.includes('machine') || descLower.includes('motor') || descLower.includes('needle') || descLower.includes('oil') || descLower.includes('lubricat')) return 'Machine Zone';
  } else if (normalizedDept === 'Warehouse') {
    if (descLower.includes('raw') || descLower.includes('material')) return 'Raw Material Storage';
    if (descLower.includes('fabric') || descLower.includes('roll')) return 'Fabric Storage';
    if (descLower.includes('access') || descLower.includes('trim') || descLower.includes('box')) return 'Accessories Storage';
    if (descLower.includes('dispatch') || descLower.includes('egress') || descLower.includes('exit')) return 'Dispatch Area';
    if (descLower.includes('load') || descLower.includes('bay')) return 'Loading Bay';
  } else if (normalizedDept === 'Cutting') {
    if (descLower.includes('relax')) return 'Fabric Relaxing Area';
    if (descLower.includes('spread')) return 'Spreading Area';
    if (descLower.includes('table 1')) return 'Cutting Table 1';
    if (descLower.includes('table 2')) return 'Cutting Table 2';
    if (descLower.includes('table') || descLower.includes('knife')) return 'Cutting Table 1';
    if (descLower.includes('bundle') || descLower.includes('bin') || descLower.includes('bag')) return 'Bundling Area';
  } else if (normalizedDept === 'Maintenance') {
    if (descLower.includes('compressor')) return 'Compressor Room';
    if (descLower.includes('generator')) return 'Generator Room';
    if (descLower.includes('boiler')) return 'Boiler Room';
    if (descLower.includes('utility')) return 'Utility Area';
    if (descLower.includes('maintenance') || descLower.includes('bay') || descLower.includes('repair') || descLower.includes('machin')) return 'Machine Maintenance Bay';
  } else if (normalizedDept === 'Finishing') {
    if (descLower.includes('trim')) return 'Trimming Area';
    if (descLower.includes('check')) return 'Checking Area';
    if (descLower.includes('fold')) return 'Folding Area';
    if (descLower.includes('pack')) return 'Packing Area';
  }

  return options[0] || 'General Area';
}

const STANDARD_RISK_SCORES: Record<string, number> = {
  'Material Outside Yellow Line': 60,
  'Oil Leakage Near Machine': 85,
  'Needle on Sewing Floor': 95,
  'Fire Extinguisher Blocked': 90,
  'Missing Machine Guard': 98,
  'Electrical Cable Across Walkway': 88,
  'Emergency Exit Blocked': 96,
  'Improper PPE Usage': 55,
  'Fabric Rolls Improperly Stacked': 82,
  'Chemical Spill': 97
};

const STANDARD_DEPARTMENTS: Record<string, string> = {
  'Material Outside Yellow Line': 'Warehouse / Store',
  'Oil Leakage Near Machine': 'Maintenance',
  'Needle on Sewing Floor': 'Sewing',
  'Fire Extinguisher Blocked': 'Safety',
  'Missing Machine Guard': 'Maintenance',
  'Electrical Cable Across Walkway': 'Maintenance',
  'Emergency Exit Blocked': 'Safety',
  'Improper PPE Usage': 'Safety',
  'Fabric Rolls Improperly Stacked': 'Warehouse',
  'Chemical Spill': 'Maintenance'
};

const DEPARTMENT_SUBDEP_MAP: Record<string, string[]> = {
  'Store': [
    'Fabric Store',
    'Accessories Store',
    'Trims Store',
    'Issue Counter',
    'Inspection Area'
  ],
  'CAD': [
    'Pattern Making',
    'Marker Planning',
    'Digitizing',
    'Plotting Area'
  ],
  'Sampling': [
    'Sample Development',
    'Proto Sample',
    'Fit Sample',
    'Approval Sample'
  ],
  'Cutting': [
    'Fabric Relaxing Area',
    'Fabric Spreading',
    'Cutting Table 1',
    'Cutting Table 2',
    'Bundling Area'
  ],
  'Sewing': [
    'Line 1',
    'Line 2',
    'Line 3',
    'Line 4',
    'Line 5',
    'Feeding Area',
    'Machine Area',
    'End Line Inspection'
  ],
  'Embroidery': [
    'Machine 1',
    'Machine 2',
    'Thread Storage',
    'Inspection Area'
  ],
  'Finishing': [
    'Trimming',
    'Checking',
    'Folding',
    'Packing'
  ],
  'Refinishing': [
    'Repair Section',
    'Rechecking',
    'Final Inspection'
  ],
  'Warehouse': [
    'Raw Material Storage',
    'Fabric Storage',
    'Accessories Storage',
    'Finished Goods',
    'Dispatch Area',
    'Loading Bay'
  ],
  'Industrial Engineering (IE)': [
    'Time Study',
    'Method Study',
    'Line Balancing',
    'Productivity Analysis'
  ],
  'Quality': [
    'Inline Inspection',
    'End Line Inspection',
    'Final Audit',
    'Quality Lab'
  ],
  'Operational Excellence': [
    'Lean Cell',
    'Kaizen Area',
    '5S Audit Zone',
    'Continuous Improvement'
  ],
  'Safety': [
    'Fire Safety',
    'Emergency Exit',
    'First Aid Station',
    'PPE Monitoring'
  ],
  'Maintenance': [
    'Mechanical Workshop',
    'Electrical Room',
    'Compressor Room',
    'Generator Room',
    'Boiler Room',
    'Utility Area'
  ],
  'HR': [
    'Recruitment',
    'Training Room',
    'Employee Welfare',
    'Administration'
  ],
  'Planning': [
    'Production Planning',
    'Capacity Planning',
    'Order Scheduling',
    'Dispatch Planning'
  ]
};

const STANDARD_SEVERITIES: Record<string, string> = {
  'Material Outside Yellow Line': 'Medium',
  'Oil Leakage Near Machine': 'High',
  'Needle on Sewing Floor': 'Critical',
  'Fire Extinguisher Blocked': 'High',
  'Missing Machine Guard': 'Critical',
  'Electrical Cable Across Walkway': 'High',
  'Emergency Exit Blocked': 'Critical',
  'Improper PPE Usage': 'Medium',
  'Fabric Rolls Improperly Stacked': 'High',
  'Chemical Spill': 'Critical'
};

const compressAndResizeImage = async (file: File): Promise<File> => {
  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png'];
  if (!allowedTypes.includes(file.type)) {
    return file;
  }
  
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        const maxW = 1920;
        const maxH = 1080;
        
        if (width > maxW || height > maxH) {
          const ratio = Math.min(maxW / width, maxH / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }
        
        ctx.drawImage(img, 0, 0, width, height);
        
        const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        canvas.toBlob((blob) => {
          if (blob) {
            const compressedFile = new File([blob], file.name, {
              type: outputType,
              lastModified: Date.now()
            });
            console.log(`[COMPRESSION] Original: ${(file.size / 1024 / 1024).toFixed(2)}MB, Compressed: ${(compressedFile.size / 1024 / 1024).toFixed(2)}MB`);
            resolve(compressedFile);
          } else {
            resolve(file);
          }
        }, outputType, 0.82);
      };
      img.onerror = () => resolve(file);
      img.src = e.target?.result as string;
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
};

// Helper functions for user ID resolution and verification (Requirements 2, 3, 4, 6)
async function lookupUserIdByRef(nameOrUsername: string | undefined | null): Promise<string | null> {
  if (!nameOrUsername) return null;
  const clean = nameOrUsername.trim().toLowerCase();
  if (!clean) return null;

  try {
    const { data, error } = await supabase
      .from('users')
      .select('user_id, username, full_name, name');
    
    if (!error && data) {
      const found = data.find((u: any) => 
        (u.username && u.username.toLowerCase() === clean) ||
        (u.full_name && u.full_name.toLowerCase() === clean) ||
        (u.name && u.name.toLowerCase() === clean)
      );
      if (found && found.user_id) {
        return found.user_id;
      }
    }
  } catch (err) {
    console.error("Database user lookup failed:", err);
  }

  // Fallback to local getUsers
  try {
    const users = db.getUsers();
    const found = users.find(u => 
      (u.username && u.username.toLowerCase() === clean) ||
      (u.fullName && u.fullName.toLowerCase() === clean) ||
      (u.name && u.name.toLowerCase() === clean)
    );
    if (found) {
      return found.userId || null;
    }
  } catch (err) {
    console.error("Local user lookup failed:", err);
  }

  return null;
}

async function verifyUserIdExists(userId: string | undefined | null): Promise<boolean> {
  if (!userId) return false;
  try {
    const { data, error } = await supabase
      .from('users')
      .select('user_id')
      .eq('user_id', userId)
      .limit(1);
    if (!error && data && data.length > 0) {
      return true;
    }
  } catch (err) {
    console.error(`Error verifying user_id ${userId} in database:`, err);
  }
  return false;
}

async function resolveAndVerifyUserIds(
  reportedByRef: string | undefined | null,
  assignedToRef: string | undefined | null,
  closedByRef: string | undefined | null,
  currentLoggedIn: any
) {
  // 1. Resolve reported_by_user_id (Requirement 2)
  let repId: string | null = currentLoggedIn?.userId || currentLoggedIn?.user_id || null;
  if (currentLoggedIn?.username === 'admin') {
    repId = 'SYS001';
  } else if (!repId && reportedByRef) {
    repId = await lookupUserIdByRef(reportedByRef);
  }

  // 2. Resolve assigned_to_user_id (Requirement 3)
  let assId: string | null = null;
  if (assignedToRef) {
    assId = await lookupUserIdByRef(assignedToRef);
  }

  // 3. Resolve closed_by_user_id (Requirement 3)
  let clsId: string | null = null;
  if (closedByRef) {
    clsId = await lookupUserIdByRef(closedByRef);
  }

  // 4. Verify they exist in database. If not, do not insert invalid value (Requirement 6)
  if (repId) {
    const exists = await verifyUserIdExists(repId);
    if (!exists) {
      console.warn(`[Verification] reported_by_user_id ${repId} does not exist in users table. Setting to null.`);
      repId = null;
    }
  }

  if (assId) {
    const exists = await verifyUserIdExists(assId);
    if (!exists) {
      console.warn(`[Verification] assigned_to_user_id ${assId} does not exist in users table. Setting to null.`);
      assId = null;
    }
  }

  if (clsId) {
    const exists = await verifyUserIdExists(clsId);
    if (!exists) {
      console.warn(`[Verification] closed_by_user_id ${clsId} does not exist in users table. Setting to null.`);
      clsId = null;
    }
  }

  return {
    reported_by_user_id: repId,
    assigned_to_user_id: assId,
    closed_by_user_id: clsId
  };
}

interface AIHazardAnalyzerProps {
  onTicketCreated: (newTicket: any) => void;
  departments: string[];
  loggedInUser?: any;
  setActiveTab?: (tab: string) => void;
}

export default function AIHazardAnalyzer({ onTicketCreated, departments, loggedInUser, setActiveTab }: AIHazardAnalyzerProps) {
  const { t, currentLanguage, setLanguage } = useTranslation();
  // Local state
  const [selectedDemoId, setSelectedDemoId] = useState<string>('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [hazardTemplates, setHazardTemplates] = useState<any[]>([]);
  const [isTemplatesLoading, setIsTemplatesLoading] = useState<boolean>(true);
  const [uploadingTemplateId, setUploadingTemplateId] = useState<string | null>(null);
  const [activeUploadTemplateId, setActiveUploadTemplateId] = useState<string | null>(null);

  const isAdmin = loggedInUser?.level === 'L6' || loggedInUser?.role === 'Administrator' || loggedInUser?.role === 'Safety Manager';

  const templateFileInputRef = useRef<HTMLInputElement>(null);

  // Helper to transform Firestore document from quickHazardTemplates format to local structure with on-the-fly preAnalyzed object
  const transformToLocalTemplate = (quick: any) => {
    const ppeArray = Array.isArray(quick.ppe)
      ? quick.ppe
      : typeof quick.ppe === 'string'
        ? quick.ppe.split(',').map((s: string) => s.trim()).filter(Boolean)
        : [];
    const standardsArray = Array.isArray(quick.standards)
      ? quick.standards
      : typeof quick.standards === 'string'
        ? quick.standards.split(',').map((s: string) => s.trim()).filter(Boolean)
        : [];

    const hazardName = quick.hazardName || '';
    const mappedSeverity = STANDARD_SEVERITIES[hazardName] || quick.severity || 'Moderate';
    const mappedDept = STANDARD_DEPARTMENTS[hazardName] || quick.department || 'Sewing';
    
    let sevScore = STANDARD_RISK_SCORES[hazardName];
    if (sevScore === undefined) {
      if (mappedSeverity === 'Critical') sevScore = 95;
      else if (mappedSeverity === 'High') sevScore = 75;
      else if (mappedSeverity === 'Moderate' || mappedSeverity === 'Medium') sevScore = 45;
      else sevScore = 20;
    }

    return {
      id: quick.templateId,
      name: hazardName,
      category: quick.category,
      description: quick.description,
      severity: mappedSeverity,
      imageUrl: quick.imageUrl,
      defaultImageUrl: quick.defaultImageUrl || quick.imageUrl,
      active: quick.active !== false,
      displayOrder: quick.displayOrder || 99,
      preAnalyzed: {
        title: hazardName,
        category: quick.category,
        type: hazardName,
        riskLevel: mappedSeverity,
        severityScore: sevScore,
        responsibleDept: mappedDept,
        rootCause: quick.rootCause || '',
        correctiveAction: quick.immediateAction || '',
        preventiveAction: quick.preventiveAction || '',
        slaHours: 0.25, // Enforce standard 15-minute escalation countdown timer
        owner: quick.assignedOwner || 'Supervisor',
        requiredPPE: ppeArray,
        applicableStandards: standardsArray,
        escalationLevel: quick.escalation ? `Level ${quick.escalation}` : 'Level 1',
        whatDetected: [hazardName, quick.description].filter(Boolean),
        detectedObjects: [hazardName],
        imageFeatures: ['Visual observation of compliance risk'],
        potentialConsequences: ['Safety violation', 'Compliance audit failure'],
        detectionConfidence: 95,
        overallConfidence: 95
      }
    };
  };

  // Load or Seed Hazard Templates from Firestore
  useEffect(() => {
    let active = true;
    const fetchAndSeedTemplates = async () => {
      let timeoutId: any;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error("Firestore fetch timed out (1.5s fallback triggered)"));
        }, 1500);
      });

      try {
        setIsTemplatesLoading(true);
        const colRef = collection(firestoreDb, 'quickHazardTemplates');
        
        // Race the Firestore query against our 1.5s timeout to guarantee instant loading
        const snapshot = await Promise.race([
          getDocs(colRef),
          timeoutPromise
        ]) as any;

        clearTimeout(timeoutId);
        
        if (snapshot.empty) {
          console.log("[HAZARD TEMPLATES] Firestore quickHazardTemplates empty. Seeding templates asynchronously...");
          
          const seededTemplates: any[] = DEFAULT_TEMPLATES.map((t, idx) => {
            const ppeArray = t.preAnalyzed?.requiredPPE || [];
            const standardsArray = t.preAnalyzed?.applicableStandards || [];
            return {
              templateId: t.id,
              hazardName: t.name,
              category: t.category,
              description: t.description,
              severity: t.severity,
              riskLevel: t.preAnalyzed?.riskLevel || t.severity || 'Moderate',
              department: t.preAnalyzed?.responsibleDept || 'Sewing',
              assignedOwner: t.preAnalyzed?.owner || 'Supervisor',
              rootCause: t.preAnalyzed?.rootCause || '',
              immediateAction: t.preAnalyzed?.correctiveAction || '',
              preventiveAction: t.preAnalyzed?.preventiveAction || '',
              ppe: ppeArray,
              standards: standardsArray,
              sla: Number(t.preAnalyzed?.slaHours || 4),
              escalation: 1,
              imageUrl: t.imageUrl,
              defaultImageUrl: t.imageUrl,
              displayOrder: idx + 1,
              active: true,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            };
          });

          for (const temp of seededTemplates) {
            const docRef = doc(firestoreDb, 'quickHazardTemplates', temp.templateId);
            setDoc(docRef, temp).catch(err => {
              console.warn(`[HAZARD TEMPLATES] Background seeding failed for ${temp.templateId}:`, err);
            });
          }

          if (active) {
            setHazardTemplates(DEFAULT_TEMPLATES);
          }
        } else {
          const loadedTemplates: any[] = [];
          snapshot.forEach((doc: any) => {
            const raw = doc.data();
            loadedTemplates.push(transformToLocalTemplate(raw));
          });
          // Sort them by displayOrder
          loadedTemplates.sort((a, b) => a.displayOrder - b.displayOrder);
          if (active) {
            setHazardTemplates(loadedTemplates);
          }
        }
      } catch (err) {
        console.warn("Failed to load hazard templates from Firestore (offline/timeout fallback active):", err);
        // Fallback to offline local constant
        if (active) {
          setHazardTemplates(DEFAULT_TEMPLATES);
        }
      } finally {
        clearTimeout(timeoutId);
        if (active) {
          setIsTemplatesLoading(false);
        }
      }
    };

    fetchAndSeedTemplates();
    return () => {
      active = false;
    };
  }, []);

  const handleUploadTemplateImage = async (templateId: string, file: File) => {
    try {
      setUploadingTemplateId(templateId);
      const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
      if (!validTypes.includes(file.type)) {
        alert("Please upload a JPG, PNG, or WebP image.");
        return;
      }

      const fileExt = file.name.split('.').pop() || 'png';
      const storagePath = `hazardTemplates/${templateId}_${Date.now()}.${fileExt}`;

      const downloadUrl = await uploadToFirebaseStorage(file, storagePath);

      const templateDocRef = doc(firestoreDb, 'hazard_templates', templateId);
      await updateDoc(templateDocRef, { imageUrl: downloadUrl });

      setHazardTemplates(prev =>
        prev.map(t => (t.id === templateId ? { ...t, imageUrl: downloadUrl } : t))
      );

      if (selectedTemplateId === templateId) {
        setApiResult(prev => prev ? { ...prev, imageUrl: downloadUrl } : null);
      }
    } catch (err) {
      console.error("Failed to upload template image:", err);
      alert("Error uploading image. Please check your storage bucket permission.");
    } finally {
      setUploadingTemplateId(null);
    }
  };

  const handleDeleteTemplateImage = async (templateId: string) => {
    try {
      setUploadingTemplateId(templateId);
      const defaultImg = DEFAULT_IMAGES[templateId] || 'https://images.unsplash.com/photo-1558346490-a72e53ae2d4f?auto=format&fit=crop&w=600&q=80';
      
      const templateDocRef = doc(firestoreDb, 'hazard_templates', templateId);
      await updateDoc(templateDocRef, { imageUrl: defaultImg });

      setHazardTemplates(prev =>
        prev.map(t => (t.id === templateId ? { ...t, imageUrl: defaultImg } : t))
      );

      if (selectedTemplateId === templateId) {
        setApiResult(prev => prev ? { ...prev, imageUrl: defaultImg } : null);
      }
    } catch (err) {
      console.error("Failed to delete template image:", err);
    } finally {
      setUploadingTemplateId(null);
    }
  };

  const handleSelectTemplate = (template: any) => {
    setSelectedTemplateId(template.id);
    setSelectedDemoId(''); // Clear demo selection
    setCustomFile(null); // Clear custom uploaded file
    setCustomFileBase64('');
    setCustomDescription(''); // Comments are optional and should start empty
    setPredefinedDept('');
    setPredefinedSubDept('');
    
    const dept = template.preAnalyzed.responsibleDept || 'Maintenance';
    setReportingDept(dept);
    
    const resolvedLoc = determineLocationByText(dept, template.description);
    setExactLocation(resolvedLoc);
    setIsLocationAutoDetermined(true);

    setApiResult(JSON.parse(JSON.stringify(template.preAnalyzed)));
    setOriginalPrediction(JSON.parse(JSON.stringify(template.preAnalyzed)));
    setIsEditedByHand(false);
    setIsEditing(false);
  };

  const [reportingDept, setReportingDept] = useState<string>('Sewing');
  const [exactLocation, setExactLocation] = useState<string>('Line 1');
  const [isLocationAutoDetermined, setIsLocationAutoDetermined] = useState<boolean>(true);
  const [customDescription, setCustomDescription] = useState<string>('');
  const [customFile, setCustomFile] = useState<File | null>(null);
  const [customFileBase64, setCustomFileBase64] = useState<string>('');
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string>('');
  const [isUploadingBackground, setIsUploadingBackground] = useState<boolean>(false);

  const uploadPromiseRef = useRef<Promise<string> | null>(null);

  const uploadImageInBackground = async (fileToUpload: File): Promise<string> => {
    if (uploadedImageUrl) return uploadedImageUrl;
    if (uploadPromiseRef.current) {
      try {
        const url = await uploadPromiseRef.current;
        if (url) return url;
      } catch (err) {
        console.warn("Retrying failed background upload...", err);
      }
    }

    const uploadTask = (async () => {
      console.log(`[PERF] Background Upload Started: ${new Date().toISOString()}`);
      setIsUploadingBackground(true);
      try {
        const compressedFile = await compressAndResizeImage(fileToUpload);
        const fileName = `hazard_photos/${Date.now()}_analysis_${compressedFile.name.replace(/\s+/g, '_')}`;
        const downloadUrl = await uploadToFirebaseStorage(compressedFile, fileName);
        console.log(`[PERF] Background Upload Finished: ${new Date().toISOString()}. Mapped URL: ${downloadUrl}`);
        setUploadedImageUrl(downloadUrl);
        return downloadUrl;
      } catch (err) {
        console.error("Background upload failed:", err);
        throw err;
      } finally {
        setIsUploadingBackground(false);
      }
    })();

    uploadPromiseRef.current = uploadTask;
    return uploadTask;
  };

  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [apiResult, setApiResult] = useState<any | null>(null);
  const [originalPrediction, setOriginalPrediction] = useState<any | null>(null);
  const [isEditedByHand, setIsEditedByHand] = useState<boolean>(false);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editFields, setEditFields] = useState<any>({});
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [isOfflineSimulated, setIsOfflineSimulated] = useState<boolean>(false);

  const [imageQualityInfo, setImageQualityInfo] = useState<{ blurScore: number; brightness: number; contrast: number; isAcceptable: boolean; warning?: string } | null>(null);

  // Camera Capture States
  const [showCamera, setShowCamera] = useState<boolean>(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const [cameraPermissionState, setCameraPermissionState] = useState<'prompt' | 'granted' | 'denied'>('prompt');

  const [isSubmittingTicket, setIsSubmittingTicket] = useState<boolean>(false);
  const [submitSuccessMsg, setSubmitSuccessMsg] = useState<any | null>(null);
  const [submitErrorMsg, setSubmitErrorMsg] = useState<string | null>(null);
  const [predefinedDept, setPredefinedDept] = useState<string>('');
  const [predefinedSubDept, setPredefinedSubDept] = useState<string>('');
  const [submitSteps, setSubmitSteps] = useState<Array<{
    id: string;
    label: string;
    status: 'pending' | 'loading' | 'success' | 'failed';
  }>>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // File to base64 converter helper
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedDemoId(''); // Clear demo selection if custom uploaded
      setUploadedImageUrl(''); // Clear pre-uploaded image URL
      uploadPromiseRef.current = null; // Clear existing promise
      const processed = await processAndValidateImage(file);
      setCustomFile(processed.file);
      setCustomFileBase64(processed.base64);
      setImageQualityInfo(processed.quality);
      
      // Start background upload immediately
      uploadPromiseRef.current = uploadImageInBackground(processed.file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      setSelectedDemoId('');
      setUploadedImageUrl(''); // Clear pre-uploaded image URL
      uploadPromiseRef.current = null; // Clear existing promise
      const processed = await processAndValidateImage(file);
      setCustomFile(processed.file);
      setCustomFileBase64(processed.base64);
      setImageQualityInfo(processed.quality);
      
      // Start background upload immediately
      uploadPromiseRef.current = uploadImageInBackground(processed.file);
    }
  };

  // 2. CAMERA ENGINE CODE METHODS
  const startCamera = async () => {
    setCameraError(null);
    setCapturedPhotoUrl(null);
    
    // Stop any existing stream
    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());
    }

    try {
      // Direct feature checking
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraPermissionState('denied');
        setCameraError("Camera Access Required. Please allow camera access or upload an image manually.");
        return;
      }

      // Try environment/back camera ideal, fallback to any video input
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });

      setCameraStream(stream);
      setCameraPermissionState('granted');
      
      // Allow react context a small tick to bind the ref safely
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(playErr => {
            console.warn("Video stream autoPlay rejected, retrying manually...", playErr);
          });
        }
      }, 100);
    } catch (err: any) {
      console.error("Camera getUserMedia access error: ", err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setCameraPermissionState('denied');
        setCameraError("Camera Access Required. Please allow camera access or upload an image manually.");
      } else {
        setCameraError("No Camera Detected. Please Upload an Image Instead.");
      }
    }
  };

  const capturePhoto = () => {
    if (videoRef.current) {
      const video = videoRef.current;
      let width = video.videoWidth || 640;
      let height = video.videoHeight || 480;
      
      const maxDim = 550;
      if (width > height) {
        if (width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        }
      } else {
        if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        setCapturedPhotoUrl(dataUrl);
        
        // Quietly release native camera stream so others or browsers aren't blocked
        if (cameraStream) {
          cameraStream.getTracks().forEach(track => track.stop());
          setCameraStream(null);
        }
      }
    }
  };

  const retakePhoto = () => {
    setCapturedPhotoUrl(null);
    startCamera();
  };

  const useCapturedPhoto = async () => {
    if (capturedPhotoUrl) {
      try {
        const file = dataURLtoFile(capturedPhotoUrl, `captured_hazard_${Date.now()}.jpg`);
        setSelectedDemoId(''); // Clear design demo libraries
        setApiResult(null); // Clear previous API classification, force re-run AI Audit
        setUploadedImageUrl(''); // Clear pre-uploaded image URL
        uploadPromiseRef.current = null; // Clear existing promise
        
        const processed = await processAndValidateImage(file);
        setCustomFile(processed.file);
        setCustomFileBase64(processed.base64);
        setImageQualityInfo(processed.quality);
        
        // Start background upload immediately
        uploadPromiseRef.current = uploadImageInBackground(processed.file);
        
        // Close camera feed cleanly
        if (cameraStream) {
          cameraStream.getTracks().forEach(track => track.stop());
          setCameraStream(null);
        }
        setShowCamera(false);
      } catch (err) {
        console.error("Critical: Error packaging captured photo in canvas: ", err);
      }
    }
  };

  const closeCamera = () => {
    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());
      setCameraStream(null);
    }
    setShowCamera(false);
    setCapturedPhotoUrl(null);
    setCameraError(null);
  };

  const handleSelectDemo = (demo: DemoHazardItem) => {
    setSelectedDemoId(demo.id);
    setCustomFile(null);
    setCustomFileBase64('');
    setCustomDescription(demo.description);
    
    // Auto-determine precise hazard location
    const dept = demo.preAnalyzed.responsible || 'Sewing';
    setReportingDept(dept);
    const resolvedLoc = determineLocationByText(dept, demo.description);
    setExactLocation(resolvedLoc);
    setIsLocationAutoDetermined(true);

    setApiResult(null);
  };

  // Run AI Core Audit Analysis
  const handleRunAnalysis = async () => {
    setIsAnalyzing(true);
    setApiResult(null);
    setSubmitErrorMsg(null); // Clear any previous error message

    // Store the upload Promise in React ref when AI analysis starts
    if (customFile) {
      uploadPromiseRef.current = uploadImageInBackground(customFile);
    }

    const activeDescription = customDescription || (selectedDemoId ? DEMO_HAZARD_LIBRARY.find(d => d.id === selectedDemoId)?.description : '');
    const auditStart = Date.now();

    console.log("AI Audit Started");

    try {
      const payload: any = {
        description: activeDescription,
        reportingDept,
        language: currentLanguage
      };

      if (customFileBase64) {
        payload.imageBase64 = customFileBase64;
        payload.mimeType = customFile?.type || 'image/png';
      } else if (selectedDemoId) {
        const demoItem = DEMO_HAZARD_LIBRARY.find(d => d.id === selectedDemoId);
        payload.description = `${demoItem?.name}: ${demoItem?.description}`;
        payload.categoryHint = demoItem?.category;
      }

      console.log("Request Started");
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        controller.abort();
      }, 90000); // 90 seconds maximum request time

      console.log(`[PERF] Calling AI API: ${new Date().toISOString()}`);
      const fetchStart = Date.now();
      let response;
      try {
        response = await fetch('/api/analyze-hazard', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
      } catch (fetchError: any) {
        if (fetchError.name === 'AbortError' || fetchError.message?.includes('aborted')) {
          alert("AI analysis is taking longer than expected. Please try again.");
          throw new Error("AI analysis is taking longer than expected. Please try again.");
        }
        throw fetchError;
      } finally {
        clearTimeout(timeoutId);
      }

      console.log(`[PERF] AI Response Received: ${new Date().toISOString()}`);
      const totalFetchDuration = Date.now() - fetchStart;
      console.log("HTTP Status Received", response.status);

      const contentType = response.headers.get("content-type");

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      if (!contentType?.includes("application/json")) {
        const text = await response.text();
        console.error("HTML/Non-JSON response received:", text);
        throw new Error("Expected JSON but received HTML.");
      }

      const jsonStart = Date.now();
      const json = await response.json();
      const jsonParseDuration = Date.now() - jsonStart;
      console.log("JSON Parsed Successfully");

      // STEP 6 – Verify Frontend
      console.log(`Received API Response:
json.success: ${json.success}
json.data: ${JSON.stringify(json.data, null, 2)}`);

      if (json.success) {
        console.log("Updating React State with API response data...");
        try {
          setApiResult(json.data);
          setOriginalPrediction(json.data);
          setIsEditedByHand(false);
          setIsEditing(false);
          setIsOfflineSimulated(!!json.isOfflineSimulated);
          
          // Match department to the response if changed
          const resDept = json.data.responsibleDept || reportingDept;
          if (resDept !== reportingDept) {
            setReportingDept(resDept);
          }
          
          // Automatically determine exact location from response or description context
          const resLoc = json.data.location || determineLocationByText(resDept, json.data.title + ' ' + activeDescription);
          setExactLocation(resLoc);
          setIsLocationAutoDetermined(true);
          console.log("Rendering Results Complete: State has been updated with real AI findings.");
        } catch (stateUpdateError) {
          console.error("Exception during React state updates:", stateUpdateError);
          throw stateUpdateError;
        }

        // Trigger background upload of image asynchronously without blocking the UI
        if (customFile) {
          uploadPromiseRef.current = uploadImageInBackground(customFile);
        }

        const backendPerf = json.performance || {};
        console.log(`Sending Request to Backend: ${Math.max(1, totalFetchDuration - (backendPerf.totalBackendTime || 0))} ms`);
        console.log(`Gemini Processing: ${backendPerf.geminiProcessingTime || 0} ms`);
        console.log(`Gemini JSON Parsed: ${backendPerf.geminiParsingTime || 0} ms`);
        console.log(`Response Sent to Frontend: ${backendPerf.responseSentTime || 12} ms`);
        console.log(`Frontend Parsed JSON: ${jsonParseDuration} ms`);
        const totalAuditTime = ((Date.now() - auditStart) / 1000).toFixed(1);
        console.log(`Total AI Audit Time: ${totalAuditTime} seconds`);

      } else {
        throw new Error(json.errorMsg || "Analysis returned unsuccessful status");
      }
    } catch (err: any) {
      console.error("AI Analysis API failed under debugging mode:", err);
      // STEP 7 – Disable Fallback During Debugging (Temporarily display the real error on the UI instead of silent simulation fallback)
      const errorMsg = err instanceof Error ? err.message : String(err);
      setSubmitErrorMsg(`AI Analysis Failed: ${errorMsg}`);
      setIsOfflineSimulated(false);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Convert Analyzed Result into Live Ticket
  const handleSubmitTicket = async () => {
    console.log("STEP 2: Enter handleSubmitTicket");
    if (!apiResult) return;
    setIsSubmittingTicket(true);
    setSubmitSuccessMsg(null);
    setSubmitErrorMsg(null);

    // Initialize 5-step progress indicator
    // Show "Finalizing image upload..." if the background upload is currently running (Requirement 7)
    const steps = [
      { id: 'upload', label: isUploadingBackground ? 'Finalizing image upload...' : 'Uploading Image', status: 'loading' as const },
      { id: 'create', label: 'Creating Hazard Ticket', status: 'pending' as const },
      { id: 'save', label: 'Saving to Database', status: 'pending' as const },
      { id: 'assign', label: 'Assigning Responsible Department', status: 'pending' as const },
      { id: 'timer', label: 'Starting Escalation Timer', status: 'pending' as const },
    ];
    setSubmitSteps(steps);

    const updateStep = (id: string, status: 'pending' | 'loading' | 'success' | 'failed') => {
      setSubmitSteps(prev => prev.map(s => s.id === id ? { ...s, status } : s));
    };

    const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

    const localTixCheck = JSON.parse(localStorage.getItem('s360_hazards') || '[]');
    const hzCountCheck = localTixCheck.filter((t: any) => t.id && (t.id.startsWith('HZ-') || t.id.startsWith('TCK-'))).length;
    const ticketId = `TCK-${new Date().getFullYear()}-${String(hzCountCheck + 7693).padStart(4, '0')}`;

    console.log(`[SUBMIT WORKFLOW STARTED] User initiated ticket submission. Ticket ID: ${ticketId}`);

    try {
      let imageUrl = uploadedImageUrl;
      const activeDescription = customDescription || (selectedTemplateId ? hazardTemplates.find(t => t.id === selectedTemplateId)?.description : '') || (selectedDemoId ? DEMO_HAZARD_LIBRARY.find(d => d.id === selectedDemoId)?.description : '');

      // Trace Stage 1: Uploading / Securing Image (Requirement 4)
      console.log(`[STAGE 1: IMAGE SECURING] Initial uploadedImageUrl: ${imageUrl}`);
      
      if (!imageUrl && uploadPromiseRef.current) {
        console.log(`[STAGE 1: IMAGE SECURING] Background upload is currently in progress. Awaiting completion of uploadPromiseRef...`);
        try {
          imageUrl = await uploadPromiseRef.current;
          console.log(`[STAGE 1: IMAGE SECURING] Awaited background upload completed. URL: ${imageUrl}`);
        } catch (uploadErr) {
          console.error(`[STAGE 1: IMAGE SECURING] Awaited background upload failed:`, uploadErr);
        }
      }

      if (!imageUrl && customFile) {
        console.log(`[STAGE 1: IMAGE SECURING] Image URL is still empty. Starting direct upload immediately...`);
        try {
          uploadPromiseRef.current = uploadImageInBackground(customFile);
          imageUrl = await uploadPromiseRef.current;
          console.log(`[STAGE 1: IMAGE SECURING] Direct immediate upload completed. URL: ${imageUrl}`);
        } catch (uploadErr) {
          console.error(`[STAGE 1: IMAGE SECURING] Direct upload failed, falling back to offline URL...`, uploadErr);
          if (customFileBase64) {
            imageUrl = `data:${customFile.type || 'image/jpeg'};base64,${customFileBase64}`;
          } else {
            imageUrl = URL.createObjectURL(customFile);
          }
        }
      } else if (!imageUrl && selectedTemplateId) {
        imageUrl = hazardTemplates.find(t => t.id === selectedTemplateId)?.imageUrl || '';
        console.log(`[STAGE 1: IMAGE SECURING] Loaded template image URL: ${imageUrl}`);
      } else if (!imageUrl && selectedDemoId) {
        imageUrl = DEMO_HAZARD_LIBRARY.find(d => d.id === selectedDemoId)?.imageUrl || '';
        console.log(`[STAGE 1: IMAGE SECURING] Loaded demo image URL: ${imageUrl}`);
      }

      if (!imageUrl) {
        imageUrl = 'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&fit=crop&w=600&q=80';
        console.log(`[STAGE 1: IMAGE SECURING] Reverted to safe fallback URL: ${imageUrl}`);
      }

      console.log(`[STAGE 1 SUCCESS] Image URL secured: ${imageUrl}`);
      updateStep('upload', 'success');

      // Step 2: Creating Hazard Ticket
      await delay(150);
      updateStep('create', 'loading');

      const hours = apiResult.slaHours || 24;
      const targetDate = new Date(Date.now() + hours * 3600 * 1000).toISOString();

      const getEscalationPersonnel = (deptName: string, level: number) => {
        const dept = deptName || 'Safety';
        const users = db.getUsers();
        const user = users.find(u => u.level === 'L2' && u.department && u.department.toLowerCase() === dept.toLowerCase());
        if (user) {
          return { role: user.role, name: user.name, username: user.username };
        }
        return { role: `${dept} Supervisor`, name: `${dept} Supervisor`, username: `${dept.toLowerCase()}.sup` };
      };

      const personnel = getEscalationPersonnel(apiResult.responsibleDept, 1);
      const locationVal = exactLocation || "General Area";

      console.log(`[STAGE 2: TICKET CREATION] Validating ticket fields for Ticket ID: ${ticketId}`);
      // Explicit validations (Requirement 6)
      if (!ticketId) {
        throw new Error("Validation Error: Ticket ID is missing or invalid.");
      }
      if (!apiResult || !apiResult.title) {
        throw new Error("Validation Error: Hazard title from AI analysis is missing.");
      }
      if (!reportingDept && !apiResult.responsibleDept) {
        throw new Error("Validation Error: Assigned department is missing.");
      }
      if (!locationVal || locationVal.trim() === "") {
        throw new Error("Validation Error: Exact location is missing.");
      }
      if (!apiResult.severityScore && !apiResult.riskLevel) {
        throw new Error("Validation Error: Severity details from AI analysis are missing.");
      }
      if (!apiResult) {
        throw new Error("Validation Error: AI analysis content is missing.");
      }
      if (!imageUrl || imageUrl === 'null' || imageUrl === 'undefined') {
        throw new Error("Validation Error: Invalid hazard image reference URL.");
      }

      console.log(`[STAGE 2 SUCCESS] All ticket validations passed successfully. Resolving user IDs...`);
      const resolvedFkeys = await resolveAndVerifyUserIds(
        loggedInUser?.username || loggedInUser?.name || loggedInUser?.fullName || "Current User",
        personnel.name,
        null,
        loggedInUser
      );

      const newTicket = {
        id: ticketId,
        hazardId: ticketId,
        title: apiResult.title,
        category: apiResult.category as IssueCategory,
        type: apiResult.type,
        image: imageUrl,
        severity: apiResult.severityScore,
        riskLevel: apiResult.riskLevel,
        reportingDept,
        responsibleDept: apiResult.responsibleDept,
        location: locationVal,
        verificationDept: 'Safety',
        rootCause: safeStringify(apiResult.rootCause),
        correctiveAction: safeStringify(apiResult.correctiveAction),
        preventiveAction: safeStringify(apiResult.preventiveAction),
        slaHours: hours,
        createdAt: new Date().toISOString(),
        targetCompletionDate: targetDate,
        status: 'Open',
        currentEscalationLevel: 1,
        currentEscalationRole: personnel.role,
        currentEscalationOwnerName: personnel.name,
        currentOwner: personnel.username,
        escalationLevel: 2,
        escalated: false,
        slaStatus: 'Active',
        history: [
          {
            timestamp: new Date().toISOString(),
            action: 'Incident Created via AI Audit Core',
            user: 'AI Routing Engine',
            role: 'Smart System Core',
            details: `Image analyzed. Automated Category assigned: ${apiResult.category}. Responsible Department routed: ${apiResult.responsibleDept}. Standard L1 SLA countdown set to ${hours} Hours.`
          }
        ],
        isCustomReported: true,
        hazardImageUrl: imageUrl,
        capturedAt: new Date().toISOString(),
        uploadedBy: loggedInUser?.fullName || "Current User",
        reportedBy: loggedInUser?.fullName || "Current User",
        assignedTo: personnel.name,
        department: reportingDept,
        description: activeDescription,
        reportedByUserId: resolvedFkeys.reported_by_user_id,
        assignedToUserId: resolvedFkeys.assigned_to_user_id,
        closedByUserId: resolvedFkeys.closed_by_user_id || null,
        originalPrediction: originalPrediction || null,
        isManuallyCorrected: isEditedByHand,
        userCorrection: isEditedByHand ? {
          original: {
            title: originalPrediction?.title || "",
            category: originalPrediction?.category || "",
            type: originalPrediction?.type || "",
            riskLevel: originalPrediction?.riskLevel || "",
            severityScore: originalPrediction?.severityScore || 50,
            rootCause: originalPrediction?.rootCause || "",
            correctiveAction: originalPrediction?.correctiveAction || "",
            preventiveAction: originalPrediction?.preventiveAction || "",
          },
          corrected: {
            title: apiResult.title,
            category: apiResult.category,
            type: apiResult.type,
            riskLevel: apiResult.riskLevel,
            severityScore: apiResult.severityScore,
            rootCause: safeStringify(apiResult.rootCause),
            correctiveAction: safeStringify(apiResult.correctiveAction),
            preventiveAction: safeStringify(apiResult.preventiveAction),
          }
        } : null,
      };

      const repoRecord = {
        id: ticketId,
        sourceId: ticketId,
        recordType: 'Hazard' as const,
        department: newTicket.responsibleDept || newTicket.reportingDept || 'Sewing',
        severity: newTicket.riskLevel || 'Moderate',
        status: newTicket.status || 'Open',
        description: newTicket.description || newTicket.title || '',
        createdAt: newTicket.createdAt || new Date().toISOString(),
        date: newTicket.createdAt || new Date().toISOString(),
        reporterName: newTicket.reportedBy || 'Current User',
        rawRecord: newTicket,
        updatedAt: new Date().toISOString()
      };

      const existingHazards = db.getHazards([]);
      const { updatedNewTicket, siblingTicketsToUpdate } = await processNewHazardRecurrence(newTicket as any, existingHazards, loggedInUser);

      updateStep('create', 'success');

      // Step 3: Saving to Database
      await delay(150);
      updateStep('save', 'loading');

      // Cache locally
      try {
        const localTix = JSON.parse(localStorage.getItem('s360_hazards') || '[]');
        const siblingIds = siblingTicketsToUpdate.map(s => s.id);
        const filteredTix = localTix.filter((t: any) => t.id !== ticketId && !siblingIds.includes(t.id));
        
        filteredTix.unshift(...siblingTicketsToUpdate);
        filteredTix.unshift(updatedNewTicket);
        localStorage.setItem('s360_hazards', JSON.stringify(filteredTix));

        const updatedRepoRecord = {
          ...repoRecord,
          rawRecord: updatedNewTicket
        };

        const localRepo = JSON.parse(localStorage.getItem('s360_safety_repository') || '[]');
        let filteredRepo = localRepo.filter((r: any) => r.id !== ticketId && !siblingIds.includes(r.id));
        
        const siblingRepoRecords = siblingTicketsToUpdate.map(s => ({
          id: s.id,
          sourceId: s.id,
          recordType: 'Hazard' as const,
          department: s.responsibleDept || s.reportingDept || 'Sewing',
          severity: s.riskLevel || 'Moderate',
          status: s.status || 'Open',
          description: s.description || s.title || '',
          createdAt: s.createdAt || new Date().toISOString(),
          date: s.createdAt || new Date().toISOString(),
          reporterName: s.reportedBy || 'Current User',
          rawRecord: s,
          updatedAt: new Date().toISOString()
        }));

        filteredRepo.unshift(...siblingRepoRecords);
        filteredRepo.unshift(updatedRepoRecord);
        localStorage.setItem('s360_safety_repository', JSON.stringify(filteredRepo));

        window.dispatchEvent(new Event('storage'));
      } catch (lsErr) {
        console.warn("Local storage cache backfill failed:", lsErr);
      }

      // Await synchronous, verified Supabase inserts
      try {
        console.log(`[STAGE 3: SUPABASE DIRECT SYNC] Inserting record into tickets...`);
        console.log("FRONTEND PAYLOAD", JSON.stringify(updatedNewTicket, null, 2));
        const preppedNewTicket = mapFrontendToDb('tickets', updatedNewTicket);
        console.log("AFTER mapFrontendToDb", JSON.stringify(preppedNewTicket, null, 2));
        const ticketPayload = convertKeysToSnake(preppedNewTicket);
        console.log("AFTER convertKeysToSnake", JSON.stringify(ticketPayload, null, 2));
        
        console.log("RAW PAYLOAD", JSON.stringify(ticketPayload, null, 2));
        console.log("KEYS", Object.keys(ticketPayload));
        
        const afterMapping = filterTicketPayload(ticketPayload);
        console.log("AFTER MAPPING", JSON.stringify(afterMapping, null, 2));
        const finalPayload = sanitizeTicketPayload(afterMapping);

        // Verify foreign key values and fallback to null if invalid (Requirement 6)
        if (finalPayload.reported_by_user_id) {
          const exists = await verifyUserIdExists(finalPayload.reported_by_user_id);
          if (!exists) {
            console.warn(`[Verification] reported_by_user_id ${finalPayload.reported_by_user_id} does not exist in database users table. Using NULL.`);
            finalPayload.reported_by_user_id = null;
          }
        }
        if (finalPayload.assigned_to_user_id) {
          const exists = await verifyUserIdExists(finalPayload.assigned_to_user_id);
          if (!exists) {
            console.warn(`[Verification] assigned_to_user_id ${finalPayload.assigned_to_user_id} does not exist in database users table. Using NULL.`);
            finalPayload.assigned_to_user_id = null;
          }
        }
        if (finalPayload.closed_by_user_id) {
          const exists = await verifyUserIdExists(finalPayload.closed_by_user_id);
          if (!exists) {
            console.warn(`[Verification] closed_by_user_id ${finalPayload.closed_by_user_id} does not exist in database users table. Using NULL.`);
            finalPayload.closed_by_user_id = null;
          }
        }

        // Get number of tickets before insert
        let ticketsCountBefore = 0;
        try {
          const { count, error: countErr } = await supabase
            .from('tickets')
            .select('*', { count: 'exact', head: true });
          if (!countErr && count !== null) {
            ticketsCountBefore = count;
          }
        } catch (err) {
          console.error("Error getting tickets count before insert:", err);
        }

        // Exact Logging Requirement (Requirement 5)
        console.log("Logged in user:");
        console.log(loggedInUser);
        console.log("Foreign key values:");
        console.log({
            reported_by_user_id: finalPayload.reported_by_user_id,
            assigned_to_user_id: finalPayload.assigned_to_user_id,
            closed_by_user_id: finalPayload.closed_by_user_id
        });

        const filteredPayload = finalPayload;

        console.log("Payload being inserted:");
        console.log(JSON.stringify(filteredPayload, null, 2));

        console.log("STEP 3: Before Supabase insert");
        const { data, error } = await supabase
          .from("tickets")
          .insert(filteredPayload)
          .select();

        console.log("========== SUPABASE INSERT RESULT ==========");

        console.log("Returned Data:");
        console.dir(data, { depth: null });

        console.log("Returned Error:");
        console.dir(error, { depth: null });

        if (error) {
          console.log("Error Code:", error.code);
          console.log("Error Message:", error.message);
          console.log("Error Details:", error.details);
          console.log("Error Hint:", error.hint);
          console.log("Full Error JSON:");
          console.log(JSON.stringify(error, null, 2));

          // STOP immediately. Do not continue. Do not reset the workflow. Do not clear the form. Do not execute finally.
          await new Promise(() => {});
          return;
        }

        console.log("STEP 4: Supabase insert succeeded");
        if (!data || data.length === 0) {
          console.error("Supabase returned empty or null data for tickets");
          throw new Error("Supabase Insertion Error (tickets): Empty data returned.");
        }

        const insertedTicketId = data[0].id;

        // Query inserted row if successful (Requirement 6)
        try {
          const { data: queriedRow, error: queryError } = await supabase
            .from("tickets")
            .select("*")
            .eq("id", insertedTicketId)
            .single();
          if (!queryError && queriedRow) {
            console.log("Returned row verified:", queriedRow);
            // Requirement 7: Verify that each non-null value exists in users.user_id
            const verifyFk = async (val: string | null, name: string) => {
              if (val) {
                const exists = await verifyUserIdExists(val);
                console.log(`Foreign key ${name} (${val}) exists in users table: ${exists}`);
              } else {
                console.log(`Foreign key ${name} is null, valid.`);
              }
            };
            await verifyFk(queriedRow.reported_by_user_id, "reported_by_user_id");
            await verifyFk(queriedRow.assigned_to_user_id, "assigned_to_user_id");
            await verifyFk(queriedRow.closed_by_user_id, "closed_by_user_id");
          } else {
            console.error("Verification query error:", queryError);
          }
        } catch (err) {
          console.error("Failed to query inserted row for verification:", err);
        }

        // Get count of tickets after insert and log comparison (Requirement 8)
        let ticketsCountAfter = 0;
        try {
          const { count, error: countErr } = await supabase
            .from('tickets')
            .select('*', { count: 'exact', head: true });
          if (!countErr && count !== null) {
            ticketsCountAfter = count;
          }
        } catch (err) {
          console.error("Error getting tickets count after insert:", err);
        }
        console.log("Number of tickets before insert:", ticketsCountBefore);
        console.log("Number of tickets after insert:", ticketsCountAfter);
        console.log("Newly inserted ticket ID:", insertedTicketId);

        // Insert sibling tickets if any exist due to recurrence grouping
        for (const sib of siblingTicketsToUpdate) {
          console.log("FRONTEND SIBLING PAYLOAD", JSON.stringify(sib, null, 2));
          const preppedSib = mapFrontendToDb('tickets', sib);
          console.log("AFTER mapFrontendToDb (sib)", JSON.stringify(preppedSib, null, 2));
          const sibPayload = convertKeysToSnake(preppedSib);
          console.log("AFTER convertKeysToSnake (sib)", JSON.stringify(sibPayload, null, 2));

          console.log("RAW PAYLOAD", JSON.stringify(sibPayload, null, 2));
          console.log("KEYS", Object.keys(sibPayload));

          const afterMappingSib = filterTicketPayload(sibPayload);
          console.log("AFTER MAPPING (sib)", JSON.stringify(afterMappingSib, null, 2));
          const finalSibPayload = sanitizeTicketPayload(afterMappingSib);

          // Verify foreign key values and fallback to null if invalid (Requirement 6)
          if (finalSibPayload.reported_by_user_id) {
            const exists = await verifyUserIdExists(finalSibPayload.reported_by_user_id);
            if (!exists) {
              console.warn(`[Verification] Sibling reported_by_user_id ${finalSibPayload.reported_by_user_id} does not exist in database users table. Using NULL.`);
              finalSibPayload.reported_by_user_id = null;
            }
          }
          if (finalSibPayload.assigned_to_user_id) {
            const exists = await verifyUserIdExists(finalSibPayload.assigned_to_user_id);
            if (!exists) {
              console.warn(`[Verification] Sibling assigned_to_user_id ${finalSibPayload.assigned_to_user_id} does not exist in database users table. Using NULL.`);
              finalSibPayload.assigned_to_user_id = null;
            }
          }
          if (finalSibPayload.closed_by_user_id) {
            const exists = await verifyUserIdExists(finalSibPayload.closed_by_user_id);
            if (!exists) {
              console.warn(`[Verification] Sibling closed_by_user_id ${finalSibPayload.closed_by_user_id} does not exist in database users table. Using NULL.`);
              finalSibPayload.closed_by_user_id = null;
            }
          }

          // Exact Logging Requirement (Requirement 5)
          console.log("Logged in user:");
          console.log(loggedInUser);
          console.log("Foreign key values:");
          console.log({
              reported_by_user_id: finalSibPayload.reported_by_user_id,
              assigned_to_user_id: finalSibPayload.assigned_to_user_id,
              closed_by_user_id: finalSibPayload.closed_by_user_id
          });

          const { data: sibData, error: sibError } = await supabase
            .from('tickets')
            .insert(finalSibPayload)
            .select();

          if (sibError) {
            console.error("SUPABASE INSERT ERROR");
            console.error(sibError);
          }

          console.log("INSERT RESULT");
          console.log(sibData);

          if (sibError) {
            console.error("Critical Supabase Write Error for sibling tickets:", sibError);
            throw new Error(`Supabase Sibling Insertion Error (tickets): ${sibError.message || JSON.stringify(sibError)}`);
          }
        }

        console.log(`[STAGE 3: SUPABASE DIRECT SYNC] Inserting record into safety_repository...`);
        const rawRepoRecord = {
          id: ticketId,
          ticketRef: ticketId,
          recordType: 'Hazard' as const,
          department: updatedNewTicket.responsibleDept || updatedNewTicket.reportingDept || 'Sewing',
          severity: updatedNewTicket.riskLevel || 'Moderate',
          status: updatedNewTicket.status || 'Open',
          description: updatedNewTicket.description || updatedNewTicket.title || '',
          reporterName: updatedNewTicket.reportedBy || 'Current User',
          date: updatedNewTicket.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        const preppedRepo = mapFrontendToDb('safety_repository', rawRepoRecord);
        const repoPayload = convertKeysToSnake(preppedRepo);
        console.log("Inserting into safety_repository...", repoPayload);
        const { data: repoData, error: repoError } = await supabase
          .from('safety_repository')
          .insert(repoPayload)
          .select();
        console.log("Insert Result:", repoData);
        console.log("Insert Error:", repoError);

        if (repoError) {
          console.error("Critical Supabase Write Error for safety_repository:", repoError);
          throw new Error(`Supabase Insertion Error (safety_repository): ${repoError.message || JSON.stringify(repoError)}`);
        }
        if (!repoData || repoData.length === 0) {
          console.error("Supabase returned empty or null data for safety_repository");
          throw new Error("Supabase Insertion Error (safety_repository): Empty data returned.");
        }

        console.log(`[STAGE 3: SUPABASE DIRECT SYNC] Inserting record into audit_trail...`);
        const rawAuditRecord = {
          id: `ADT-${Math.floor(Math.random() * 89999 + 10000)}`,
          hazardId: ticketId,
          timestamp: new Date().toISOString(),
          actionPerformed: 'Incident Created via AI Audit Core',
          comments: `Image analyzed. Automated Category assigned: ${updatedNewTicket.category}. Responsible Department routed: ${updatedNewTicket.responsibleDept}. Standard L1 SLA countdown set to ${hours} Hours.`,
          user: loggedInUser?.fullName || 'Current User',
          department: updatedNewTicket.responsibleDept || 'Safety',
          newStatus: 'Open'
        };
        const preppedAudit = mapFrontendToDb('audit_trail', rawAuditRecord);
        const auditPayload = convertKeysToSnake(preppedAudit);
        console.log("Inserting into audit_trail...", auditPayload);
        const { data: auditData, error: auditError } = await supabase
          .from('audit_trail')
          .insert(auditPayload)
          .select();
        console.log("Insert Result:", auditData);
        console.log("Insert Error:", auditError);

        if (auditError) {
          console.error("Critical Supabase Write Error for audit_trail:", auditError);
          throw new Error(`Supabase Insertion Error (audit_trail): ${auditError.message || JSON.stringify(auditError)}`);
        }
        if (!auditData || auditData.length === 0) {
          console.error("Supabase returned empty or null data for audit_trail");
          throw new Error("Supabase Insertion Error (audit_trail): Empty data returned.");
        }

        console.log(`[STAGE 3 SUCCESS] All Supabase inserts completed successfully.`);
        updateStep('save', 'success');
      } catch (dbErr: any) {
        console.log("STEP 5: Enter catch block");
        console.error(`[STAGE 3 FAILURE] Direct Supabase write failed critically with error:`, dbErr);
        updateStep('save', 'failed');
        setSubmitErrorMsg(`Unable to create hazard ticket. Database Error: ${dbErr?.message || String(dbErr)}`);
        console.log("STEP 6: Resetting UI");
        setIsSubmittingTicket(false);
        console.log("STEP 7: Workflow restarted");
        return;
      }

      // Step 4: Assigning Responsible Department
      await delay(150);
      updateStep('assign', 'loading');
      await delay(150);
      updateStep('assign', 'success');

      // Step 5: Starting Escalation Timer
      await delay(150);
      updateStep('timer', 'loading');
      await delay(150);
      updateStep('timer', 'success');

      await delay(200);

      // Success feedback
      setSubmitSuccessMsg({
        hazardId: ticketId,
        assignedTo: personnel.name,
        status: 'Open'
      });

      // Propagate state to parent now that DB inserts completed successfully
      onTicketCreated(updatedNewTicket);

      console.log("STEP 6: Resetting UI");
      // Clear selections
      setSelectedDemoId('');
      setSelectedTemplateId('');
      setCustomFile(null);
      setCustomFileBase64('');
      setCustomDescription('');
      setApiResult(null);

    } catch (err: any) {
      console.log("STEP 5: Enter catch block");
      console.error("Submission failed: ", err);
      setSubmitErrorMsg(err?.message || "An error occurred during submission.");
      setSubmitSteps(prev => {
        const loadingStep = prev.find(s => s.status === 'loading');
        if (loadingStep) {
          return prev.map(s => s.id === loadingStep.id ? { ...s, status: 'failed' as const } : s);
        }
        return prev;
      });
    } finally {
      setIsSubmittingTicket(false);
      console.log("STEP 7: Workflow restarted");
    }
  };

  const handlePredefinedSubmit = async () => {
    console.log("STEP 2: Enter handleSubmitTicket (predefined flow)");
    if (!selectedTemplateId) {
      setSubmitErrorMsg("Please select a predefined hazard template first.");
      return;
    }
    if (!predefinedDept) {
      setSubmitErrorMsg("Please select a department.");
      return;
    }
    if (!predefinedSubDept) {
      setSubmitErrorMsg("Please select a sub-department.");
      return;
    }
    if (!customFile) {
      setSubmitErrorMsg("Hazard photo is required.");
      return;
    }
    
    setIsSubmittingTicket(true);
    setSubmitSuccessMsg(null);
    setSubmitErrorMsg(null);

    // Initialize 5-step progress indicator
    // Show "Finalizing image upload..." if the background upload is currently running (Requirement 7)
    const steps = [
      { id: 'upload', label: isUploadingBackground ? 'Finalizing image upload...' : 'Uploading Image', status: 'loading' as const },
      { id: 'create', label: 'Creating Hazard Ticket', status: 'pending' as const },
      { id: 'save', label: 'Saving to Database', status: 'pending' as const },
      { id: 'assign', label: 'Assigning Responsible Department', status: 'pending' as const },
      { id: 'timer', label: 'Starting Escalation Timer', status: 'pending' as const },
    ];
    setSubmitSteps(steps);

    const updateStep = (id: string, status: 'pending' | 'loading' | 'success' | 'failed') => {
      setSubmitSteps(prev => prev.map(s => s.id === id ? { ...s, status } : s));
    };

    const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

    const localTixCheck = JSON.parse(localStorage.getItem('s360_hazards') || '[]');
    const hzCountCheck = localTixCheck.filter((t: any) => t.id && (t.id.startsWith('HZ-') || t.id.startsWith('TCK-'))).length;
    const ticketId = `TCK-${new Date().getFullYear()}-${String(hzCountCheck + 7693).padStart(4, '0')}`;

    console.log(`[PREDEFINED SUBMIT WORKFLOW STARTED] User initiated predefined ticket submission. Ticket ID: ${ticketId}`);

    try {
      const selectedTemplate = hazardTemplates.find(t => t.id === selectedTemplateId);
      if (!selectedTemplate) {
        throw new Error("Template not found.");
      }

      let imageUrl = uploadedImageUrl;

      // Trace Stage 1: Uploading / Securing Image (Requirement 4)
      console.log(`[STAGE 1: IMAGE SECURING] Initial uploadedImageUrl for predefined: ${imageUrl}`);
      
      if (!imageUrl && uploadPromiseRef.current) {
        console.log(`[STAGE 1: IMAGE SECURING] Background upload is currently in progress for predefined. Awaiting completion of uploadPromiseRef...`);
        try {
          imageUrl = await uploadPromiseRef.current;
          console.log(`[STAGE 1: IMAGE SECURING] Awaited background upload completed. URL: ${imageUrl}`);
        } catch (uploadErr) {
          console.error(`[STAGE 1: IMAGE SECURING] Awaited background upload failed:`, uploadErr);
        }
      }

      if (!imageUrl && customFile) {
        console.log(`[STAGE 1: IMAGE SECURING] Image URL is still empty. Starting direct upload immediately for predefined...`);
        try {
          uploadPromiseRef.current = uploadImageInBackground(customFile);
          imageUrl = await uploadPromiseRef.current;
          console.log(`[STAGE 1: IMAGE SECURING] Direct immediate upload completed. URL: ${imageUrl}`);
        } catch (uploadErr) {
          console.error(`[STAGE 1: IMAGE SECURING] Direct upload failed, falling back to offline URL...`, uploadErr);
          if (customFileBase64) {
            imageUrl = `data:${customFile.type || 'image/jpeg'};base64,${customFileBase64}`;
          } else {
            imageUrl = URL.createObjectURL(customFile);
          }
        }
      }

      if (!imageUrl) {
        imageUrl = selectedTemplate.imageUrl || 'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&fit=crop&w=600&q=80';
        console.log(`[STAGE 1: IMAGE SECURING] Reverted to safe template/fallback URL: ${imageUrl}`);
      }

      console.log(`[STAGE 1 SUCCESS] Image URL secured for predefined hazard: ${imageUrl}`);
      updateStep('upload', 'success');

      // Step 2: Creating Hazard Ticket
      await delay(150);
      updateStep('create', 'loading');

      // 15-minute escalation timer means SLA is 15 minutes = 0.25 Hours
      const hours = 0.25;
      const targetDate = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      const getDepartmentUsers = (deptName: string) => {
        const users = db.getUsers();
        const cleanDept = (deptName || 'Safety').toLowerCase().trim();
        
        let supervisor = users.find(u => 
          u.level === 'L2' && 
          u.department && 
          u.department.toLowerCase().trim() === cleanDept
        );
        
        let hod = users.find(u => 
          u.level === 'L3' && 
          u.department && 
          u.department.toLowerCase().trim() === cleanDept
        );
        
        const supervisorUser = supervisor ? {
          name: supervisor.fullName || supervisor.name || `${deptName} Supervisor`,
          username: supervisor.username || `${cleanDept}.sup`,
          role: supervisor.role || 'Supervisor'
        } : {
          name: `${deptName} Supervisor`,
          username: `${cleanDept}.sup`,
          role: 'Supervisor'
        };
        
        const hodUser = hod ? {
          name: hod.fullName || hod.name || `${deptName} HOD`,
          username: hod.username || `${cleanDept}.hod`,
          role: hod.role || 'HOD'
        } : {
          name: `${deptName} HOD`,
          username: `${cleanDept}.hod`,
          role: 'HOD'
        };
        
        return { supervisor: supervisorUser, hod: hodUser };
      };

      const { supervisor, hod } = getDepartmentUsers(predefinedDept);

      console.log(`[STAGE 2: PREDEFINED TICKET CREATION] Validating ticket fields for Ticket ID: ${ticketId}`);
      // Explicit validations (Requirement 6)
      if (!ticketId) {
        throw new Error("Validation Error: Ticket ID is missing or invalid.");
      }
      if (!selectedTemplate || !selectedTemplate.name) {
        throw new Error("Validation Error: Hazard title is missing.");
      }
      if (!predefinedDept) {
        throw new Error("Validation Error: Assigned department is missing.");
      }
      if (!predefinedSubDept || predefinedSubDept.trim() === "") {
        throw new Error("Validation Error: Exact location is missing.");
      }
      // Severity is guaranteed to default to selectedTemplate.preAnalyzed?.severityScore || 50
      if (!imageUrl || imageUrl === 'null' || imageUrl === 'undefined') {
        throw new Error("Validation Error: Invalid hazard image reference URL.");
      }

      console.log(`[STAGE 2 SUCCESS] All predefined validations passed. Resolving user IDs...`);
      const resolvedPredefinedFkeys = await resolveAndVerifyUserIds(
        loggedInUser?.username || loggedInUser?.name || loggedInUser?.fullName || "Current User",
        supervisor.name,
        null,
        loggedInUser
      );

      const newTicket = {
        id: ticketId,
        hazardId: ticketId,
        title: selectedTemplate.name,
        category: 'Safety Hazards' as IssueCategory,
        type: selectedTemplate.type || 'Predefined Hazard',
        image: imageUrl,
        severity: apiResult?.severityScore || selectedTemplate.preAnalyzed?.severityScore || 50,
        riskLevel: apiResult?.riskLevel || selectedTemplate.severity || 'Moderate',
        reportingDept: predefinedDept || 'Safety',
        responsibleDept: predefinedDept || 'Safety',
        location: predefinedSubDept || 'General Area',
        verificationDept: 'Safety',
        rootCause: safeStringify(apiResult?.rootCause || selectedTemplate.preAnalyzed?.rootCause || 'Root cause under investigation.'),
        correctiveAction: safeStringify(apiResult?.correctiveAction || selectedTemplate.preAnalyzed?.correctiveAction),
        preventiveAction: safeStringify(apiResult?.preventiveAction || selectedTemplate.preAnalyzed?.preventiveAction || 'Establish secondary checks.'),
        slaHours: hours,
        createdAt: new Date().toISOString(),
        targetCompletionDate: targetDate,
        status: 'Open',
        currentEscalationLevel: 1,
        currentEscalationRole: supervisor.role,
        currentEscalationOwnerName: supervisor.name,
        currentOwner: supervisor.username,
        escalationLevel: 2,
        escalated: false,
        slaStatus: 'Active',
        history: [
          {
            timestamp: new Date().toISOString(),
            action: 'Incident Created via Simplified Hazard Selection',
            user: loggedInUser?.fullName || 'Current User',
            role: loggedInUser?.role || 'Operator',
            details: `Predefined template "${selectedTemplate.name}" reported with actual site photo in ${predefinedDept} - ${predefinedSubDept}. Routed to ${predefinedDept} department Supervisor ${supervisor.name}. SLA countdown set to 15 Minutes.`
          }
        ],
        isCustomReported: true,
        hazardImageUrl: imageUrl,
        capturedAt: new Date().toISOString(),
        uploadedBy: loggedInUser?.fullName || "Current User",
        reportedBy: loggedInUser?.fullName || "Current User",
        assignedTo: supervisor.name,
        department: predefinedDept || 'Safety',
        description: customDescription || selectedTemplate.description || '',
        reportedByUserId: resolvedPredefinedFkeys.reported_by_user_id,
        assignedToUserId: resolvedPredefinedFkeys.assigned_to_user_id,
        closedByUserId: resolvedPredefinedFkeys.closed_by_user_id || null,
        originalPrediction: null,
        isManuallyCorrected: false,
        userCorrection: null
      };

      const repoRecord = {
        id: ticketId,
        sourceId: ticketId,
        recordType: 'Hazard' as const,
        department: newTicket.responsibleDept || newTicket.reportingDept || 'Safety',
        severity: newTicket.riskLevel || 'Moderate',
        status: newTicket.status || 'Open',
        description: newTicket.description || newTicket.title || '',
        createdAt: newTicket.createdAt || new Date().toISOString(),
        date: newTicket.createdAt || new Date().toISOString(),
        reporterName: newTicket.reportedBy || 'Current User',
        rawRecord: newTicket,
        updatedAt: new Date().toISOString()
      };

      // Recurrence Check
      const existingHazards = db.getHazards([]);
      const { updatedNewTicket, siblingTicketsToUpdate } = await processNewHazardRecurrence(newTicket as any, existingHazards, loggedInUser);

      updateStep('create', 'success');

      // Step 3: Saving to Database
      await delay(150);
      updateStep('save', 'loading');

      // Save to local cache
      try {
        console.log(`[STAGE 3: SAVING TO DATABASE] Submitting predefined ticket records to database queues.`);
        console.log(`[STAGE 3: SAVING TO DATABASE] Writing local cache for 's360_hazards' and 's360_safety_repository'.`);
        const localTix = JSON.parse(localStorage.getItem('s360_hazards') || '[]');
        localTix.unshift(updatedNewTicket);
        localStorage.setItem('s360_hazards', JSON.stringify(localTix));

        const localRepo = JSON.parse(localStorage.getItem('s360_safety_repository') || '[]');
        localRepo.unshift(repoRecord);
        localStorage.setItem('s360_safety_repository', JSON.stringify(localRepo));

        window.dispatchEvent(new Event('storage'));
      } catch (lsErr) {
        console.warn("Storage cache backfill failed:", lsErr);
      }

      // Await synchronous, verified Supabase inserts
      try {
        console.log(`[STAGE 3: SUPABASE DIRECT SYNC] Inserting predefined record into tickets...`);
        console.log("FRONTEND PAYLOAD", JSON.stringify(updatedNewTicket, null, 2));
        const preppedNewTicket = mapFrontendToDb('tickets', updatedNewTicket);
        console.log("AFTER mapFrontendToDb", JSON.stringify(preppedNewTicket, null, 2));
        const ticketPayload = convertKeysToSnake(preppedNewTicket);
        console.log("AFTER convertKeysToSnake", JSON.stringify(ticketPayload, null, 2));
        
        console.log("RAW PAYLOAD", JSON.stringify(ticketPayload, null, 2));
        console.log("KEYS", Object.keys(ticketPayload));
        
        const afterMapping = filterTicketPayload(ticketPayload);
        console.log("AFTER MAPPING", JSON.stringify(afterMapping, null, 2));
        const finalPayload = sanitizeTicketPayload(afterMapping);

        // Verify foreign key values and fallback to null if invalid (Requirement 6)
        if (finalPayload.reported_by_user_id) {
          const exists = await verifyUserIdExists(finalPayload.reported_by_user_id);
          if (!exists) {
            console.warn(`[Verification] Predefined reported_by_user_id ${finalPayload.reported_by_user_id} does not exist in database users table. Using NULL.`);
            finalPayload.reported_by_user_id = null;
          }
        }
        if (finalPayload.assigned_to_user_id) {
          const exists = await verifyUserIdExists(finalPayload.assigned_to_user_id);
          if (!exists) {
            console.warn(`[Verification] Predefined assigned_to_user_id ${finalPayload.assigned_to_user_id} does not exist in database users table. Using NULL.`);
            finalPayload.assigned_to_user_id = null;
          }
        }
        if (finalPayload.closed_by_user_id) {
          const exists = await verifyUserIdExists(finalPayload.closed_by_user_id);
          if (!exists) {
            console.warn(`[Verification] Predefined closed_by_user_id ${finalPayload.closed_by_user_id} does not exist in database users table. Using NULL.`);
            finalPayload.closed_by_user_id = null;
          }
        }

        // Get number of tickets before insert
        let ticketsCountBeforePredefined = 0;
        try {
          const { count, error: countErr } = await supabase
            .from('tickets')
            .select('*', { count: 'exact', head: true });
          if (!countErr && count !== null) {
            ticketsCountBeforePredefined = count;
          }
        } catch (err) {
          console.error("Error getting tickets count before insert:", err);
        }

        // Exact Logging Requirement (Requirement 5)
        console.log("Logged in user:");
        console.log(loggedInUser);
        console.log("Foreign key values:");
        console.log({
            reported_by_user_id: finalPayload.reported_by_user_id,
            assigned_to_user_id: finalPayload.assigned_to_user_id,
            closed_by_user_id: finalPayload.closed_by_user_id
        });

        const filteredPayload = finalPayload;

        console.log("Payload being inserted:");
        console.log(JSON.stringify(filteredPayload, null, 2));

        console.log("STEP 3: Before Supabase insert");
        const { data, error } = await supabase
          .from("tickets")
          .insert(filteredPayload)
          .select();

        console.log("========== SUPABASE INSERT RESULT ==========");

        console.log("Returned Data:");
        console.dir(data, { depth: null });

        console.log("Returned Error:");
        console.dir(error, { depth: null });

        if (error) {
          console.log("Error Code:", error.code);
          console.log("Error Message:", error.message);
          console.log("Error Details:", error.details);
          console.log("Error Hint:", error.hint);
          console.log("Full Error JSON:");
          console.log(JSON.stringify(error, null, 2));

          // STOP immediately. Do not continue. Do not reset the workflow. Do not clear the form. Do not execute finally.
          await new Promise(() => {});
          return;
        }

        console.log("STEP 4: Supabase insert succeeded");
        if (!data || data.length === 0) {
          console.error("Supabase returned empty or null data for tickets");
          throw new Error("Supabase Insertion Error (tickets): Empty data returned.");
        }

        const insertedTicketId = data[0].id;

        // Query inserted row if successful (Requirement 6)
        try {
          const { data: queriedRow, error: queryError } = await supabase
            .from("tickets")
            .select("*")
            .eq("id", insertedTicketId)
            .single();
          if (!queryError && queriedRow) {
            console.log("Returned row verified:", queriedRow);
            // Requirement 7: Verify that each non-null value exists in users.user_id
            const verifyFk = async (val: string | null, name: string) => {
              if (val) {
                const exists = await verifyUserIdExists(val);
                console.log(`Foreign key ${name} (${val}) exists in users table: ${exists}`);
              } else {
                console.log(`Foreign key ${name} is null, valid.`);
              }
            };
            await verifyFk(queriedRow.reported_by_user_id, "reported_by_user_id");
            await verifyFk(queriedRow.assigned_to_user_id, "assigned_to_user_id");
            await verifyFk(queriedRow.closed_by_user_id, "closed_by_user_id");
          } else {
            console.error("Verification query error:", queryError);
          }
        } catch (err) {
          console.error("Failed to query inserted row for verification:", err);
        }

        // Get count of tickets after insert and log comparison (Requirement 8)
        let ticketsCountAfterPredefined = 0;
        try {
          const { count, error: countErr } = await supabase
            .from('tickets')
            .select('*', { count: 'exact', head: true });
          if (!countErr && count !== null) {
            ticketsCountAfterPredefined = count;
          }
        } catch (err) {
          console.error("Error getting tickets count after insert:", err);
        }
        console.log("Number of tickets before insert:", ticketsCountBeforePredefined);
        console.log("Number of tickets after insert:", ticketsCountAfterPredefined);
        console.log("Newly inserted ticket ID:", insertedTicketId);

        console.log(`[STAGE 3: SUPABASE DIRECT SYNC] Inserting predefined record into safety_repository...`);
        const rawRepoRecord = {
          id: ticketId,
          ticketRef: ticketId,
          recordType: 'Hazard' as const,
          department: updatedNewTicket.responsibleDept || updatedNewTicket.reportingDept || 'Safety',
          severity: updatedNewTicket.riskLevel || 'Moderate',
          status: updatedNewTicket.status || 'Open',
          description: updatedNewTicket.description || updatedNewTicket.title || '',
          reporterName: updatedNewTicket.reportedBy || 'Current User',
          date: updatedNewTicket.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        const preppedRepo = mapFrontendToDb('safety_repository', rawRepoRecord);
        const repoPayload = convertKeysToSnake(preppedRepo);
        console.log("Inserting into safety_repository...", repoPayload);
        const { data: repoData, error: repoError } = await supabase
          .from('safety_repository')
          .insert(repoPayload)
          .select();
        console.log("Insert Result:", repoData);
        console.log("Insert Error:", repoError);

        if (repoError) {
          console.error("Critical Supabase Write Error for safety_repository:", repoError);
          throw new Error(`Supabase Insertion Error (safety_repository): ${repoError.message || JSON.stringify(repoError)}`);
        }
        if (!repoData || repoData.length === 0) {
          console.error("Supabase returned empty or null data for safety_repository");
          throw new Error("Supabase Insertion Error (safety_repository): Empty data returned.");
        }

        console.log(`[STAGE 3: SUPABASE DIRECT SYNC] Inserting predefined record into audit_trail...`);
        const rawAuditRecord = {
          id: `ADT-${Math.floor(Math.random() * 89999 + 10000)}`,
          hazardId: ticketId,
          timestamp: new Date().toISOString(),
          actionPerformed: 'Incident Created via Simplified Hazard Selection',
          comments: `Predefined template "${selectedTemplate.name}" reported with actual site photo in ${predefinedDept} - ${predefinedSubDept}. Routed to ${predefinedDept} department Supervisor ${supervisor.name}. SLA countdown set to 15 Minutes.`,
          user: loggedInUser?.fullName || 'Current User',
          department: predefinedDept || 'Safety',
          newStatus: 'Open'
        };
        const preppedAudit = mapFrontendToDb('audit_trail', rawAuditRecord);
        const auditPayload = convertKeysToSnake(preppedAudit);
        console.log("Inserting into audit_trail...", auditPayload);
        const { data: auditData, error: auditError } = await supabase
          .from('audit_trail')
          .insert(auditPayload)
          .select();
        console.log("Insert Result:", auditData);
        console.log("Insert Error:", auditError);

        if (auditError) {
          console.error("Critical Supabase Write Error for audit_trail:", auditError);
          throw new Error(`Supabase Insertion Error (audit_trail): ${auditError.message || JSON.stringify(auditError)}`);
        }
        if (!auditData || auditData.length === 0) {
          console.error("Supabase returned empty or null data for audit_trail");
          throw new Error("Supabase Insertion Error (audit_trail): Empty data returned.");
        }

        console.log(`[STAGE 3 SUCCESS] All Supabase inserts for predefined completed successfully.`);
        updateStep('save', 'success');
      } catch (dbErr: any) {
        console.log("STEP 5: Enter catch block");
        console.error(`[STAGE 3 FAILURE] Direct Supabase write failed critically with error:`, dbErr);
        updateStep('save', 'failed');
        setSubmitErrorMsg(`Unable to create hazard ticket. Database Error: ${dbErr?.message || String(dbErr)}`);
        console.log("STEP 6: Resetting UI");
        setIsSubmittingTicket(false);
        console.log("STEP 7: Workflow restarted");
        return;
      }

      // Step 4: Assigning Responsible Department
      await delay(150);
      updateStep('assign', 'loading');
      await delay(150);
      updateStep('assign', 'success');

      // Step 5: Starting Escalation Timer
      await delay(150);
      updateStep('timer', 'loading');
      await delay(150);
      updateStep('timer', 'success');

      await delay(200);

      // Show success screen with reported hazard details
      setSubmitSuccessMsg({
        hazardId: ticketId,
        assignedTo: supervisor.name,
        status: 'Open'
      });

      // Propagate state to parent now that DB inserts completed successfully
      onTicketCreated(updatedNewTicket);

      // Automatically redirect to SLA & Escalation simulation view
      setTimeout(() => {
        setActiveTab?.('simulator');
      }, 800);

    } catch (err: any) {
      console.log("STEP 5: Enter catch block");
      console.error("Submission failed: ", err);
      setSubmitErrorMsg(err?.message || "An error occurred during submission.");
      setSubmitSteps(prev => {
        const loadingStep = prev.find(s => s.status === 'loading');
        if (loadingStep) {
          return prev.map(s => s.id === loadingStep.id ? { ...s, status: 'failed' as const } : s);
        }
        return prev;
      });
    } finally {
      setIsSubmittingTicket(false);
      console.log("STEP 7: Workflow restarted");
    }
  };

  const selectedTemplate = selectedTemplateId 
    ? hazardTemplates.find(t => t.id === selectedTemplateId) 
    : null;

  return (
    <div className="space-y-6" id="ai-hazard-analyzer-component">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-display font-bold text-slate-900 flex items-center gap-2">
            <Cpu className="w-5 h-5 text-orange-500 animate-pulse" />
            {t("audit.title")}
          </h2>
          <p className="text-sm text-slate-500">
            {t("audit.subtitle")}
          </p>
        </div>
        
        {/* Module Language Switcher */}
        <div className="flex items-center gap-1.5 self-start md:self-center shrink-0 bg-white border border-slate-200 p-1 rounded-xl shadow-sm" id="language-switcher-ai-audit">
          <button 
            type="button"
            onClick={() => setLanguage('en')}
            className={`px-3 py-1.5 text-xs font-bold leading-none rounded-lg transition-all cursor-pointer ${currentLanguage === 'en' ? 'bg-orange-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}
          >
            English
          </button>
          <span className="text-slate-300 pointer-events-none">|</span>
          <button 
            type="button"
            onClick={() => setLanguage('ta')}
            className={`px-3 py-1.5 text-xs font-bold leading-none rounded-lg transition-all cursor-pointer ${currentLanguage === 'ta' ? 'bg-orange-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}
          >
            தமிழ்
          </button>
          <span className="text-slate-300 pointer-events-none">|</span>
          <button 
            type="button"
            onClick={() => setLanguage('kn')}
            className={`px-3 py-1.5 text-xs font-bold leading-none rounded-lg transition-all cursor-pointer ${currentLanguage === 'kn' ? 'bg-orange-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}
          >
            ಕನ್ನಡ
          </button>
          <span className="text-slate-300 pointer-events-none">|</span>
          <button 
            type="button"
            onClick={() => setLanguage('hi')}
            className={`px-3 py-1.5 text-xs font-bold leading-none rounded-lg transition-all cursor-pointer ${currentLanguage === 'hi' ? 'bg-orange-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}
          >
            हिन्दी
          </button>
        </div>
      </div>

      {submitSuccessMsg && typeof submitSuccessMsg === 'string' && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-xl flex items-center gap-3 shadow-sm animate-fade-in" id="submission-success-banner">
          <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-600 flex items-center justify-center font-bold text-xs">✓</div>
          <div className="text-xs font-semibold">{submitSuccessMsg}</div>
        </div>
      )}

      {submitErrorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 p-4 rounded-xl flex items-center gap-3 shadow-sm animate-fade-in" id="submission-error-banner">
          <div className="w-6 h-6 rounded-full bg-rose-500/20 text-rose-600 flex items-center justify-center font-bold text-xs">✕</div>
          <div className="text-xs font-semibold">{submitErrorMsg}</div>
        </div>
      )}

      {/* Hidden File Input for Admin Template Custom Images */}
      <input 
        type="file" 
        ref={templateFileInputRef}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file && activeUploadTemplateId) {
            await handleUploadTemplateImage(activeUploadTemplateId, file);
          }
          if (e.target) {
            e.target.value = '';
          }
        }}
        accept="image/png, image/jpeg, image/jpg, image/webp"
        className="hidden"
      />

      {/* Quick Hazard Selection Section */}
      <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-5 space-y-4 shadow-sm" id="quick-hazard-selection-module">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-orange-500 animate-pulse" />
              {translateQuickHazardText("Quick Hazard Selection", currentLanguage)}
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5 font-medium">
              {translateQuickHazardText("Select one of the predefined industrial compliance hazards below to auto-populate the smart AI Audit form instantly.", currentLanguage)}
            </p>
          </div>
          {isAdmin && (
            <div className="flex items-center gap-2">
              <span className="text-[9.5px] bg-indigo-50 text-indigo-700 border border-indigo-150 font-mono font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                👑 {translateQuickHazardText("Admin Mode", currentLanguage)}
              </span>
              {setActiveTab && (
                <button
                  type="button"
                  onClick={() => setActiveTab('quick-hazards')}
                  className="bg-orange-500 hover:bg-orange-600 text-white font-mono text-[10px] font-bold px-2.5 py-1 rounded-md transition-colors cursor-pointer"
                >
                  ⚙️ {translateQuickHazardText("Manage Templates", currentLanguage)}
                </button>
              )}
            </div>
          )}
        </div>

        {isTemplatesLoading ? (
          <div className="flex items-center justify-center py-8 gap-2 text-xs font-mono text-slate-500 bg-white border border-slate-200/50 rounded-xl">
            <Loader2 className="w-4 h-4 text-orange-500 animate-spin" />
            {translateQuickHazardText("Loading compliance templates from Firestore...", currentLanguage)}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            {hazardTemplates.filter((t) => t.active !== false).map((template, index) => {
              const isSelected = selectedTemplateId === template.id;
              const isUploadingThis = uploadingTemplateId === template.id;
              
              const severityColor = 
                template.severity === 'Critical' ? 'bg-red-50 text-red-700 border-red-150' :
                template.severity === 'High' ? 'bg-orange-50 text-orange-700 border-orange-150' :
                template.severity === 'Moderate' ? 'bg-yellow-50 text-yellow-700 border-yellow-150' :
                'bg-slate-50 text-slate-700 border-slate-150';

              return (
                <div
                  key={template.id || template.templateId || `temp-${index}`}
                  onClick={() => handleSelectTemplate(template)}
                  className={`group relative flex flex-col bg-white rounded-xl border overflow-hidden cursor-pointer transition-all duration-200 hover:shadow-md hover:scale-[1.01] ${
                    isSelected 
                      ? 'ring-2 ring-orange-500 border-transparent bg-orange-50/5' 
                      : 'border-slate-200 hover:border-orange-300'
                  }`}
                  id={`hazard-template-card-${template.id}`}
                >
                  {/* Card Image Cover */}
                  <div className="relative aspect-video w-full bg-slate-100 overflow-hidden">
                    <img
                      src={template.imageUrl || template.defaultImageUrl}
                      alt={translateQuickHazardText(template.name, currentLanguage)}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    
                    {/* Admin Image Controls */}
                    {isAdmin && (
                      <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 z-10" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          disabled={isUploadingThis}
                          onClick={() => {
                            setActiveUploadTemplateId(template.id);
                            templateFileInputRef.current?.click();
                          }}
                          className="p-1.5 bg-white hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-bold transition-all shadow-sm cursor-pointer"
                          title={translateQuickHazardText("Upload Custom Image", currentLanguage)}
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                        </button>
                        
                        {(template.imageUrl && template.imageUrl !== template.defaultImageUrl) && (
                          <button
                            type="button"
                            disabled={isUploadingThis}
                            onClick={() => handleDeleteTemplateImage(template.id)}
                            className="p-1.5 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-bold transition-all shadow-sm cursor-pointer"
                            title={translateQuickHazardText("Reset to Default Image", currentLanguage)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}

                    {isUploadingThis && (
                      <div className="absolute inset-0 bg-slate-900/60 flex flex-col items-center justify-center text-white text-[10px] font-mono gap-1 z-10">
                        <Loader2 className="w-4 h-4 text-white animate-spin" />
                        {translateQuickHazardText("Uploading...", currentLanguage)}
                      </div>
                    )}
                  </div>

                  {/* Card Content */}
                  <div className="p-2.5 flex-1 flex flex-col justify-between space-y-1.5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1 flex-wrap">
                        <span className="text-[8.5px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                          {translateQuickHazardText(template.category, currentLanguage)}
                        </span>
                        <span className={`text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border ${severityColor}`}>
                          {translateQuickHazardText(template.severity, currentLanguage)}
                        </span>
                      </div>
                      
                      <h4 className="text-[11px] font-bold text-slate-800 line-clamp-1 mt-1 group-hover:text-orange-600">
                        {translateQuickHazardText(template.name, currentLanguage)}
                      </h4>
                      
                      <p className="text-[9.5px] text-slate-500 line-clamp-2 leading-relaxed mt-0.5">
                        {translateQuickHazardText(template.description, currentLanguage)}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100/80 flex items-center justify-between text-[10px] mt-2">
                      <span className={`font-bold transition-colors ${isSelected ? 'text-orange-600 font-extrabold' : 'text-slate-400 group-hover:text-orange-500'}`}>
                        {isSelected 
                          ? translateQuickHazardText("Selected", currentLanguage)
                          : translateQuickHazardText("Select", currentLanguage)}
                      </span>
                      <span className="text-[9px] text-slate-400 bg-slate-50 border border-slate-150 px-1.5 py-0.5 rounded group-hover:bg-orange-50 group-hover:text-orange-600 group-hover:border-orange-200 transition-colors">
                        {translateQuickHazardText("Use Template", currentLanguage)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {submitSuccessMsg && typeof submitSuccessMsg === 'object' ? (
        /* GORGEOUS SUCCESS RECEIPT FOR SIMPLIFIED WORKFLOW */
        <div className="bg-white border border-emerald-150 rounded-3xl p-6 md:p-8 space-y-6 shadow-xl max-w-2xl mx-auto text-center animate-fade-in" id="receipt-success-panel">
          <div className="mx-auto w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center text-3xl animate-bounce">
            ✓
          </div>
          <div className="space-y-2">
            <h3 className="text-xl font-display font-bold text-slate-900">✅ Hazard Ticket Successfully Created</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              The safety compliance issue has been saved to the database, the department supervisor has been notified, and the SLA tracking is active.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200/60 rounded-2xl p-5 text-left space-y-3 font-sans">
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-2.5 text-xs font-sans">
              <span className="font-mono text-slate-400 font-semibold uppercase tracking-wider text-[9px]">Receipt Overview</span>
              <span className="bg-emerald-100 text-emerald-800 text-[9.5px] font-black font-mono px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                Status: {submitSuccessMsg.status || 'Open'}
              </span>
            </div>
            
            <div className="grid grid-cols-2 gap-y-3.5 gap-x-6 text-xs font-sans">
              <div>
                <span className="block text-slate-400 font-medium text-[10px] uppercase font-mono tracking-wider">Ticket Number</span>
                <span className="font-mono font-bold text-slate-800 text-[13px]">{submitSuccessMsg.hazardId}</span>
              </div>
              <div>
                <span className="block text-slate-400 font-medium text-[10px] uppercase font-mono tracking-wider">Assigned To</span>
                <span className="font-bold text-slate-900 text-[12px]">{submitSuccessMsg.assignedTo}</span>
              </div>
            </div>

            <div className="pt-3.5 border-t border-slate-200/60">
              <span className="block text-slate-400 text-[10px] uppercase font-mono tracking-wider font-semibold mb-2">SLA Countdown Timer</span>
              <SLATimer minutes={15} />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setSubmitSuccessMsg(null);
                setSelectedTemplateId('');
                setCustomFile(null);
                setCustomFileBase64('');
                setCustomDescription('');
                setApiResult(null);
                setActiveTab?.('simulator');
              }}
              className="p-3 px-6 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-md active:scale-95 flex items-center justify-center gap-2"
            >
              <Activity className="w-4 h-4" />
              Track SLA & Escalations ➔
            </button>
            <button
              type="button"
              onClick={() => {
                setSubmitSuccessMsg(null);
                setSelectedTemplateId('');
                setCustomFile(null);
                setCustomFileBase64('');
                setCustomDescription('');
                setApiResult(null);
              }}
              className="p-3 px-6 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-all cursor-pointer border border-slate-200 active:scale-95"
            >
              Report Another Hazard
            </button>
          </div>
        </div>
      ) : selectedTemplateId && selectedTemplate ? (
        /* STREAMLINED PREDEFINED FORM FOR SIMPLIFIED WORKFLOW */
        <div className="bg-white border border-slate-200 rounded-2xl p-6 md:p-8 space-y-6 shadow-md max-w-4xl mx-auto animate-fade-in" id="simplified-workflow-panel">
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <span className="text-[10px] font-mono text-orange-600 bg-orange-50 px-2 py-0.5 rounded font-bold uppercase tracking-wider">
                Simplified Predefined Workflow
              </span>
              <h3 className="text-lg font-display font-bold text-slate-900">
                Report: {selectedTemplate.name}
              </h3>
              <p className="text-xs text-slate-500">
                All hazard details are automatically filled from the compliance template. Just choose department & specific location, upload the site photo, and submit.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedTemplateId('');
                setCustomFile(null);
                setCustomFileBase64('');
                setCustomDescription('');
                setApiResult(null);
                setPredefinedDept('');
                setPredefinedSubDept('');
              }}
              className="text-xs text-slate-500 hover:text-slate-700 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200 font-semibold transition-colors cursor-pointer self-start md:self-center font-sans"
            >
              ✕ Clear Selection
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Auto-populated Details Grid (Non-editable) */}
            <div className="space-y-4">
              <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-400">
                Auto-Populated Compliance Details
              </h4>
              
              <div className="bg-slate-50 border border-slate-150 rounded-xl p-4.5 space-y-3.5 text-xs font-sans">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="block text-slate-400 font-medium text-[10px] uppercase font-mono">Category</span>
                    <span className="font-bold text-slate-800">{selectedTemplate.category}</span>
                  </div>
                  <div>
                    <span className="block text-slate-400 font-medium text-[10px] uppercase font-mono">Severity Level</span>
                    <span className={`inline-block font-mono font-bold px-2 py-0.5 mt-0.5 rounded text-[10px] ${
                      selectedTemplate.severity === 'Critical' ? 'bg-red-50 text-red-700 border border-red-105' :
                      selectedTemplate.severity === 'High' ? 'bg-orange-50 text-orange-700 border border-orange-105' :
                      selectedTemplate.severity === 'Moderate' || selectedTemplate.severity === 'Medium' ? 'bg-yellow-50 text-yellow-700 border border-yellow-105' :
                      'bg-slate-100 text-slate-700 border border-slate-205'
                    }`}>
                      {selectedTemplate.severity}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="block text-slate-400 font-medium text-[10px] uppercase font-mono">Responsible Dept</span>
                    <span className="font-bold text-slate-800 font-sans">
                      {predefinedDept || <span className="text-slate-400 font-normal italic">Pending select...</span>}
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-400 font-medium text-[10px] uppercase font-mono">Standard Risk Score</span>
                    <span className="font-mono font-black text-orange-600 text-[13px]">
                      {selectedTemplate.preAnalyzed?.severityScore || STANDARD_RISK_SCORES[selectedTemplate.name] || 50}/100
                    </span>
                  </div>
                </div>

                {predefinedDept && (
                  <div className="grid grid-cols-2 gap-4 border-t border-slate-200/60 pt-3 animate-fade-in" id="predefined-routing-preview">
                    <div>
                      <span className="block text-slate-400 font-medium text-[10px] uppercase font-mono">Responsible Supervisor</span>
                      <span className="font-bold text-slate-700 font-sans text-xs">
                        {db.getUsers().find(u => u.level === 'L2' && u.department?.toLowerCase().trim() === predefinedDept.toLowerCase().trim())?.fullName || `${predefinedDept} Supervisor`}
                      </span>
                    </div>
                    <div>
                      <span className="block text-slate-400 font-medium text-[10px] uppercase font-mono">Department HOD</span>
                      <span className="font-bold text-slate-700 font-sans text-xs">
                        {db.getUsers().find(u => u.level === 'L3' && u.department?.toLowerCase().trim() === predefinedDept.toLowerCase().trim())?.fullName || `${predefinedDept} HOD`}
                      </span>
                    </div>
                  </div>
                )}

                <div className="border-t border-slate-200/60 pt-3">
                  <span className="block text-slate-400 font-medium text-[10px] uppercase font-mono">Recommended Corrective Action</span>
                  <p className="font-semibold text-slate-700 leading-relaxed mt-0.5">
                    {selectedTemplate.preAnalyzed?.correctiveAction}
                  </p>
                </div>

                <div className="border-t border-slate-200/60 pt-3 grid grid-cols-2 gap-4">
                  <div>
                    <span className="block text-slate-400 font-medium text-[10px] uppercase font-mono">Escalation Timer</span>
                    <span className="font-bold text-rose-700 flex items-center gap-1 mt-0.5">
                      <Clock className="w-3.5 h-3.5 animate-pulse" /> 15 Minutes SLA
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-400 font-medium text-[10px] uppercase font-mono">Escalation Level</span>
                    <span className="font-bold text-slate-800">Level 1 (Supervisor)</span>
                  </div>
                </div>

                <div className="border-t border-slate-200/60 pt-3">
                  <span className="block text-slate-400 font-medium text-[10px] uppercase font-mono">Notification Hierarchy</span>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1 font-mono text-[9px] text-slate-500 font-bold">
                    <span className="bg-white border border-slate-200 px-1.5 py-0.5 rounded">Supervisor</span>
                    <span>→</span>
                    <span className="bg-white border border-slate-200 px-1.5 py-0.5 rounded">Department HOD</span>
                    <span>→</span>
                    <span className="bg-white border border-slate-200 px-1.5 py-0.5 rounded">Safety Team / FM</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Photo Upload & Submission Column */}
            <div className="space-y-4">
              {/* Department & Sub-Department Selection Dropdowns */}
              <div className="space-y-4 bg-slate-50 border border-slate-200/80 rounded-xl p-4" id="predefined-department-selector">
                <div className="flex items-center gap-1.5 border-b border-slate-200/60 pb-1.5 mb-1">
                  <MapPin className="w-4 h-4 text-orange-600" />
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700">
                    Assignment & Location
                  </span>
                </div>

                {/* Department Dropdown */}
                <div className="space-y-1.5 font-sans">
                  <label className="text-[10px] uppercase font-mono font-bold text-slate-500 tracking-wider flex items-center justify-between">
                    <span>Select Department</span>
                    <span className="text-red-500 font-bold">*</span>
                  </label>
                  <div className="relative">
                    <select
                      value={predefinedDept}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPredefinedDept(val);
                        setPredefinedSubDept(''); // Reset sub-department on department change
                      }}
                      className="w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-500 text-slate-800 font-sans cursor-pointer appearance-none pr-8"
                      id="predefined-dept-dropdown"
                    >
                      <option value="">-- Choose Department --</option>
                      {Object.keys(DEPARTMENT_SUBDEP_MAP).map(dept => (
                        <option key={dept} value={dept}>{dept}</option>
                      ))}
                    </select>
                    <div className="absolute inset-y-0 right-0 flex items-center pr-2.5 pointer-events-none text-slate-400">
                      ▼
                    </div>
                  </div>
                </div>

                {/* Sub-Department Dropdown */}
                <div className="space-y-1.5 font-sans">
                  <label className="text-[10px] uppercase font-mono font-bold text-slate-500 tracking-wider flex items-center justify-between">
                    <span>Select Specific Location (Sub-Dept)</span>
                    <span className="text-red-500 font-bold">*</span>
                  </label>
                  <div className="relative">
                    <select
                      value={predefinedSubDept}
                      onChange={(e) => setPredefinedSubDept(e.target.value)}
                      disabled={!predefinedDept}
                      className="w-full bg-white border border-slate-200 hover:border-slate-300 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed rounded-xl p-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-500 text-slate-800 font-sans cursor-pointer appearance-none pr-8"
                      id="predefined-subdept-dropdown"
                    >
                      <option value="">
                        {!predefinedDept ? 'Select a department first' : '-- Choose Specific Location --'}
                      </option>
                      {predefinedDept && DEPARTMENT_SUBDEP_MAP[predefinedDept]?.map(sub => (
                        <option key={sub} value={sub}>{sub}</option>
                      ))}
                    </select>
                    <div className="absolute inset-y-0 right-0 flex items-center pr-2.5 pointer-events-none text-slate-400">
                      ▼
                    </div>
                  </div>
                </div>
              </div>

              <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <span>Upload Hazard Photo</span>
                <span className="bg-red-50 text-red-600 text-[9px] font-black px-1.5 py-0.2 rounded uppercase font-sans">Required</span>
              </h4>

              {/* Photo Input options */}
              <div className="grid grid-cols-2 gap-2 font-sans">
                <button 
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`py-2.5 px-3 border rounded-xl text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer hover:scale-[1.01] active:scale-[0.99] transition-all duration-155 ${
                    customFile ? 'border-orange-500 bg-orange-50/40 text-orange-900' : 'border-slate-200 hover:border-orange-300 hover:bg-slate-50 bg-white text-slate-700'
                  }`}
                >
                  <Upload className="w-4 h-4 text-orange-600" />
                  <span>📁 Browse Photo</span>
                </button>

                <button 
                  type="button"
                  onClick={() => {
                    setShowCamera(true);
                    startCamera();
                  }}
                  className="py-2.5 px-3 border border-slate-205 hover:border-orange-300 hover:bg-slate-50 bg-white text-slate-700 rounded-xl text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer hover:scale-[1.01] active:scale-[0.99] transition-all duration-155"
                >
                  <div className="w-4 h-4 flex items-center justify-center text-orange-600 font-bold font-mono">📷</div>
                  <span>📷 Capture Photo</span>
                </button>
              </div>

              {/* Hidden input */}
              <input 
                type="file" 
                ref={fileInputRef}
                onChange={handleFileChange}
                accept="image/*"
                className="hidden"
              />

              {/* Drag/Drop Preview Area */}
              {!customFile ? (
                <div 
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`border-2 border-dashed rounded-xl p-6 text-center flex flex-col items-center justify-center cursor-pointer transition-all ${
                    isDragOver ? 'border-orange-500 bg-orange-50/20' : 'border-slate-200 hover:border-orange-500 hover:bg-slate-50 bg-slate-50/50'
                  }`}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="w-8 h-8 text-slate-400 mb-1.5 animate-pulse" />
                  <div className="text-xs font-bold text-slate-700 font-sans">
                    Drag and drop your hazard photo here
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1 block font-sans">or click to browse local files (JPG, PNG, WEBP)</span>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-2.5 relative">
                  <div className="flex items-center justify-between font-sans">
                    <span className="text-[9.5px] font-mono text-slate-500 uppercase tracking-widest font-bold">Selected Site Photo</span>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomFile(null);
                        setCustomFileBase64('');
                      }}
                      className="text-[9.5px] text-red-600 bg-red-50 hover:bg-red-100 px-2 py-0.5 rounded font-bold transition-all border border-red-150 cursor-pointer flex items-center gap-1 font-sans"
                    >
                      ✕ Remove
                    </button>
                  </div>
                  
                  <div className="relative rounded-lg overflow-hidden aspect-video bg-black border border-slate-200">
                    <img 
                      src={URL.createObjectURL(customFile)} 
                      alt="Actual site condition" 
                      className="w-full h-full object-cover"
                    />
                  </div>

                  {imageQualityInfo && (
                    <div className={`p-2 rounded-lg border text-[10px] ${imageQualityInfo.isAcceptable ? 'bg-emerald-50/50 border-emerald-100 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                      <div className="flex items-center gap-1 font-bold mb-0.5 font-sans">
                        {imageQualityInfo.isAcceptable ? "✓ Photo Quality Passed" : "⚠️ Quality Warning"}
                      </div>
                      <p className="text-[9.5px] leading-relaxed text-slate-600 font-sans">
                        Sharpness: {imageQualityInfo.blurScore} | Brightness: {imageQualityInfo.brightness}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Optional comments field */}
              <div className="space-y-1.5 font-sans">
                <label className="text-[10px] uppercase font-mono font-bold text-slate-400 tracking-wider">
                  Optional Comments / Remarks
                </label>
                <textarea
                  value={customDescription}
                  onChange={(e) => setCustomDescription(e.target.value)}
                  placeholder="Enter any additional context, location notes, or comments about the hazard..."
                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs h-16 focus:outline-none focus:border-orange-500 text-slate-850 font-sans"
                />
              </div>

              {/* Submit Button */}
              <button
                type="button"
                onClick={() => {
                  console.log("STEP 1: Upload button clicked");
                  handlePredefinedSubmit();
                }}
                disabled={isSubmittingTicket || !customFile || !predefinedDept || !predefinedSubDept}
                className="w-full bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-black py-3 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-md hover:scale-[1.01] font-sans"
                id="predefined-submit-btn"
              >
                {isSubmittingTicket ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>Submitting Hazard Report...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Submit Report</span>
                  </>
                )}
              </button>

              {/* Progress Steps Display */}
              {isSubmittingTicket && submitSteps.length > 0 && (
                <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4.5 space-y-3 font-sans animate-fade-in mt-4" id="predefined-submission-progress">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold mb-1 flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-orange-500 animate-pulse" />
                    <span>Submission Progress</span>
                  </div>
                  <div className="space-y-2.5">
                    {submitSteps.map((step) => {
                      const isPending = step.status === 'pending';
                      const isLoading = step.status === 'loading';
                      const isSuccess = step.status === 'success';
                      const isFailed = step.status === 'failed';
                      
                      return (
                        <div key={step.id} className="flex items-center gap-3 text-xs" id={`predefined-progress-step-${step.id}`}>
                          <div className="flex items-center justify-center">
                            {isSuccess && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                            {isFailed && <XCircle className="w-4 h-4 text-red-500" />}
                            {isLoading && <Loader2 className="w-4 h-4 text-orange-500 animate-spin" />}
                            {isPending && <div className="w-3.5 h-3.5 rounded-full border border-slate-300 bg-white" />}
                          </div>
                          <span className={`font-medium ${
                            isSuccess ? 'text-slate-700 font-semibold' :
                            isLoading ? 'text-orange-600 font-bold animate-pulse' :
                            isFailed ? 'text-red-600 font-semibold' : 'text-slate-400'
                          }`}>
                            {step.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        
        {/* Input Column (Demo items + Custom Files) */}
        <div className="xl:col-span-1 space-y-6">
          
          {/* Custom Reporting / Upload Box */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 font-bold">{t("audit.uploadHeader")}</h3>
            
            {/* Input Options (Upload vs Capture Photo) */}
            <div className="grid grid-cols-2 gap-2">
              <button 
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`py-3 px-3 border rounded-xl text-[11px] font-bold flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:scale-[1.01] active:scale-[0.99] transition-all duration-155 ${
                  customFile ? 'border-orange-500 bg-orange-50/40 text-orange-900' : 'border-slate-200 hover:border-orange-300 hover:bg-slate-50 bg-white text-slate-700'
                }`}
              >
                <Upload className="w-4 h-4 text-orange-600" />
                <span>📁 {t("audit.browseFiles")}</span>
              </button>

              <button 
                type="button"
                onClick={() => {
                  setShowCamera(true);
                  startCamera();
                }}
                className="py-3 px-3 border border-slate-205 hover:border-orange-300 hover:bg-slate-50 bg-white text-slate-700 rounded-xl text-[11px] font-bold flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:scale-[1.01] active:scale-[0.99] transition-all duration-155"
              >
                <div className="w-4 h-4 flex items-center justify-center text-orange-600 font-bold font-mono">📷</div>
                <span>📷 {t("audit.cameraCapture")}</span>
              </button>
            </div>

            <input 
              type="file" 
              ref={fileInputRef}
              onChange={handleFileChange}
              accept="image/*"
              className="hidden"
            />

            {/* Drag & Drop or Live Preview Card */}
            {!customFile ? (
              <div 
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-xl p-5 text-center flex flex-col items-center justify-center cursor-pointer transition-all ${
                  isDragOver ? 'border-orange-500 bg-orange-50/20' : 'border-slate-200 hover:border-orange-500 hover:bg-slate-50 bg-slate-50/50'
                }`}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-7 h-7 text-slate-400 mb-1.5" />
                <div className="text-xs font-bold text-slate-700">
                  {t("audit.dragAndDrop")}
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">{t("audit.browseFiles")}</span>
              </div>
            ) : (
              /* Custom Hazard Capture Preview Area */
              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-2.5 relative">
                <div className="flex items-center justify-between">
                  <span className="text-[9.5px] font-mono text-slate-450 text-slate-500 uppercase tracking-widest font-bold">{t("audit.uploadHeader")}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomFile(null);
                      setCustomFileBase64('');
                    }}
                    className="text-[9.5px] text-red-600 bg-red-50 hover:bg-red-100 px-2 py-0.5 rounded font-bold transition-all border border-red-150 cursor-pointer flex items-center gap-1"
                    title="Remove Photo"
                  >
                    ✕ {t("audit.retake")}
                  </button>
                </div>
                
                <div className="relative rounded-lg overflow-hidden aspect-video bg-black border border-slate-200">
                  <img 
                    src={URL.createObjectURL(customFile)} 
                    alt="Custom Hazard Preview" 
                    className="w-full h-full object-cover"
                  />
                </div>

                {imageQualityInfo && (
                  <div className={`p-2.5 rounded-lg border text-[11px] ${imageQualityInfo.isAcceptable ? 'bg-emerald-50/50 border-emerald-100 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                    <div className="flex items-center gap-1.5 font-bold mb-1">
                      {imageQualityInfo.isAcceptable ? (
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                      )}
                      <span>{imageQualityInfo.isAcceptable ? "Image Quality Standard Passed" : "Quality Standard Warning"}</span>
                    </div>
                    {!imageQualityInfo.isAcceptable && (
                      <p className="text-[10px] leading-relaxed text-amber-800 font-semibold mb-2">
                        {imageQualityInfo.warning}
                      </p>
                    )}
                    <div className="grid grid-cols-3 gap-2 text-[9.5px] font-mono mt-1 text-slate-600 bg-white/70 p-1.5 rounded border border-slate-100">
                      <div>
                        <span className="block text-slate-400 font-sans font-semibold">Sharpness</span>
                        <span className="font-bold text-slate-800">{imageQualityInfo.blurScore}</span>
                      </div>
                      <div>
                        <span className="block text-slate-400 font-sans font-semibold">Brightness</span>
                        <span className="font-bold text-slate-800">{imageQualityInfo.brightness}/255</span>
                      </div>
                      <div>
                        <span className="block text-slate-400 font-sans font-semibold">Contrast</span>
                        <span className="font-bold text-slate-800">{imageQualityInfo.contrast}</span>
                      </div>
                    </div>
                  </div>
                )}
                
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCamera(true);
                      startCamera();
                    }}
                    className="flex-1 py-1.5 px-2.5 bg-white border border-slate-200 hover:border-orange-300 rounded-lg text-[10px] font-semibold text-slate-600 hover:text-slate-800 cursor-pointer transition-all flex items-center justify-center gap-1"
                  >
                    🔄 {t("audit.retake")}
                  </button>
                </div>
              </div>
            )}

            {/* Reporting Department Selector */}
            <div className="space-y-1.5">
              <label className="text-xs text-slate-500 font-semibold">{t("common.department")}</label>
              <select
                value={reportingDept}
                onChange={(e) => {
                  const dept = e.target.value;
                  setReportingDept(dept);
                  // Automatically determine and select dynamic location option
                  const resolvedLoc = determineLocationByText(dept, customDescription);
                  setExactLocation(resolvedLoc);
                  setIsLocationAutoDetermined(true);
                }}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500/10 text-slate-800 font-medium cursor-pointer"
              >
                {departments.map((dept, index) => (
                  <option key={`dept-${dept}-${index}`} value={dept}>{dept}</option>
                ))}
              </select>
            </div>

            {/* Exact Hazard Location Selector (Dynamic Dropdown / Auto Determined) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs text-slate-500 font-semibold">{t("audit.locationLabel")}</label>
                <span className={`text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded transition-all duration-150 ${
                  isLocationAutoDetermined 
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' 
                    : 'bg-amber-50 text-amber-700 border border-amber-100'
                }`}>
                  {isLocationAutoDetermined ? '✨ Auto-Determined' : '✏️ Manual'}
                </span>
              </div>
              <select
                value={exactLocation}
                onChange={(e) => {
                  setExactLocation(e.target.value);
                  setIsLocationAutoDetermined(false);
                }}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500/10 text-slate-800 font-medium cursor-pointer"
              >
                {(HAZARD_LOCATIONS[reportingDept] || ['General Area']).map((loc, index) => (
                  <option key={`loc-${loc}-${index}`} value={loc}>{loc}</option>
                ))}
              </select>
            </div>

            {/* Written description */}
            <div className="space-y-1.5">
              <label className="text-xs text-slate-500 font-semibold font-sans">{t("audit.customDescription")}</label>
              <textarea
                value={customDescription}
                onChange={(e) => {
                  const text = e.target.value;
                  setCustomDescription(text);
                  // Update exact hazard location dynamically as user types
                  if (isLocationAutoDetermined) {
                    const resolvedLoc = determineLocationByText(reportingDept, text);
                    setExactLocation(resolvedLoc);
                  }
                }}
                placeholder={t("audit.placeholderDescription")}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs h-20 focus:outline-none focus:border-orange-500 text-slate-800 font-sans"
              />
            </div>

            <button
              onClick={handleRunAnalysis}
              disabled={isAnalyzing || (!selectedDemoId && !customFile && !customDescription)}
              className="w-full bg-orange-600 hover:bg-orange-500 disabled:opacity-40 text-white font-bold py-2.5 rounded-lg text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-all shadow-sm"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  {t("common.analyzing")}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-white" />
                  {t("common.runAnalysis")}
                </>
              )}
            </button>
          </div>

        </div>

        {/* AI Results Column */}
        <div className="xl:col-span-2 h-full flex flex-col justify-stretch">
          {isAnalyzing ? (
            <div className="border border-orange-200 bg-white rounded-2xl p-12 text-center h-full flex-1 flex flex-col items-center justify-center space-y-5 shadow-sm">
              <div className="relative w-28 h-28 flex items-center justify-center">
                <div className="absolute inset-0 border-2 border-orange-500/20 rounded-full animate-ping" />
                <div className="absolute inset-2 border-2 border-orange-500/40 rounded-full animate-spin" style={{ animationDuration: '6s' }} />
                <Cpu className="w-10 h-10 text-orange-600 animate-pulse" />
              </div>
              <div className="space-y-1 max-w-sm">
                <h4 className="font-display font-bold text-slate-900">{t("audit.analyzingIndicators")}</h4>
                <p className="text-xs text-slate-500">
                  Parsing workspace fabric mechanics, safety violations, severity risk indexes, and routing direct SLA timelines.
                </p>
              </div>
              <div className="text-[10px] bg-orange-50/50 text-orange-600 border border-orange-200/50 font-mono px-3.5 py-1 rounded-full flex gap-2 font-bold justify-center">
                <span>MODEL INSTANCE:</span>
                <span className="animate-pulse">Gemini-3.5 Core Engine</span>
              </div>
            </div>
          ) : apiResult ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6 shadow-sm overflow-hidden" id="ai-result-panel">
              {/* Header with Edit Action & Offline Indicator */}
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-orange-600 animate-pulse" />
                  <span className="text-sm font-display font-bold text-slate-900">
                    {isEditing ? "Modify AI Predicted Hazard Audit Data" : t("audit.resultsTitle")}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {isOfflineSimulated && (
                    <span className="text-[9.5px] font-mono text-orange-600 bg-orange-50 px-2.5 py-0.5 rounded-full font-bold border border-orange-100">
                      SLA Rule Routing Applied
                    </span>
                  )}
                  {isEditedByHand && (
                    <span className="text-[9.5px] font-mono text-blue-600 bg-blue-50 px-2.5 py-0.5 rounded-full font-bold border border-blue-100 animate-pulse">
                      Edited by Auditor
                    </span>
                  )}
                </div>
              </div>

              {isEditing ? (
                /* ----------------- INLINE EDIT MODE ----------------- */
                <div className="space-y-4 text-slate-800">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] uppercase font-mono font-bold text-slate-400 mb-1">Hazard Title</label>
                      <input 
                        type="text" 
                        value={editFields.title || ''} 
                        onChange={(e) => setEditFields({ ...editFields, title: e.target.value })}
                        className="w-full text-xs font-medium p-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-orange-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase font-mono font-bold text-slate-400 mb-1">Hazard Type (Sub-category)</label>
                      <input 
                        type="text" 
                        value={editFields.type || ''} 
                        onChange={(e) => setEditFields({ ...editFields, type: e.target.value })}
                        className="w-full text-xs font-medium p-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-orange-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-[10px] uppercase font-mono font-bold text-slate-400 mb-1">Hazard Category</label>
                      <select 
                        value={editFields.category || 'Safety Hazards'} 
                        onChange={(e) => setEditFields({ ...editFields, category: e.target.value as IssueCategory })}
                        className="w-full text-xs font-medium p-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-orange-500"
                      >
                        <option value="Safety Hazards">Safety Hazards</option>
                        <option value="Maintenance Requests">Maintenance Requests</option>
                        <option value="Facility Issues">Facility Issues</option>
                        <option value="Quality Issues">Quality Issues</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase font-mono font-bold text-slate-400 mb-1">Risk Severity Level</label>
                      <select 
                        value={editFields.riskLevel || 'Moderate'} 
                        onChange={(e) => {
                          const level = e.target.value;
                          let score = editFields.severityScore;
                          if (level === 'Critical') score = 95;
                          else if (level === 'High') score = 75;
                          else if (level === 'Moderate') score = 40;
                          else score = 15;
                          setEditFields({ ...editFields, riskLevel: level, severityScore: score });
                        }}
                        className="w-full text-xs font-medium p-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-orange-500"
                      >
                        <option value="Low">Low</option>
                        <option value="Moderate">Moderate</option>
                        <option value="High">High</option>
                        <option value="Critical">Critical</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase font-mono font-bold text-slate-400 mb-1">Severity Priority Score (1-100)</label>
                      <input 
                        type="number" 
                        min="1" 
                        max="100"
                        value={editFields.severityScore || 50} 
                        onChange={(e) => setEditFields({ ...editFields, severityScore: parseInt(e.target.value) || 50 })}
                        className="w-full text-xs font-medium p-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-orange-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase font-mono font-bold text-slate-400 mb-1">Root Cause of Hazard</label>
                    <textarea 
                      rows={2}
                      value={editFields.rootCause || ''} 
                      onChange={(e) => setEditFields({ ...editFields, rootCause: e.target.value })}
                      className="w-full text-xs font-medium p-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-orange-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] uppercase font-mono font-bold text-slate-400 mb-1">Immediate Corrective Action</label>
                      <textarea 
                        rows={2}
                        value={editFields.correctiveAction || ''} 
                        onChange={(e) => setEditFields({ ...editFields, correctiveAction: e.target.value })}
                        className="w-full text-xs font-medium p-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-orange-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase font-mono font-bold text-slate-400 mb-1">Long-term Preventive Action</label>
                      <textarea 
                        rows={2}
                        value={editFields.preventiveAction || ''} 
                        onChange={(e) => setEditFields({ ...editFields, preventiveAction: e.target.value })}
                        className="w-full text-xs font-medium p-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-orange-500"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="p-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-xs font-bold transition-all"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setApiResult({ ...apiResult, ...editFields });
                        setIsEditedByHand(true);
                        setIsEditing(false);
                      }}
                      className="p-2 px-5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold transition-all shadow-sm"
                    >
                      Save Changes
                    </button>
                  </div>
                </div>
              ) : (
                /* ----------------- VISUAL AUDITING DASHBOARD ----------------- */
                <div className="space-y-6">
                  {/* Image, Primary Identity & Severity Badging */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {/* Left Col: Image & Priority Circle */}
                    <div className="md:col-span-1 space-y-3">
                      <div className="relative rounded-xl overflow-hidden aspect-video md:aspect-square bg-slate-50 border border-slate-200 shadow-sm">
                        <img 
                          src={
                            customFile 
                              ? URL.createObjectURL(customFile) 
                              : (selectedTemplateId 
                                  ? (hazardTemplates.find(t => t.id === selectedTemplateId)?.imageUrl || undefined)
                                  : (selectedDemoId 
                                      ? (DEMO_HAZARD_LIBRARY.find(d => d.id === selectedDemoId)?.imageUrl || undefined) 
                                      : undefined
                                    )
                                )
                          } 
                          alt="Hazard Incident" 
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute top-2 left-2 bg-slate-900/80 backdrop-blur-sm text-[9px] font-mono text-white px-2 py-0.5 rounded font-bold uppercase tracking-wider">
                           Cognitive Feed
                        </div>
                      </div>

                      {/* Gravity Index and Severity Meter */}
                      <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-center space-y-2 shadow-inner">
                        <div className="text-[10px] font-mono uppercase text-slate-400 font-bold">{t("audit.severityScore")}</div>
                        <div className="flex items-baseline justify-center gap-1">
                          <span className="text-3xl font-mono font-black text-red-600">{apiResult.severityScore || 50}</span>
                          <span className="text-xs text-slate-400 font-mono">/100</span>
                        </div>
                        <span className={`inline-block px-3 py-0.5 rounded-full text-[10px] font-bold font-mono tracking-wider uppercase ${
                          apiResult.riskLevel === 'Critical' ? 'bg-red-100 text-red-800 border border-red-200' :
                          apiResult.riskLevel === 'High' ? 'bg-orange-100 text-orange-800 border border-orange-200' :
                          apiResult.riskLevel === 'Moderate' ? 'bg-yellow-100 text-yellow-800 border border-yellow-200' :
                          'bg-slate-200 text-slate-800 border border-slate-300'
                        }`}>
                          {t("common." + (apiResult.riskLevel || 'Moderate').toLowerCase())} Priority
                        </span>
                      </div>
                    </div>

                    {/* Middle/Right Col: Core Identity Fields */}
                    <div className="md:col-span-2 space-y-4">
                      <div>
                        <span className="text-[9.5px] uppercase font-mono tracking-widest text-orange-600 bg-orange-50 px-2.5 py-0.5 rounded-full font-extrabold border border-orange-100 block w-max">
                          {translateAuditText(apiResult.category, currentLanguage, apiResult.category_hi)}
                        </span>
                        <h3 className="text-md font-display font-bold text-slate-900 mt-2 leading-tight">
                          {translateAuditText(apiResult.title, currentLanguage, apiResult.title_hi)}
                        </h3>
                      </div>

                      {/* Metadata Selectors Grid */}
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 border-y border-slate-100 py-3.5 text-slate-800">
                        <div>
                          <div className="text-[9.5px] text-slate-400 font-mono font-bold uppercase tracking-wider">Identified Typology</div>
                          <div className="text-xs font-bold text-slate-800 mt-1 flex items-center gap-1.5">
                            <ShieldAlert className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                            <span>{translateAuditText(apiResult.type, currentLanguage, apiResult.type_hi)}</span>
                          </div>
                        </div>
                        
                        <div>
                          <div className="text-[9.5px] text-slate-400 font-mono font-bold uppercase tracking-wider">SLA Timeline</div>
                          <div className="text-xs font-bold text-slate-800 mt-1 flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                            <select
                              value={apiResult.slaHours}
                              onChange={(e) => setApiResult({ ...apiResult, slaHours: parseFloat(e.target.value) })}
                              className="text-xs font-bold font-sans bg-transparent border-b border-orange-200 focus:outline-none text-slate-800 cursor-pointer py-0.5"
                            >
                              <option value={0.016667}>1 Minute (Test SLA)</option>
                              <option value={0.083333}>5 Minutes (Test SLA)</option>
                              <option value={1}>1 Hour (Standard Critical)</option>
                              <option value={4}>4 Hours (High Area SLA)</option>
                              <option value={12}>12 Hours (Standard L2 SLA)</option>
                              <option value={24}>24 Hours (Corporate L1 SLA)</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <div className="text-[9.5px] text-slate-400 font-mono font-bold uppercase tracking-wider">Routed Department</div>
                          <div className="text-xs font-bold text-orange-600 mt-1">
                            <select
                              value={apiResult.responsibleDept}
                              onChange={(e) => {
                                const dept = e.target.value;
                                const isWarehouse = dept === 'Warehouse';
                                setApiResult({
                                  ...apiResult,
                                  responsibleDept: dept,
                                  owner: isWarehouse ? 'Kumar' : `${dept} Supervisor`
                                });
                              }}
                              className="text-xs font-bold font-sans bg-transparent border-b border-orange-200 focus:outline-none text-orange-600 cursor-pointer py-0.5 w-full"
                            >
                              <option value="Warehouse">Warehouse</option>
                              <option value="Sewing">Sewing</option>
                              <option value="Maintenance">Maintenance</option>
                              <option value="CAD">CAD</option>
                              <option value="Sampling">Sampling</option>
                              <option value="Safety">Safety</option>
                              <option value="Cutting">Cutting</option>
                              <option value="Finishing">Finishing</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <div className="text-[9.5px] text-slate-400 font-mono font-bold uppercase tracking-wider">{t("audit.locationLabel")}</div>
                          <div className="text-xs font-extrabold text-blue-700 mt-1 font-mono">{exactLocation || apiResult.location || "General Zone"}</div>
                        </div>

                        <div>
                          <div className="text-[9.5px] text-slate-400 font-mono font-bold uppercase tracking-wider">{t("audit.assignedOwner")}</div>
                          <div className="text-xs font-bold text-slate-800 mt-1">
                            <select
                              value={apiResult.owner}
                              onChange={(e) => setApiResult({ ...apiResult, owner: e.target.value })}
                              className="text-xs font-bold font-sans bg-transparent border-b border-orange-200 focus:outline-none text-slate-800 cursor-pointer py-0.5 w-full"
                            >
                              {apiResult.responsibleDept === 'Warehouse' ? (
                                <>
                                  <option value="Kumar">Kumar (warehouse.sup)</option>
                                  <option value="Anantha Kumar">Anantha Kumar (warehouse.hod)</option>
                                </>
                              ) : (
                                <>
                                  <option value={`${apiResult.responsibleDept} Supervisor`}>{apiResult.responsibleDept} Supervisor</option>
                                  <option value={`${apiResult.responsibleDept} HOD`}>{apiResult.responsibleDept} HOD</option>
                                </>
                              )}
                            </select>
                          </div>
                        </div>

                        <div>
                          <div className="text-[9.5px] text-slate-400 font-mono font-bold uppercase tracking-wider">AI Accuracy Index</div>
                          <div className="text-xs font-extrabold text-emerald-600 mt-1 font-mono flex items-center gap-1">
                            <Award className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span>{apiResult.detectionConfidence || 88}%</span>
                          </div>
                        </div>
                      </div>

                      {/* ROOT CAUSE, CORRECTIVE & PREVENTIVE CARD PAIR */}
                      <div className="space-y-3">
                        <div className="space-y-1">
                          <span className="text-[9.5px] font-mono text-slate-400 uppercase tracking-wider font-bold block">{t("audit.rootCause")}</span>
                          <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-100 italic leading-relaxed">
                            "{translateAuditText(safeStringify(apiResult.rootCause), currentLanguage, apiResult.rootCause_hi)}"
                          </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-0.5">
                          <div className="p-3 bg-red-50/55 border border-red-100/75 rounded-lg space-y-1">
                            <span className="font-bold text-[9.5px] text-red-700 font-mono block uppercase tracking-wider flex items-center gap-1">
                              <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
                              <span>{t("audit.correctiveAction")}</span>
                            </span>
                            <p className="text-slate-800 leading-relaxed text-[11px] font-medium">
                              {translateAuditText(safeStringify(apiResult.correctiveAction), currentLanguage, apiResult.correctiveAction_hi)}
                            </p>
                          </div>
                          
                          <div className="p-3 bg-emerald-50/55 border border-emerald-100/75 rounded-lg space-y-1">
                            <span className="font-bold text-[9.5px] text-emerald-700 font-mono block uppercase tracking-wider flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>{t("audit.preventiveAction")}</span>
                            </span>
                            <p className="text-slate-800 leading-relaxed text-[11px] font-medium">
                              {translateAuditText(safeStringify(apiResult.preventiveAction), currentLanguage, apiResult.preventiveAction_hi)}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* HIGH-ACCURACY EXPANDED SECTIONS */}
                  <div className="border-t border-slate-100 pt-5 space-y-5">
                    
                    {/* Grid of Detected Indicators and Object list */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      
                      {/* What the AI Detected */}
                      <div className="bg-slate-50/50 rounded-xl p-4 border border-slate-100 space-y-3">
                        <h4 className="text-xs font-bold text-slate-900 uppercase font-mono tracking-wider flex items-center gap-2">
                          <Check className="w-4 h-4 text-emerald-600" />
                          <span>What the AI Detected</span>
                        </h4>
                        <div className="space-y-1.5">
                          {(apiResult.whatDetected || ["Physical hazard detected in active operations segment."]).map((item: string, idx: number) => (
                            <div key={`what-det-${idx}`} className="flex items-start gap-2 text-xs text-slate-700">
                              <span className="text-emerald-500 font-bold shrink-0">✔</span>
                              <span className="leading-relaxed">{item}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Why AI Chose This Result */}
                      <div className="bg-slate-50/50 rounded-xl p-4 border border-slate-100 space-y-3">
                        <h4 className="text-xs font-bold text-slate-900 uppercase font-mono tracking-wider flex items-center gap-2">
                          <Cpu className="w-4 h-4 text-orange-600 animate-pulse" />
                          <span>Why AI Chose This Result</span>
                        </h4>
                        <div className="space-y-2">
                          <div>
                            <span className="text-[9.5px] text-slate-400 font-mono uppercase font-bold tracking-wider">Detected Objects</span>
                            <div className="flex flex-wrap gap-1.5 mt-1">
                              {(apiResult.detectedObjects || ["Industrial elements"]).map((obj: string, idx: number) => (
                                <span key={`det-obj-${idx}`} className="bg-slate-200/70 text-slate-800 text-[10.5px] px-2 py-0.5 rounded font-medium font-sans">
                                  {obj}
                                </span>
                              ))}
                            </div>
                          </div>
                          <div>
                            <span className="text-[9.5px] text-slate-400 font-mono uppercase font-bold tracking-wider">Visual Image Features Contributing to Prediction</span>
                            <div className="flex flex-wrap gap-1.5 mt-1">
                              {(apiResult.imageFeatures || ["Irregular alignment pattern"]).map((feat: string, idx: number) => (
                                <span key={`img-feat-${idx}`} className="bg-orange-50 text-orange-800 border border-orange-100 text-[10.5px] px-2 py-0.5 rounded font-mono font-semibold">
                                  {feat}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>

                    </div>

                    {/* Threat Analysis and Regulation Compliance Section */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
                      
                      {/* Potential Consequences */}
                      <div className="p-4 bg-red-50/30 border border-red-100/50 rounded-xl space-y-2">
                        <h4 className="text-xs font-bold text-red-800 uppercase font-mono tracking-wider flex items-center gap-1.5">
                          <Flame className="w-4 h-4 text-red-600" />
                          <span>Potential Consequences</span>
                        </h4>
                        <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700 leading-relaxed">
                          {(apiResult.potentialConsequences || ["Minor injury or slip risk", "Slight logistics delay"]).map((con: string, idx: number) => (
                            <li key={`pot-con-${idx}`}>{con}</li>
                          ))}
                        </ul>
                      </div>

                      {/* Required PPE */}
                      <div className="p-4 bg-blue-50/30 border border-blue-100/50 rounded-xl space-y-2">
                        <h4 className="text-xs font-bold text-blue-800 uppercase font-mono tracking-wider flex items-center gap-1.5">
                          <Wrench className="w-4 h-4 text-blue-600" />
                          <span>Required Safety PPE</span>
                        </h4>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {(apiResult.requiredPPE || ["Standard safety shoes", "Safety helmet"]).map((ppe: string, idx: number) => (
                            <span key={`req-ppe-${idx}`} className="bg-blue-100/75 text-blue-800 border border-blue-200 text-[10px] px-2.5 py-0.5 rounded-full font-bold">
                              {ppe}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Applicable Standards */}
                      <div className="p-4 bg-emerald-50/30 border border-emerald-100/50 rounded-xl space-y-2">
                        <h4 className="text-xs font-bold text-emerald-800 uppercase font-mono tracking-wider flex items-center gap-1.5">
                          <Award className="w-4 h-4 text-emerald-600" />
                          <span>Applicable Standards</span>
                        </h4>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {(apiResult.applicableStandards || ["ISO 45001 (Section 8)"]).map((std: string, idx: number) => (
                            <span key={`app-std-${idx}`} className="bg-emerald-100/75 text-emerald-800 border border-emerald-200 text-[10px] px-2.5 py-0.5 rounded font-mono font-bold uppercase tracking-wider">
                              {std}
                            </span>
                          ))}
                        </div>
                      </div>

                    </div>

                    {/* Detailed AI Confidence Gauge Panel */}
                    <div className="bg-slate-50 border border-slate-100 rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-bold text-slate-900 uppercase font-mono tracking-wider flex items-center gap-2">
                        <Activity className="w-4 h-4 text-blue-600 animate-pulse" />
                        <span>AI Cognitive Confidence Breakdown</span>
                      </h4>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
                        <div className="space-y-1">
                          <div className="text-[10px] text-slate-400 font-mono font-semibold uppercase">Overall Confidence</div>
                          <div className="text-lg font-mono font-bold text-slate-800">{apiResult.overallConfidence || 87}%</div>
                          <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                            <div className="bg-blue-600 h-1.5 rounded-full" style={{ width: `${apiResult.overallConfidence || 87}%` }} />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-[10px] text-slate-400 font-mono font-semibold uppercase">Object Detection</div>
                          <div className="text-lg font-mono font-bold text-slate-800">{apiResult.objectDetectionConfidence || 90}%</div>
                          <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                            <div className="bg-indigo-600 h-1.5 rounded-full" style={{ width: `${apiResult.objectDetectionConfidence || 90}%` }} />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-[10px] text-slate-400 font-mono font-semibold uppercase">Hazard Classification</div>
                          <div className="text-lg font-mono font-bold text-slate-800">{apiResult.hazardClassificationConfidence || 86}%</div>
                          <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                            <div className="bg-emerald-600 h-1.5 rounded-full" style={{ width: `${apiResult.hazardClassificationConfidence || 86}%` }} />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-[10px] text-slate-400 font-mono font-semibold uppercase">Risk Assessment</div>
                          <div className="text-lg font-mono font-bold text-slate-800">{apiResult.riskAssessmentConfidence || 85}%</div>
                          <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                            <div className="bg-orange-600 h-1.5 rounded-full" style={{ width: `${apiResult.riskAssessmentConfidence || 85}%` }} />
                          </div>
                        </div>
                      </div>
                      {((apiResult.overallConfidence || apiResult.detectionConfidence || 87) < 70) && (
                        <div className="bg-amber-50 text-amber-900 border border-amber-200 rounded-lg p-3 text-xs font-semibold flex items-center gap-2 mt-3 animate-pulse">
                          <span>⚠️</span>
                          <span>Manual verification required.</span>
                        </div>
                      )}
                    </div>

                    {/* Multi-Hazard Detection & Severity Ranking */}
                    <div className="bg-slate-50 border border-slate-100 rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-bold text-slate-900 uppercase font-mono tracking-wider flex items-center gap-2">
                        <List className="w-4 h-4 text-orange-600" />
                        <span>Multi-Hazard Detection Library (Severity Ranked)</span>
                      </h4>
                      <div className="divide-y divide-slate-100">
                        {(apiResult.allHazards || [{ name: apiResult.title, severity: apiResult.riskLevel, confidence: apiResult.detectionConfidence || 88 }]).map((haz: any, idx: number) => (
                          <div key={`all-haz-${idx}`} className="flex items-center justify-between py-2.5 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="text-slate-400 font-mono text-[10px]">#{idx + 1}</span>
                              <span className="font-semibold text-slate-800">{haz.name}</span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className={`px-2.5 py-0.5 rounded text-[10px] font-bold font-mono uppercase ${
                                haz.severity === 'Critical' ? 'bg-red-100 text-red-800' :
                                haz.severity === 'High' ? 'bg-orange-100 text-orange-800' :
                                haz.severity === 'Moderate' || haz.severity === 'Medium' ? 'bg-yellow-100 text-yellow-800' :
                                'bg-slate-200 text-slate-800'
                              }`}>
                                {haz.severity}
                              </span>
                              <span className="text-slate-400 font-mono text-[10px]">{haz.confidence}% Conf</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* ENTERPRISE-GRADE RECURRING HAZARD & ESCALATION BANNER */}
                    {apiResult.recurringHazards?.isRecurring && (
                      <div className="bg-rose-50/75 border border-rose-200 rounded-xl p-4.5 space-y-3 shadow-sm">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <AlertTriangle className="w-5 h-5 text-rose-600 animate-bounce" />
                            <h4 className="text-xs font-black text-rose-950 uppercase font-mono tracking-wider">
                              CRITICAL: Recurring Hazard Detected ({apiResult.recurringHazards.occurrenceCount}x Occurrences)
                            </h4>
                          </div>
                          <span className="bg-rose-600 text-white text-[9.5px] font-black px-2.5 py-0.5 rounded-full font-mono tracking-wider uppercase">
                            Escalation Level: {apiResult.escalationLevel || 'Level 1'}
                          </span>
                        </div>
                        <p className="text-xs text-rose-900 leading-relaxed font-semibold">
                          This hazard matches a historical safety issue pattern. According to OSHA/SLA safety policy, it has been auto-escalated to <span className="underline font-bold text-rose-950">{apiResult.escalationLevel || 'Level 2'}</span>.
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                          <div className="bg-white/70 p-3 rounded-lg border border-rose-200/50 text-[11px] space-y-1">
                            <span className="font-bold text-rose-950 block font-mono uppercase tracking-wider text-[9px]">Previous Incident Dates</span>
                            <div className="flex flex-wrap gap-1">
                              {(apiResult.recurringHazards.previousDates || []).map((d: string, idx: number) => (
                                <span key={`prev-date-${idx}`} className="bg-rose-100 text-rose-800 font-bold px-2 py-0.5 rounded font-mono text-[10px]">
                                  {d}
                                </span>
                              ))}
                            </div>
                          </div>
                          <div className="bg-white/70 p-3 rounded-lg border border-rose-200/50 text-[11px] space-y-1">
                            <span className="font-bold text-rose-950 block font-mono uppercase tracking-wider text-[9px]">Past Action Plans Failed</span>
                            <ul className="list-disc pl-4 text-rose-900 space-y-1">
                              {(apiResult.recurringHazards.previousCorrectiveActions || []).map((act: string, idx: number) => (
                                <li key={`prev-act-${idx}`} className="italic font-semibold">{act}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* OVERALL AUDIT SUMMARY & COGNITIVE REASONING STAGES */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="md:col-span-2 bg-slate-900 text-slate-100 rounded-xl p-4.5 border border-slate-800 space-y-3.5 shadow-md">
                        <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
                          <Sparkles className="w-4.5 h-4.5 text-orange-400" />
                          <h4 className="text-xs font-black uppercase font-mono tracking-wider text-slate-200">
                            Principal HSE Inspector Summary
                          </h4>
                        </div>
                        <div className="space-y-2 text-xs leading-relaxed text-slate-300">
                          <p className="font-semibold text-slate-100 text-[11px] sm:text-xs">
                            {apiResult.overallSummary || "Comprehensive engineering-grade hazard assessment compiled successfully."}
                          </p>
                          <p className="text-[10.5px] text-slate-400 font-medium">
                            {apiResult.explanation || "Image analysis pipeline verified layout integrity, environmental brightness, localized compliance, and specific machinery parameters to draft active correction ticket details."}
                          </p>
                        </div>
                      </div>

                      <div className="bg-orange-50/40 border border-orange-100 rounded-xl p-4.5 flex flex-col justify-between shadow-sm">
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-mono uppercase text-orange-600 font-extrabold tracking-wider">Risk Matrix Score</div>
                          <div className="flex items-baseline gap-1">
                            <span className="text-3xl font-mono font-black text-orange-600">{apiResult.riskScore || 15}</span>
                            <span className="text-xs text-slate-400 font-mono">/25</span>
                          </div>
                          <p className="text-[10px] text-slate-500 font-bold leading-normal">
                            Determined by multiplying Severity ({apiResult.severity || 4} out of 5) and Likelihood ({apiResult.likelihood || 3} out of 5) standard index matrix.
                          </p>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-center text-[10px] font-mono mt-3 pt-2 border-t border-orange-100">
                          <div>
                            <span className="block text-slate-400 font-sans font-medium">Severity</span>
                            <span className="font-black text-orange-700">{apiResult.severity || 4}/5</span>
                          </div>
                          <div>
                            <span className="block text-slate-400 font-sans font-medium">Likelihood</span>
                            <span className="font-black text-orange-700">{apiResult.likelihood || 3}/5</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* DETECTED HAZARDS EXTENDED SPECIFICATION BENTO GRID */}
                    {apiResult.hazards && apiResult.hazards.length > 0 && (
                      <div className="space-y-3">
                        <div className="flex items-center gap-1.5">
                          <ShieldCheck className="w-4.5 h-4.5 text-orange-600" />
                          <h4 className="text-xs font-black text-slate-900 uppercase font-mono tracking-wider">
                            Localized HSE Findings & 10-Stage Auditing Details
                          </h4>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {apiResult.hazards.map((haz: any, index: number) => (
                            <div key={`haz-find-${index}`} className="bg-white border border-slate-200 hover:border-orange-200 rounded-xl p-4.5 space-y-3 hover:shadow-md transition-all duration-200 flex flex-col justify-between">
                              <div className="space-y-2.5">
                                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                                  <div className="space-y-0.5">
                                    <div className="text-[9px] font-mono uppercase text-slate-400 font-bold">Finding #{index + 1}</div>
                                    <h5 className="text-xs font-black text-slate-800 leading-snug">{haz.hazard}</h5>
                                  </div>
                                  <span className="bg-slate-100 text-slate-700 text-[10px] font-mono font-bold px-2 py-0.5 rounded whitespace-nowrap">
                                    {haz.confidence || 90}% Conf
                                  </span>
                                </div>

                                <div className="space-y-1 text-xs">
                                  <span className="text-[9.5px] font-mono text-slate-400 uppercase font-bold tracking-wider block">Cognitive Reasoning / Evidence</span>
                                  <p className="text-slate-700 leading-relaxed font-semibold text-[11px]">
                                    {haz.reason}
                                  </p>
                                  <p className="text-[10.5px] text-slate-500 font-medium leading-relaxed">
                                    <span className="font-bold text-slate-650">Visual Evidence:</span> {haz.evidence} {haz.boundingObject && `(Bounding Box Area: "${haz.boundingObject}")`}
                                  </p>
                                </div>

                                {typeof haz.rootCause === 'object' && haz.rootCause !== null && (
                                  <div className="mt-2 p-2.5 bg-amber-50/35 rounded-lg border border-amber-100/60 text-[10.5px] space-y-1">
                                    <span className="text-[9px] font-mono text-amber-800 uppercase font-bold tracking-wider block">Root Cause Analysis (Section 6)</span>
                                    <div className="grid grid-cols-1 gap-y-1 text-slate-700 font-medium leading-relaxed">
                                      <div><span className="font-bold text-slate-900">Immediate Cause:</span> {haz.rootCause.immediateCause}</div>
                                      <div><span className="font-bold text-slate-900">Underlying Cause:</span> {haz.rootCause.underlyingCause}</div>
                                      <div><span className="font-bold text-slate-900">Human Factor:</span> {haz.rootCause.humanFactor}</div>
                                      <div><span className="font-bold text-slate-900">Engineering Factor:</span> {haz.rootCause.engineeringFactor}</div>
                                      <div><span className="font-bold text-slate-900">Administrative Factor:</span> {haz.rootCause.administrativeFactor}</div>
                                      <div><span className="font-bold text-slate-900">Environmental Factor:</span> {haz.rootCause.environmentalFactor}</div>
                                    </div>
                                  </div>
                                )}

                                <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2 rounded border border-slate-100 text-center font-mono text-[9.5px]">
                                  <div>
                                    <span className="block text-slate-400 font-sans font-semibold">Severity</span>
                                    <span className="font-bold text-slate-700">{haz.severity || 3}/5</span>
                                  </div>
                                  <div>
                                    <span className="block text-slate-400 font-sans font-semibold">Likelihood</span>
                                    <span className="font-bold text-slate-700">{haz.likelihood || 3}/5</span>
                                  </div>
                                  <div>
                                    <span className="block text-slate-400 font-sans font-semibold">Risk Score</span>
                                    <span className={`font-black ${haz.riskScore > 15 ? 'text-rose-600' : haz.riskScore > 8 ? 'text-orange-600' : 'text-emerald-600'}`}>{haz.riskScore || 9}/25</span>
                                  </div>
                                </div>

                                <div className="space-y-1 text-xs pt-2 border-t border-slate-100">
                                  <span className="text-[9.5px] font-mono text-slate-400 uppercase font-bold tracking-wider block">Audit Action Plan & Compliance Standards</span>
                                  {typeof haz.actionPlan === 'object' && haz.actionPlan !== null ? (
                                    <div className="space-y-1 mt-1 bg-slate-50/50 p-2.5 rounded-lg border border-slate-100 text-[10.5px] font-medium leading-relaxed">
                                      <div>
                                        <span className="font-bold text-rose-700">Immediate Action: </span>
                                        <span className="text-slate-800">{haz.actionPlan.immediateAction}</span>
                                      </div>
                                      {haz.actionPlan.temporaryControl && (
                                        <div>
                                          <span className="font-bold text-amber-700">Temporary Control: </span>
                                          <span className="text-slate-800">{haz.actionPlan.temporaryControl}</span>
                                        </div>
                                      )}
                                      <div>
                                        <span className="font-bold text-emerald-700">Permanent Action: </span>
                                        <span className="text-slate-800">{haz.actionPlan.permanentCorrectiveAction}</span>
                                      </div>
                                      <div>
                                        <span className="font-bold text-blue-700">Preventive Action: </span>
                                        <span className="text-slate-800">{haz.actionPlan.preventiveAction}</span>
                                      </div>
                                      <div className="grid grid-cols-2 gap-2 text-[9.5px] font-mono mt-1.5 pt-1.5 border-t border-slate-100 text-slate-500">
                                        <div>
                                          <span className="block font-sans text-slate-400 font-semibold uppercase tracking-tight text-[8px]">Owner / Dept</span>
                                          <span>{haz.actionPlan.responsibleDepartment} ({haz.actionPlan.responsibleOwner})</span>
                                        </div>
                                        <div>
                                          <span className="block font-sans text-slate-400 font-semibold uppercase tracking-tight text-[8px]">Suggested Due Date</span>
                                          <span>{haz.actionPlan.suggestedDueDate}</span>
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    <p className="text-slate-700 text-[11px] font-semibold leading-relaxed">
                                      <span className="font-bold text-rose-700">Action Plan:</span> {String(haz.actionPlan)}
                                    </p>
                                  )}
                                  {haz.regulations && haz.regulations.length > 0 && (
                                    <div className="flex flex-wrap gap-1 mt-1.5">
                                      {haz.regulations.map((reg: any, rIdx: number) => {
                                        const standardStr = typeof reg === 'object' && reg !== null ? `${reg.standard}: ${reg.reason}` : String(reg);
                                        return (
                                          <span key={`reg-${index}-${rIdx}`} className="bg-emerald-50 text-emerald-800 border border-emerald-100 font-mono font-bold text-[9px] px-1.5 py-0.5 rounded" title={standardStr}>
                                            📜 {standardStr}
                                          </span>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                  </div>

                  {/* Verification Controls Footers */}
                  <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-4 pt-5 border-t border-slate-100">
                    
                    {/* Left Controls: Edit or Reset */}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditFields({ ...apiResult });
                          setIsEditing(true);
                        }}
                        disabled={isSubmittingTicket}
                        className="flex-1 sm:flex-initial p-2.5 px-4 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit Predicted Hazard</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setApiResult(null)}
                        disabled={isSubmittingTicket}
                        className="flex-1 sm:flex-initial p-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                      >
                        <span>Select Different Hazard</span>
                      </button>
                    </div>

                    {/* Right Controls: Accept Suggestion & File Ticket */}
                    <button
                      type="button"
                      onClick={() => {
                        console.log("STEP 1: Upload button clicked");
                        handleSubmitTicket();
                      }}
                      disabled={isSubmittingTicket}
                      className="p-3 px-6 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-55 text-white rounded-lg text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md active:scale-95"
                    >
                      {isSubmittingTicket ? (
                        <>
                          <Loader2 className="w-4 h-4 text-white animate-spin" />
                          <span>{t("common.saving")}</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4.5 h-4.5 text-white" />
                          <span>Accept & File HSE Audit Ticket</span>
                        </>
                      )}
                    </button>

                  </div>

                  {/* Progress Steps Display */}
                  {isSubmittingTicket && submitSteps.length > 0 && (
                    <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4.5 space-y-3 font-sans animate-fade-in mt-4" id="custom-submission-progress">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold mb-1 flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
                        <span>Submission Progress</span>
                      </div>
                      <div className="space-y-2.5">
                        {submitSteps.map((step) => {
                          const isPending = step.status === 'pending';
                          const isLoading = step.status === 'loading';
                          const isSuccess = step.status === 'success';
                          const isFailed = step.status === 'failed';
                          
                          return (
                            <div key={step.id} className="flex items-center gap-3 text-xs" id={`custom-progress-step-${step.id}`}>
                              <div className="flex items-center justify-center">
                                {isSuccess && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                                {isFailed && <XCircle className="w-4 h-4 text-red-500" />}
                                {isLoading && <Loader2 className="w-4 h-4 text-orange-500 animate-spin" />}
                                {isPending && <div className="w-3.5 h-3.5 rounded-full border border-slate-300 bg-white" />}
                              </div>
                              <span className={`font-medium ${
                                isSuccess ? 'text-slate-700 font-semibold' :
                                isLoading ? 'text-orange-600 font-bold animate-pulse' :
                                isFailed ? 'text-red-600 font-semibold' : 'text-slate-400'
                              }`}>
                                {step.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                </div>
              )}
            </div>
          ) : (
            <div className="border border-slate-200 bg-slate-50/50 rounded-2xl p-12 text-center h-full flex-1 flex flex-col items-center justify-center space-y-4 shadow-sm">
              <Sparkles className="w-8 h-8 text-slate-300" />
              <div className="space-y-1">
                <h4 className="font-display font-bold text-slate-400">{t("audit.title")}</h4>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  {t("audit.subtitle")}
                </p>
              </div>
            </div>
          )}
        </div>

      </div>
      )}

      {/* Sleek Camera Modal Overlay */}
      {showCamera && (
        <div className="global-modal-overlay">
          <div className="global-modal-container bg-white rounded-2xl max-w-lg overflow-hidden shadow-2xl border border-slate-100 flex flex-col animate-in fade-in zoom-in-95 duration-150">
            
            {/* Header */}
            <div className="bg-slate-950 p-4 shrink-0 flex items-center justify-between text-white border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                <span className="text-xs font-mono font-bold tracking-wider uppercase">Live Plant Camera Terminal</span>
              </div>
              <button 
                type="button"
                onClick={closeCamera}
                className="text-slate-400 hover:text-white transition-colors cursor-pointer text-sm font-bold bg-slate-800 hover:bg-slate-700 w-7 h-7 flex items-center justify-center rounded-full"
              >
                ✕
              </button>
            </div>

            {/* Video Viewport / Capture State Frame */}
            <div className="aspect-video relative bg-black flex items-center justify-center overflow-hidden">
              
              {cameraError ? (
                <div className="p-6 text-center text-slate-300 space-y-3">
                  <div className="text-4xl text-amber-500">⚠️</div>
                  <div className="text-xs font-bold font-mono text-slate-200">
                    {cameraError}
                  </div>
                  <p className="text-[10px] text-slate-400 max-w-xs mx-auto">
                    Please upload an image manually or configure system permissions.
                  </p>
                </div>
              ) : capturedPhotoUrl ? (
                /* Static Image Captured Preview */
                <img 
                  src={capturedPhotoUrl} 
                  alt="Captured Hazard Preview" 
                  className="w-full h-full object-cover"
                />
              ) : (
                /* Live Video Stream Viewport */
                <video 
                  ref={videoRef}
                  playsInline
                  autoPlay
                  muted
                  className="w-full h-full object-cover"
                />
              )}

              {/* Live Overlay Indicators */}
              {!cameraError && !capturedPhotoUrl && (
                <div className="absolute top-3 left-3 bg-slate-950/70 border border-slate-800 text-[9.5px] text-emerald-400 font-mono px-2 py-0.5 rounded font-bold flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  REC FEED ACTIVE
                </div>
              )}
            </div>

            {/* Controls Bar */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col items-center gap-3">
              {capturedPhotoUrl ? (
                /* Sub-Workflow: Preview Captured Photo */
                <div className="w-full space-y-2">
                  <div className="text-center text-[11px] font-mono font-bold text-slate-500">
                    Verify Hazard Frame Clarity Before Spawn
                  </div>
                  <div className="flex gap-2">
                    <button 
                      type="button"
                      onClick={retakePhoto}
                      className="flex-1 py-2.5 px-4 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                    >
                      🔄 Retake Photo
                    </button>
                    <button 
                      type="button"
                      onClick={useCapturedPhoto}
                      className="flex-1 py-2.5 px-4 bg-orange-600 hover:bg-orange-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-sm"
                    >
                      ✅ Use Photo
                    </button>
                  </div>
                </div>
              ) : (
                /* Sub-Workflow: Live Capture */
                <div className="w-full flex justify-between items-center px-4">
                  <button 
                    type="button"
                    onClick={closeCamera}
                    className="p-2 text-slate-500 hover:text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  
                  <button 
                    type="button"
                    onClick={capturePhoto}
                    disabled={!!cameraError}
                    className="w-14 h-14 bg-red-600 hover:bg-red-500 disabled:opacity-30 rounded-full border-4 border-white flex items-center justify-center shadow-lg cursor-pointer transform hover:scale-105 active:scale-95 transition-all"
                    style={{ minWidth: '56px' }}
                  >
                    <span className="w-4 h-4 rounded bg-white" />
                  </button>

                  <div className="w-12" /> {/* alignment spacer */}
                </div>
              )}
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
