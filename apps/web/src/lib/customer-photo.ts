import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

/**
 * Allowed profile photo hosts:
 * - Our Cloudinary uploads under /sarj/
 * - Existing Google OAuth avatars (not newly pasted arbitrary URLs)
 */
export function isAllowedCustomerPhotoUrl(raw: string): boolean {
  const url = String(raw || "").trim();
  if (!url || url.length > 2048) return false;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;

    if (u.hostname === "res.cloudinary.com") {
      const cloud = process.env.CLOUDINARY_CLOUD_NAME?.trim();
      if (cloud && !u.pathname.startsWith(`/${cloud}/`)) return false;
      return u.pathname.includes("/sarj/");
    }

    if (
      u.hostname === "lh3.googleusercontent.com" ||
      u.hostname.endsWith(".googleusercontent.com")
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

/** Public id for destroy — only for our Cloudinary /sarj/ assets. */
export function cloudinaryPublicIdFromUrl(raw: string): string | null {
  const url = String(raw || "").trim();
  try {
    const u = new URL(url);
    if (u.hostname !== "res.cloudinary.com") return null;
    const cloud = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    if (cloud && !u.pathname.startsWith(`/${cloud}/`)) return null;
    if (!u.pathname.includes("/sarj/")) return null;

    // /{cloud}/image/upload/v123/sarj/customer/abc.jpg  OR with transforms
    const marker = "/upload/";
    const idx = u.pathname.indexOf(marker);
    if (idx < 0) return null;
    let rest = u.pathname.slice(idx + marker.length);
    // Drop transformation segments until version or folder
    const parts = rest.split("/").filter(Boolean);
    let start = 0;
    if (parts[0]?.startsWith("v") && /^\d+$/.test(parts[0].slice(1))) {
      start = 1;
    } else {
      // Skip transform params like w_200,c_fill until we hit sarj
      while (start < parts.length && parts[start] !== "sarj" && !parts[start].startsWith("v")) {
        start += 1;
      }
      if (parts[start]?.startsWith("v") && /^\d+$/.test(parts[start].slice(1))) {
        start += 1;
      }
    }
    const idParts = parts.slice(start);
    if (!idParts.length || idParts[0] !== "sarj") return null;
    const withExt = idParts.join("/");
    return withExt.replace(/\.[a-zA-Z0-9]+$/, "");
  } catch {
    return null;
  }
}

/** Best-effort delete of a previous Cloudinary profile image (never throws). */
export async function destroyOurCustomerPhoto(previousUrl: string | null | undefined): Promise<void> {
  const publicId = cloudinaryPublicIdFromUrl(previousUrl || "");
  if (!publicId) return;
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY) return;
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "image", invalidate: true });
  } catch (e) {
    console.warn("[customer-photo] destroy failed", publicId, e);
  }
}
