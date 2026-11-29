import { Button } from "../../os/ui/kit";
import "./workbench.css";

export function ArtifactDownload({ bytes, filename, label }: { bytes: Uint8Array; filename: string; label: string }) {
  return (
    <Button onClick={() => {
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/octet-stream" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }}>{label}</Button>
  );
}
