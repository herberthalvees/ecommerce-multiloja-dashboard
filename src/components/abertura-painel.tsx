import { Loader2 } from "lucide-react";
import markUrl from "@/assets/dreamice-mark.png";

export function AberturaPainel() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-5 bg-background" role="status" aria-label="Abrindo Dream Ice">
      <img src={markUrl} alt="Dream Ice" className="h-20 w-auto object-contain" />
      <Loader2 className="h-5 w-5 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
    </div>
  );
}