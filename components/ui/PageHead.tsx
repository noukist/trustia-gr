// =============================================================
// components/ui/PageHead.tsx
// =============================================================
// The top of an ordinary page: its title, at most one sentence, and one
// object of ours on the right. Everything below stands on white sheets.
// =============================================================

import type { ReactNode } from "react";
import { longWord } from "@/lib/long-word";
import ObjectPicture from "@/components/three/ObjectPicture";

export default function PageHead({ title, children, picture }: { title: ReactNode; children?: ReactNode; picture?: string }) {
  return (
    <div className="page-head">
      <div>
        <h1 className="title-page" style={typeof title === "string" ? longWord(title) : undefined}>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {picture && <div className="page-head-object"><ObjectPicture name={picture} size={112} /></div>}
    </div>
  );
}
