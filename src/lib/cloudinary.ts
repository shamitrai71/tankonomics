/**
 * Cloudinary links for event images and logos.
 * Paste the plain delivery link from Cloudinary (…/image/upload/v123/name.png).
 * When a link points at res.cloudinary.com, the app asks Cloudinary for a
 * right-sized, compressed copy (auto format and quality) instead of the
 * full original, which keeps pages fast. Any other link is used as it is.
 */
export function cloudinaryUrl(url: string | undefined | null, width: number): string {
  if (!url) return "";
  const m = url.match(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/);
  if (!m) return url;
  // Already transformed (starts with something like f_auto, w_800): leave it.
  if (/^[a-z]{1,3}_[^/]*\//.test(m[2])) return url;
  return `${m[1]}f_auto,q_auto,w_${width}/${m[2]}`;
}

export const EVENT_IMAGE_GUIDE = "Cover image: 1920 × 640 px (3:1), JPG or WebP, under 500 KB. Keep the subject in the middle: the sides crop on phones and the bottom third sits under the title.";
export const EVENT_LOGO_GUIDE = "Logo: 400 × 400 px square, PNG or SVG with a transparent background, under 100 KB. Leave a small margin around the mark.";
