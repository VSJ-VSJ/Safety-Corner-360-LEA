import { supabase } from '../lib/supabase';

export const uploadToFirebaseStorage = async (file: File | Blob, path: string): Promise<string> => {
  console.log("Supabase Storage initialized");
  console.log("Upload started: ", path);
  try {
    const { error } = await supabase.storage
      .from('hazard-images')
      .upload(path, file, {
        cacheControl: '3600',
        upsert: true
      });
      
    if (error) {
      throw error;
    }
    
    const { data: urlData } = supabase.storage
      .from('hazard-images')
      .getPublicUrl(path);
      
    if (!urlData || !urlData.publicUrl) {
      throw new Error("Failed to retrieve public URL from Supabase Storage");
    }
    
    console.log("Upload completed");
    console.log("Download URL generated: ", urlData.publicUrl);
    return urlData.publicUrl;
  } catch (clientErr: any) {
    console.warn("[STORAGE] Client upload failed or blocked by CORS. Falling back to secure server-side upload proxy...", clientErr);
    
    // Read file as base64
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        resolve(reader.result as string);
      };
      reader.onerror = (e) => reject(e);
      reader.readAsDataURL(file);
    });

    try {
      // Post to server-side endpoint
      const response = await fetch('/api/upload-to-storage', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          base64,
          fileName: path,
          contentType: file.type || 'image/jpeg'
        }),
      });

      if (!response.ok) {
        const errorJson = await response.json();
        throw new Error(errorJson.error || errorJson.details || `Server upload failed: HTTP ${response.status}`);
      }

      const json = await response.json();
      console.log("Upload completed");
      console.log("Download URL generated");
      return json.url;
    } catch (serverErr: any) {
      console.warn("[STORAGE WARNING] Server-side upload proxy also failed. Falling back to local base64 URL...", serverErr);
      return base64;
    }
  }
};
