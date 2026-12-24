"use client";

import { Printer } from "lucide-react";
import Button from "@/components/ui/Button";
import { useSay } from "@/lib/say";

/** Opens the print window of the browser, where "save as PDF" is also offered */
export default function PrintButton() {
  const say = useSay();
  return <Button icon={Printer} onClick={() => window.print()}>{say("Εκτύπωση ή PDF", "Print or PDF")}</Button>;
}
