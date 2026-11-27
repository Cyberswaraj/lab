import { HexViewer, ImageViewer, TextViewer } from "../apps/fileopener/viewers";
import { Icon } from "../os/ui/icons";
import type { FileTypeHandler } from "../os/types";
import { hasTextExtension, imageMime, looksLikeText } from "./detect";

/*
 * Generic file types every file falls into: images, text, and "binary" (anything else, shown as hex).
 * Specific types (torrent, PGP, ...) live with their apps and win by higher priority.
 */

const image: FileTypeHandler = {
  id: "image",
  label: "Image",
  priority: 5,
  match: (path, data) => imageMime(path, data) !== null,
  viewer: ImageViewer,
  openWith: ["fileopener"],
  icon: <Icon.fileImage />,
};

const text: FileTypeHandler = {
  id: "text",
  label: "Text file",
  priority: 0,
  match: (path, data) => looksLikeText(data) || (hasTextExtension(path) && data.length === 0),
  viewer: TextViewer,
  openWith: ["texteditor", "fileopener"],
  icon: <Icon.fileText />,
};

const binary: FileTypeHandler = {
  id: "binary",
  label: "Binary data",
  priority: -10,
  match: () => true,
  viewer: HexViewer,
  openWith: ["fileopener", "texteditor"],
  icon: <Icon.binary />,
};

export default [image, text, binary];
