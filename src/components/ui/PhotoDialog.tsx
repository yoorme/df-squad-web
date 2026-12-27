"use client";

import { useEffect, useRef } from "react";
import { MaterialIcon } from "@/components/icons/MaterialIcon";

export function PhotoDialog({ src, alt, onClose }: { src:string; alt:string; onClose:()=>void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return <dialog className="photo-dialog" ref={dialog} aria-label="公告原图" onClose={onClose}
    onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
    <header>
      <button className="md-icon-btn" type="button" aria-label="关闭预览" onClick={() => dialog.current?.close()}>
        <MaterialIcon name="close"/>
      </button>
      <a className="md-btn" href={src} download>保存原图</a>
    </header>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src} alt={alt} />
  </dialog>;
}
