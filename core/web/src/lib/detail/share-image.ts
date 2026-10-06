import { optionalThemeAssetUrl } from "../theme/asset-url";
import { isLocalImageSrc, type CardImage } from "../theme/resolve-image";
import { canonicalUrl } from "./paths";

/** Absolute preview image for a shared Aktivität or Treffpunkt. */
export function sharePreviewImage(input: {
  image: CardImage;
  logo: string | null;
  base: string;
  site: string | null;
}): string | null {
  const chosen =
    input.image.kind === "url"
      ? input.image.src
      : optionalThemeAssetUrl(input.logo, input.base);
  if (chosen === null || !isLocalImageSrc(chosen)) {
    return null;
  }
  return canonicalUrl(chosen, input.site);
}
